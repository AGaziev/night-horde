import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { Room } from './game.js';
import { castArsenal, tickArsenal } from './arsenal-combat.js';
import { hold, release } from './evo-puppet.js';

const dt = 1 / 30;
function scene(t, paths, partner = 'smith') {
	t.mock.method(Math, 'random', generator(898));
	const room = new Room('CUT', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Рыцарь', 'knight');
	room.addPlayer(2, 'Напарник', partner);
	assert.ok(room.start());
	room.spawn = () => {};
	const [h, ally] = room.heroes.values();
	h.smithy.paths = paths;
	h.x = h.y = ally.y = 0;
	ally.x = -400;
	for (const hero of [h, ally]) {
		hero.mods.critChance = 0;
		for (const w of hero.weapons.values()) w.t = Infinity;
	}
	if (partner === 'alchemist') ally.arsenal = gearOf(['alchemistGlass']);
	tickArsenal(room, 0);
	function foe(x, y, type = 'ghoul') {
		const e = room.spawnEnemy(type, [h, ally], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		e.spd = e.speed = 0;
		return e;
	}
	foe(49, 0); // Фиксируем направление первого взмаха.
	function cast() {
		room.rebuildGrid();
		castArsenal(room, h, h.startWeapon, { t: 0 }, dt, 1, room.srcOf(h.startWeapon));
		return h.arsenalState.evo.swings[0];
	}
	function step(n) {
		for (let i = 0; i < n; i++) room.step(dt);
	}
	return { room, h, ally, foe, cast, step };
}

function observe(t, { room, h }, target) {
	const hits = [], hurt = room.hurtEnemy.bind(room);
	t.mock.method(room, 'hurtEnemy', (e, power, owner, src, ...rest) => {
		const dealt = hurt(e, power, owner, src, ...rest);
		if (e === target && owner === h) hits.push({ power, dealt, src, at: rest[2], time: room.time, carrier: e.hornCarrier });
		return dealt;
	});
	return hits;
}

function close(actual, expected) {
	assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' ≠ ' + expected);
}

for (const face of [false, true]) for (const kind of ['ram', 'lord', 'elite', 'ghoul']) {
	test('Рассечение · ' + (face ? 'Личина' : 'Рыцарь') + ' · защита цели ' + kind, t => {
		for (const until of [0, .12, 1]) {
			const s = scene(t, { cleave: 2 });
			let at = 0;
			if (face) {
				s.h.bossItems.ids = ['face'];
				s.cast();
				s.step(44);
				at = 1.5;
			}
			const type = kind === 'lord' ? 'boss' : kind === 'elite' ? 'ghoul' : kind;
			const e = s.foe(128, 0, type);
			e.y = (e.r + 17) * (face ? 1 : -1);
			if (kind === 'lord') Object.assign(e, { finLord: true, by: new Map() });
			if (kind === 'elite') e.elite = 'armored';
			e.immuneT = at + until;
			const hits = observe(t, s, e);
			if (!face) s.cast();
			s.step(20);
			const paid = hits.filter(hit => hit.dealt > 0);
			assert.equal(hits[0]?.src.arsenalEffect, undefined);
			assert.ok(hits[0]?.time < at + .12);
			assert.equal(hits[0].dealt > 0, until === 0);
			const boss = kind === 'ram' || kind === 'lord';
			const expected = [];
			if (until === 0) expected.push(undefined); // Клинок
			if (until < 1 && (!boss || until > 0)) expected.push('cleave');
			assert.deepEqual(paid.map(hit => hit.src.arsenalEffect), expected);
			for (const hit of paid) {
				assert.equal(hit.src.weapon, face ? 'face' : 'whip');
				if (until) assert.ok(hit.at > at + until);
			}
			close(e.maxHp - e.hp, paid.reduce((sum, hit) => sum + hit.dealt, 0));
		}
	});
}

// Трасса свободной цели из a4601e9 при том же зерне и шаге комнаты.
for (const elite of [false, true]) test('Рассечение III · сверка с a4601e9 · ' + (elite ? 'элита' : 'рядовой'), t => {
	const s = scene(t, { cleave: 3 });
	const e = s.foe(128, -31);
	if (elite) e.elite = 'armored';
	const hits = observe(t, s, e);
	s.cast();
	for (let tick = 1; tick <= 20; tick++) {
		s.step(1);
		const blade = tick >= 3, crest = tick >= 6;
		close(e.maxHp - e.hp, (blade ? 53.6712 : 0) + (crest ? 104.65884 : 0));
		close(e.x, crest && !elite ? 143 : 128);
		close(e.y, -31);
	}
	assert.deepEqual(hits.map(hit => hit.src.arsenalEffect), [undefined, 'cleave']);
	close(hits[1].at, .167);
});

for (const kind of ['ram', 'ghoul']) test('Цель входит в клинок после гребня · ' + kind, t => {
	for (const blocked of [false, true]) {
		const s = scene(t, { cleave: 3 });
		s.cast();
		s.step(4);
		const e = s.foe(100, 0, kind);
		if (blocked) e.immuneT = .18;
		const hits = observe(t, s, e);
		s.step(1);
		assert.deepEqual(hits.map(hit => hit.src.arsenalEffect), ['cleave']);
		assert.equal(hits[0].dealt > 0, !blocked);
		[e.x, e.y] = [24, 85]; // Входим в оставшуюся дугу клинка на следующем такте.
		s.step(15);
		const blade = blocked || kind === 'ghoul';
		assert.equal(hits.length, blade ? 2 : 1);
		if (blade) {
			assert.equal(hits[1].src.arsenalEffect, undefined);
			assert.ok(hits[1].dealt > 0);
		}
	}
});

const controls = {
	'свободен'() {},
	'Рога'(s, e, wave) {
		[s.ally.x, s.ally.y] = wave ? [230, -260] : [72, 40];
		[e.x, e.y] = wave ? [230, -200] : [132, 40];
		s.ally.bossItems.ids.push('horns');
		s.room.handle(2, { t: 'dash', run: s.room.runLog.id, request: 1, expiresAt: Date.now() + 1000, x: +!wave, y: +wave });
	},
	'цепь'(s, e) {
		e.chain = { t0: 0, t1: 1, x0: e.x, y0: e.y, x1: e.x, y1: e.y + 16 };
	},
	'якорь после цепи'(s, e) { e.anchorUntil = 1; },
	'гвоздь'(s, e) { e.nail = { x: e.x, y: e.y, end: 1, field: { pid: 2, start: 0 } }; },
	'захват'(s, e) {
		assert.ok(hold(s.room, s.ally, e, 'ride', 1, { debt: false, move: body => { body.y += .5; } }));
	},
	'захват с долгом'(s, e) {
		assert.ok(hold(s.room, s.ally, e, 'fly', 1, { move: body => { body.y += .5; } }));
	},
	'оглушение'(s, e) { s.room.stun(e, 1); },
	'корни'(s, e) { s.room.root(e, 1, s.ally); },
	'заморозка'(s, e) { s.room.freeze(e, 1, s.ally); },
	'остановка времени'(s, e) { e.sandUntil = 1; },
	'статуя'(s, e) { e.statueUntil = 1; },
	'золото'(s, e) { e.goldUntil = 1; },
	'стекло'(s, e) { e.glassUntil = 1; },
};

for (const wave of [false, true]) for (const [name, control] of Object.entries(controls)) {
	test((wave ? 'Рассечение II' : 'Длинный клинок III') + ' · ' + name, t => {
		function run(armed) {
			const s = scene(t, wave ? { cleave: 2 } : { longBlade: 3 });
			const e = wave ? s.foe(230, 62) : s.foe(254, 40);
			const hits = observe(t, s, e);
			const swing = armed ? s.cast() : null;
			control(s, e, wave);
			const trail = [];
			for (let i = 0; i < 15; i++) {
				s.step(1);
				trail.push([e.x, e.y, e.hornCarrier, e.hold?.h.pid]);
			}
			return { e, hits, trail, swing };
		}
		const baseline = run(false);
		const { e, hits, trail, swing } = run(true);
		assert.equal(hits.length, 1);
		const [hit] = hits;
		const free = name === 'свободен';
		assert.equal(hit.src.arsenalEffect, wave ? 'cleave' : undefined);
		assert.ok(hit.dealt > 0);
		close(hit.power, swing.damage * (wave ? 1.7 : free ? 1.3 : 1));
		if (name === 'Рога') assert.equal(hit.carrier, 2);
		if (name === 'захват с долгом') {
			assert.equal(e.hp, e.maxHp);
			assert.equal(e.hold.owed.length, 1);
			close(e.hold.owed[0].dmg, hit.power);
			release(e);
		}
		assert.ok(e.hp < e.maxHp);
		if (free) close(Math.hypot(e.x - baseline.e.x, e.y - baseline.e.y), wave ? 15 : 110);
		else assert.deepEqual(trail, baseline.trail);
	});
}

for (const y of [-20, 20]) test('Три крыла · стык веера у цели на y=' + y, t => {
	for (const until of [0, .267, 1]) {
		const s = scene(t, { cleave: 3 });
		const e = s.foe(230, y);
		e.immuneT = until;
		const hits = observe(t, s, e);
		const swing = s.cast();
		s.step(20);
		const paid = hits.filter(hit => hit.dealt > 0);
		assert.equal(paid.length, until === 1 ? 0 : 1);
		if (until) assert.equal(hits[0].dealt, 0);
		if (paid.length) {
			const [hit] = paid;
			assert.equal(hit.src.arsenalEffect, 'cleave');
			assert.ok(hit.at >= until);
			close(hit.power, swing.damage * 1.95 * (until ? .6 : 1));
		}
	}
});

test('Свежему стеклу после освобождения возвращаются клинок и один гребень', t => {
	const s = scene(t, { cleave: 3 }, 'alchemist');
	const e = s.foe(128, -31);
	s.ally.arsenalState.evo.flask.flight = { to: { x: e.x, y: e.y }, at: dt, level: 1 };
	s.step(1);
	const glass = e.glass;
	assert.ok(glass);
	s.cast();
	s.step(20);
	assert.equal(e.hp, e.maxHp);
	assert.deepEqual(glass.owed.map(([, , src]) => src.arsenalEffect), [undefined, 'cleave']);
	const hits = observe(t, s, e);
	s.ally.offline = true;
	s.step(1);
	assert.deepEqual(hits.map(hit => hit.src.arsenalEffect), [undefined, 'cleave']);
	assert.ok(hits.every(hit => hit.dealt > 0));
	close(e.maxHp - e.hp, hits[0].dealt + hits[1].dealt);
});
