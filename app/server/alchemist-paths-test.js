import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';
import { heroVerbTick } from './hero-verbs.js';
import { brewVolley } from './alchemist-paths.js';
import { brewGround, brewTouches } from '../public/js/alchemist-paths.js';

const hooks = registerHooks({ resolve(id, context, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
} });
const { Game, E_STRIDE } = await import('../public/js/game.js');
const { Net } = await import('../public/js/net.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
hooks.deregister();

function paint(draw, snap, time, blocked = false) {
	const images = [];
	let origin;
	const ctx = {
		save() {}, restore() {}, translate(x,y) { origin = [x,y]; },
		drawImage(img, sx) { images.push([img,sx/56,...origin]); },
	};
	const art = { get(id) { return blocked && id === 'path_alchemist' ? null : {img:id,cw:56,ch:56}; } };
	draw(ctx, art, snap, time);
	return images;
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
		room.snapshot(); net.receive(packet);
		const previous = game.latest();
		const at={x:99900,y:0};
		brewVolley({room,h,p:{x:h.x,y:h.y},area:1,a:Math.PI,src:room.srcOf('flask')},at,h.smithy.paths,100);
		room.onPos(1,{x:h.x+20,y:0,fx:1,fy:0});
		assert.equal(h.x,100000);
		room.time=10.25;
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
		assert.equal(paint(brewGround,snap,10.249).length,0);
		assert.equal(paint(brewGround,snap,10.25).length,3);
		assert.equal(paint(brewGround,snap,10.25,true)[0][0],'evo_tide');
		game.view.tm=10.249; game.applyEffects();
		assert.equal(paint(brewTouches,snap,game.view.tm).length,0);
		const n=game.numbers.length;
		game.view.tm=10.25; game.applyEffects();
		assert.ok(game.numbers.length>n);
		const marks=paint(brewTouches,snap,game.view.tm);
		assert.ok(marks.some(([, ,x,y])=>Math.hypot(x-atEdge.x,y-atEdge.y)<=edge.r));
		net.receive(packet); game.applyEffects();
		assert.deepEqual(paint(brewTouches,game.latest(),game.view.tm),marks);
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

test('Кипение III · в ключе пузырь до взрыва, в дельте все цели погибли и вылетели три склянки', () => {
	let packet;
	const room = new Room('BOIL', (pid,m,wire) => {
		if (m.t === 's') packet=wire;
	}, {smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1,'Герой','alchemist');
	room.handle(1,{t:'weapon-paths',enabled:true});
	assert.ok(room.start());
	const h=room.heroes.get(1);
	Object.assign(h,{x:0,y:0});
	const net=Object.assign(Object.create(Net.prototype),{outbox:[],handlers:new Map(),snapDec:new SnapshotDecoder()});
	net.resetSnapshots();
	const game=new Game(net); game.me=1; game.begin(room.startMsg());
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
	const targets=[-86,86].map(dy=>{
		const e=room.spawnEnemy('ghoul',[h],1,[120,dy]);
		e.hp=1; return e;
	});
	room.rebuildGrid();
	room.needKey.add(1);
	room.snapshot(); net.receive(packet);
	const key=game.latest(), warm=paint(brewGround,key,key.tm);
	assert.equal(warm.length,1);
	assert.equal(warm[0][1],1);
	for(let i=96;i<=100;i++)advance(i);
	assert.ok(targets.every(e=>e.dead));
	room.snapshot(); net.receive(packet);
	const snap=game.latest(), [burst]=snap.brewBursts, at=burst[7];
	assert.equal(at,z.brew[5]);
	assert.equal(burst[3],95);
	assert.equal(snap.brewBursts.length,1);
	assert.equal([...game.lobs.values()].filter(l=>l.brew && l.fuse===.27 && l.st===at).length,3);
	game.view.tm=at-.0001; game.applyEffects();
	assert.equal(paint(brewGround,snap,game.view.tm)[0][1],1);
	const n=game.numbers.length;
	game.view.tm=at; game.applyEffects();
	assert.equal(game.numbers.length,n+2);
	assert.deepEqual(paint(brewGround,snap,at),[['path_alchemist',2,120,0]]);
	assert.equal(paint(brewTouches,snap,at).length,2);
	assert.equal(paint(brewGround,snap,at,true)[0][0],'evo_tide');
	net.receive(packet);
	assert.equal(game.latest().brewBursts.length,1);
	for(let i=101;i<=117;i++)advance(i);
	assert.equal(room.puddles.length,3);
	assert.ok(room.puddles.every(z=>z.r===30 && z.brew[6]===0));
});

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
