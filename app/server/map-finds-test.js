import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodePng } from './test-png.js';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Room, Hub } from './game.js';
import { MapFinds } from './map-finds.js';
import { clientProto } from './snapshot-codec.js';
import { SnapshotDecoder, PROTO } from '../public/js/snapshot-codec.js';
import { HEROES } from '../public/shared/content.js';
import { requestDash, stepMobility } from './mobility.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { DASH } from '../public/shared/mobility.js';

const hook = registerHooks({ resolve(id, ctx, next) {
	return next(id.startsWith('/shared/') ? new URL('../public'+id,import.meta.url).href : id,ctx);
} });
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
const { mapRadar, findGround, findContactPose } = await import('../public/js/map-finds.js');
hook.deregister();

function encounter(n = 1, hero = 'knight') {
	const wire = [];
	const r = new Room('FINDS',(pid,msg,json) => { if (pid === 1) wire.push(json ? JSON.parse(json) : structuredClone(msg)); },
		{ smithy: true, forgeItems: true, forgeLevels: true });
	for (let i=1;i<=n;i++) r.addPlayer(i,'Герой',i===1 ? hero : Object.keys(HEROES)[i-1]);
	r.start();
	r.mapFinds = new MapFinds(r,'поле-869');
	return { r,f:r.mapFinds, h:r.heroes.get(1),wire };
}

function arrive(h,s) { h.x = s.x; h.y = s.y; }

test('первая вешка за экраном; те же клетки и мешки для соло, четырёх и восьми', () => {
	for (const n of [1,4,8]) {
		const {r,f,h} = encounter(n);
		const copy = new MapFinds(r,'поле-869');
		assert.deepEqual(copy.field(),f.field());
		for (const hero of r.heroes.values()) {
			const dx = f.first.x-hero.x, dy = f.first.y-hero.y;
			assert(Math.hypot(dx,dy)>=700 && Math.hypot(dx,dy)<=900);
			assert(Math.abs(dx)>640 || Math.abs(dy)>360);
		}
		for (const list of f.cells.values()) assert.equal(list.length,n===8 ? 2 : 1);
		for (let i=0;i+4<=f.stakes.length;i+=4) assert.equal(new Set(f.stakes.slice(i,i+4).map(s=>s.kind)).size,4);
		const first = f.field(); h.x=3600; f.explore(r); h.x=0; r.time=180; f.tick(r,1/30);
		assert.deepEqual(f.field().slice(0,first.length), first);
	}
});

test('радар 1600 включительно, за ободом и на голом колышке меток нет', () => {
	const dots = [];
	const ctx = new Proxy({}, {get:(_,id)=>id==='arc' ? (...a)=>dots.push(a) : ()=>{}});
	const rows = [[1,1600,0,'chalk',0],[2,1601,0,'boots',0],[3,80,40,'pot',1],[4,0,320,'wheel',0]];
	mapRadar(ctx,new Map(rows.map(s=>[s[0],s])),0,0,52,47/1600);
	assert.deepEqual(dots.map(a=>a.slice(0,3)),[[99,52,3],[52,61.4,3]]);
});

test('подбор на пути рывка однократен; занятые руки, пауза в воздухе и голый колышек', () => {
	const {r,f,h} = encounter(2), other = r.heroes.get(2), s = f.first;
	s.kind='chalk'; arrive(other,s);
	h.x=s.x+45; h.y=s.y; h.dashPath={x:s.x-45,y:s.y,moveX:90,moveY:0};
	f.tick(r,1/30);
	assert.equal(h.findHand.kind,'chalk'); assert.equal(other.findHand,undefined);
	assert.equal(f.journal().taken.length,1);
	h.dashPath=null;
	const next=f.stakes.find(o=>!o.taken);next.kind='boots';arrive(h,next);f.tick(r,.1);
	assert(!next.taken); assert(f.journal().visits.some(v=>v[3]==='busy'));
	const before=h.findHand.until;h.st=2;r.time+=1;f.tick(r,1);
	assert.equal(h.findHand.until,before+1);
	h.st=1;f.tick(r,.1);assert.equal(h.findHand,null);assert(!next.taken);
	h.st=0;h.offline=true;f.tick(r,.1);assert(!next.taken);
	h.offline=false;f.tick(r,.1);assert(next.taken);
});

test('котелок остаётся при 95%, лечит весь отряд и сохраняет больший прогресс подъёма', () => {
	const {r,f,h}=encounter(4),s=f.first;s.kind='pot';arrive(h,s);
	h.hp=h.maxHp*.95; f.tick(r,.1);assert(!s.taken);
	const ally=r.heroes.get(2),down=r.heroes.get(3),other=r.heroes.get(4);
	ally.hp=ally.maxHp*.4;ally.x=9000; down.st=1;down.rev=0; other.st=1;other.rev=75;
	f.tick(r,.1); assert(s.taken);assert.equal(h.hp,h.maxHp);assert(Math.abs(ally.hp-ally.maxHp*.7)<1e-8);
	assert.equal(down.rev,50);assert.equal(other.rev,75);
});

test('черта держит прежнюю сторону рядового и элиты, замедляет босса, снаряд проходит', () => {
	const {r,f,h}=encounter();const s=f.first;s.kind='chalk';arrive(h,s);f.tick(r,.01);
	h.y+=100;r.time=.1;f.tick(r,.1);const l=f.lines[0];
	const spawn=(x,elite,boss)=>Object.assign(r.spawnEnemy('skel',[h],1,[x,l.ay+50]),{elite,boss});
	const foes=[spawn(l.x-15,false,false),spawn(l.x-18,true,false),spawn(l.x-16,false,true)];
	r.rebuildGrid();const paths=f.barrierCandidates(r);for(const e of foes)e.x=l.x+12;
	f.barriers(r,paths);assert(foes[0].x<l.x&&foes[1].x<l.x);assert.equal(foes[2].x,l.x+12);
	assert.equal(foes[2].slow,.4);assert.equal(foes[2].slowT,r.time+1);assert.equal(l.log.hits,3);
	r.hostile.push({x:l.x-16,y:l.ay+35,vx:300,vy:0,life:2,dmg:1,r:2});
	r.updateHostile(.2);assert(r.hostile[0].x>l.x);
	r.time=l.end;f.tick(r,.1);assert.equal(f.lines.length,0);
});

test('колесо подхватывает напарник, после трёх толчков и о босса ломается', () => {
	const {r,f,h}=encounter(2), s=f.first, ally=r.heroes.get(2);s.kind='wheel';arrive(h,s);h.mvx=1;h.mvy=0;
	f.tick(r,.1);const w=f.wheels[0];assert.equal(w.remaining,700);
	for(let i=0;i<36;i++){r.time+=1/30;f.roll(r,1/30);}
	assert.equal(w.x,s.x+700);assert.equal(w.remaining,0);
	arrive(ally,w);ally.dashPath={x:w.x-20,y:w.y,moveX:20,moveY:0};
	f.roll(r,1/30);assert.equal(w.pushes,2);assert.equal(w.remaining,1080);
	ally.dashPath=null;for(let i=0;i<54;i++)f.roll(r,1/30);
	arrive(h,w); f.roll(r,1/30);assert.equal(w.pushes,3);
	for(let i=0;i<35;i++)f.roll(r,1/30);assert(w.broken);
	const second=f.stakes.find(o=>!o.taken);second.kind='wheel';arrive(h,second);f.tick(r,.1);
	const fresh=f.wheels.at(-1);
	const boss=r.spawnEnemy('brute',[h],1,[fresh.x+32,fresh.y]);boss.boss=true;
	r.rebuildGrid();f.roll(r,.04);assert(fresh.broken);
});

for (const hero of Object.keys(HEROES)) test('скороходы и обычная частота приёма — '+hero, () => {
	const {r,f,h}=encounter(1,hero); const s=f.first;s.kind='boots';arrive(h,s);f.tick(r,.01);
	let casts=0;const actual=r.onDashStart.bind(r);r.onDashStart=hero=>{casts++;actual(hero);};
	for(let i=1;i<=19;i++){
		r.time=.36*i; requestDash(r,1,{run:r.runLog.id,request:i,expiresAt:Date.now()+1000,x:1,y:0});
		assert.equal(h.moveEpoch,i);assert.equal(h.dashCooldown,.35);
		stepMobility(r,.15);
	}
	// Attempts come every .36 s: the technique fires on the first one after each full ordinary cooldown.
	const step=Math.ceil(DASH.cooldown/.36);
	assert.equal(casts,1+Math.floor(18/step));
	r.time=7.1;f.tick(r,.1);assert.equal(h.findHand,null);
});

test('раскладка не зависит от порядка обхода, событий, каравана и аванпостов', () => {
	const cells=[[9600,0],[9600,1600],[-4800,3200],[0,-8000],[20000,20000]];
	const layout=(n,order,busy)=>{
		const {r,f,h}=encounter(n), all=[...r.heroes.values()];
		for (const [x,y] of order) {
			for (const o of all) { o.x=x; o.y=y; }
			if (busy) {
				// Всё временное ставим прямо на будущие вещи этой клетки.
				const [p,q]=busy.filter(s=>Math.hypot(s[1]-x,s[2]-y)<2400).map(s=>({x:s[1],y:s[2]}));
				r.eventSlots.route={points:[p]}; r.eventSlots.hunt={enemy:q ?? p};
				r.events.cur={...p,r:600,stars:[p]}; r.caravan=p; r.outposts={posts:[p]};
			}
			f.explore(r);
		}
		h.x=0;h.y=0;
		return f.field().sort((a,b)=>a[0]-b[0]);
	};
	for (const n of [1,4,8]) {
		const plain=layout(n,cells);
		assert.deepEqual(layout(n,[...cells].reverse()),plain);
		assert.deepEqual(layout(n,cells,plain),plain);
	}
});

// Второй рывок Скороходов против обычного: враг сбоку, куда достаёт только приём на рывке.
function secondDash(boots, card, scene) {
	const random=Math.random; Math.random=generator(869);
	try {
		const {r,f,h}=encounter(1,'witch'), s=f.first; r.spawn=()=>{}; r.enemies.length=0;
		h.arsenal=gearOf(card); s.kind='boots'; arrive(h,s); if (!boots) s.taken=true;
		const run=n=>{for(let i=0;i<n;i++)r.tick(1/30);}, dash=n=>requestDash(r,1,{run:r.runLog.id,request:n,expiresAt:Date.now()+1000,x:1,y:0});
		run(1); assert.equal(h.findHand?.kind,boots ? 'boots' : undefined);
		dash(1); run(12);
		if (!boots) h.dashReadyAt=r.time;
		return scene({r,h,run,dash:()=>dash(2)});
	} finally { Math.random=random; }
}

test('дополнительный рывок Скороходов не расширяет «Шляпу», обычный расширяет', () => {
	const scene=({r,h,run,dash})=>{
		const foe=r.spawnEnemy('ghoul',[h],1,[h.x+40,h.y+98]);
		foe.x=h.x+40;foe.y=h.y+98;foe.speed=0;foe.hp=foe.maxHp=1e5;
		const from=h.x;dash();run(4);
		return [h.arsenalStats?.witchHat ?? 0,Math.round(h.x-from)];
	};
	const boots=secondDash(true,['witchHat'],scene), plain=secondDash(false,['witchHat'],scene);
	assert.equal(boots[1],plain[1]);assert(boots[1]>100);
	assert.equal(boots[0],0);assert.equal(plain[0],1);
});

test('дополнительный рывок Скороходов не торопит «Метлу», обычный торопит', () => {
	const scene=({r,h,run,dash})=>{
		const q=h.arsenalState.witchBroom={st:1,x:h.x-300,y:h.y-300,from:null,start:r.time,at:r.time,look:r.time+9};
		dash();run(2);
		return q.look-q.at;
	};
	assert(secondDash(true,['witchBroom'],scene)>8);
	assert(secondDash(false,['witchBroom'],scene)<.1);
});

test('ключ, дельта, повтор, возврат, смыкание; показ по времени действия с камеры напарника', () => {
	const {r,f,h,wire}=encounter(2),s=f.first;s.kind='chalk';
	const g=new Game({send(){}});g.me=2;g.begin(r.startMsg());g.spectate=1;
	const dec=new SnapshotDecoder();
	const read=()=>{r.snapshot();const packet=wire.at(-1);const snap=dec.decode(packet);g.onSnapshot(snap);return {snap,packet};};
	r.time=.1;assert(read().packet.K);
	r.time=.13;arrive(h,s);f.tick(r,.03);
	r.time=.2;const {snap,packet}=read();assert(!packet.K);
	g.view.tm=.12;g.applyEffects();assert.equal(g.findField.get(s.id)[4],0);
	g.view.tm=.13;g.applyEffects();assert.equal(g.findField.get(s.id)[4],1);assert.equal(g.findNotices.length,1);
	g.onSnapshot(snap);g.applyEffects();assert.equal(g.findNotices.length,1);
	r.resync(1);const start=wire.findLast(m=>m.t==='start');assert.deepEqual(start.findField,f.field());assert.equal(start.findLive.hands[0][0],1);
	g.begin(start);r.time=.3;assert(read().packet.K);g.view.tm=.3;g.applyEffects();assert.equal(g.findNotices.length,0);
	r.fin={};r.time=.35;f.tick(r,.05);r.fin=null;r.time=.4;read();g.view.tm=.4;g.applyEffects();
	assert.equal(g.findField.size,1);assert.equal(g.findField.get(s.id)[4],1);assert(h.findHand);
});

test('только обычная Кузня; действующая вкладка версии 67 возвращается в бой', () => {
	assert.equal(PROTO,72);
	const msgs=[];const hub=new Hub((id,m)=>msgs.push(m),{smithy:true});
	hub.addPlayer(1,'Герой');hub.handle(1,{t:'create',hero:'ranger'});const r=hub.players.get(1).room;
	r.start();clientProto.set(1,67);
	try{
		hub.welcome(1);assert.equal(msgs.findLast(m=>m.t==='welcome').v,67);assert(msgs.some(m=>m.t==='start'));
		r.toLobby();hub.welcome(1);assert.equal(msgs.findLast(m=>m.t==='welcome').v,PROTO);
	}finally{clientProto.delete(1);}
	const plain=new Room('PLAIN',()=>{});plain.addPlayer(1,'Герой','knight');plain.start();assert.equal(plain.mapFinds,null);
});

async function trackRenderer(t, blocked) {
	const urls=[],draws=[];
	const original=Object.getOwnPropertyDescriptor(globalThis,'Image');
	globalThis.Image=class {
		set src(url) {
			urls.push(url);
			if (blocked && url.startsWith('/')) { this.onerror(); return; }
			const bytes=url.startsWith('/') ? readFileSync(new URL('../public'+url,import.meta.url)) : Buffer.from(url.split(',')[1],'base64');
			this.naturalWidth=decodePng(bytes).width;
			this.complete=true;
		}
	};
	t.after(()=>{if (original) Object.defineProperty(globalThis,'Image',original); else delete globalThis.Image;});
	const hook=registerHooks({resolve(id,ctx,next){
		return next(id.startsWith('/shared/') ? new URL('../public'+id,import.meta.url).href : id,ctx);
	}});
	let client;
	try { client=await import('../public/js/map-finds.js?blocked='+blocked); }
	finally { hook.deregister(); }
	const ctx=new Proxy({}, {get:(_,id)=>id==='drawImage' ? (...a)=>draws.push(a) : ()=>{}});
	return {...client,ctx,urls,draws,renderer:{visible:()=>true,camX:0,camY:0}};
}

test('заблокированные листы загружают уменьшенные рисунки вещи, ткани, мела и следа сапог', async t => {
	const {ctx,urls,draws,renderer,findGround,findFlags}=await trackRenderer(t,true);
	const snap={tm:.5,findLive:{lines:[[0,0,20,0,.2,10.4,1]],wheels:[],hands:[]}};
	const g={me:1,view:{a:snap,b:snap,t:1,tm:.5},findField:new Map([[1,[1,5,8,'pot',0]]])};
	findGround(ctx,renderer,g);findFlags(ctx,renderer,g);
	assert.deepEqual(urls.filter(u=>u.startsWith('/')),['/sprites/map_find_tracks.png','/sprites/map_finds_v2.png']);
	assert.equal(urls.filter(u=>u.startsWith('data:image/png;base64,')).length,2);
	assert.deepEqual(draws[0].slice(1),[.2*64/4,0,5,5,0,-7.5,20,15]);
	assert.deepEqual(draws.slice(1).map(a=>a.slice(1,3)),[[20,60],[0,20],[60,0],[40,40]]);

	g.findEffects = [['findDash',.48,1,1,0,0,30,0,.04]];
	draws.length=0;
	findGround(ctx,renderer,g);
	const wake=draws.at(-1);
	assert.deepEqual(wake.slice(1,5),[0,14,60,14]);
	assert(wake[7]>14 && wake[7]<=15,'шлейф занимает только пройденную половину рывка');
});

test('камера напарника видит внутренний край по времени замыкания и до истечения штрихов', async t => {
	const {ctx,draws,renderer,findGround}=await trackRenderer(t,false);
	const {r,f,h,wire}=encounter(2),stake=f.first;
	stake.kind='chalk';arrive(h,stake);
	const client=new Game({send(){}}),dec=new SnapshotDecoder();
	client.me=2;client.begin(r.startMsg());client.spectate=1;
	let snap;
	const send=()=>{
		r.snapshot();
		const packet=wire.at(-1);
		snap=dec.decode(packet);
		client.onSnapshot(snap);
		return packet;
	};
	r.time=1;assert(send().K);f.tick(r,.01);
	for (const [dx,dy] of [[64,0],[64,64],[0,64],[0,0]]) {
		r.time+=.25;h.x=stake.x+dx;h.y=stake.y+dy;f.tick(r,.25);
		const packet=send();assert(!packet.K);
	}
	const render=tm=>{
		[client.view.a,client.view.b]=client.snaps.slice(-2);
		client.view.tm=tm;client.applyEffects();draws.length=0;
		findGround(ctx,renderer,client);
		return draws.filter(a=>a[0].naturalWidth===512 && a[2]===20);
	};
	assert.equal(render(1.999).length,0);
	const signed=render(2);
	assert.equal(signed.length,4);
	assert.deepEqual(signed.map(a=>a[1]),[0,128,256,384]);
	client.onSnapshot(snap);assert.equal(render(2).length,4);
	assert.equal(client.findEffects.filter(e=>e[0]==='findLoop').length,1);
	r.time=3;h.x+=20;f.tick(r,.1);send();assert.equal(render(3).length,4);
	r.time=11.3;f.tick(r,.1);send();
	assert.deepEqual(render(11.3).map(a=>a[1]),[128,256,384]);
	r.time=12.1;f.tick(r,.1);send();assert.equal(render(12.1).length,0);
});

test('край мира: путь рывка ограничен сервером; в одном пакете остаются только реальные участники подбора', () => {
	const {r,f,h,wire}=encounter(2);
	h.x=99975;h.y=0;f.explore(r);
	const list=f.cells.get('62,0'),s=list[0]??f.add(99992,0);
	Object.assign(s,{x:99992,y:0,kind:'wheel'});if(!list.includes(s))list.push(s);
	const g=new Game({send(){}});g.me=2;g.begin(r.startMsg());g.spectate=1;
	const dec=new SnapshotDecoder();
	r.time=1;r.snapshot();g.onSnapshot(dec.decode(wire.at(-1)));
	requestDash(r,1,{run:r.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0});
	stepMobility(r,.15);assert.equal(h.x,100000);
	r.time=1.05;f.tick(r,.05);assert.equal(f.wheels[0].remaining,1100);
	const kill=r.spawnEnemy('skel',[h],1,[99992,0]);
	const off=r.spawnEnemy('skel',[h],1,[99992,25]);
	const live=r.spawnEnemy('skel',[h],1,[99992,-8]);
	kill.dead=true;off.x=90000;
	r.rebuildGrid();f.roll(r,.1);
	assert.equal(f.wheels[0].log.hits,1);assert(f.wheels[0].hits.has(live.id));
	r.time=1.1;r.snapshot();const packet=wire.at(-1);assert(!packet.K);
	g.onSnapshot(dec.decode(packet));g.view.tm=1.05;g.applyEffects();assert.equal(g.findNotices[0].pid,1);
	assert.equal(f.wheels[0].x,100000);assert.equal(f.wheels[0].remaining,0);
});

test('память о прохождении есть в итоговом журнале, вешек нет в дельте без событий', () => {
	const {r,h,f,wire}=encounter();
	f.first.kind='boots';arrive(h,f.first);r.time=.1;f.tick(r,.1);r.snapshot();
	r.time=5.1;f.tick(r,.1);r.snapshot();const delta=wire.at(-1);
	assert(!delta.K && !delta.findField && delta.findLive.hands.length===1);
	const log=r.runLog.build(r,false).finds;
	assert.deepEqual(log.path.map(p=>p[0]),[.1,5.1]);
	assert.equal(log.taken[0].kind,'boots');assert.equal(log.taken[0].pid,1);
	assert(log.visits.some(v=>v[3]==='taken'));
});

test('разошедшиеся герои открывают одинаковые места и виды при обратном порядке обхода', () => {
	const {r,f,h}=encounter(),other=new MapFinds(r,f.seed);
	for (const x of [8000,-8000]) { h.x=x;f.explore(r); }
	for (const x of [-8000,8000]) { h.x=x;other.explore(r); }
	assert.deepEqual(f.field().sort((a,b)=>a[0]-b[0]),other.field().sort((a,b)=>a[0]-b[0]));
	assert.equal(new Set(f.field().map(s=>s[0])).size,f.stakes.length);
});

test('подобранные посреди рывка скороходы сохраняют время его начала и обычный срок приёма', () => {
	const {r,f,h}=encounter();const s=f.first;s.kind='boots';
	h.x=s.x-40;h.y=s.y;r.time=2;
	requestDash(r,1,{run:r.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0});
	const ordinary=h.dashCooldown;
	stepMobility(r,.033);r.time+=.033;f.tick(r,.033);
	assert.equal(h.findHand.kind,'boots');
	assert.equal(h.findProcAt,2+ordinary);
	assert(Math.abs(h.dashReadyAt-h.dashCooldown-2)<1e-8);
});

test('руки заняты только при входе в радиус касания; короткая подпись отсчитана от события', () => {
	const {r,f,h,wire}=encounter(2), first=f.first, second=f.stakes.find(s=>s!==first);
	const g=new Game({send(){}});g.me=2;g.begin(r.startMsg());g.spectate=1;
	const dec=new SnapshotDecoder();
	const send=()=>{r.snapshot();g.onSnapshot(dec.decode(wire.at(-1)));};
	first.kind='chalk';arrive(h,first);r.time=1;f.tick(r,.03);send();
	arrive(h,second);h.x+=31;r.time=1.1;f.tick(r,.03);send();
	g.view.tm=1.1;g.applyEffects();assert.equal(g.findNotices.length,1);
	h.x--;r.time=1.12;f.tick(r,.02);r.time=1.15;f.tick(r,.03);send();
	g.view.tm=1.119;g.applyEffects();assert(!g.findNotices.some(n=>n.busy));
	g.view.tm=1.12;g.applyEffects();assert.deepEqual(g.findNotices.filter(n=>n.busy),[{kind:second.kind,pid:1,at:1.12,busy:true}]);
	g.view.tm=2.63;g.applyEffects();assert.equal(g.findNotices.length,0);
});

test('дата подброса, край крупной цели, смерть, превращение и выход из снимка на камере напарника', () => {
	const {r,f,h,wire}=encounter(2),s=f.first;
	s.kind='wheel';arrive(h,s);h.mvx=1;h.mvy=0;
	const g=new Game({send(){}});g.me=2;g.begin(r.startMsg());g.spectate=1;
	const dec=new SnapshotDecoder(), send=()=>{r.snapshot();const snap=dec.decode(wire.at(-1));g.onSnapshot(snap);return snap;};
	const foes=Array.from({length:4},(_,i)=>r.spawnEnemy('brute',[h],1,[h.x+40+i,h.y+20]));
	const boss=r.spawnEnemy('brute',[h],1,[h.x+82,h.y]);boss.boss=true;boss.immuneT=10;
	const outside=r.spawnEnemy('brute',[h],1,[h.x+40,h.y+100]),ally=r.heroes.get(2);
	r.time=1;send();f.tick(r,1/30);r.rebuildGrid();r.time=1.1;f.roll(r,.1);
	const lifts=r.fx.filter(e=>e[0]==='findLift');assert.equal(lifts.length,4);
	assert(lifts.every(e=>e[1]>=1 && e[1]<1.1));assert(!lifts.some(e=>e[2]===boss.id));
	assert(f.wheels[0].broken);
	assert(r.hurtEnemy(outside,1,ally)>0);
	r.hurtEnemy(foes[1],foes[1].maxHp*2,ally);assert(foes[1].dead);
	foes[2].type++;foes[3].x+=20000;
	const packet=send();
	const view=g.view;[view.a,view.b]=g.snaps.slice(-2);view.t=1;
	const renderer={visible:()=>true,lightningLift:new Map()};
	const ctx=new Proxy({}, {get:()=>()=>{}});
	view.tm=lifts[0][1]-.001;g.applyEffects();findGround(ctx,renderer,g);
	assert.equal(renderer.lightningLift.size,0);
	const impact=lifts[0], id=foes[0].id;
	const body=findContactPose(view.b.findBodyHits.get(id),5,impact[1],1,1.1,view.a.e[view.a.eIdx.get(id)+2],s.y+20,foes[0].x,foes[0].y,{});
	const wheel=findContactPose(view.b.findRollHits.get(s.id),7,impact[1],1,1.1,s.x,s.y,f.wheels[0].x,f.wheels[0].y,{});
	assert.deepEqual(body,{x:s.x+40,y:s.y+20});
	const entry=40-Math.sqrt((14+foes[0].r)**2-20**2);
	assert.deepEqual(wheel,{x:Math.round(s.x+entry),y:s.y});
	view.tm=1.09;g.applyEffects();findGround(ctx,renderer,g);
	assert.deepEqual([...renderer.lightningLift.keys()],[foes[0].id]);
	assert(renderer.lightningLift.get(foes[0].id)>0);
	g.onSnapshot(packet);g.applyEffects();assert.equal(g.findEffects.filter(e=>e[0]==='findLift').length,4);
	view.tm=1.7;g.applyEffects();assert.equal(g.findEffects.length,0);
});

test('скороходы рисуют только принятый рывок владельца и заканчивают путь на границе мира', () => {
	const {r,f,h,wire}=encounter(2),s=f.first,other=r.heroes.get(2);
	s.kind='boots';arrive(h,s);r.time=1;f.tick(r,.01);
	h.x=99970;h.y=0;other.x=99800;other.y=0;
	const g=new Game({send(){}});g.me=2;g.begin(r.startMsg());g.spectate=1;
	const dec=new SnapshotDecoder();r.snapshot();g.onSnapshot(dec.decode(wire.at(-1)));
	for(const o of [h,other])requestDash(r,o.pid,{run:r.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0});
	r.time=1.033;stepMobility(r,.033);f.tick(r,.033);r.time=1.1;
	r.snapshot();const packet=dec.decode(wire.at(-1));g.onSnapshot(packet);g.view.tm=1.1;g.applyEffects();
	const wakes=g.findEffects.filter(e=>e[0]==='findDash');
	assert.equal(wakes.length,1);assert.equal(wakes[0][1],1);assert.equal(wakes[0][2],1);
	assert.deepEqual(wakes[0].slice(4,8),[99970,0,100000,0]);
});

test('мел вспыхивает при замыкании пути; возврат по прямой оставляет обычный штрих', () => {
	const {r,f,h}=encounter(),s=f.first;s.kind='chalk';arrive(h,s);f.tick(r,.01);
	for(const [x,y] of [[90,0],[0,0],[90,0],[90,90],[0,90],[0,0],[1,1]]){
		h.x=s.x+x;h.y=s.y+y;r.time+=.25;f.tick(r,.25);
		const loops=r.fx.filter(e=>e[0]==='findLoop');
		assert.equal(loops.length,r.time<1.5?0:1);
	}
});

test('радар ПК 1280×720 отличает находку от напарника даже при одинаковом зелёном цвете', t => {
	const previous=globalThis.window;
	globalThis.window={devicePixelRatio:1};
	t.after(()=>{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;});
	const marks=[],green='#7efa69';
	let arc;
	const ctx=new Proxy({
		arc(x,y,r){arc=[x,y,r];},
		fill(){marks.push(['точка',this.fillStyle,...arc]);},
		fillRect(...args){marks.push(['центр',this.fillStyle,...args]);},
	},{get:(obj,key)=>obj[key]??(()=>{})});
	const mm={clientWidth:104,style:{},getContext:()=>ctx};
	const renderer=Object.assign(Object.create(Renderer.prototype),{overlay:{mm},camX:0,camY:0,w:1280,h:720,zoom:1,tmp:{}});
	const game={me:1,view:{b:{it:[],e:[],p:[[2]]}},findField:new Map([[1,[1,800,0,'pot',0]]]),
		playerPos:(pid,p)=>Object.assign(p,{x:-800,y:0}),meta:()=>({color:green}),finale:()=>null,event:()=>null,liveMarks:()=>[]};
	renderer.updateMinimap(game,1,true);
	assert.deepEqual([mm.width,mm.height],[104,104]);
	assert.deepEqual(marks.filter(m=>m[1]===green),[['точка',green,75.5,52,3],['точка',green,28.5,52,3.5]]);
	assert.deepEqual(marks.filter(m=>m[0]==='центр'),[['центр','#fff',28,51,2,2]]);
});
