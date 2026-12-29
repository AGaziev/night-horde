import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';
import { tickArsenal } from './arsenal-combat.js';

const hooks = registerHooks({ resolve(id, context, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
} });
const { Game, E_STRIDE } = await import('../public/js/game.js');
const { Net } = await import('../public/js/net.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { draw } = await import('../public/js/evo-knight.js');
hooks.deregister();

function paint(events, tm, blocked) {
	const origins = [], images = [];
	const ctx = {
		save() {}, restore() {}, rotate() {}, scale() {},
		translate(x, y) { origins.push([x, y]); },
		drawImage(img) { images.push([img, origins.at(-1)]); },
	};
	const sprites = { get(id) {
		if (blocked && id.startsWith('path_knight')) return null;
		return {img:id, cw:96, ch:64, ax:0, ay:32};
	} };
	draw({ctx, events, tm, x:99998, y:0, row:[1], renderer:{sprites}, game:{}, own:true, layer:'front'});
	return images;
}

for (const camera of [1, 2]) for (const key of [false, true]) {
	test('Рыцарь · очередь · камера ' + camera + (key ? ' · ключ' : ' · дельта'), () => {
		let packet;
		const room = new Room('WAVE', (pid, m, wire) => {
			if (pid === camera && m.t === 's') packet = wire;
		}, {smithy:true, forgeItems:true, forgeLevels:true});
		room.addPlayer(1, 'Герой', 'knight');
		room.addPlayer(2, 'Напарник', 'witch');
		room.handle(1, {t:'weapon-paths',enabled:true});
		assert.ok(room.start());
		const h = room.heroes.get(1), ally = room.heroes.get(2);
		Object.assign(h, {x:99998,y:0});
		Object.assign(ally, {x:99960,y:0});
		h.smithy.paths = {cleave:2};
		const net = Object.assign(Object.create(Net.prototype), {outbox:[], handlers:new Map(), snapDec:new SnapshotDecoder()});
		net.resetSnapshots();
		const game = new Game(net);
		game.me = camera;
		game.begin(room.startMsg());
		net.on('s', m => game.onSnapshot(m));
		const spawn = (dx, y = 0) => {
			const e = room.spawnEnemy('ghoul', [h], 1, [h.x-dx, y]);
			e.hp = e.maxHp = 1e5;
			return e;
		};
		const front = spawn(65), fallen = spawn(225), changed = spawn(220,7), gone = spawn(230,-7);
		const edge = spawn(230,64), immune = spawn(228,24), other = spawn(90,120);
		edge.r = 45;
		immune.boss = true;
		immune.immuneT = 99;
		room.rebuildGrid();
		room.time = 10;
		room.snapshot(); net.receive(packet);
		const previous = game.latest();
		room.updateWeapon(h, 'whip', Object.assign(h.weapons.get('whip'), {t:0}), 1/30);
		function advance(t) {
			room.time = t;
			room.tickNo++;
			room.rebuildGrid();
			tickArsenal(room,1/30);
		}
		advance(10.04);
		advance(10.10);
		room.snapshot(); net.receive(packet);
		game.view.tm = 10.1; game.applyEffects();
		fallen.hp = 1;
		advance(10.14);
		advance(10.17);
		assert.ok(fallen.dead);
		assert.equal(immune.hp, immune.maxHp);
		assert.ok(edge.hp < edge.maxHp);
		const hits = room.fx.filter(e => e[0] === 'forgefx' && e[2] === 2).flatMap(e => e[5]);
		assert.deepEqual(new Set(hits.map(([id]) => id)), new Set([fallen.id, changed.id, gone.id, edge.id]));
		const boundary = hits.find(([id]) => id === edge.id);
		assert.ok(boundary[2] >= edge.y-edge.r && boundary[2] <= 27, 'контакт на ближнем краю тела');
		changed.goldUntil = 20;
		gone.x -= 2000;
		room.hurtEnemy(other, 7, ally, room.srcOf('bolt'));
		room.onPos(1,{x:h.x+20,y:0,fx:1,fy:0});
		assert.equal(h.x,100000);
		if (key) room.needKey.add(camera);
		room.time = 10.2;
		room.snapshot();
		assert.equal(JSON.parse(packet).K === 1,key);
		net.receive(packet);
		const snap = game.latest();
		for (const e of [fallen,gone]) {
			assert.ok(!snap.eIdx.has(e.id));
			assert.ok(snap.beforeBreakEnemies.some((id,i) => i%E_STRIDE===0 && id===e.id));
		}
		assert.equal(snap.beforeBreakEnemies[snap.eIdx.get(changed.id)+5],previous.e[previous.eIdx.get(changed.id)+5]);
		assert.notEqual(snap.e[snap.eIdx.get(changed.id)+5],snap.beforeBreakEnemies[snap.eIdx.get(changed.id)+5]);
		const contacts = () => (game.forgeFx.get(1) ?? []).filter(fx => fx.data[0] === 2 && fx.data[3]?.some(([id]) => id===fallen.id));
		game.view.tm = 10.1999; game.applyEffects();
		assert.equal(contacts().length,0);
		const numbers = game.numbers.length;
		game.view.tm = snap.tm; game.applyEffects();
		assert.ok(game.numbers.length > numbers);
		assert.equal(contacts().length,1);
		const fx = contacts()[0];
		assert.ok(Math.abs(fx.age - (snap.tm-fx.start)) < 1e-8 && fx.age > 0);
		const images = paint(contacts(), snap.tm, false);
		for (const [,x,y] of fx.data[3]) assert.ok(images.some(([id,at]) => id==='evo_knight_spark' && at[0]===x && at[1]===y));
		net.receive(packet); game.applyEffects();
		assert.equal(contacts().length,1);
		assert.ok(front.hp < front.maxHp);
	});
}

test('Новый и старый взмах · отказ листов и единственная волна', () => {
	const cut = [1,1000,0,200,1,10,0,0], wave = [3,1010,0,0,0,200,27];
	for (const path of [false,true]) for (const blocked of [false,true]) {
		const events = [path ? [...cut,1] : cut, path ? [...wave,300] : wave].map(data => ({data,age:.05}));
		const images = paint(events,10.15,blocked);
		assert.ok(images.some(([id]) => id === (path && !blocked ? 'path_knight_blade' : 'evo_knight_sword')));
		const fronts = images.filter(([id]) => ['path_knight_cut','blade_steel'].includes(id));
		assert.equal(fronts.length,1);
		assert.equal(fronts[0][0],path && !blocked ? 'path_knight_cut' : 'blade_steel');
	}
});
