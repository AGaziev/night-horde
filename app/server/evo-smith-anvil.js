// #750 «Наковальня» and «Пока горячо». A dash leaves an anvil where it began, and it stands there until the
// next one. A hammer head that meets it, or passes close by, makes it ring: a wave strikes everybody around.
// With the second card every next blow rings louder and wider while the iron is still hot.
import { angle, distance, position, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { POSE, fling, free, splash } from './evo-smith-folk.js';

// CLOSE is measured from the edge of the hammer head, PAUSE keeps one blow from ringing twice.
const CLOSE = 40, HEAD = 24, PAUSE = .35, WAVE = .22;
// The share of a ring a boss takes. AIMED: a throw, a blow or a split that found the iron.
// GRAZED: a hammer that only brushes it on its circle, lap after lap, must not melt him.
const AIMED = .8;
export const GRAZED = .2;
const R = 165, POWER = 2.2, STUN = .45, FLUNG = 14;
export const HOTTEST = 4;
const WIDER = 16, STRONGER = .25, HOLDS = 4, COOLS = 1;
const LOOSE = [POSE.back];

export function dash(room, h) {
	const s = h.arsenalState;
	if (!s || !h.arsenal.smithAnvil) return;
	const keep = Math.min(2, h.smithy?.paths?.smithAnvil ?? 0);
	if (keep && s.smithAnvil) {
		(s.oldAnvils ??= []).push(s.smithAnvil);
		if (s.oldAnvils.length > keep) s.oldAnvils.shift();
	}
	s.smithAnvil = { ...position(h), born: room.time, rang: -9, heat: 0 };
	room.fx.push(['forgefx', h.pid, 32, round(h.x), round(h.y)]);
}

// How hot it is now: it keeps the heat for a while, then loses it step by step.
export const heat = (q, now) => Math.max(0, q.heat - Math.max(0, Math.ceil((now - q.rang - HOLDS) / COOLS)));
export const radius = (c, n = 0) => (R + WIDER * n) * Math.sqrt(c.area);

function edge(a, b, p) {
	const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(.0001, dx * dx + dy * dy)));
	return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
}

// The head has gone from `a` to `b`. `once` is the throw it belongs to: one throw, one ring.
export function struck(c, a, b, once, power, pad = HEAD * c.area, boss = AIMED) {
	let hit = false;
	for (const q of [c.s.smithAnvil, ...(c.s.oldAnvils ?? [])]) {
		if (ringIron(c, a, b, once, power, pad, boss, q)) hit = true;
	}
	return hit;
}

function ringIron(c, a, b, once, power, pad, boss, q) {
	const { room, h, s, b: gear } = c, now = room.time;
	if (!q || once?.irons?.has(q) || now - q.rang < PAUSE || edge(a, b, q) > pad + CLOSE) return false;
	if (once) (once.irons ??= new Set()).add(q);
	if (h.smithy?.paths?.smithAnvil === 3 && !once?.anvilCast && now >= (q.castAt ?? 0)) {
		q.cast = c;
		q.castAt = now + .8;
	}
	const n = gear.smithHeat ? heat(q, now) : 0;
	// It belongs to the spot, not to the iron: the next dash takes the anvil away, the ring still runs out.
	(s.smithWaves ??= []).push({ x: q.x, y: q.y, at: now, r: radius(c, n), src: splash(c, 'smithAnvil'), power: power * POWER * (1 + STRONGER * n), boss, hit: new Set(), flung: 0 });
	q.rang = now;
	q.heat = gear.smithHeat ? Math.min(HOTTEST, n + 1) : 0;
	count(h, 'smithAnvil');
	if (n) count(h, 'smithHeat');
	// Время контакта в мс остаётся у волны, даже если до снимка произойдёт новый рывок.
	room.fx.push(['forgefx', h.pid, 30, round(q.x), round(q.y), round(radius(c, n)), n, round(now * 1000)]);
	room.breakAround(q.x, q.y, radius(c, n), h);
	return true;
}

export function step(c, api) {
	const { room, h, s } = c, now = room.time;
	for (const q of [s.smithAnvil, ...(s.oldAnvils ?? [])]) if (q?.cast) {
		api.fire(q.cast, q, 'anvil', q.cast.mul);
		q.cast = null;
	}
	if (!s.smithWaves?.length) return;
	for (const w of s.smithWaves) {
		const far = w.r * Math.min(1, (now - w.at) / WAVE);
		for (const e of room.grid.query(w.x, w.y, far + room.maxEnemyR, [])) {
			if (e.dead || w.hit.has(e.id) || distance(w, e) > far + e.r * .5) continue;
			w.hit.add(e.id);
			// Pushed off its feet away from the anvil, the rest only reel.
			if (w.flung < FLUNG && free(e, h, now, LOOSE) && fling(c, e, angle(w, e), 30, .2, .4)) w.flung++;
			const dealt = room.hurtEnemy(e, w.power * (e.boss ? w.boss : 1), h, w.src) > 0;
			if (dealt && !e.dead && !e.boss && !e.hold && !(e.windT > 0) && !e.outpost && !e.caravan) room.stun(e, STUN);
		}
	}
	s.smithWaves = s.smithWaves.filter(w => now - w.at < WAVE);
}

export function row(s) {
	return ironRow(s.smithAnvil);
}

export function ironRow(q) {
	return q ? [round(q.born * 100), round(q.x), round(q.y), round(Math.max(0, q.rang) * 100), q.heat] : 0;
}
