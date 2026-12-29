import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { ST } from '../public/shared/content.js';
import { Room } from './game.js';
import { heroVerbTick } from './hero-verbs.js';
import { castArsenal, tickArsenal } from './arsenal-combat.js';
import { gearOf } from '../public/shared/arsenal.js';
import { hold, release } from './evo-puppet.js';
import { brewVolley } from './alchemist-paths.js';

const hooks = registerHooks({ resolve(id, context, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
} });
const { Game, E_STRIDE } = await import('../public/js/game.js');
const { Net } = await import('../public/js/net.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { brewGround, brewSplashes, brewTouches } = await import('../public/js/alchemist-paths.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

function paint(draw, snap, time, blocked = false) {
	const images = [];
	let origin;
	const ctx = {
		save() {}, restore() {}, rotate() {}, translate(x,y) { origin = [x,y]; },
		drawImage(img, sx) { images.push([img,sx/56,...origin]); },
	};
	const art = { get(id) { return blocked && id.startsWith('path_alchemist') ? null : {img:id,cw:56,ch:56}; } };
	draw(ctx, art, snap, time);
	return images;
}

// Перехватываем только вывод спрайтов. Выбор строк и переход к ленте падения — игровые.
function enemyFrame(game, previous, snap, time) {
	const standing = new Set(), images = [];
	const t = (time - previous.tm) / (snap.tm - previous.tm);
	Object.assign(game.view, { a:previous, b:snap, tm:time, t, et:t });
	game.applyEffects();
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		ecount:new Uint16Array(64), tmp:{}, elites:[], visible:() => true, facing:() => 1,
		drawWindupWarnings() {}, drawStates() {},
		drawType(ctx, type, count) {
			for (const id of this.eid[type].subarray(0,count)) standing.add(id);
		},
		sprites:{get:id => ({img:id, flip:id, cw:32, ch:32, ax:16, ay:24, frames:4})},
	});
	for (const name of ['ex','ey','eh','eid','edx','est'])
		renderer[name] = Array.from({length:64}, () => new Float64Array(16));
	const ctx = {beginPath(){}, moveTo(){}, ellipse(){}, fill(){}, stroke(){}, rect(){},
		drawImage(img) { images.push(img); }};
	renderer.drawEnemies(ctx, game.view, time);
	renderer.drawEnemyFalls(ctx, game, time);
	return {standing, images};
}

function assertLethalFrame(game, previous, snap, time, dead, alive) {
	assert.ok(previous.tm < time && time < snap.tm);
	const before = enemyFrame(game, previous, snap, time - .001);
	assert.ok(before.standing.has(dead.id) && before.standing.has(alive.id));
	assert.ok(!game.enemyFalls.some(body => body.id === dead.id));
	assert.ok(!before.images.includes('ghoul'), 'нет второй стоящей копии в слое падения');
	const numbers = game.numbers.length;
	const hit = enemyFrame(game, previous, snap, time);
	assert.ok(!hit.standing.has(dead.id) && hit.standing.has(alive.id));
	assert.ok(hit.images.includes('fall_ghoul') && !hit.images.includes('ghoul'));
	assert.equal(game.enemyFalls.filter(body => body.id === dead.id).length,1);
	assert.ok(game.numbers.length > numbers);
	assert.ok(paint(brewTouches, snap, time).length);
}

for (const camera of [1,2]) for (const key of [false,true]) {
	test('Алхимик · попадание между снимками · камера ' + camera + (key ? ' · ключ' : ' · дельта'), () => {
		let packet;
		const room = new Room('BREW', (pid, m, wire) => {
			if (pid === camera && m.t === 's') packet = wire;
		}, {smithy:true,forgeItems:true,forgeLevels:true});
		room.addPlayer(1,'Герой','alchemist');
		room.addPlayer(2,'Напарник','witch');
		room.handle(1,{t:'weapon-paths',enabled:true});
		assert.ok(room.start());
		const [h,ally] = room.heroes.values();
		Object.assign(h, {x:99998,y:0});
		Object.assign(ally, {x:99960,y:0});
		h.smithy.paths = {splashes:1};
		const net = Object.assign(Object.create(Net.prototype),{outbox:[],handlers:new Map(),snapDec:new SnapshotDecoder()});
		net.resetSnapshots();
		const game = new Game(net);
		game.me = camera;
		game.begin(room.startMsg());
		net.on('s',m=>game.onSnapshot(m));
		const spawn = (y,hp=10000) => {
			const e = room.spawnEnemy('ghoul',[h],1,[99900,y]);
			e.hp = e.maxHp = hp;
			return e;
		};
		const dead = spawn(0,1), changed = spawn(4), gone = spawn(-5);
		const edge = spawn(112), immune = spawn(3), other = spawn(250);
		edge.r=25;
		immune.boss=true;
		immune.immuneT=20;
		room.time=10;
		room.rebuildGrid();
		const at={x:99900,y:0};
		brewVolley({room,h,p:{x:h.x,y:h.y},area:1,a:Math.PI,src:room.srcOf('flask')},at,h.smithy.paths,100);
		room.time=10.1;
		room.snapshot(); net.receive(packet);
		const previous = game.latest();
		room.onPos(1,{x:h.x+20,y:0,fx:1,fy:0});
		assert.equal(h.x,100000);
		room.time=10 + 4/30;
		room.updateTimers();
		assert.ok(dead.dead);
		room.time=10.267;
		const atEdge = {x:edge.x,y:edge.y};
		room.updateTimers();
		assert.ok(dead.dead && edge.hp<edge.maxHp);
		assert.equal(immune.hp,immune.maxHp);
		changed.goldUntil=20;
		gone.x-=2000;
		room.hurtEnemy(other,7,ally,room.srcOf('bolt'));
		if(key)room.needKey.add(camera);
		room.time=10.30;
		room.snapshot();
		assert.equal(JSON.parse(packet).K===1,key);
		net.receive(packet);
		const snap=game.latest(), touches=snap.brewTouches;
		assert.deepEqual(new Set(touches.flatMap(ev=>ev[4])),new Set([dead.id,changed.id,gone.id,edge.id]));
		for(const e of [dead,gone]){
			assert.ok(!snap.eIdx.has(e.id));
			assert.ok(snap.beforeBreakEnemies.some((id,i)=>i%E_STRIDE===0 && id===e.id));
		}
		const state=snap.eIdx.get(changed.id)+5;
		assert.equal(snap.beforeBreakEnemies[state],previous.e[previous.eIdx.get(changed.id)+5]);
		assert.notEqual(snap.e[state],snap.beforeBreakEnemies[state]);
		const flights = tm => paint((ctx,sprites) => Renderer.prototype.drawLobs.call({sprites},ctx,
			{view:{tm},lobs:game.lobs},0,true),snap,tm).map(([,frame])=>frame);
		assert.deepEqual(flights(10.132),[3]);
		assert.deepEqual(flights(10.133),[2,4,4]);
		assert.deepEqual(flights(10.266),[4,4]);
		assert.deepEqual(flights(10.267),[]);
		assert.equal(paint(brewGround,snap,10.132).length,0);
		assert.equal(paint(brewGround,snap,10.133).length,1);
		assert.equal(paint(brewGround,snap,10.266).length,1);
		assert.equal(paint(brewGround,snap,10.267).length,3);
		assert.equal(paint(brewGround,snap,10.267,true)[0][0],'evo_tide');
		assert.equal(paint(brewTouches,snap,10.132).length,0);
		assertLethalFrame(game,previous,snap,10.133,dead,changed);
		game.view.tm=10.267; game.applyEffects();
		const marks=paint(brewTouches,snap,game.view.tm);
		assert.ok(marks.some(([, ,x,y])=>Math.hypot(x-atEdge.x,y-atEdge.y)<=edge.r));
		net.receive(packet); game.applyEffects();
		assert.deepEqual(paint(brewTouches,game.latest(),game.view.tm),marks);
		game.view.tm=snap.tm; game.applyEffects();
		assert.equal(game.enemyFalls.filter(body=>body.id===dead.id).length,1);
	});
}

test('Кипение III · Личина бросает из прежнего места, лужа и дочерние склянки наследуют Лампаду', async () => {
	const {tickBossFields} = await import('./boss-items.js');
	const room = new Room('FACE',()=>{}, {smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1,'Герой','alchemist');
	assert.ok(room.start());
	const h = room.heroes.get(1);
	Object.assign(h, {x:0,y:0});
	h.smithy.paths={boiling:3};
	Object.assign(h.bossItems,{ids:['face','lamp','lantern'],flames:2,souls:0});
	const target=room.spawnEnemy('brute',[h],1,[125,0]);
	target.hp=target.maxHp=1e6;
	room.rebuildGrid();
	room.updateWeapon(h,'flask',Object.assign(h.weapons.get('flask'),{t:0}),1/30);
	const copy=h.bossItems.echoes[0];
	assert.deepEqual(copy.brew,{splashes:0,boiling:3});
	h.smithy.paths={splashes:3};
	h.bossItems.flames=0;
	h.x=-100;
	const seen=[],hurt=room.hurtEnemy.bind(room);
	room.hurtEnemy=(e,dmg,owner,src,...args)=>{
		const result=hurt(e,dmg,owner,src,...args);
		if(result>0 && src.weapon==='face') seen.push({owner,src});
		return result;
	};
	const dt=1/30;
	let child;
	for(let i=1;i<=180;i++){
		room.time=i*dt;
		room.tickNo++;
		if(i===45) {
			tickBossFields(room,dt);
			const lob=room.fx.filter(f=>f[0]==='lob').at(-1);
			assert.deepEqual(lob.slice(2,6),[0,0,125,0]);
		}
		room.updateTimers();
		room.updatePuddles(dt);
		if(i===60){
			const z=room.puddles.find(z=>z.src.weapon==='face');
			assert.equal(z.brew[6],3);
			assert.equal(z.r,51*1.24);
			assert.ok(z.src.lampBoost && z.src.bossItem && z.src.raw);
			const end={x:125+Math.cos(.16)*108*1.24,y:Math.sin(.16)*108*1.24};
			child=room.spawnEnemy('brute',[h],1,[end.x,end.y]);
			child.hp=child.maxHp=1e6;
			room.rebuildGrid();
		}
	}
	assert.ok(seen.some(hit=>hit.src.arsenalEffect==='boiling'));
	assert.ok(child.hp<child.maxHp);
	assert.equal(room.fx.filter(e=>e[0]==='lob' && e[6]===.27).length,6);
	for(const {owner,src} of seen){
		assert.equal(owner,h);
		assert.ok(src.raw && src.bossItem && src.lampBoost);
	}
	assert.equal(h.bossItems.souls,0);
});

for (const [camera,keyPacket,allDead] of [[1,false,true],[1,false,false],[1,true,false],[2,false,false],[2,true,false]]) {
	test('Кипение III · падение при взрыве и дочерней склянке · камера ' + camera + (keyPacket ? ' · ключ' : ' · дельта') + (allDead ? ' · все цели погибли' : ''), () => {
		let packet;
		const room = new Room('BOIL', (pid,m,wire) => {
			if (pid === camera && m.t === 's') packet=wire;
		}, {smithy:true,forgeItems:true,forgeLevels:true});
		room.addPlayer(1,'Герой','alchemist');
		room.addPlayer(2,'Напарник','witch');
		room.handle(1,{t:'weapon-paths',enabled:true});
		assert.ok(room.start());
		const h=room.heroes.get(1);
		Object.assign(h,{x:0,y:0});
		const net=Object.assign(Object.create(Net.prototype),{outbox:[],handlers:new Map(),snapDec:new SnapshotDecoder()});
		net.resetSnapshots();
		const game=new Game(net); game.me=camera; game.begin(room.startMsg());
		net.on('s',m=>game.onSnapshot(m));
		const dt=1/30, src=room.srcOf('flask');
		brewVolley({room,h,p:{x:0,y:0},a:0,area:1,src},{x:120,y:0},{boiling:3},100);
		const advance = tick => {
			room.time=tick*dt;
			room.tickNo=tick;
			heroVerbTick(room,h,dt);
			room.updateTimers();
			room.updatePuddles(dt);
		};
		for(let i=1;i<=95;i++)advance(i);
		const z=room.puddles[0];
		assert.ok(z.lab && z.brew);
		const live=room.spawnEnemy('ghoul',[h],1,[120,83]);
		live.hp=live.maxHp=allDead ? 1 : 10000;
		const targets=[-86,86].map(dy=>{
			const e=room.spawnEnemy('ghoul',[h],1,[120,dy]);
			e.hp=1; return e;
		});
		room.rebuildGrid();
		room.needKey.add(camera);
		room.snapshot(); net.receive(packet);
		const key=game.latest(), warm=paint(brewGround,key,key.tm);
		assert.equal(warm.length,1);
		assert.equal(warm[0][1],1);
		for(let i=96;i<=100;i++)advance(i);
		assert.ok(targets.every(e=>e.dead) && live.hp<live.maxHp);
		if(keyPacket) room.needKey.add(camera);
		room.snapshot(); net.receive(packet);
		assert.equal(JSON.parse(packet).K===1,keyPacket);
		const snap=game.latest(), [burst]=snap.brewBursts, at=burst[7];
		assert.equal(at,z.brew[5]);
		assert.equal(burst[3],95);
		assert.equal(snap.brewBursts.length,1);
		assert.equal([...game.lobs.values()].filter(l=>l.brew && l.fuse===.27 && l.st===at).length,3);
		game.view.tm=at-.0001; game.applyEffects();
		assert.equal(paint(brewGround,snap,game.view.tm)[0][1],1);
		const n=game.numbers.length;
		if (allDead) {
			assert.ok(live.dead && !snap.e.length);
			game.view.tm=at; game.applyEffects();
		} else assertLethalFrame(game,key,snap,at,targets[0],live);
		assert.equal(game.numbers.length,n+3);
		assert.deepEqual(paint(brewGround,snap,at),[['path_alchemist',0,120,0]]);
		assert.deepEqual(paint(brewSplashes,snap,at),[['path_alchemist_burst',0,120,0]]);
		assert.equal(paint(brewSplashes,snap,at,true)[0][0],'evo_tide');
		assert.equal(paint(brewTouches,snap,at).length,3);
		assert.equal(paint(brewGround,snap,at,true)[0][0],'evo_tide');
		net.receive(packet);
		assert.equal(game.latest().brewBursts.length,1);
		const child=[...game.lobs.values()].find(l=>l.brew && l.fuse===.27);
		const childDead=room.spawnEnemy('ghoul',[h],1,[child.x1,child.y1]);
		const childLive=room.spawnEnemy('ghoul',[h],1,[child.x1+4,child.y1]);
		childDead.hp=1; childLive.hp=childLive.maxHp=10000;
		room.rebuildGrid();
		for(let i=101;i<=104;i++)advance(i);
		room.snapshot(); net.receive(packet);
		const beforeChild=game.latest();
		for(let i=105;i<=110;i++)advance(i);
		assert.ok(childDead.dead && childLive.hp<childLive.maxHp);
		if(keyPacket) room.needKey.add(camera);
		room.snapshot(); net.receive(packet);
		assert.equal(JSON.parse(packet).K===1,keyPacket);
		const landed=game.latest();
		const drop=landed.brewTouches.find(ev=>ev[4].includes(childDead.id));
		assert.equal(child.landAt,drop[3]/1000);
		assertLethalFrame(game,beforeChild,landed,drop[3]/1000,childDead,childLive);
		net.receive(packet);
		game.view.tm=landed.tm; game.applyEffects();
		assert.equal(game.enemyFalls.filter(body=>body.id===childDead.id).length,1);
		for(let i=111;i<=117;i++)advance(i);
		assert.equal(room.puddles.length,3);
		assert.ok(room.puddles.every(z=>z.r===30 && z.brew[6]===0));
	});
}

test('Серия одновременных бросков ограничена отдельно у каждого героя', () => {
	const room = new Room('CAP',()=>{}, {smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1,'Первый','alchemist');
	room.addPlayer(2,'Второй','witch');
	assert.ok(room.start());
	for (const time of [0,.3,.6]) {
		room.time=time;
		for (const h of room.heroes.values()) {
			const c={room,h,p:{x:h.x,y:h.y},a:0,area:1,src:room.srcOf('flask')};
			for (let i=0;i<5;i++) brewVolley(c,{x:30*i,y:0},{splashes:3,boiling:2},10);
			assert.equal(h.brewFlights,12);
		}
		room.time+=.27;
		room.updateTimers();
		for (const h of room.heroes.values()) {
			assert.equal(h.brewFlights,0);
			assert.equal(room.puddles.filter(z=>z.owner===h).length,time ? 15 : 12);
		}
	}
	assert.ok(room.fx.some(ev=>ev[0]==='brewEnd'));
	assert.ok(!room.fx.some(ev=>ev[0]==='buildring'));
});

test('Отскок только у свободной цели, урон у удерживаемых тот же', () => {
	const room = new Room('HELD',()=>{}, {smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1,'Герой','alchemist');
	room.addPlayer(2,'Напарник','knight');
	assert.ok(room.start());
	const [h,ally] = room.heroes.values();
	Object.assign(h, {x:0,y:0});
	Object.assign(ally, {x:-250,y:0});
	const states = [{}, {hornCarrier:ally.pid}, {chain:ally.pid}, {nail:{end:2}}, {anchorUntil:2}, {hold:{h:ally}}];
	const targets = states.map(state => Object.assign(room.spawnEnemy('ghoul',[h],1,[108,0]),
		state, {hp:10000,maxHp:10000}));
	room.rebuildGrid();
	brewVolley({room,h,p:h,area:1,a:0,src:room.srcOf('flask')},{x:100,y:0},{boiling:1},10);
	room.time=8/30;
	room.updateTimers();
	const [free,...held] = targets;
	assert.ok(free.x>108 && free.hp<10000);
	for (const e of held) {
		assert.deepEqual([e.x,e.y,e.hp],[108,0,free.hp]);
		assert.ok(!e.knockT);
	}
	const contact = room.fx.find(e=>e[0]==='pathContact');
	assert.deepEqual(new Set(contact[4]),new Set(targets.map(e=>e.id)));
});

for (const immuneT of [0,.19,.4]) {
	test('Брызги III · штатный бросок по Рогачу, защита до ' + immuneT, () => {
		const events=[];
		const room=new Room('RETRY',(pid,m)=>{
			if (pid===1 && m.t==='s') events.push(...m.fx);
		},{smithy:true,forgeItems:true,forgeLevels:true});
		room.addPlayer(1,'Герой','alchemist');
		room.addPlayer(2,'Напарник','witch');
		room.handle(1,{t:'weapon-paths',enabled:true});
		assert.ok(room.start());
		const [h,ally]=room.heroes.values();
		h.x=h.y=ally.y=0; ally.x=-1200;
		h.smithy.paths={splashes:3};
		h.mods.critChance=0;
		room.spawn=()=>{};
		const readyAt=h.weapons.get('flask').t;
		const boss=room.spawnEnemy('ram',[h,ally],1,[140,0]);
		Object.assign(boss,{hp:1e5,maxHp:1e5,speed:0,spd:0,immuneT:immuneT ? readyAt+immuneT : 0});
		room.rebuildGrid();
		// Room.step сам доводит начальную перезарядку до штатного castArsenal.
		for (let tick=0;tick<Math.round(readyAt*30);tick++) room.step(1/30);
		const [bottle,...drops]=events.filter(ev=>ev[0]==='lob');
		assert.equal(bottle[7],readyAt);
		assert.equal(drops.length,4);
		const health=[];
		for (let tick=1;tick<=9;tick++) {
			room.step(1/30);
			health.push(boss.hp);
		}
		const pools=events.filter(ev=>ev[0]==='brewPool');
		assert.deepEqual(pools.map(ev=>Math.round((ev[5]-readyAt)*1000)),[133,267,267,267,267]);
		assert.equal(bottle[10],pools[0][5]);
		for (const [index,drop] of drops.entries()) {
			assert.deepEqual(drop.slice(2,4),bottle.slice(4,6));
			assert.equal(drop[7],pools[0][5]);
			assert.equal(drop[10],pools[index+1][5]);
		}
		const marks=events.filter(ev=>ev[0]==='pathContact' && ev[4].includes(boss.id));
		assert.deepEqual(marks.map(ev=>ev[3]-Math.round(readyAt*1000)),immuneT===0 ? [133] : immuneT===.19 ? [267] : []);
		const central=immuneT===0 ? 27 : 0, side=immuneT===.19 ? 27*.7 : 0;
		assert.deepEqual(health,Array.from({length:9},(_,i)=>1e5-(i>=3 ? central : 0)-(i>=7 ? side : 0)));
	});
}

test('Лужа · первый тик после защиты, отметка только за урон, падение к центру', () => {
	const room = new Room('WET',()=>{}, {smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1,'Герой','alchemist');
	assert.ok(room.start());
	const h=room.heroes.get(1), spot={x:130,y:0}, src=room.srcOf('flask');
	brewVolley({room,h,p:h,area:1,a:0,src},spot,{boiling:1},100,{first:src});
	room.time=8/30;
	room.updateTimers();
	const z=room.puddles[0];
	const boss=Object.assign(room.spawnEnemy('ram',[h],1,[130,12]),{immuneT:1,hp:1e5});
	const dead=Object.assign(room.spawnEnemy('ghoul',[h],1,[155,0]),{hp:1});
	room.rebuildGrid();
	room.time=.75;
	room.updatePuddles(.5);
	assert.ok(dead.dead && z.firstTick.seen.has(dead.id));
	assert.ok(!z.firstTick.seen.has(boss.id));
	assert.deepEqual(room.fx.find(ev=>ev[0]==='die').slice(4,6),[-127,0]);
	assert.deepEqual(room.fx.filter(e=>e[0]==='pathContact').flatMap(e=>e[4]),[dead.id]);
	room.time=1.25;
	room.updatePuddles(.5);
	assert.ok(z.firstTick.seen.has(boss.id) && boss.hp<1e5);
	assert.deepEqual(room.fx.filter(e=>e[0]==='pathContact').at(-1)[4],[boss.id]);
});

test('Угасание сжимает окрашенную заливку, на краю цели остаётся нарисованная капля', async () => {
	const {readFileSync} = await import('node:fs');
	const {decodePng} = await import('./test-png.js');
	const root=new URL('../public/sprites/',import.meta.url);
	const manifest=JSON.parse(readFileSync(new URL('manifest.json',root)));
	const art={get(id) {
		const [cw,ch]=manifest[id].cell;
		return {img:id,cw,ch};
	}};
	const draws=[];
	const ctx={globalAlpha:1,save(){},restore(){},translate(){},
		drawImage(img,sx,sy,sw,sh,dx,dy,w,h){draws.push({img,sx,sw,sh,w,h});}};
	const snap={brewSites:[[[1,0,0,51,0,1,0]]]};
	let last=Infinity;
	for(const time of [0,.70,.85,.96,.999]){
		brewGround(ctx,art,snap,time);
		const {sx,w,h}=draws.at(-1);
		assert.equal(sx,0);
		assert.ok(w>0 && w<last && w===h);
		last=w;
	}
	const tile=decodePng(readFileSync(new URL('path_alchemist.png',root)));
	const pixel=(x,y)=>[...tile.px.subarray((y*tile.width+x)*4,(y*tile.width+x)*4+4)];
	// Один и тот же заполненный кадр от начала до конца высыхания.
	const [red,green,blue,alpha]=pixel(manifest.path_alchemist.cell[0]/2,manifest.path_alchemist.cell[1]/2);
	assert.ok(blue>red && red>green && alpha>200);
	const contact={brewTouches:[['pathContact',1,'potion',500,[12],[50,0]]]};
	brewTouches(ctx,art,contact,.50);
	const drop=draws.at(-1);
	assert.ok(pixel(drop.sx+drop.sw/2,drop.sh/2)[3]>200);
	const burst={brewBursts:[['buildring',0,0,95,3,0,'boiling',1]]};
	brewSplashes(ctx,art,burst,1);
	assert.equal(draws.at(-1).img,'path_alchemist_burst');
	assert.equal(draws.at(-1).w,190);
	assert.ok(draws.at(-1).sw>=190);
	draws.length=0;
	brewSplashes(ctx,art,burst,1.25);
	assert.equal(draws.length,0);
});

test('Перекрытые лужи смешиваются до единственного наложения на траву', t => {
	const stamps=[],composites=[];
	const layer={globalAlpha:1,resetTransform(){},setTransform(){},clearRect(){},
		save(){},restore(){},translate(){},drawImage(){stamps.push(this.globalCompositeOperation);}};
	const Original=Object.getOwnPropertyDescriptor(globalThis,'OffscreenCanvas');
	Object.defineProperty(globalThis,'OffscreenCanvas',{configurable:true,value:class {
		constructor(width,height){ Object.assign(this,{width,height}); layer.canvas=this; }
		getContext(){return layer;}
	}});
	t.after(()=>Original ? Object.defineProperty(globalThis,'OffscreenCanvas',Original) : delete globalThis.OffscreenCanvas);
	const ctx={globalAlpha:1,canvas:{width:1280,height:720},save(){},restore(){},resetTransform(){},getTransform(){return {};},
		drawImage(img){composites.push([img,this.globalAlpha]);}};
	const sites=[[[1,0,0,51,0,3,0]],[[2,40,0,51,0,3,0]]];
	brewGround(ctx,{get:id=>({img:id,cw:64,ch:64})},{brewSites:sites},1);
	assert.deepEqual(stamps,['lighten','lighten']);
	assert.deepEqual(composites,[[layer.canvas,.5]]);
});

test('Пятно следует только за подтверждённой живой целью и исчезает при превращении', () => {
	const contacts=[['pathContact',1,'potion',500,[10,20,30],[1,2,3,4,5,6]]];
	const snap={brewTouches:contacts,eIdx:new Map([[10,0],[20,6]]),e:[10,0,1,2,1,0,20,0,3,4,1,0]};
	const game={enemyPos(id,pos){return id===30 ? null : Object.assign(pos,{x:77,y:55});}};
	let pos;
	const stamps=[];
	const ctx={save(){},restore(){},translate(x,y){pos=[x,y];},drawImage(){stamps.push(pos);}};
	const art={get:id=>({img:id,cw:64,ch:64})};
	snap.e[11]=ST.gold;
	brewTouches(ctx,art,snap,.65,game);
	assert.equal(stamps.length,1);
	assert.equal(stamps[0][0],77);
	brewTouches(ctx,art,snap,.91,game);
	assert.equal(stamps.length,1);
});

test('Защита на тике одной лужи не съедает урон соседней после снятия защиты', () => {
	const room=new Room('SEAM',()=>{}, {smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1,'Герой','alchemist');
	assert.ok(room.start());
	const h=room.heroes.get(1), spot={x:140,y:0};
	brewVolley({room,h,p:h,area:1,a:0,src:room.srcOf('flask')},spot,{splashes:3},100);
	room.time=.267;
	room.updateTimers();
	const boss=Object.assign(room.spawnEnemy('ram',[h],1,[140,22]),{immuneT:.81,hp:1e5});
	room.rebuildGrid();
	const [first,next]=room.puddles;
	first.t=.01;
	next.t=.05;
	room.time=.80;
	room.updatePuddles(.02);
	assert.equal(boss.hp,1e5);
	room.time=.84;
	room.updatePuddles(.04);
	assert.ok(boss.hp<1e5);
	const marks=room.fx.filter(e=>e[0]==='pathContact').flatMap(e=>e[4]);
	assert.deepEqual(marks,[boss.id]);
});

for (const delay of ['захват','стекло']) {
	test('Две порции одной лужи · ' + delay, () => {
		const room = new Room('DEBT',()=>{}, {smithy:true,forgeItems:true,forgeLevels:true});
		room.addPlayer(1,'Герой','alchemist');
		room.addPlayer(2,'Напарник','witch');
		assert.ok(room.start());
		const [owner,ally] = room.heroes.values();
		owner.x=owner.y=ally.y=0; ally.x=-400;
		owner.smithy.paths={boiling:1};
		if (delay==='стекло') owner.arsenal=gearOf(['alchemistGlass']);
		for (const h of [owner,ally]) {
			h.mods.critChance=0;
			for (const weapon of h.weapons.values()) weapon.t=Infinity;
		}
		tickArsenal(room,0);
		const enemy=room.spawnEnemy('ghoul',[owner,ally],1,[125,0]);
		Object.assign(enemy,{hp:1e5,maxHp:1e5,speed:0,spd:0});
		room.rebuildGrid();
		castArsenal(room,owner,'flask',{t:0},1/30,1,room.srcOf('flask'));
		let before, expected;
		for (let tick=1;tick<=40;tick++) {
			room.step(1/30);
			if (tick===12) {
				before=enemy.hp;
				if (delay==='захват') assert.ok(hold(room,ally,enemy,'fly',2,{move(){}}));
			}
			if (tick===17 && delay==='стекло')
				owner.arsenalState.evo.flask.flight={to:{x:enemy.x,y:enemy.y},at:room.time+1/30,level:1};
			if (tick===39) {
				assert.equal(enemy.hp,before);
				const debt=delay==='захват' ? enemy.hold.owed : enemy.glass.owed.map(([dmg,h,src])=>({dmg,h,src}));
				assert.equal(debt.length,2);
				assert.ok(debt.every(hit=>hit.h===owner));
				assert.ok(debt[0].src.arsenalHit && !debt[1].src.arsenalHit);
				assert.equal(debt[1].src.arsenalEffect,'potion');
				expected=before-debt[0].dmg-debt[1].dmg;
				if (delay==='захват') release(enemy);
				else owner.offline=true;
			}
		}
		assert.equal(enemy.hp,expected);
	});
}
