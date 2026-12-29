import { disableEvents } from './test-support/events.js';
// #759. «Перекличка», «Набат», «Улица» and their developments, one by one and together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { gearOf } from '../public/shared/arsenal.js';
import { TICK_HZ } from '../public/shared/content.js';
import { extraRow, row } from './evo-herald.js';
import { hush } from './evo-herald-push.js';
import { arsenalRow } from './arsenal-combat.js';

const dt = 1 / TICK_HZ;
function scene(items, { size = 1, still = true, mode = 'lunch' } = {}) {
	const room = new Room('BELL', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode(mode);
	for (let i = 1; i <= size; i++) room.addPlayer(i, 'Hero' + i, i === 1 ? 'herald' : 'knight');
	assert.ok(room.start());
	room.time = 100;
	room.enemies.length = 0;
	room.spawn = () => {};
	room.peaks = [];
	room.bossAt = [];
	disableEvents(room);
	room.nextEliteT = room.nextInvasionT = Infinity;
	const h = room.heroes.get(1), ally = room.heroes.get(2);
	h.x = h.y = 0;
	h.maxHp = h.hp = 1e6;
	if (ally) { ally.x = 2000; ally.y = 0; ally.maxHp = ally.hp = 1e6; ally.weapons.clear(); }
	h.smithy.items = [...items];
	h.smithy.stage = items.length;
	h.arsenal = gearOf(items);
	room.recalcMods(h);
	h.mods.critChance = 0;
	const enemy = (x, y = 0, type = 'ghoul') => {
		const e = room.spawnEnemy(type, [h], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		if (still) e.speed = 0;
		room.rebuildGrid();
		return e;
	};
	// Walks like a client: a packet every other tick, a last still one after a stop.
	const go = (seconds, x = 0, y = 0, each) => {
		for (let i = 0; i < Math.round(seconds / dt); i++) {
			const l = Math.hypot(x, y);
			if (l) { h.x += x / l * h.speed * dt; h.y += y / l * h.speed * dt; h.lastPosStill = false; }
			else h.lastPosStill = true;
			h.lastPosT = room.time + dt;
			room.step(dt);
			each?.();
		}
	};
	const dash = (x, y = 0) => {
		const l = Math.hypot(x, y);
		h.dash = { x: x / l, y: y / l, left: .15 };
		room.onDashStart(h);
	};
	const n = id => h.arsenalStats?.[id] ?? 0;
	return { room, h, ally, enemy, go, dash, n, v: () => h.arsenalState?.evo };
}
const loss = e => e.maxHp - e.hp;
const quiet = s => { s.h.weapons.get('aura').t = 1e9; };

// The bell stands at the origin, the ringer is `far` to the right, nothing rings yet.
function between(items, far = 300, opts) {
	const s = scene(items, opts);
	const first = s.enemy(40);
	s.h.weapons.get('aura').t = 0;
	s.go(.1);
	first.dead = true;
	s.room.enemies.length = 0;
	s.go((far + 4) / s.h.speed, 1);
	assert.ok(s.v().bell, 'the big bell stays');
	assert.deepEqual([Math.round(s.v().bell.x), Math.round(s.v().bell.y)], [0, 0]);
	return s;
}

test('#759 перекличка: одна дуга к герою, потом одна обратно, каждая ранит один раз', () => {
	const s = between(['heraldCall']), e = s.enemy(150, 20), side = s.enemy(150, 160), behind = s.enemy(-140);
	const seen = [], hits = [];
	let old = 0;
	s.go(1.6, 0, 0, () => {
		const q = extraRow(s.h, s.room)?.[0];
		if (q) seen.push(q[0]);
		if (loss(e) !== old) { hits.push(loss(e) - old); old = loss(e); }
	});
	assert.deepEqual([...new Set(seen)].slice(0, 2), [0, 1]);
	assert.ok(hits.length >= 2 && Math.abs(hits[0] - hits[1]) < 1e-6);
	assert.equal(loss(side), 0);
	assert.equal(loss(behind), 0);
	assert.ok(s.n('heraldCall') > 0 && s.n('heraldPeal') === 0);
	assert.ok(row(s.h, s.room)[1].every(w => w[4] !== 1), 'обычных колец нет');
});

test('#759 перекличка: никого на линии — колокола молчат', () => {
	const s = between(['heraldCall']);
	s.enemy(150, 170);
	s.go(1.5);
	assert.equal(s.n('heraldCall'), 0);
});

test('#759 перекличка: вблизи большой колокол бьёт обычным кольцом и не переезжает', () => {
	const s = scene(['heraldCall']), e = s.enemy(-60);
	s.go(3);
	assert.ok(loss(e) > 0);
	assert.equal(s.n('heraldCall'), 0);
	assert.equal(Math.round(s.v().bell.x), 0);
});

test('#759 перекличка: вернулся и забрал колокол, ушёл далеко и он встал у героя', () => {
	const s = between(['heraldCall']);
	s.go(304 / s.h.speed + .1, -1);
	assert.equal(s.v().bell, null);
	const t = between(['heraldCall']);
	t.go(320 / t.h.speed, 1);
	assert.ok(Math.hypot(t.v().bell.x - t.h.x, t.v().bell.y - t.h.y) < 40);
	assert.ok(t.v().bell.x > 560);
});

test('#759 трезвон: три прохода туда и обратно, каждый быстрее и сильнее', () => {
	const s = between(['heraldCall', 'heraldPeal']), e = s.enemy(150), hits = [];
	let old = 0;
	const legs = new Map();
	s.go(4, 0, 0, () => {
		const q = extraRow(s.h, s.room)?.[0];
		if (s.n('heraldCall') === 1) {
			if (q) legs.set(q[0], q[2]);
			if (loss(e) !== old) hits.push(loss(e) - old);
		}
		old = loss(e);
	});
	assert.deepEqual([...legs.keys()], [0, 1, 2, 3, 4, 5]);
	assert.ok(legs.get(0) > legs.get(2) && legs.get(2) > legs.get(4));
	assert.equal(hits.length, 6);
	assert.ok(hits[2] > hits[0] && hits[4] > hits[2]);
});

test('#759 трезвон: и на быстром бегу звук не тянется дальше предела, колокол встаёт у героя', () => {
	const s = between(['heraldCall', 'heraldPeal'], 420);
	const crowd = Array.from({ length: 40 }, (_, i) => s.enemy(60 + i * 60));
	s.h.weapons.get('aura').t = 0;
	s.h.speed *= 1.8; // a fast horse and good shoes
	let legs = 0, farthest = 0;
	s.go(3, 1, 0, () => {
		const { call, bell } = s.v();
		if (!call) return;
		legs = Math.max(legs, call.leg + 1);
		farthest = Math.max(farthest, Math.hypot(s.h.x - bell.x, s.h.y - bell.y));
	});
	assert.ok(legs >= 1 && legs < 6, `the peal is cut short, legs ${legs}`);
	// One leg may still be on its way when he crosses the line.
	assert.ok(farthest < 600 + s.h.speed * .9, `the line is ${Math.round(farthest)} long`);
	assert.ok(s.v().bell.x > 420, 'the bell has come to him');
	assert.ok(crowd.length);
});

test('#759 набат: замах растёт на бегу, остановка бьёт один раз и отодвигает рядовых', () => {
	const s = scene(['heraldAlarm']);
	quiet(s);
	const swings = [];
	s.go(3, 1, 0, () => { swings.push(extraRow(s.h, s.room)?.[1] ?? 0); });
	assert.deepEqual([...new Set(swings)], [0, 1, 2, 3]);
	const at = s.h.x, near = [s.enemy(at + 60), s.enemy(at - 80, 30), s.enemy(at, -120)], boss = s.enemy(at + 100, 60);
	boss.boss = true;
	const place = { x: boss.x, y: boss.y };
	s.go(1);
	assert.equal(s.n('heraldAlarm'), 1);
	for (const e of near) {
		assert.ok(loss(e) > 0);
		assert.ok(Math.hypot(e.x - at, e.y) > 180, 'место вокруг пустое');
		assert.ok(!(e.stunT > s.room.time), 'никого не оглушает');
	}
	assert.ok(loss(boss) > 0);
	assert.deepEqual({ x: boss.x, y: boss.y }, place);
	s.go(2);
	assert.equal(s.n('heraldAlarm'), 1, 'без бега второго удара нет');
});

test('#759 набат: долгий бег бьёт дальше, пары шагов мало, дрожь пакетов не остановка', () => {
	const far = run => {
		const s = scene(['heraldAlarm']);
		quiet(s);
		s.go(run / s.h.speed, 1);
		s.enemy(s.h.x + 60);
		let r = 0;
		s.go(.5, 0, 0, () => { for (const w of row(s.h, s.room)?.[1] ?? []) if (w[4] === 5) r = w[3]; });
		return r;
	};
	assert.equal(far(60), 0);
	assert.ok(far(430) > far(150) + 60);
	const s = scene(['heraldAlarm']);
	quiet(s);
	s.go(3, 1);
	s.enemy(s.h.x + 60);
	for (let i = 0; i < 12; i++) s.room.step(dt); // a late packet: no still one has come
	assert.equal(s.n('heraldAlarm'), 0);
});

test('#759 три удара: стоишь — ещё два, каждый шире; шаг обрывает звон', () => {
	const s = scene(['heraldAlarm', 'heraldStrikes']), r = new Map();
	quiet(s);
	s.go(3, 1);
	s.enemy(s.h.x + 60);
	s.go(2, 0, 0, () => { for (const w of row(s.h, s.room)?.[1] ?? []) r.set(w[4], w[3]); });
	assert.deepEqual([...r.keys()], [5, 6, 7]);
	assert.ok(r.get(6) > r.get(5) && r.get(7) > r.get(6));
	const t = scene(['heraldAlarm', 'heraldStrikes']);
	quiet(t);
	t.go(3, 1);
	t.enemy(t.h.x + 60);
	t.go(.4);
	t.go(.2, 1);
	t.go(2);
	assert.equal(t.n('heraldAlarm'), 1);
	assert.equal(t.n('heraldStrikes'), 0);
});

test('#759 улица: рывок раздвигает толпу, пять секунд никто не войдёт сбоку и сзади', () => {
	const s = scene(['heraldStreet'], { still: false });
	quiet(s);
	const front = [s.enemy(120, 10), s.enemy(220, -20), s.enemy(330, 30)], chase = [];
	for (let i = 0; i < 12; i++) chase.push(s.enemy(-90 - 12 * i, (i % 5 - 2) * 30), s.enemy(160 + 10 * i, i % 2 ? 150 : -150));
	s.dash(1);
	s.go(.5);
	for (const e of front) assert.ok(loss(e) > 0 && Math.abs(e.y) > 55, 'проход пуст');
	let inside = 0, samples = 0;
	s.go(4.3, 0, 0, () => { samples++; for (const e of chase) if (e.x > 10 && e.x < 340 && Math.abs(e.y) < 40) inside++; });
	assert.ok(inside / samples < .05, 'внутри в среднем ' + inside / samples);
	assert.ok(chase.some(e => loss(e) > 0), 'сунувшихся ранит');
	s.go(1.6);
	assert.equal(extraRow(s.h, s.room), null);
	assert.ok(chase.some(e => Math.abs(e.y) < 40), 'толпа смыкается');
});

test('#759 улица: босса ранит, но не держит; пустой рывок всё равно открывает проход', () => {
	const s = scene(['heraldStreet']), boss = s.enemy(200, 10);
	quiet(s);
	boss.boss = true;
	s.dash(1);
	s.go(.5);
	assert.ok(loss(boss) > 0);
	assert.deepEqual([boss.x, boss.y], [200, 10]);
	const t = scene(['heraldStreet']);
	t.dash(0, 1);
	t.go(.3);
	const q = extraRow(t.h, t.room)[2];
	assert.ok(q && Math.abs(q[2] - 1571) < 2 && q[4] - q[3] === 500);
});

test('#759 площадь: каждый удар колокола внутри раздвигает стены, трёх хватает', () => {
	const wide = items => {
		const s = scene(items), out = [];
		s.dash(1);
		s.go(.4);
		for (let i = 0; i < 4; i++) s.enemy(s.h.x + 20 * i, 90);
		s.go(4, 0, 0, () => { out.push(extraRow(s.h, s.room)?.[2]?.[7] ?? 0); });
		return [...new Set(out)].filter(Boolean);
	};
	assert.deepEqual(wide(['heraldStreet']), [62]);
	assert.deepEqual(wide(['heraldStreet', 'heraldSquare']), [62, 100, 138, 176]);
});

test('#759 вместе: набат отдаётся в большом колоколе и сразу раскрывает улицу на две ступени', () => {
	const s = between(['heraldCall', 'heraldAlarm']), e = s.enemy(-60);
	quiet(s);
	s.enemy(s.h.x + 60);
	s.go(.6);
	assert.equal(s.n('heraldAlarm'), 1);
	assert.ok(loss(e) > 0, 'у большого колокола тоже ударило');
	const t = scene(['heraldAlarm', 'heraldStreet', 'heraldSquare']);
	quiet(t);
	t.go(2.5, 1);
	t.dash(1);
	t.go(.5);
	t.h.x += 20;
	t.go(.1, 1);
	t.enemy(t.h.x + 50, 20);
	t.go(.3);
	assert.equal(t.n('heraldAlarm'), 1);
	assert.equal(t.v().street.steps, 2);
});

test('#759 вместе: все шесть карт, отряд и толпа, никого не вталкивает в напарника', () => {
	const s = scene(['heraldCall', 'heraldPeal', 'heraldAlarm', 'heraldStrikes', 'heraldStreet', 'heraldSquare'], { size: 2, still: false });
	s.ally.x = 90;
	s.ally.y = 85;
	for (let i = 0; i < 60; i++) s.enemy(200 * Math.cos(i * 2.4), 200 * Math.sin(i * 2.4), i % 7 ? 'ghoul' : 'brute');
	for (let k = 0; k < 3; k++) {
		s.go(2.2, Math.cos(k * 2), Math.sin(k * 2));
		s.dash(Math.cos(k), Math.sin(k));
		s.go(.2);
		s.ally.x = s.h.x + 90;
		s.ally.y = s.h.y + 85;
		for (let i = 0; i < 20; i++) s.enemy(s.h.x + 140 * Math.cos(i), s.h.y + 140 * Math.sin(i));
		s.go(2);
	}
	for (const id of ['heraldAlarm', 'heraldStrikes', 'heraldStreet', 'heraldSquare']) assert.ok(s.n(id) > 0, id);
	assert.ok(s.room.enemies.every(e => Number.isFinite(e.x) && Number.isFinite(e.y)));
	assert.ok(JSON.stringify(arsenalRow(s.h, s.room)).length < 900);
});

test('#759 смерть, выход, телепорт и финал снимают всё', () => {
	for (const reset of [s => { s.h.st = 1; }, s => { s.h.offline = true; }, s => { s.h.x += 900; }]) {
		const s = scene(['heraldCall', 'heraldAlarm', 'heraldStreet']);
		s.enemy(60);
		s.go(2, 1);
		s.dash(1);
		s.go(.2);
		assert.ok(extraRow(s.h, s.room));
		reset(s);
		s.go(.07);
		s.h.st = 0;
		s.h.offline = false;
		s.room.enemies.length = 0;
		s.go(.07);
		assert.equal(extraRow(s.h, s.room), null);
	}
});

test('#759 улица при бегстве: погоню отбрасывает, она стоит у стены и не дрожит', () => {
	const s = scene(['heraldStreet'], { still: false });
	quiet(s);
	const chase = [];
	for (let i = 0; i < 40; i++) {
		const a = Math.PI / 2 + .1 + i / 40 * (Math.PI - .2), r = 70 + i % 5 * 32;
		chase.push(s.enemy(Math.cos(a) * r, Math.sin(a) * r));
	}
	const heels = chase.filter(e => e.x > -130 && e.x < -60 && Math.abs(e.y) < 60), was = new Map(heels.map(e => [e, e.x]));
	s.dash(1);
	s.go(.4);
	assert.ok(heels.length > 3);
	for (const e of heels) assert.ok(loss(e) > 0 && e.x < was.get(e) - 25, 'ближних отбросило');
	// Turned back on his own way by more than two units in one tick: this is what the eye takes for trembling.
	let back = 0;
	const last = new Map();
	s.go(4, 0, 0, () => {
		for (const e of chase) {
			const p = last.get(e), dx = p ? e.x - p.x : 0, dy = p ? e.y - p.y : 0;
			if (p && dx * p.dx + dy * p.dy < -2) back++;
			last.set(e, { x: e.x, y: e.y, dx, dy });
		}
	});
	assert.ok(back / chase.length / 4 < .2, 'разворотов на врага в секунду ' + back / chase.length / 4);
});

test('#759 громкий звук сбивает выстрелы рядовых стрелков, а у босса нет', () => {
	const shot = (s, x, y, type = 'spitter', velocity = {}) => {
		const e = s.enemy(x, y, type);
		if (e.boss) s.room.shotRing(e, 1, 0, 13, 9, 0);
		else s.room.fireHostile(e, s.h);
		e.dead = true;
		const q = s.room.hostile.at(-1);
		Object.assign(q, { vx: 0, vy: 0, ...velocity });
		return q;
	};
	const t = scene(['heraldAlarm'], { still: true });
	t.go(1.6, 1);
	t.enemy(t.h.x + 90, t.h.y);
	const near = shot(t, t.h.x, t.h.y + 100), far = shot(t, t.h.x, t.h.y + 420), boss = shot(t, t.h.x, t.h.y - 100, 'boss');
	t.go(.7);
	assert.ok(t.n('heraldAlarm') > 0);
	assert.deepEqual([near.life > 0, far.life > 0, boss.life > 0], [false, true, true]);

	const c = between(['heraldCall']);
	c.enemy(150, 20);
	const line = shot(c, 160, 30), aside = shot(c, 160, 170);
	c.go(1.2);
	assert.deepEqual([line.life > 0, aside.life > 0], [false, true]);

	const s = scene(['heraldStreet'], { still: false });
	quiet(s);
	s.dash(1);
	s.go(.5);
	const wall = shot(s, 200, 150, 'spitter', { vy: -170 }), open = shot(s, 420, 0, 'spitter', { vx: -60 });
	s.go(1);
	assert.deepEqual([wall.life > 0, open.life > 0], [false, true]);
});

for (const mode of ['night', 'lunch']) test(`#759 Набат и штатный залп Органиста в одной волне (${mode})`, () => {
	for (const alarm of [false, true]) {
		const s = scene(alarm ? ['heraldAlarm'] : [], { mode });
		quiet(s);
		s.go(2.6, 1);
		const x = s.h.x + 95, y = s.h.y;
		s.enemy(s.h.x - 80, y);
		s.go(.15);
		const gunner = s.enemy(x, y, 'gunner'), spitter = s.enemy(x, y, 'spitter');
		gunner.bs = 'wind';
		gunner.bt = dt;
		s.room.bossTick(gunner, s.h, 95, -1, 0, 0, dt);
		const volley = s.room.hostile.slice();
		assert.equal(volley.length, 16);
		s.room.fireHostile(spitter, { x: x + 100, y });
		const regular = s.room.hostile.at(-1);
		s.go(.25);
		assert.equal(s.n('heraldAlarm'), Number(alarm));
		assert.equal(s.room.hostile.includes(regular), !alarm, 'выстрел рядового в той же волне');
		assert.equal(volley.filter(q => s.room.hostile.includes(q)).length, 16, 'целые снаряды Органиста');
	}
});

test('#759 звук различает источники выстрела при одинаковой метке урона', () => {
	const { room, h, enemy } = scene(['heraldAlarm']);
	const spitter = enemy(90, 0, 'spitter');
	const spit = () => room.fireHostile(spitter, h);
	spit();
	const regular = room.hostile.at(-1);
	room.setElite(spitter, 'fast');
	spit();
	const cart = enemy(90, 0, 'spitter');
	cart.caravan = { x: 90, y: 0 };
	room.fireHostile(cart, h);
	const sniper = enemy(90, 0, 'sniper');
	for (const post of [null, { x: 90, y: 0 }]) {
		sniper.outpost = post;
		sniper.windT = dt;
		sniper.bvx = 1;
		room.sniperTick(sniper, h, 90, dt);
	}
	const lord = enemy(90, 0, 'boss');
	room.shotRing(lord, 1, 100, 10, 2, 0);
	room.lordShot(lord, 90, 0, 0, 100, 2, .1, 'boss:shot');
	assert.equal(room.hostile.length, 15);
	for (const q of room.hostile) q.from = 'одна метка';
	hush(room, h, () => true);
	assert.deepEqual(room.hostile.filter(q => q.life <= 0), [regular]);
});

test('#867 Перекличка расширяет фронт, проходит через второй большой колокол, вершина звенит у поворота', () => {
	for (const rank of [1,2,3]) {
		const s=between(['heraldCall']); s.h.smithy.paths={heraldCall:rank};
		const e=s.enemy(150,120);
		let bend, half, native=false;
		s.go(1.5,0,0,()=>{
			const q=extraRow(s.h,s.room)?.[0];
			if (!q) return;
			half=q[3];
			if(q.length===7) bend=q.slice(4,6);
			native ||= row(s.h,s.room)[1].some(w=>w[4]===1 && w[6]);
		});
		assert.equal(half,130); assert(loss(e)>0);
		assert.equal(!!bend,rank>=2); assert.equal(native,rank===3);
	}
});

test('#867 Набат полностью раскачан за 240 шагов, усиливает охват, на вершине колокол даёт три родных волны', () => {
	for (const rank of [1,2,3]) {
		const s=scene(['heraldAlarm']); s.h.smithy.paths={heraldAlarm:rank}; quiet(s);
		s.go(250/s.h.speed,1,0);
		assert.equal(extraRow(s.h,s.room)[1],3);
		s.enemy(s.h.x+80);
		const waves=new Set(), stops=[];
		s.go(4,0,0,()=>{
			for (const q of s.v()?.waves ?? []) {
				if (q.kind===1) waves.add(q);
				if (q.kind===5) stops.push(q.radius);
			}
		});
		assert(stops.length);
		assert.equal(stops[0],rank===1 ? 240 : 336);
		assert.equal(waves.size,rank===3 ? 3 : 0);
	}
});

test('#867 Улица держит ширину 240, продлевается до восьми секунд, на вершине звонят обе стороны', () => {
	for (const rank of [1,2,3]) {
		const s=scene(['heraldStreet']); s.h.smithy.paths={heraldStreet:rank}; quiet(s);
		s.go(.1); s.dash(1,0);
		const street=s.v().street, data=extraRow(s.h,s.room)[2];
		assert.equal(data[7],120); assert.equal(street.until-street.start,rank===1 ? 5 : 8);
		const origins=new Set(), beats=new Set();
		s.go(2.3,0,0,()=>{
			for(const q of s.v().waves) if(q.kind===1) { origins.add(q.x+','+q.y); beats.add(q.start); }
		});
		assert.equal(origins.size,rank===3 ? 2 : 0);
		assert.equal(beats.size,rank===3 ? 3 : 0);
	}
});

test('#867 Набат III оставляет три волны с силой и огнём удара при остановке', () => {
	const s = scene(['heraldAlarm', 'heraldStrikes']);
	s.h.smithy.paths = { heraldAlarm: 3 };
	quiet(s);
	s.go(250 / s.h.speed, 1);
	s.enemy(s.h.x + 80);
	Object.assign(s.h.bossItems, { ids: ['lamp'], flames: 2, nextFlame: Infinity });
	for (let i = 0; i < 30 && !s.v()?.alarmBell; i++) s.go(dt);
	assert.ok(s.v().alarmBell);
	const expected = s.h.arsenalPower * 1.2;
	s.room.hurtPlayer(s.h, 10, 'ghoul');
	const waves = new Set(), answers = new Set();
	s.go(4, 0, 0, () => {
		for (const w of s.v().waves) {
			if (w.kind === 1) waves.add(w);
			if (w.kind > 5) answers.add(w);
		}
	});
	assert.equal(answers.size, 2);
	for (const w of answers) assert.ok(w.src.lampBoost);
	assert.equal(waves.size, 3);
	for (const w of waves) {
		assert.equal(w.damage, expected);
		assert.ok(w.src.lampBoost);
	}
});

test('#867 Обе стороны Улицы III сохраняют силу рывка до последующих звонов', () => {
	const s = scene(['heraldStreet']);
	s.h.smithy.paths = { heraldStreet: 3 };
	quiet(s);
	s.go(dt);
	Object.assign(s.h.bossItems, { ids: ['lamp'], flames: 2, nextFlame: Infinity });
	s.dash(1);
	const expected = s.h.arsenalPower * 1.2;
	s.h.bossItems.flames = 0;
	s.h.mods.dmgMul *= 2;
	const waves = new Set();
	s.go(2.3, 0, 0, () => {
		for (const w of s.v().waves) if (w.kind === 1) waves.add(w);
	});
	assert.equal(waves.size, 6);
	for (const w of waves) {
		assert.ok(w.src.lampBoost);
		assert.equal(w.damage, expected);
	}
});
