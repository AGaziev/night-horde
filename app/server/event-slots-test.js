import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { decodePng } from './test-png.js';
import { registerHooks } from 'node:module';
import { wandererCast } from './living-encounters.js';
import { Room, Hub } from './game.js';
import { generator } from '../public/shared/arsenal.js';
import { ST, ITEM_TYPES } from '../public/shared/content.js';
import { WANDERER } from '../public/shared/living-encounters.js';
import { SHORT_ROUTES, SLOT_HUNTS } from '../public/shared/event-slots.js';
import { SnapshotEncoder, clientProto, PROTO } from './snapshot-codec.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const hooks = registerHooks({ resolve(id, c, next) {
	return next(id.startsWith('/shared/') ? new URL('../public'+id, import.meta.url).href : id,c);
} });
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
const { drawShortRoute } = await import('../public/js/event-route-art.js');
hooks.deregister();
const dt = 1/30;
const delta = (p,q) => Math.hypot(p.x-q.x,p.y-q.y);
const random = Math.random;
test.afterEach(() => { Math.random = random; });

function room(mode = 'lunch', n = 1) {
	Math.random = generator(868);
	const r = new Room('SLOTS',()=>{});
	r.setMode(mode);
	for (let i=1;i<=n;i++) r.addPlayer(i,'','knight');
	assert(r.start());
	return r;
}
function advance(r,t) {
	r.time=t;
	r.eventSlots.tick([...r.heroes.values()].filter(h=>h.st===0),dt);
}
function client(r) {
	const g=new Game({send(){}});
	g.begin(r.startMsg());
	return g;
}

for (const [mode,expected] of [['lunch',[65,325,400]],['night',[80,120,230,410,480,785]]]) {
	test('Заполненные слоты и кольцо · '+mode,()=>{
		const r=room(mode), starts=[];
		for(let t=0;t<=r.finPlan.pre;t++) {
			advance(r,t);
			if(r.fx.some(f=>f[0]==='slotStart')) starts.push(t);
			r.fx=[];
		}
		assert.deepEqual(starts,expected);
		assert(!r.eventSlots.route && !r.eventSlots.hunt && !r.events.active);
		assert(!r.enemies.some(e=>!e.dead) && !r.items.length);
	});
}
for(const [id,def] of Object.entries(SHORT_ROUTES)) {
	test(id+' · край карты, 135 ед/с, повтор награды',()=>{
		const r=room(), [h]=r.heroes.values();
		h.x=100000;h.y=-100000;
		r.eventSlots.start(id,[h]);
		let previousDone=-1;
		const xp0=h.xp, rerolls=h.rerolls;
		while(r.eventSlots.route && r.time<def.duration) {
			const route=r.eventSlots.route, p=route.points[0];
			assert(Math.abs(p.x)<=100000 && Math.abs(p.y)<=100000);
			const d=delta(p,h);
			if(route.done!==previousDone) assert(d>=250 && d<=1100);
			previousDone=route.done;
			const k=Math.min(1,135*dt/(d||1));
			r.onPos(1,{x:h.x+(p.x-h.x)*k,y:h.y+(p.y-h.y)*k});
			advance(r,r.time+dt);
		}
		assert(r.time<=def.duration-5, String(r.time));
		assert.deepEqual(r.runLog.events.map(e=>[e.res,e.done]),[[1,def.count]]);
		advance(r,r.time+dt);
		assert.equal(h.xp-xp0,.4*r.xpNeed(h));
		assert.equal(h.rerolls-rerolls,+(id==='seals'));
		console.log(id, 'запас', (def.duration-r.time).toFixed(2), 'с');
	});
}

test('Две печати · разные герои, рывок и переподключение в середине',()=>{
	const r=room('night',3),[a,b,c]=r.heroes.values();
	Object.assign(c,{x:30000,y:40000});
	r.eventSlots.start('seals',[c,b,a]);
	const route=r.eventSlots.route;
	for(const p of route.points) assert(Math.min(delta(a,p),delta(b,p))>=250 && Math.min(delta(a,p),delta(b,p))<=651 && delta(c,p)>20000);
	const enc=new SnapshotEncoder({e:6,g:4,it:4}), dec=new SnapshotDecoder(), g=client(r);
	const send=(g,msg)=>{g.onSnapshot(msg);g.view.tm=msg.tm;g.applyEffects();};
	const notices=[];g.onEvent=kind=>notices.push(kind);
	send(g,dec.decode(enc.encode(r.snapshot()).key()));
	const [first,last]=route.points;
	Object.assign(a,{x:first.x+70,y:first.y,dashPath:{x:first.x-70,y:first.y}});
	advance(r,dt);
	const wire=enc.encode(r.snapshot()), packet=dec.decode(wire.delta);
	send(g,packet);send(g,packet);
	assert.equal(g.latest().route.done,1);
	assert.equal(g.latest().slotFlashes.length,1);
	const late=client(r);
	send(late,new SnapshotDecoder().decode(wire.key()));
	assert.deepEqual(late.latest().route,g.latest().route);
	Object.assign(b,last);
	advance(r,2*dt);
	const end=dec.decode(enc.encode(r.snapshot()).delta);
	send(g,end);send(g,end);
	assert(!g.latest().route && g.latest().sealLink);
	assert.deepEqual(g.latest().sealLink.points,[first,last]);
	assert.equal(notices.filter(k=>k==='routeEnd').length,1);
	assert.equal(a.rerolls,b.rerolls);
	advance(r,6+2*dt);
	assert(!r.snapshot().sealLink);
});

test('Одно место каждого размера, два босса и тайм-аут',()=>{
	for(const delay of [5,20,21]) {
		const r=room();
		r.bosses=[{id:1},{id:2}];
		advance(r,400);
		assert(!r.eventSlots.hunt);
		if(delay<=20) r.bosses.pop();
		advance(r,400+delay);
		assert.equal(!!r.eventSlots.hunt,delay<=20);
	}
	const r=room(), a=[...r.heroes.values()];
	advance(r,399);
	r.eventSlots.start('wisp',a);
	advance(r,400);
	assert(r.eventSlots.route && r.eventSlots.hunt);
	const xp=a[0].xp, hp=a[0].hp;
	advance(r,426);
	assert(!r.eventSlots.route && !r.eventSlots.hunt);
	assert.equal(a[0].xp,xp);assert.equal(a[0].hp,hp);
});

test('Охота выходит в 250–1100 от ближайшего героя при любом строе',()=>{
	const ring=(n,d)=>Array.from({length:n},(_,i)=>[Math.cos(i*2*Math.PI/n)*d,Math.sin(i*2*Math.PI/n)*d]);
	const squads=[
		[[0,0],[210,0]], [[0,0],[900,0]], [[0,0],[5000,0]],
		[[0,0],...ring(7,280)], [[0,0],...ring(7,500)],
	];
	for (const [cx,cy] of [[0,0],[-99999,99999],[99999,0]]) for (const squad of squads) for (let seed=1;seed<=60;seed++) {
		const r=room('lunch',squad.length), alive=[...r.heroes.values()], def=SLOT_HUNTS[seed%SLOT_HUNTS.length];
		const put=v=>Math.max(-99999,Math.min(99999,v));
		alive.forEach((h,i)=>Object.assign(h,{x:put(cx+squad[i][0]),y:put(cy+squad[i][1])}));
		Math.random=generator(seed);
		r.eventSlots.start(def.id,alive);
		assert(r.eventSlots.hunt,`${def.id}, зерно ${seed}: охота вышла`);
		const e=r.eventSlots.hunt.enemy, d=Math.min(...alive.map(h=>delta(e,h)));
		assert(d>=250 && d<=1100 && Math.max(Math.abs(e.x),Math.abs(e.y))<=100000,`${def.id}, зерно ${seed}: ${d}`);
	}
});

test('Три охоты, ключ и дельта, сундук и принадлежность атак',()=>{
	const seen=new Set();
	for(const seed of [1,2,4,8,868]) for (const def of SLOT_HUNTS) {
		const r=room('lunch',2), alive=[...r.heroes.values()], [a,b]=alive;
		Object.assign(a,{x:-99999,y:99999});
		Object.assign(b,{x:a.x-1,y:a.y+1});
		Math.random=generator(seed);
		r.eventSlots.start(def.id,alive);
		const hunt=r.eventSlots.hunt, e=hunt.enemy;
		seen.add(hunt.def.id);
		const d=Math.min(...alive.map(h=>delta(e,h)));
		assert(d>=250 && d<=280.000001 && Math.max(Math.abs(e.x),Math.abs(e.y))<=100000);
		const enc=new SnapshotEncoder({e:6}), dec=new SnapshotDecoder(),g=client(r);
		const key=dec.decode(enc.encode(r.snapshot()).key());
		g.onSnapshot(key);
		assert.equal(g.latest().slotHunt.id,hunt.def.id);
		assert.equal(key.e[5] & (WANDERER|ST.elite),WANDERER|ST.elite);
		e.windT=.001;
		r.moveEnemies(dt,alive);
		assert(r.blasts.length || r.hostile.length || r.enemies.some(bat=>bat.huntOwner===e));
		r.time=1;
		const mid=dec.decode(enc.encode(r.snapshot()).delta);
		g.onSnapshot(mid);
		assert.equal(mid.e[5]&WANDERER,WANDERER);
		r.killEnemy(e,a);r.killEnemy(e,a);
		assert.equal(r.items.filter(it=>ITEM_TYPES[it.type]==='chest').length,1);
		assert(!r.eventSlots.hunt && !r.hostile.length && !r.blasts.length);
		assert(r.enemies.every(v=>v.dead));
		assert.equal(r.runLog.events.length,1);
		advance(r,r.finPlan.pre);
		assert(!r.items.some(it=>it.slotReward));
	}
	assert.equal(seen.size,3);
});

test('Звездопад · три предупреждения, непересечение, осколок на рывке',()=>{
	const r=room(), [h]=r.heroes.values();
	r.eventSlots.start('star',[h]);
	const positions=[];
	for(const t of [3,6,9]) {
		const e=r.events.active;
		positions.push({x:e.x,y:e.y});
		advance(r,t);
	}
	assert.equal(r.fx.filter(f=>f[0]==='warn' && f[4]===3).length,3);
	assert.equal(r.items.length,3);
	for(const [i,p] of positions.entries()) for(const q of positions.slice(i+1)) assert(delta(p,q)>300);
	const item=r.items[0];
	Object.assign(h,{x:item.x+90,y:item.y,hp:1,dashPath:{x:item.x-90,y:item.y}});
	r.updateItems(dt,[h]);
	assert.equal(h.xp,.12*r.xpNeed(h)); assert.equal(h.hp,11);
	advance(r,r.finPlan.pre);
	assert(!r.items.length);
});

test('Эволюция и пауза, отсечение до финала',()=>{
	const r=room(), [h]=r.heroes.values();
	r.eventSlots.start('wisp',[h]);
	const route=r.eventSlots.route;
	r.setPaused(true);
	const end=route.end;r.tick(dt);
	assert.equal(r.time,0); assert.equal(route.end,end);
	r.setPaused(false);
	h.flight={};h.st=2;
	for(let i=1;i<=12*30;i++) advance(r,i*dt);
	assert(Math.abs(route.end-end-10)<1e-8);
	const other=room(), [solo]=other.heroes.values();
	other.eventSlots.start('gold',[solo]);
	solo.st=2;solo.flight={};
	for(let i=1;i<=12*30;i++) advance(other,i*dt);
	assert(other.events.cur?.shade && Math.abs(other.events.cur.end-30)<1e-8);
	h.flight=null;h.st=0;
	advance(r,r.finPlan.pre);
	assert(!r.eventSlots.route);
});

test('Версии 67 и 68 продолжают обычный забег, день и Орда 2.0 остаются отдельными',()=>{
	const r=room(),hub=new Hub(()=>{}),sent=[];
	hub.players.set(1,{pid:1,name:'',room:r});
	hub.send=(pid,m)=>sent.push(m);
	clientProto.set(1,67);
	try {
		r.send=(pid,m)=>sent.push(m);
		hub.welcome(1);
		assert(sent.some(m=>m.t==='welcome' && m.v===67));
		assert(sent.some(m=>m.t==='start'));
		assert(!r.canResumeEvents(2,67));
		for (const v of [65, 66, PROTO, PROTO + 1]) {
			clientProto.set(1, v);
			assert(!r.canResumeEvents(1, v));
		}
		clientProto.set(1, 68);
		assert(r.canResumeEvents(1, 68));
		clientProto.set(1, 67);
		r.time=r.runLength-dt;
		r.tick(dt);
		assert(sent.some(m=>m.t==='over' && m.win));
	} finally {clientProto.delete(1);}
	for(const mode of ['daily','living']) {
		const other=new Room('OTHER',()=>{});
		if(mode==='living') other.setRuleset('living'); else other.dailySelected=true;
		other.addPlayer(1,'','knight');assert(other.start());
		assert(!other.eventSlots);
	}
});

test('Запасные кадры при недоступном PNG маршрутов',()=>{
	const calls=[],ctx={save(){},restore(){},translate(){},drawImage(img){calls.push(img);}};
	for(const id of Object.keys(SHORT_ROUTES)) {
		const sprites={get(name){return ['event_journey','prop_lamp'].includes(name)?null:{img:name,frames:4,cw:64,ch:64};}};
		drawShortRoute(ctx,{id,points:[{x:0,y:0}]},1,sprites);
	}
	assert.deepEqual(calls,['ember_flame','item_star','ember_flame']);
});

test('Старт из Room.tick, тихая разминка у босса, рывок у границы',()=>{
	const r=room('night',2), [h,partner]=r.heroes.values();
	const boss=r.spawnEnemy('ram',[h,partner],1,[h.x+1000,h.y]);
	r.bosses.push(boss);boss.group=boss.id;
	r.time=80-dt;
	r.tick(dt);
	assert(r.events.active.shade);
	assert(r.fx.some(f=>f[0]==='slotStart' && f[1]==='gold' && f[2]===1));
	const encoder=new SnapshotEncoder({e:6,g:4,it:4}), decoder=new SnapshotDecoder();
	const g=client(r);g.me=partner.pid;
	const deliver=(wire,tm)=>{
		const s=decoder.decode(wire);
		g.onSnapshot(s);g.view.tm=tm;g.applyEffects();return s;
	};
	const announcements=[];
	g.onEvent=(...args)=>announcements.push(args);
	deliver(encoder.encode(r.snapshot()).key(),80);
	assert(announcements.some(([kind,, ,quiet])=>kind==='slotStart' && quiet));
	r.events.finish(0);
	h.x=99999;h.y=99999;partner.x=h.x-25;partner.y=h.y-20;
	r.eventSlots.start('seals',[h,partner]);
	const [target,second]=r.eventSlots.route.points;
	const mob=r.spawnEnemy('skel',[h,partner],1,[target.x+2,target.y]);
	const other=r.spawnEnemy('brute',[h,partner],1,[target.x+15,target.y]);
	boss.x=target.x;boss.y=target.y;boss.immuneT=r.time+5;
	const before=[boss.x,boss.y,boss.hp];
	r.time+=dt;
	deliver(encoder.encode(r.snapshot()).delta,r.time);
	r.killEnemy(mob,partner);other.glassUntil=r.time+4;
	h.dashPath={x:target.x-55,y:target.y};h.x=target.x+55;h.y=target.y;
	advance(r,r.time+dt);
	const end=encoder.encode(r.snapshot());
	const packet=deliver(end.delta,r.time);
	assert.deepEqual(packet.slotRoute.points,[second]);
	assert.deepEqual(packet.slotFlashes.map(f=>[f.x,f.y]),[[Math.round(target.x),Math.round(target.y)]]);
	assert(!packet.e.some((id,i)=>i%6===0 && id===mob.id));
	assert.deepEqual([boss.x,boss.y,boss.hp],before);
	const again=client(r);again.onSnapshot(new SnapshotDecoder().decode(end.key()));
	assert.deepEqual(again.latest().slotFlashes,g.latest().slotFlashes);
	g.onSnapshot(packet);g.applyEffects();
	assert.equal(g.latest().slotFlashes.length,1);
});

test('Охота в той же комнате проходит все три варианта без повтора на стыке',()=>{
	const r=room(),ids=[];
	for(let i=0;i<6;i++) {
		advance(r,400);
		ids.push(r.eventSlots.hunt.def.id);
		advance(r,426);
		r.toLobby();
		assert(r.start());
	}
	assert.equal(new Set(ids.slice(0,3)).size,3);
	assert.equal(new Set(ids.slice(3)).size,3);
	assert.notEqual(ids[2],ids[3]);
});

test('Вожак считает только стоящих рядом героев для призыва',()=>{
	for(const [away,count] of [[false,7],[true,4]]) {
		const r=room('night',2), [h,g]=r.heroes.values();
		h.x=h.y=g.x=0;g.y=away?2000:0;
		r.eventSlots.start('swarmkeeper',[h,g]);
		const e=r.eventSlots.hunt.enemy;
		e.x=280;e.y=0;e.windT=dt/2;
		wandererCast(r,e,h,280,dt,[h,g]);
		assert.equal(r.enemies.filter(bat=>bat.huntOwner===e).length,count);
	}
});

test('Кадр касания, три горящие чаши и полёт к обоим героям', async () => {
	const { drawRouteScene } = await import('../public/js/event-route-art.js');
	const r=room('lunch',2), heroes=[...r.heroes.values()], [h,peer]=heroes;
	const encoder=new SnapshotEncoder({e:6,g:4,it:4}), decoder=new SnapshotDecoder(), game=client(r);
	game.me=peer.pid;
	const calls=[], ctx={
		save(){},restore(){},rotate(){},translate(){},
		drawImage(sheet,frame){calls.push([sheet,frame]);},
	};
	const paint=(tm,blocked=false)=>{
		calls.length=0;
		game.view.tm=tm;
		game.applyEffects();
		drawRouteScene(ctx,game,{get:id=>blocked && id==='event_journey'?null:{img:id,cw:128,ch:128,frames:4}});
	};
	const send=(key=false)=>{
		const wire=encoder.encode(r.snapshot()), msg=decoder.decode(key?wire.key():wire.delta);
		const prev=game.latest();game.onSnapshot(msg);game.onSnapshot(msg);
		game.view.a=prev??game.latest();game.view.b=game.latest();game.view.t=1;
	};
	r.eventSlots.start('beacons',heroes);
	send(true);
	for(let step=0;step<3;step++){
		const target=r.eventSlots.route.points[0];
		Object.assign(h,target);
		advance(r,r.time+1);
		const at=r.time;
		r.time+=.04;
		send(step===1);
		paint(at-.01);
		assert.equal(calls.filter(([s,f])=>s==='event_journey' && f===128).length,2*step);
		paint(at);
		assert.equal(calls.filter(([s,f])=>s==='event_journey' && f===128).length,2*(step+1));
		if(step<2){
			assert(calls.filter(([s,f])=>s==='event_journey' && f===9*128).length===2,'искра показывает следующую точку');
			advance(r,at+.75);send();paint(r.time);
			assert.equal(game.latest().slotFlashes.length,0);
			assert.equal(game.latest().routeArt.lit.length,step+1);
		} else {
			assert.equal(calls.filter(([s,f])=>s==='event_journey' && f===9*128).length,3);
			assert.equal(calls.filter(([s,f])=>s==='event_journey' && f===8*128).length,2);
			paint(at+.2,true);
			assert.equal(calls.filter(([s])=>s==='item_star').length,2);
		}
	}
});

test('Обе печати и связь совпадают с серверными концами, в том числе без нового листа',async()=>{
	const {drawRouteScene}=await import('../public/js/event-route-art.js');
	const r=room('night',2), heroes=[...r.heroes.values()];
	r.eventSlots.start('seals',heroes);
	const [a,b]=r.eventSlots.route.points;
	const enc=new SnapshotEncoder({e:6,g:4,it:4}), dec=new SnapshotDecoder(), g=client(r);
	g.onSnapshot(dec.decode(enc.encode(r.snapshot()).key()));
	const before=g.latest();
	Object.assign(heroes[0],a);Object.assign(heroes[1],b);
	advance(r,dt);
	r.time=.1;
	const wire=enc.encode(r.snapshot());
	g.onSnapshot(dec.decode(wire.delta));
	const after=g.latest();
	Object.assign(g.view,{a:before,b:after,t:1,tm:dt});g.applyEffects();
	for(const blocked of [false,true]){
		const calls=[],ctx={save(){},restore(){},translate(){},rotate(){},drawImage(...args){calls.push(args);}};
		drawRouteScene(ctx,g,{get:id=>blocked && id==='event_journey'?null:{img:id,cw:128,ch:128,frames:4}});
		const line=calls.find(([s,f])=>blocked?s==='evo_stormcaller_vein':s==='event_journey' && f===4*128);
		assert.equal(line[7],Math.hypot(b.x-a.x,b.y-a.y));
		assert.equal(calls.filter(([s,f])=>blocked?s==='item_star' && f===0:s==='event_journey' && f===3*128).length,blocked?4:2);
	}
});

test('У трёх разломов прозрачные поля и видимая земля',()=>{
	const dir=new URL('../public/sprites/',import.meta.url);
	const {hunt_earth:art}=JSON.parse(readFileSync(new URL('manifest.json',dir),'utf8'));
	const {width,height,px}=decodePng(readFileSync(new URL(art.file,dir)));
	const [w,h]=art.cell;
	assert.equal(art.frames,SLOT_HUNTS.length);
	assert.deepEqual([width,height],[art.frames*w,h]);
	for(let frame=0;frame<art.frames;frame++){
		let visible=0;
		for(let y=0;y<h;y++) for(let x=0;x<w;x++){
			const alpha=px[(y*width+frame*w+x)*4+3];
			if(!x || !y || x===w-1 || y===h-1) assert.equal(alpha,0);
			if(alpha) visible++;
		}
		assert(visible>0);
	}
});

for (const [index, def] of SLOT_HUNTS.entries()) test(def.name+' на экране напарника · земля, замах и превращение',()=>{
	const r=room('lunch',2), heroes=[...r.heroes.values()], g=client(r);
	g.me=heroes[1].pid;
	r.time=5;r.eventSlots.start(def.id,heroes);
	const e=r.eventSlots.hunt.enemy;
	const enc=new SnapshotEncoder({e:6}), dec=new SnapshotDecoder();
	const renderer=Object.create(Renderer.prototype), calls=[];
	const ctx=new Proxy({}, {get:(_,method)=>(...args)=>calls.push([method,...args])});
	const blocked=new Set();
	const sprites={get:id=>blocked.has(id)?null:{img:id,cw:128,ch:id==='hunt_earth'?48:128}};
	Object.assign(renderer,{game:g, sprites,
		one:{x:[],y:[],id:[],dx:[],st:[],h:[]},ex:[],ey:[],eh:[],eid:[],edx:[],est:[],
		drawStateOne(){},drawType(){calls.push(['прежний рисунок']);}});
	function deliver(key){
		const wire=enc.encode(r.snapshot());
		const a=g.latest();g.onSnapshot(dec.decode(key?wire.key():wire.delta));
		Object.assign(g.view,{b:g.latest(),a:a??g.latest(),t:1,tm:r.time});
		g.applyEffects();
	}
	function paint(tm){
		calls.length=0;g.view.tm=tm;
		const s=g.latest(),i=s.eIdx.get(e.id);
		if(i!==undefined) renderer.drawElite(ctx,{id:e.id,type:s.e[i+1],x:s.e[i+2],y:s.e[i+3],h:s.e[i+4],st:s.e[i+5],dx:0},tm);
	}
	const images=()=>calls.filter(([op])=>op==='drawImage').map(([,img,frame])=>[img,frame]);
	deliver(true);paint(4.99);assert.equal(calls.length,0);
	const ground=['hunt_earth',index*128], body=['event_journey',(5+index)*128];
	paint(5);assert.deepEqual(images(),[ground,body]);
	paint(5.47);assert.deepEqual(images(),[body]);
	r.time=5.5;e.windT=1;deliver(false);paint(r.time);
	assert.deepEqual(images(),[ground,body]);
	assert(!calls.some(([op])=>op==='arc'));
	blocked.add('hunt_earth');paint(r.time);
	assert.deepEqual(images(),[['evo_smith_crack',0],body]);
	blocked.add('event_journey');paint(r.time);
	assert.deepEqual(images(),[['evo_smith_crack',0]]);
	assert(calls.some(([op])=>op==='прежний рисунок'));
	blocked.clear();
	r.time=5.6;e.glassUntil=6;deliver(false);paint(r.time);
	assert(calls.some(([k])=>k==='прежний рисунок'));
	assert(!calls.some(([k])=>k==='drawImage'));
	r.time=5.7;e.x+=10000;deliver(false);paint(r.time);
	assert(g.latest().slotHunt && !g.latest().eIdx.has(e.id) && !calls.length);
	r.killEnemy(e,heroes[1]);r.time=5.8;deliver(false);
	assert(!g.latest().slotHunt && !g.latest().huntGift);
});
