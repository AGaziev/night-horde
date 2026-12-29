// #687 «Застава» and «С ноги». A gate of shields between a hero who has just stopped and the thickest
// side of the horde. Bodies climb it in a heap, the owner's shoulder swings both leaves.
import { ordinary } from './evo-common.js';
import { held, heldBy, release } from './evo-puppet.js';
import { castLamp, count } from './arsenal-effects.js';
import { distance, point, position, round } from './smithy-native.js';
import { RUN, bowl, free, hit, light, loose, PRESS, spark, take, tumble } from './evo-knight-body.js';

const HALF = 120, AHEAD = 66, SEE = 260, WAIT = 200;
const STOP = .18, EVERY = 1, APART = 40;
const HOLD = 3, HARD = 5, HARD_DOOR = 8;
const COLUMN = 24, LAYERS = 3, HEAP = 27;
const RUSH = 230, RUSHERS = 12;
const KICK = 145; // how deep behind the leaves the blow still reaches
const OPEN = .36, AGAIN = .9; // the leaves slam back, the next kick after that

const across = (g, p) => (p.x - g.x) * g.nx + (p.y - g.y) * g.ny;
const along = (g, p) => (p.y - g.y) * g.nx - (p.x - g.x) * g.ny;
const spot = (g, s, u) => ({ x: g.x + g.nx * s - g.ny * u, y: g.y + g.ny * s + g.nx * u });

// The thickest sector out of sixteen. The mean point of a ring of enemies would show into the empty middle.
// With no ordinary body around the gate stands up against the nearest big one.
function thickest({ room, h }, r) {
	const now = room.time, back = Math.atan2(-h.mvy, -h.mvx), list = [];
	let big = null, near = Infinity;
	for (const e of room.grid.query(h.x, h.y, r + room.maxEnemyR, [])) {
		const d = distance(h, e), a = Math.atan2(e.y - h.y, e.x - h.x);
		if ((e.boss || e.elite || e.champion) && !e.dead && !e.outpost && !e.caravan && d - e.r < Math.min(r, near)) { near = d - e.r; big = a; }
		if (d > r || !ordinary(e, now)) continue;
		list.push([a, (1 - d / 300) * (Math.cos(a - back) > 0 ? 2 : 1)]);
	}
	let best = null, most = 0;
	for (let i = 0; i < 16; i++) {
		const a = i * Math.PI / 8;
		let sum = 0;
		for (const [b, w] of list) { const k = Math.cos(b - a); if (k > .64) sum += w * k; }
		if (sum > most) { most = sum; best = a; }
	}
	return best ?? big;
}

function shut(c, v, a) {
	const { room, h } = c, now = room.time, at = point(h, a, AHEAD);
	if (v.gate) fold(c, v, 0, true);
	const g = v.gate = { lamp: c.lamp, at: now, x: at.x, y: at.y, a, nx: Math.cos(a), ny: Math.sin(a), until: now + HARD, hard: now + HARD,
		touched: false, big: new Map(), door: null, scan: 0 };
	v.gateFrom = position(h);
	count(h, 'outpost');
	// Whoever has slipped through already flies back out.
	for (const e of room.grid.query(g.x, g.y, HALF + room.maxEnemyR + 20, [])) {
		const s = across(g, e), u = along(g, e);
		if (Math.abs(u) > HALF || s < -AHEAD - 8 || s > e.r + 10 || e.hold || !light(e, now)) continue;
		tumble(c, e, spot(g, 46 + (e.id % 3) * 14, u * 1.1), { air: .26, lie: .35 });
	}
}

function press(c, g, e, side) {
	const list = held(c.h, 'press').filter(o => o.hold.data.g === g && o.hold.data.side === side);
	if (list.length >= HEAP) return false;
	const u = along(g, e), want = Math.max(-4, Math.min(4, Math.round(u / COLUMN)));
	let col = want, layer = LAYERS, best = Infinity;
	for (let k = -4; k <= 4; k++) {
		const n = list.reduce((m, o) => m + +(o.hold.data.col === k), 0), cost = Math.abs(k - want) + n * 1.6;
		if (n < LAYERS && cost < best) { best = cost; col = k; layer = n; }
	}
	const q = take(c, e, 'press', HARD_DOOR + 1, [PRESS, layer, side], {
		debt: false, data: { g, side, col, layer },
		move(b, dt) {
			const to = spot(g, side * (16 + layer * 13), col * COLUMN + (b.id % 5 - 2) * 2);
			const d = distance(b, to), k = Math.min(1, 190 * dt / Math.max(d, .01));
			b.x += (to.x - b.x) * k;
			b.y += (to.y - b.y) * k;
		},
	});
	if (!q) return false;
	if (!g.touched) {
		g.touched = true;
		g.until = Math.min(g.hard, c.room.time + HOLD);
	}
	return true;
}

function block(c, v, g) {
	const { room, h } = c, now = room.time;
	for (const e of room.grid.query(g.x, g.y, HALF + room.maxEnemyR + 16, [])) {
		if (e.dead || e.hold && !heldBy(e, h, 'rush') || e.outpost || e.caravan) continue;
		const s = across(g, e), u = along(g, e), reach = e.r + 9;
		if (Math.abs(s) > reach || Math.abs(u) > HALF + e.r * .4) continue;
		const side = s >= 0 ? 1 : -1;
		if (e.boss) {
			hit(c, e, 1.2, 'outpost');
			spark(c, 11, g);
			fold(c, v, -side);
			return;
		}
		if (light(e, now) && press(c, g, e, side)) continue;
		if (e.elite || e.champion || e.def.special || e.def.body || ordinary(e, now) && !light(e, now)) {
			if (!g.big.has(e.id)) {
				g.big.set(e.id, now);
				hit(c, e, .8, 'outpost');
				if (e.dead) continue;
			}
			if (now - g.big.get(e.id) > .85) continue; // pushes through, only once
			room.stun(e, .1);
		} else if (!(e.windT > 0)) {
			const slide = Math.sign(u || 1) * 40 / 30;
			e.x -= g.ny * slide;
			e.y += g.nx * slide;
		}
		e.x += g.nx * (side * reach - s);
		e.y += g.ny * (side * reach - s);
	}
}

// Whoever chases the knight through the gate breaks into it instead of flowing round: even three make a heap.
function rush(c, v, g) {
	const { room, h } = c, now = room.time, side = across(g, h) > 0 ? -1 : 1, mid = spot(g, side * RUSH / 2, 0);
	g.scan = now + .15;
	let n = held(h, 'rush').length;
	for (const e of room.grid.query(mid.x, mid.y, RUSH * .75 + room.maxEnemyR, [])) {
		if (n >= RUSHERS) return;
		const s = across(g, e) * side, u = along(g, e);
		if (s < 12 || s > RUSH || Math.abs(u) > HALF + 50 || !free(e, now)) continue;
		n += +!!take(c, e, 'rush', 1.6, [RUN], { ghost: false, debt: false, calm: false, move(b) {
			if (v.gate !== g || g.door && !g.door.back || across(g, h) * side > 0) return release(b);
			const to = spot(g, side * 8, Math.max(-100, Math.min(100, along(g, b))));
			return { x: to.x - b.x, y: to.y - b.y, speed: Math.min(210, Math.max(120, b.speed * 1.5)) };
		} });
	}
}

// The leaves drop flat onto the side where the heap is and take it down with them.
// `hasty`: a new gate is already going up, the old one must not stand across it.
function fold(c, v, to = 0, hasty = false) {
	const { room, h } = c, now = room.time, g = v.gate, list = held(h, 'press').filter(e => e.hold.data.g === g);
	c = castLamp(c, g.lamp);
	const dir = to || Math.sign(list.reduce((s, e) => s + e.hold.data.side, 0)) || 1;
	for (const e of list) {
		const { side, layer } = e.hold.data, u = along(g, e);
		// The others lose their support and lie down on the shields.
		const s = side === dir ? 74 + layer * 26 + e.id % 3 * 8 : 14 + layer * 16;
		tumble(c, e, spot(g, dir * s, u * 1.12 + (e.id % 7 - 3) * 5), { air: .3, lie: .9, harm: .8, from: 'outpost',
			land: b => { spark(c, 12, b); if (side === dir) bowl(c, b, 28, 1, 'outpost'); } });
	}
	for (const e of room.grid.query(g.x, g.y, HALF + 40 + room.maxEnemyR, [])) {
		const s = across(g, e) * dir, u = along(g, e);
		if (s < 0 || s > 58 + e.r || Math.abs(u) > HALF || !loose(e, h, now) || heldBy(e, h, 'press')) continue;
		tumble(c, e, spot(g, dir * (74 + e.id % 4 * 8), u * 1.12), { air: .26, lie: .8, harm: .6, from: 'outpost' });
	}
	v.gate = null;
	v.gateFrom = null; // the same place is free again
	spark(c, 10, g, round(g.a * 100), dir, +hasty);
}

const heading = (old, h) => { const l = distance(old, h) || 1; return { x: (h.x - old.x) / l, y: (h.y - old.y) / l }; };
const canKick = (g, now) => g && now - g.at > .3 && !(g.door && now < g.door.at + OPEN + AGAIN);

// The first step after a stop goes into the leaves instead of the native bash.
export function kickAhead(c, v, old) {
	const { h, b, room } = c, g = v.gate;
	if (!b.knightDoor || !canKick(g, room.time)) return false;
	const d = heading(old, h), k = d.x * g.nx + d.y * g.ny, s = across(g, h);
	// Two keys are never pressed in the same tick, the very first step is often askew.
	if (Math.abs(k) < .2 || s * k > 0 || Math.abs(s) > AHEAD + 50 || Math.abs(along(g, h)) > HALF) return false;
	v.strongUntil = room.time + 1;
	return true;
}

function kick(c, v, g, old) {
	const { room, h } = c, now = room.time;
	const d = heading(old, h), k = d.x * g.nx + d.y * g.ny, s = across(g, h), dir = Math.sign(k);
	if (Math.abs(k) < .5 || s * dir < -40 || s * dir > 12 || Math.abs(along(g, h)) > HALF - 4) return;
	g.door = { at: now, dir, back: false };
	g.hard = g.at + HARD_DOOR;
	g.until = Math.min(g.hard, Math.max(g.until, now + 2.5));
	const far = v.strongUntil > now ? 175 : 135, a = Math.atan2(g.ny * dir, g.nx * dir);
	count(h, 'knightDoor');
	for (const e of room.grid.query(g.x, g.y, 200 + room.maxEnemyR, [])) {
		if (e.dead || e.outpost || e.caravan) continue;
		const out = across(g, e) * dir, u = along(g, e);
		if (out < -14 || out > KICK + e.r || Math.abs(u) > HALF + 14) continue;
		if (loose(e, h, now)) {
			const q = heldBy(e, h, 'press');
			if (q && q.data.side !== dir) continue; // these wait for the slam
			const fan = a + dir * u / HALF * .75, len = far + e.id % 5 * 12 - out * .3;
			tumble(c, e, point(e, fan, len), { air: .42 + (e.id % 4) * .03, lie: 1, harm: 1.2, from: 'knightDoor', high: true,
				land: b => { spark(c, 12, b); bowl(c, b, 30, 1, 'knightDoor'); } });
		} else if (e.boss) hit(c, e, 1.4, 'knightDoor');
		else if (!e.hold && !(e.windT > 0)) {
			hit(c, e, 1.2, 'knightDoor');
			if (e.dead) continue;
			room.knock(e, g.x - g.nx * dir * 60, g.y - g.ny * dir * 60, 40);
			room.stun(e, .4);
		}
	}
}

function slam(c, g) {
	const { room, h } = c, now = room.time, { dir } = g.door;
	g.door.back = true;
	for (const e of room.grid.query(g.x, g.y, 160 + room.maxEnemyR, [])) {
		const back = -across(g, e) * dir, u = along(g, e);
		if (back < -10 || back > 62 + e.r || Math.abs(u) > HALF + 6 || !loose(e, h, now)) continue;
		tumble(c, e, spot(g, -dir * (back + 74), u * 1.25), { air: .3, lie: .7, harm: .7, from: 'knightDoor',
			land: b => spark(c, 12, b) });
	}
}

export function gateStep(c, v, old, len) {
	const { room, h, b, s } = c, now = room.time;
	if (!b.outpost) return;
	if (len > .01) v.shut = false;
	const still = s.still >= STOP - 1e-8 && h.lastPosStill !== false && now - h.lastPosT < .3 && !h.dash && !h.dashPath &&
		!(now - v.dashAt < .35);
	if (still && !v.shut && !(v.gate && now - v.gate.at < EVERY) && !(v.gateFrom && distance(h, v.gateFrom) < APART)) {
		// The first look reaches further. After that an empty stop waits for the first guest.
		const a = thickest(c, s.still < STOP + .1 ? SEE : WAIT);
		if (a !== null) {
			shut(c, v, a);
			v.shut = true;
		}
	}
	const g = v.gate;
	if (!g) return;
	c = castLamp(c, g.lamp);
	if (now >= g.until) return fold(c, v);
	if (b.knightDoor && len > .01 && canKick(g, now)) kick(c, v, g, old);
	if (g.door && !g.door.back) {
		if (now >= g.door.at + OPEN) slam(c, g);
		return;
	}
	if (now >= g.scan) rush(c, v, g);
	block(c, v, g);
}

// A charging body meets the closed gate: where, or null.
export function gateHit(v, from, to) {
	const g = v.gate;
	if (!g || (g.door && !g.door.back)) return null;
	const p = across(g, from), q = across(g, to);
	if (p * q > 0 || p === q) return null;
	const k = p / (p - q), at = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
	return Math.abs(along(g, at)) <= HALF ? spot(g, Math.sign(p || 1) * 14, along(g, at)) : null;
}

export function gateShot(room, h, shot, radius, start, step, ox, oy) {
	const g = h.arsenalState?.evo?.gate;
	if (!g || shot.pct || shot.outpost || shot.caravan || (shot.from !== 'spitter:shot' && shot.from !== 'sniper:shot')) return null;
	if (g.door && !g.door.back) return null;
	const from = { x: ox, y: oy }, to = { x: ox + shot.vx * step, y: oy + shot.vy * step };
	const p = across(g, from), q = across(g, to), pad = Math.sign(p) * Math.min(Math.abs(p), radius + 5);
	if (p === q || (p - pad) * (q - pad) > 0) return null;
	const k = (p - pad) / (p - q);
	const at = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
	if (k < 0 || k > 1 || Math.abs(along(g, at)) > HALF + radius) return null;
	return { at: start + step * k, resolve() {
		if (h.arsenalState?.evo?.gate !== g) return false;
		spark({ room, h }, 13, at);
		return true;
	} };
}

// [start, x, y, angle, end, kick start, kick side, bodies]
export function gateRow(v) {
	const g = v.gate;
	if (!g) return 0;
	return [round(g.at * 100), round(g.x), round(g.y), round(g.a * 100), round(g.until * 100),
		g.door ? round(g.door.at * 100) : 0, g.door ? g.door.dir : 0];
}
