import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { decodePng } from './test-png.js';
import { crest, wavePose, crestPoints, cutDuration } from '../public/shared/knight-wave.js';

const dir = new URL('../public/sprites/', import.meta.url);
const sheet = JSON.parse(readFileSync(new URL('manifest.json', dir))).path_knight_crest;
const png = decodePng(readFileSync(new URL(sheet.file, dir)));

// Переводим серверную отметку обратно в пиксели кадра PNG в момент удара.
function onPaintedEdge(wave, [id, x, y, , at]) {
	const p = wavePose(wave,(at-wave[1]/100)/cutDuration);
	const dx = x-p.x, dy = y-p.y;
	const det = p.c*p.ty - p.s*p.tx;
	const u = sheet.anchor[0] + (p.ty*dx-p.tx*dy)/det;
	const v = sheet.anchor[1] + (p.c*dy-p.s*dx)/det;
	for (let row=Math.max(0,Math.ceil(v-1)); row<=Math.min(png.height-1,Math.floor(v+1)); row++) {
		let col = sheet.cell[0]-1;
		while (col>=0 && png.px[4*(row*png.width+col)+3] < 100) col--;
		if (Math.abs(col-u) <= 1) return;
	}
	assert.fail('Цель ' + id + ' вне кромки в момент урона ' + JSON.stringify({x,y,at,u,v}));
}
import { enemyFrame } from './test-enemy-frame.js';
import { tickBossFields } from './boss-items.js';
import { Room } from './game.js';
import { tickArsenal } from './arsenal-combat.js';
import { gearOf, generator } from '../public/shared/arsenal.js';

const hooks = registerHooks({ resolve(id, context, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
} });
const { Game, E_STRIDE } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
const { Net } = await import('../public/js/net.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { draw } = await import('../public/js/evo-knight.js');
const { draw: drawAlchemist } = await import('../public/js/evo-alchemist.js');
hooks.deregister();

function connect(room, camera) {
	const net = Object.assign(Object.create(Net.prototype), {outbox:[], handlers:new Map(), snapDec:new SnapshotDecoder()});
	net.resetSnapshots();
	const game = new Game(net);
	game.me = camera;
	game.begin(room.startMsg());
	net.on('s', m => game.onSnapshot(m));
	return { net, game };
}

function paint(events, tm, blocked) {
	const origins = [], images = [];
	const ctx = {
		save() {}, restore() {}, rotate() {}, scale() {}, transform() {},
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
		const { net, game } = connect(room, camera);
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
		advance(10.14);
		advance(10.17);
		advance(10.20);
		room.snapshot(); net.receive(packet);
		const beforeHit = game.latest();
		game.view.tm = 10.2; game.applyEffects();
		fallen.hp = 1;
		advance(10.23);
		advance(10.26);
		advance(10.29);
		assert.ok(fallen.dead);
		assert.equal(immune.hp, immune.maxHp);
		assert.ok(edge.hp < edge.maxHp);
		const hits = room.fx.filter(e => e[0] === 'forgefx' && e[2] === 2).flatMap(e => e[5]);
		assert.deepEqual(new Set(hits.map(([id]) => id)), new Set([fallen.id, changed.id, gone.id, edge.id]));
		const wave = game.forgeFx.get(1).find(fx=>fx.data[0]===3).data;
		for (const hit of hits) onPaintedEdge(wave,hit);
		const boundary = hits.find(([id]) => id === edge.id);
		assert.ok(boundary[2] >= edge.y-edge.r && boundary[2] < edge.y, 'контакт на ближнем краю тела');
		changed.goldUntil = 20;
		gone.x -= 2000;
		room.hurtEnemy(other, 7, ally, room.srcOf('bolt'));
		room.onPos(1,{x:h.x+20,y:0,fx:1,fy:0});
		assert.equal(h.x,100000);
		if (key) room.needKey.add(camera);
		room.time = 10.3;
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
		const hit = hits.find(([id]) => id === fallen.id);
		const at = hit[4];
		const before = enemyFrame(Renderer, game, beforeHit, snap, at - .00001);
		assert.ok(before.standing.has(fallen.id) && before.standing.has(changed.id));
		assert.ok(!before.images.includes('fall_ghoul'));
		const flashes = () => paint(contacts(), game.view.tm, false)
			.filter(([id, pos]) => id === 'path_knight_crest' && pos[0] === hit[1] && pos[1] === hit[2]);
		assert.equal(flashes().length,0);
		const numbers = game.numbers.length;
		const frame = enemyFrame(Renderer, game, beforeHit, snap, at);
		assert.ok(!frame.standing.has(fallen.id) && frame.standing.has(changed.id));
		assert.ok(frame.images.includes('fall_ghoul') && !frame.images.includes('ghoul'));
		assert.deepEqual(game.enemyFalls.map(f => [f.id, f.born]), [[fallen.id, at]]);
		assert.ok(game.numbers.length > numbers);
		assert.equal(flashes().length,1);
		game.view.tm = snap.tm; game.applyEffects();
		assert.equal(contacts().length,1);
		const fx = contacts()[0];
		game.updateEffects(0);
		assert.ok(Math.abs(fx.age - (snap.tm-fx.start)) < 1e-8 && fx.age > 0);
		const images = paint(contacts(), snap.tm, false);
		for (const [,x,y] of fx.data[3]) assert.ok(images.some(([id,pos]) => id==='path_knight_crest' && pos[0]===x && pos[1]===y));
		assert.ok(paint(contacts(),snap.tm,true).some(([id]) => id==='evo_knight_spark'));
		net.receive(packet); game.applyEffects();
		assert.equal(contacts().length,1);
		assert.deepEqual(game.enemyFalls.map(f => f.id), [fallen.id]);
		assert.ok(front.hp < front.maxHp);
	});
}

test('Новый и старый взмах · отказ листов и единственная волна', () => {
	const cut = [1,1000,0,200,1,10,0,0], wave = [3,1010,0,0,0,200,27];
	for (const path of [false,true]) for (const blocked of [false,true]) {
		const events = [path ? [...cut,1] : cut, path ? [...wave,300] : wave].map(data => ({data,age:.05}));
		const images = paint(events,10.15,blocked);
		assert.ok(images.some(([id]) => id === (path && !blocked ? 'path_knight_blade' : 'evo_knight_sword')));
		const fronts = images.filter(([id]) => ['path_knight_crest','blade_steel'].includes(id));
		assert.equal(fronts.length,1);
		assert.equal(fronts[0][0],path && !blocked ? 'path_knight_crest' : 'blade_steel');
	}
});

test('Угасание «Рассечения» убирает след и сохраняет светлую сталь', () => {
	const frames = [0,1,2].map(frame => {
		let area = 0, light = 0;
		for (let y = 0; y < png.height; y++) for (let x = 0; x < sheet.cell[0]; x++) {
			const i = 4 * (y * png.width + frame * sheet.cell[0] + x);
			if (png.px[i+3] < 100) continue;
			area++;
			light += png.px[i+1];
		}
		assert.ok(area > 0);
		return {area, light:light/area};
	});
	for (let i = 1; i < frames.length; i++) {
		assert.ok(frames[i].area < frames[i-1].area);
		assert.ok(frames[i].light >= frames[i-1].light);
	}
});

test('Кромка PNG, запасной лист и ширина единого веера', () => {
	const { px, width, height } = png;
	assert.deepEqual(sheet.anchor,[35,64]);
	assert.deepEqual([width,height], [sheet.cell[0]*5,128]);
	for (let y=0; y<height; y++) {
		const i = crest.findIndex(p => p[1] >= y), [b,v] = crest[i], [a,u] = crest[Math.max(0,i-1)];
		const expected = a + (b-a)*(y-u)/(v-u || 1);
		let x = sheet.cell[0]-1;
		while (x >= 0 && px[4*(y*width+x)+3] < 100) x--;
		assert.ok(Math.abs(x-expected) <= 1, 'строка кромки ' + y);
	}
	const events = [-44,0,44].map(axis => ({data:[3,1010,0,0,axis,149,27,300,0,1], age:0}));
	const front = (event,t) => crestPoints(wavePose(event.data,t));
	assert.equal(paint(events,10.15,false).length,1);
	assert.equal(paint(events,10.4,false).length,3);
	const release = front(events[1],0);
	for (const event of events) assert.deepEqual(front(event,0),release);
	assert.ok(release.every(p => p.y >= -6 && p.y <= 6));
	assert.ok(Math.max(...release.map(p => p.x)) >= 147);
	for (const t of [.25,.5,.75,1]) {
		const bands = events.map(event => front(event,t).map(p=>p.y));
		for (let i=1;i<bands.length;i++) assert.ok(Math.max(...bands[i-1]) > Math.min(...bands[i]));
	}
	const tips = front(events[1],1);
	assert.ok(tips.at(-1).y-tips[0].y >= 2.9*54);
	for (const blocked of [true,false]) {
		const images = paint([events[1]],10.3,blocked);
		assert.deepEqual(images.map(([id])=>id),[blocked ? 'blade_steel' : 'path_knight_crest']);
	}
});

for (const face of [false, true]) for (const camera of [1, 2]) for (const key of [false, true]) {
	test('Длинный клинок · ' + (face ? 'Личина' : 'взмах') + ' · камера ' + camera + (key ? ' · ключ' : ' · дельта'), () => {
		let packet;
		const room = new Room('BLADE', (pid, m, wire) => {
			if (pid === camera && m.t === 's') packet = wire;
		}, {smithy:true, forgeItems:true, forgeLevels:true});
		room.addPlayer(1, 'Герой', 'knight');
		room.addPlayer(2, 'Напарник', 'witch');
		room.handle(1, {t:'weapon-paths', enabled:true});
		assert.ok(room.start());
		const h = room.heroes.get(1);
		h.x = h.y = 0;
		h.smithy.paths = {longBlade:3};
		h.mods.critChance = 0;
		const { net, game } = connect(room, camera);
		const foe = hp => Object.assign(room.spawnEnemy('ghoul', [h], 1, [190,0]), {hp, maxHp:hp});
		// В одной точке стоят тела с разными ID. У копии после 40 смертей
		// заканчивается обычная очередь, ещё три тела падают одновременно.
		const victims = Array.from({length:face ? 43 : 1}, () => foe(1));
		const neighbour = !face && foe(10000);
		room.rebuildGrid();
		room.time = 10;
		if (face) {
			h.bossItems.ids = ['face'];
			for (const e of victims) e.immuneT = 11;
		}
		room.updateWeapon(h, 'whip', Object.assign(h.weapons.get('whip'), {t:0}), 1/30);
		if (face) {
			room.time = 10.21;
			tickArsenal(room, 1/30);
			assert.ok(victims.every(e => !e.dead));
			room.time = 11.5;
			tickBossFields(room, 1/30);
		}
		const start = room.time;
		room.snapshot(); net.receive(packet);
		const previous = game.latest();
		room.time = start + .1;
		tickArsenal(room, 1/30);
		assert.ok(victims.every(e => e.dead));
		const hits = room.fx.filter(e => e[0] === 'hit');
		assert.ok(hits.length && hits.every(e => e[7] === (face ? 'face' : 'whip')));
		const at = hits[0][6];
		assert.equal(at, start + .1);
		assert.equal(room.fx.filter(e => e[0] === 'die').length, Math.min(40, victims.length));
		if (key) room.needKey.add(camera);
		room.time = start + .15;
		room.snapshot(); net.receive(packet);
		const snap = game.latest();
		assert.equal(JSON.parse(packet).K === 1, key);
		if (face) assert.equal(snap.e.length, 0);
		const before = enemyFrame(Renderer, game, previous, snap, at - .001);
		assert.ok(victims.every(e => before.standing.has(e.id)));
		assert.equal(game.enemyFalls.length, 0);
		const numbers = game.numbers.length;
		const frame = enemyFrame(Renderer, game, previous, snap, at);
		assert.ok(victims.every(e => !frame.standing.has(e.id)));
		assert.equal(frame.images.filter(img => img === 'fall_ghoul').length, Math.min(victims.length, game.enemyFallLimit));
		if (neighbour) assert.ok(frame.standing.has(neighbour.id) && neighbour.hp < neighbour.maxHp);
		assert.ok(game.numbers.length > numbers);
		const sparks = () => game.forgeFx.get(1).filter(f => f.data[0] === 2);
		assert.equal(sparks().length, 1);
		assert.equal(sparks()[0].start, at);
		assert.ok(paint(sparks(), at, false).some(([id]) => id === 'evo_knight_spark'));
		net.receive(packet);
		game.view.tm = snap.tm; game.applyEffects();
		assert.equal(sparks().length, 1);
		assert.deepEqual(game.enemyFalls.map(f => f.id).sort((a,b) => a-b), victims.map(e => e.id));
	});
}

test('Очередь уже полна · гребень добивает всю видимую стаю в разные моменты одного пакета', () => {
	let wire;
	const room = new Room('PACK', (pid, m, json) => {
		if (pid === 2 && m.t === 's') wire = json;
	}, {smithy:true, forgeItems:true, forgeLevels:true});
	room.addPlayer(1, 'Герой', 'knight');
	room.addPlayer(2, 'Напарник', 'witch');
	room.handle(1, {t:'weapon-paths', enabled:true});
	assert.ok(room.start());
	const { net, game } = connect(room, 2);
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	h.smithy.paths = {cleave:2};
	h.mods.critChance = 0;
	const spawn = x => Object.assign(room.spawnEnemy('ghoul', [h], 1, [x,0]), {hp:1});
	const victims = [225,235,245].map(spawn);
	const distant = Array.from({length:40}, (_,i) => spawn(3000+i));
	room.rebuildGrid();
	room.time = 10;
	room.updateWeapon(h, 'whip', Object.assign(h.weapons.get('whip'), {t:0}), 1/30);
	const step = time => { room.time = time; room.tickNo++; tickArsenal(room, 1/30); };
	for (const time of [10.04,10.1,10.14,10.17,10.20]) step(time);
	room.snapshot(); net.receive(wire);
	const previous = game.latest();
	for (const e of distant) room.killEnemy(e, h);
	for (const time of [10.23,10.26,10.29,10.32]) step(time);
	assert.ok(victims.every(e => e.dead));
	const hits = room.fx.filter(e => e[0] === 'hit');
	assert.equal(hits.length, victims.length);
	const deaths = room.fx.filter(e => e[0] === 'pathFalls').flatMap(group => group.slice(1));
	assert.equal(deaths.length, victims.length);
	assert.equal(room.fx.filter(e => e[0] === 'die').length, 40);
	room.time = 10.35;
	room.snapshot(); net.receive(wire);
	const snap = game.latest();
	assert.equal(snap.e.length, 0);
	const times = deaths.map(ev => ev[6]).sort((a,b) => a-b);
	assert.equal(new Set(times).size, victims.length);
	for (const at of times) {
		const before = enemyFrame(Renderer, game, previous, snap, at - .00001);
		const numbers = game.numbers.length;
		const frame = enemyFrame(Renderer, game, previous, snap, at);
		const dead = deaths.find(ev => ev[6] === at)[7];
		assert.ok(before.standing.has(dead) && !frame.standing.has(dead));
		assert.deepEqual([...frame.standing].sort(), deaths.filter(ev => ev[6] > at).map(ev => ev[7]).sort());
		assert.ok(game.enemyFalls.some(f => f.id === dead && f.born === at));
		assert.equal(game.numbers.length, numbers + 1);
	}
	net.receive(wire); game.applyEffects();
	assert.equal(game.enemyFalls.length, victims.length);
});

function contactRoom(t, hero, path, partner) {
	t.mock.method(Math, 'random', generator(905));
	const packets = new Map();
	const room = new Room('CONTACT', (pid, msg, wire) => {
		if (msg.t === 's') packets.set(pid, wire);
	}, {smithy:true, forgeItems:true, forgeLevels:true});
	room.addPlayer(1, 'Герой', hero);
	room.addPlayer(2, 'Напарник', partner);
	room.handle(1, {t:'weapon-paths', enabled:true});
	assert.ok(room.start());
	const [owner, ally] = room.heroes.values();
	owner.smithy.paths = path;
	owner.x = owner.y = ally.y = 0;
	ally.x = -150;
	owner.mods.critChance = ally.mods.critChance = 0;
	const cameras = [1,2].map(pid => ({pid, ...connect(room, pid)}));
	function snapshot() {
		room.needKey.add(2);
		room.snapshot();
		for (const {pid, net} of cameras) net.receive(packets.get(pid));
	}
	function foe(x, hp) {
		return Object.assign(room.spawnEnemy('ghoul', [owner, ally], 1, [x,0]), {hp, maxHp:hp, spd:0, speed:0});
	}
	function cast() {
		room.updateWeapon(owner, owner.startWeapon, Object.assign(owner.weapons.get(owner.startWeapon), {t:0}), 1/30);
	}
	return { room, owner, ally, cameras, packets, snapshot, foe, cast };
}

for (const [hero, path] of [['smith','heavyHammer'], ['herald','greatBell'], ['stormcaller','chainStorm']]) {
	for (const [hits, dies] of [[0,0], [32,0], [32,40]]) test('Личина · ' + hero + ' · очередь ' + hits + '/' + dies, t => {
		const {room, owner, ally, cameras, packets, snapshot, foe, cast} = contactRoom(t, hero, {[path]:2}, 'knight');
		owner.bossItems.ids = ['face'];
		const victim = foe(65, 100000), neighbour = foe(66, 100000);
		room.rebuildGrid();
		room.time = 10;
		cast();
		for (let i = 1; i < 45; i++) {
			room.time = 10 + i/30;
			tickArsenal(room, 1/30);
		}
		victim.hp = 1;
		snapshot();
		for (const {game} of cameras) {
			game.view.tm = game.latest().tm;
			game.applyEffects();
		}
		for (let i = 0; i < Math.max(hits, dies); i++) {
			room.hurtEnemy(foe(3000 + 26*i, dies ? 1 : 1000), 40, ally, room.srcOf(ally.startWeapon));
		}
		assert.deepEqual([room.hitFx, room.dieFx], [hits, dies]);
		room.time = 11.5;
		tickBossFields(room, 1/30);
		for (let i = 0; i <= 5 && !victim.dead; i++) {
			room.time = 11.5 + i/30;
			tickArsenal(room, 1/30);
		}
		assert.ok(victim.dead && !neighbour.dead);
		const at = room.time;
		const separate = room.fx.filter(ev => ev[0] === 'die');
		const grouped = room.fx.filter(ev => ev[0] === 'pathFalls').flatMap(group => group.slice(1));
		assert.deepEqual((dies ? grouped : separate).map(ev => ev.slice(6)), [[at, victim.id]]);
		assert.equal(separate.length, dies || 1);
		assert.equal(grouped.length, dies ? 1 : 0);
		const numbers = room.fx.filter(ev => ev[0] === 'hit');
		if (hits) assert.equal(numbers.length, 32);
		assert.equal(numbers.filter(ev => ev[1] === victim.x && ev[6] === at).length, hits ? 0 : 1);
		room.time = 11.7;
		snapshot();
		for (const {game, net, pid} of cameras) {
			const packet = packets.get(pid), [prev, snap] = game.snaps;
			assert.equal(JSON.parse(packet).K === 1, pid === 2);
			assert.ok(enemyFrame(Renderer, game, prev, snap, at - .00001).standing.has(victim.id));
			assert.equal(game.enemyFalls.length, 0);
			const frame = enemyFrame(Renderer, game, prev, snap, at);
			assert.ok(!frame.standing.has(victim.id) && frame.standing.has(neighbour.id));
			assert.equal(frame.images.filter(id => id === 'fall_ghoul').length, 1);
			assert.deepEqual(game.enemyFalls.map(f => [f.id, f.born]), [[victim.id, at]]);
			net.receive(packet);
			enemyFrame(Renderer, game, prev, snap, snap.tm);
			assert.equal(game.enemyFalls.filter(f => f.id === victim.id).length, 1);
		}
	});
}

function drawShards(game, pid) {
	const images = [];
	const ctx = {save() {}, restore() {}, rotate() {}, translate() {}, drawImage(id) { images.push(id); }};
	const sprites = {ready:true, get:id => ({img:id, cw:32, ch:32, ax:16, ay:16, frames:4})};
	const renderer = {sprites};
	drawAlchemist({ctx, game, renderer, row:[pid], events:game.forgeFx.get(pid) ?? [], layer:'front', tm:game.view.tm});
	Renderer.prototype.drawDuoFx.call(renderer, ctx, game, game.view.tm);
	return images;
}

for (const form of ['стекло', 'статуя', 'замёрзшая статуя', 'золото', 'обычный лёд']) {
	test('Длинный клинок и Алхимик · ' + form, t => {
		const {room, ally, cameras, packets, snapshot, foe, cast} = contactRoom(t, 'knight', {longBlade:3}, 'alchemist');
		const victim = foe(100, 1);
		if (form === 'стекло') {
			ally.arsenal = gearOf(['alchemistGlass']);
			room.rebuildGrid();
			room.time = 9;
			tickArsenal(room, 1/30);
			ally.arsenalState.evo.flask.flight = {to:{x:100,y:0}, at:9.03, level:1};
			room.time = 9.03;
			tickArsenal(room, 1/30);
			assert.ok(victim.glass);
		}
		const living = foe(104, 100000), other = foe(100, 1);
		room.rebuildGrid();
		room.time = 10;
		snapshot();
		if (form.includes('статуя')) victim.statueUntil = 12;
		if (form === 'золото') victim.goldUntil = 12;
		if (form === 'замёрзшая статуя' || form === 'обычный лёд') victim.frozenT = 12;
		cast();
		room.hurtEnemy(other, 3, ally, room.srcOf(ally.startWeapon));
		room.time = 10.1;
		tickArsenal(room, 1/30);
		assert.ok(victim.dead && other.dead && !living.dead && living.hp < living.maxHp);
		room.time = 10.2;
		snapshot();
		for (const {net, game, pid} of cameras) {
			const [prev, snap] = game.snaps;
			const glass = () => (game.forgeFx.get(ally.pid) ?? []).filter(fx => fx.data[0] === 41);
			const ice = () => game.duoFx.filter(fx => fx.kind === 'icesh');
			assert.ok(enemyFrame(Renderer, game, prev, snap, 10.099).standing.has(victim.id));
			assert.deepEqual([glass().length, ice().length, game.enemyFalls.length, game.numbers.length], [0,0,0,0]);
			assert.ok(!drawShards(game, ally.pid).includes('evo_alchemist_smash'));
			for (const tm of [10.1, 10.2, 10.2]) {
				const frame = enemyFrame(Renderer, game, prev, snap, tm);
				assert.ok(!frame.standing.has(victim.id) && frame.standing.has(living.id));
				assert.deepEqual(glass().map(fx => fx.start), form === 'стекло' ? [10.1] : []);
				assert.deepEqual(ice().map(fx => fx.born), form.includes('статуя') ? [10.1] : []);
				game.updateEffects(0);
				const images = drawShards(game, ally.pid);
				assert.equal(images.filter(id => id === 'evo_alchemist_smash').length, Number(form === 'стекло'));
				assert.equal(images.filter(id => id === 'duo_iceshards').length, Number(form.includes('статуя')));
				const expected = form === 'обычный лёд' ? [victim.id] : [];
				if (tm === 10.2) expected.push(other.id);
				assert.deepEqual(game.enemyFalls.map(f => f.id), expected);
				if (tm === 10.1) assert.equal(game.numbers.length, 2);
				net.receive(packets.get(pid));
			}
		}
	});
}
