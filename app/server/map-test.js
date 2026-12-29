import { disableEvents } from './test-support/events.js';
// Issue #34: run maps. Registry, deterministic «Гиблая топь» pools, host choice in the lobby, start/resync/rooms,
// Daily and Horde limits, equal slowdown of enemies, the run log, and unchanged run length on every map.
import assert from 'node:assert/strict';
import { Hub, Room } from './game.js';
import { TICK_HZ, MODES } from '../public/shared/content.js';
import { MAPS, MAP_IDS, DEFAULT_MAP, mapOf, sanitizeMap, mapSpeedAt, mirePoolAt, MIRE_TILE, MIRE_SLOW, MIRE_START_CLEAR } from '../public/shared/maps.js';

// 1. Registry.
{
	assert.equal(DEFAULT_MAP, 'field');
	assert.deepEqual(MAP_IDS, ['field', 'mire']);
	for (const id of MAP_IDS) assert.ok(MAPS[id].name && MAPS[id].short && MAPS[id].desc, id);
	assert.equal(mapOf('nope').id, 'field');
	assert.equal(sanitizeMap('mire'), 'mire');
	for (const bad of ['', 'toString', '__proto__', null, 1, {}]) assert.equal(sanitizeMap(bad), null, String(bad));
	console.log('map registry: OK');
}

// 2. Pools: deterministic, no RNG, inside their tile, a dry start clearing, a bounded share of the ground.
{
	const random = Math.random;
	Math.random = () => { throw new Error('maps must not use Math.random'); };
	try {
		let wet = 0, n = 0;
		for (let x = -12000; x < 12000; x += 37) {
			for (let y = -12000; y < 12000; y += 41) {
				n++;
				const s = mapSpeedAt('mire', x, y);
				assert.ok(s === 1 || s === MIRE_SLOW);
				assert.equal(mapSpeedAt('mire', x, y), s, 'the same point gives the same speed');
				assert.equal(mapSpeedAt('field', x, y), 1);
				assert.equal(mapSpeedAt(null, x, y), 1);
				if (s < 1) wet++;
			}
		}
		const share = wet / n;
		assert.ok(share > 0.06 && share < 0.16, `mire covers ${(share * 100).toFixed(1)}% of the ground`);
		for (let x = -MIRE_START_CLEAR; x <= MIRE_START_CLEAR; x += 10) {
			for (let y = -MIRE_START_CLEAR; y <= MIRE_START_CLEAR; y += 10) {
				if (Math.hypot(x, y) <= MIRE_START_CLEAR) assert.equal(mapSpeedAt('mire', x, y), 1, `start clearing ${x},${y}`);
			}
		}
		let pools = 0;
		for (let tx = -20; tx < 20; tx++) {
			for (let ty = -20; ty < 20; ty++) {
				const p = mirePoolAt(tx, ty);
				if (!p) continue;
				pools++;
				assert.deepEqual(mirePoolAt(tx, ty), p);
				assert.ok(p.x - p.rx >= tx * MIRE_TILE && p.x + p.rx <= (tx + 1) * MIRE_TILE, 'pool inside its tile (x)');
				assert.ok(p.y - p.ry >= ty * MIRE_TILE && p.y + p.ry <= (ty + 1) * MIRE_TILE, 'pool inside its tile (y)');
				assert.equal(mapSpeedAt('mire', p.x, p.y), MIRE_SLOW);
				assert.equal(mapSpeedAt('mire', p.x + p.rx + 1, p.y), 1, 'just outside the pool is dry');
			}
		}
		assert.ok(pools > 600 && pools < 1100, `${pools} pools on 1600 tiles`);
	} finally {
		Math.random = random;
	}
	console.log('mire pools: deterministic, no RNG, dry start, ~9% of the ground: OK');
}

// 3. Lobby: the host picks, guests see and cannot change, the Daily runs on the field, Horde has no map.
{
	const msgs = [];
	const hub = new Hub((pid, msg) => msgs.push({ pid, ...msg }));
	hub.addPlayer(1, 'Хост');
	hub.addPlayer(2, 'Гость');
	hub.handle(1, { t: 'create', hero: 'knight', mode: 'lunch', map: 'mire' });
	const room = hub.players.get(1).room;
	assert.equal(room.map, 'mire');
	assert.equal(msgs.findLast((m) => m.t === 'lobby' && m.pid === 1).map, 'mire', 'the first lobby already carries the map');
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
	assert.equal(msgs.findLast((m) => m.t === 'lobby' && m.pid === 2).map, 'mire', 'a guest sees the map');
	assert.equal(hub.roomList().find((r) => r.code === room.code).map, 'mire', 'the room list shows the map');
	hub.handle(2, { t: 'map', map: 'field' });
	assert.equal(room.map, 'mire');
	assert.equal(msgs.findLast((m) => m.pid === 2 && m.t === 'err').msg, 'Карту выбирает хост');
	hub.handle(1, { t: 'map', map: 'nope' });
	assert.equal(room.map, 'mire', 'an unknown map is ignored');
	hub.handle(1, { t: 'map', map: 'field' });
	assert.equal(room.map, 'field');
	hub.handle(1, { t: 'map', map: 'mire' });
	hub.handle(1, { t: 'daily', enabled: true });
	assert.equal(room.lobbyMsg().map, 'field', 'the Daily shows its fixed field');
	assert.equal(hub.roomList().find((r) => r.code === room.code).map, 'field');
	hub.handle(1, { t: 'daily', enabled: false });
	assert.equal(room.lobbyMsg().map, 'mire', 'the host choice comes back after the Daily');
	room.startsAt = Date.now() + 5000;
	assert.equal(room.setMap('field'), false, 'no change during the countdown');
	room.startsAt = null;
	hub.handle(1, { t: 'start' });
	assert.equal(room.state, 'play');
	assert.equal(room.runMap, 'mire');
	assert.equal(msgs.findLast((m) => m.t === 'start' && m.pid === 2).map, 'mire', 'start carries the map');
	hub.handle(1, { t: 'map', map: 'field' });
	assert.equal(room.runMap, 'mire', 'no change during the run');
	msgs.length = 0;
	room.resync(2);
	assert.equal(msgs.find((m) => m.t === 'start' && m.pid === 2)?.map, 'mire', 'a reconnect gets the map again');
	room.finish(false);
	assert.equal(room.lastLog.map, 'mire', 'the run log keeps the map');
	hub.handle(1, { t: 'again' });
	assert.equal(room.state, 'lobby');
	assert.equal(room.lobbyMsg().map, 'mire', 'the next run in the room keeps the choice');

	const daily = new Room('DAY', () => {});
	daily.addPlayer(1, 'Соло', 'knight');
	daily.setMap('mire');
	daily.dailySelected = true;
	assert.equal(daily.start(), true);
	assert.equal(daily.runMap, 'field', 'the Daily runs on the field');

	const horde = new Room('HRD', () => {});
	horde.addPlayer(1, 'Полководец', 'knight');
	horde.addPlayer(2, 'Герой', 'witch');
	horde.setMap('mire');
	assert.equal(horde.setRuleset('horde'), null);
	assert.equal(horde.lobbyMsg().map, null, 'Horde has no map');
	assert.equal(horde.setMap('field'), false);
	console.log('lobby: host choice, guests, rooms, countdown, start, resync, log, Daily on field, Horde without map: OK');
}

// 3b. A latecomer (#9) joins a running mire run: it drafts, then steps onto the field with the run map.
{
	const random = Math.random;
	let seed = 11;
	Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
	try {
		const sent = [];
		const hub = new Hub((pid, msg) => sent.push([pid, msg]));
		hub.addPlayer(1, 'Аня', 'u1');
		hub.addPlayer(2, 'Боря', 'u2');
		hub.addPlayer(3, 'Вика', 'u3');
		hub.handle(1, { t: 'create', mode: 'night', hero: 'knight', map: 'mire' });
		const room = hub.players.get(1).room;
		hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
		room.start();
		room.enemies.length = 0; disableEvents(room); room.spawn = () => {}; room.time = 300;
		for (const h of room.heroes.values()) h.level = 6;
		sent.length = 0;
		hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
		const lastOf = (pid, t) => sent.filter(([p, m]) => p === pid && m.t === t).map(([, m]) => m).at(-1);
		assert.ok(lastOf(3, 'late'), 'the latecomer drafts first');
		for (let i = 0; i < 100 && !room.heroes.has(3); i++) {
			const offer = lastOf(3, 'lvl');
			room.handle(3, { t: 'pick', i: 0, offerEpoch: offer.offerEpoch });
			if (!room.heroes.has(3) && lastOf(3, 'lvl').offerEpoch === offer.offerEpoch) room.handle(3, { t: 'skip', offerEpoch: offer.offerEpoch });
		}
		assert.ok(room.heroes.has(3), 'the latecomer is on the field');
		assert.equal(lastOf(3, 'start')?.map, 'mire', 'the latecomer starts on the run map');
		assert.equal(room.runMap, 'mire');
	} finally {
		Math.random = random;
	}
	console.log('late join (#9) on the mire: the latecomer steps onto the field with the run map: OK');
}

// 4. Enemies wade through a pool exactly as slowly as heroes; the field and dry ground do not slow them.
{
	const wetPool = mirePoolAt(3, 1) ?? mirePoolAt(4, 1) ?? mirePoolAt(5, 2);
	assert.ok(wetPool, 'a pool to test');
	const stepAt = (map, x, y) => {
		const random = Math.random;
		let seed = 7;
		Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
		try {
			const r = new Room('SLOW', () => {});
			r.setMap(map);
			r.addPlayer(1, 'Цель', 'knight');
			r.start();
			const h = r.heroes.get(1);
			h.x = x + 300; h.y = y;
			const e = r.spawnEnemy('ghoul', [h], 1, [x, y]);
			e.speed = 60;
			r.rebuildGrid();
			r.moveEnemies(1 / TICK_HZ, [h]);
			return Math.hypot(e.x - x, e.y - y);
		} finally {
			Math.random = random;
		}
	};
	const dry = stepAt('mire', 0, 0), wet = stepAt('mire', wetPool.x, wetPool.y), field = stepAt('field', wetPool.x, wetPool.y);
	assert.ok(dry > 0);
	assert.ok(Math.abs(field - dry) < 1e-9, 'the field does not slow enemies');
	assert.ok(Math.abs(wet / dry - MIRE_SLOW) < 1e-9, `an enemy in a pool moves at ${wet / dry}`);
	console.log(`enemies in a pool move at ×${MIRE_SLOW}, on dry ground and on the field at ×1: OK`);
}

// 4b. Трубач aims at the hero's real speed: in a pool the lead shrinks with the slowdown (no free dodge on the mire).
{
	const pool = mirePoolAt(3, 1) ?? mirePoolAt(4, 1) ?? mirePoolAt(5, 2);
	const aimAt = (map, x, y) => {
		const r = new Room('AIM', () => {});
		r.setMap(map);
		r.addPlayer(1, 'Цель', 'knight');
		r.start();
		const h = r.heroes.get(1);
		h.x = x; h.y = y; h.movedT = r.time; h.mvx = 0; h.mvy = 1;
		const e = r.spawnEnemy('sniper', [h], 1, [x - 400, y]);
		e.shotT = 0; e.aimAfter = 0;
		r.sniperTick(e, h, 400, 1 / TICK_HZ);
		return Math.atan2(e.bvy, e.bvx); // the lane turns towards where the hero will be
	};
	const dryLead = aimAt('mire', 0, 0), wetLead = aimAt('mire', pool.x, pool.y), fieldLead = aimAt('field', pool.x, pool.y);
	assert.ok(dryLead > 0, 'a moving hero is led');
	assert.ok(Math.abs(fieldLead - dryLead) < 1e-9, 'the field aims as before');
	const lead = (a) => Math.tan(a) * 400;
	assert.ok(Math.abs(lead(wetLead) / lead(dryLead) - MIRE_SLOW) < 1e-9, `lead in a pool ×${lead(wetLead) / lead(dryLead)}`);
	console.log(`Трубач leads a hero in a pool by ×${MIRE_SLOW} of the dry lead, the field is unchanged: OK`);
}

// 5. A map never changes the run length, bosses, peaks or the finale plan.
{
	for (const mode of Object.keys(MODES)) {
		const plan = (map) => {
			const r = new Room('LEN', () => {});
			r.setMode(mode);
			r.setMap(map);
			r.addPlayer(1, 'Соло', 'knight');
			r.start();
			return JSON.stringify({ len: r.runLength, boss: r.bossAt, peaks: r.peaks.map((p) => [p.at, p.id]), fin: r.finPlan });
		};
		assert.equal(plan('mire'), plan('field'), mode);
	}
	console.log('run length, bosses, peaks and finale do not depend on the map: OK');
}
