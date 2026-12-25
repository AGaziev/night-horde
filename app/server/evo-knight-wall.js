// #761 «Застава» and «Обвал». A stop puts three tall shields between the hero and the thickest side of
// the horde. Running through them tears them off the ground and they fly flat over whoever stands there.
import { ordinary } from './evo-common.js';
import { held, heldBy } from './evo-puppet.js';
import { count } from './arsenal-effects.js';
import { distance, point, position, round } from './smithy-native.js';
import { free, hit, light, spark, tumble } from './evo-knight-body.js';

const HALF = 85, AHEAD = 66, SEE = 260, WAIT = 200;
const STOP = .18, EVERY = 1, APART = 40, LIFE = 5, MANY = 3;
const THROUGH = .85; // a big one leans on the shields for so long, then it is past them
const FAR = 190, FLY = .28, HARM = 1.3;
const LINK = 240; // the flying shields tear off the next wall not further than this
const FALLEN = 16; // of forty led bodies the ram must always find its twenty-four

const across = (g, p) => (p.x - g.x) * g.nx + (p.y - g.y) * g.ny;
const along = (g, p) => (p.y - g.y) * g.nx - (p.x - g.x) * g.ny;
const standing = v => (v.walls ?? []).filter(g => !g.fly);

// The thickest sector out of sixteen. The mean point of a ring of enemies would show into the empty middle.
// With no ordinary body around the wall stands up against the nearest big one.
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

function raise(c, v, a) {
	const { room, h, b } = c, now = room.time, at = point(h, a, AHEAD), old = standing(v);
	for (const g of old.slice(0, Math.max(0, old.length + 1 - (b.knightAvalanche ? MANY : 1)))) drop(c, v, g);
	const g = { at: now, x: at.x, y: at.y, a, nx: Math.cos(a), ny: Math.sin(a), until: now + LIFE, from: position(h), big: new Map(), fly: null };
	(v.walls ??= []).push(g);
	v.raisedAt = now;
	count(h, 'outpost');
	// Whoever stands where the shields come down is pushed out before them.
	for (const e of room.grid.query(g.x, g.y, HALF + room.maxEnemyR + 20, [])) {
		const s = across(g, e);
		if (Math.abs(along(g, e)) <= HALF && s > -AHEAD - 8 && s < e.r + 10 && free(e, now)) { e.knockT = 0; room.knock(e, h.x, h.y, 60); }
	}
}

// Falls down where it stands: its time is over, a boss has walked into it or a newer one takes its place.
function drop(c, v, g, broken = false) {
	v.walls = v.walls.filter(o => o !== g);
	spark(c, 10, g, round(g.a * 100), +broken);
}

function block(c, v, g) {
	const { room, h } = c, now = room.time;
	for (const e of room.grid.query(g.x, g.y, HALF + room.maxEnemyR + 16, [])) {
		if (e.dead || e.hold || e.outpost || e.caravan) continue;
		const s = across(g, e), u = along(g, e), reach = e.r + 9;
		if (Math.abs(s) > reach || Math.abs(u) > HALF + e.r * .4) continue;
		if (e.boss) {
			hit(c, e, 1.2, 'outpost');
			return drop(c, v, g, true);
		}
		if (!light(e, now)) {
			if (e.windT > 0) continue; // a marked attack is never dragged away from its mark
			if (!g.big.has(e.id)) {
				g.big.set(e.id, now);
				hit(c, e, .8, 'outpost');
				if (e.dead) continue;
			}
			if (now - g.big.get(e.id) > THROUGH) continue;
			room.stun(e, .1);
		} else {
			const slide = Math.sign(u || e.id % 2 - .5) * 1.4;
			e.x -= g.ny * slide;
			e.y += g.nx * slide;
		}
		const side = s >= 0 ? 1 : -1;
		e.x += g.nx * (side * reach - s);
		e.y += g.ny * (side * reach - s);
	}
}

// The shields fly along their own axis when they are hit across it, or the way of the blow when it comes from the side.
// A wall torn off by another one goes outwards, at the horde it was put up against, unless the blow comes from there.
function launch(c, v, g, dir) {
	const { room, h, b } = c, now = room.time, k = dir.x * g.nx + dir.y * g.ny;
	const a = k >= (g.pull ? -.3 : .5) ? g.a : k <= -.5 ? g.a + Math.PI : Math.atan2(dir.y, dir.x);
	g.fly = { at: now, a, x: g.x, y: g.y, nx: Math.cos(a), ny: Math.sin(a), last: 0, seen: new Set() };
	count(h, 'outpostFly');
	const w = h.weapons.get(c.id);
	if (w && !v.ram) w.t = 0; // the sword follows at once
	if (!b.knightAvalanche) return;
	const next = follower(v, g.fly);
	if (!next) return;
	next.g.pull = { at: now + Math.min(FLY, next.d / FAR * FLY), x: g.fly.nx, y: g.fly.ny };
	count(h, 'knightAvalanche');
}

// The nearest wall ahead of the flying one. The horde moves round him, so his walls seldom stand in one line.
function follower(v, f) {
	let best = null;
	for (const g of standing(v)) {
		const d = distance(f, g);
		if (!g.pull && across(f, g) > d * .25 && d <= LINK && !(best?.d < d)) best = { g, d };
	}
	return best;
}

function fly(c, g) {
	const { room, h } = c, f = g.fly, now = room.time, u = Math.min(1, (now - f.at) / FLY);
	const to = FAR * u, mid = point(f, f.a, (f.last + to) / 2);
	let fallen = held(h, 'fall').length;
	for (const e of room.grid.query(mid.x, mid.y, HALF + FAR / 2 + room.maxEnemyR, [])) {
		if (e.dead || f.seen.has(e.id) || e.outpost || e.caravan) continue;
		const s = across(f, e), side = along(f, e);
		if (s < f.last - 14 - e.r || s > to + 12 + e.r || Math.abs(side) > HALF + e.r * .5) continue;
		f.seen.add(e.id);
		hit(c, e, HARM, 'outpost');
		if (e.dead || e.boss) continue;
		const down = heldBy(e, h, 'fall');
		if (down || free(e, now) && fallen < FALLEN) {
			const out = point(e, f.a + side / HALF * .35, 62 + e.id % 5 * 8);
			if (tumble(c, e, out, { air: .24, lie: .5, land: b => spark(c, 12, b) })) { fallen += +!down; continue; }
		}
		if (e.hold || e.windT > 0) continue;
		e.knockT = 0;
		room.knock(e, e.x - f.nx * 40, e.y - f.ny * 40, 50);
		room.stun(e, .5);
	}
	f.last = to;
	return u < 1;
}

// Does the step of the knight, or of his bash, go through the shields?
function crossed(g, from, to) {
	const p = across(g, from), q = across(g, to);
	if (p * q > 0 || p === q) return false;
	const k = p / (p - q);
	return Math.abs(along(g, { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k })) <= HALF + 8;
}

export function strikeWalls(c, v, from, to) {
	const l = distance(from, to);
	if (!v.walls || l < .01) return;
	const dir = { x: (to.x - from.x) / l, y: (to.y - from.y) / l };
	for (const g of standing(v)) if (c.room.time - g.at > .1 && crossed(g, from, to)) launch(c, v, g, dir);
}

export function wallStep(c, v, old, len) {
	const { room, h, b, s } = c, now = room.time;
	if (!b.outpost) return;
	if (len > .01) {
		v.shut = false;
		strikeWalls(c, v, old, h);
	}
	const still = s.still >= STOP - 1e-8 && h.lastPosStill !== false && now - h.lastPosT < .3 && !h.dash && !h.dashPath &&
		!(now - v.dashAt < .35);
	if (still && !v.shut && !(now - v.raisedAt < EVERY) && !standing(v).some(g => distance(h, g.from) < APART)) {
		// The first look reaches further. After that an empty stop waits for the first guest.
		const a = thickest(c, s.still < STOP + .1 ? SEE : WAIT);
		if (a !== null) {
			raise(c, v, a);
			v.shut = true;
		}
	}
	for (const g of v.walls ?? []) {
		if (g.pull && !g.fly && now >= g.pull.at) launch(c, v, g, g.pull);
		if (g.fly) { if (!fly(c, g)) v.walls = v.walls.filter(o => o !== g); }
		else if (now >= g.until && !g.pull) drop(c, v, g);
		else block(c, v, g);
	}
}

export function wallShot(room, h, shot, radius, start, step, ox, oy) {
	const v = h.arsenalState?.evo;
	if (!v?.walls?.length) return null;
	const from = { x: ox, y: oy }, to = { x: ox + shot.vx * step, y: oy + shot.vy * step };
	let best = null;
	for (const g of standing(v)) {
		const p = across(g, from), q = across(g, to), pad = Math.sign(p) * Math.min(Math.abs(p), radius + 5);
		if (p === q || (p - pad) * (q - pad) > 0) continue;
		const k = (p - pad) / (p - q);
		const at = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
		if (k < 0 || k > 1 || Math.abs(along(g, at)) > HALF + radius || best?.k <= k) continue;
		best = { g, k, at };
	}
	return best && { at: start + step * best.k, resolve() {
		if (best.g.fly || !h.arsenalState?.evo?.walls?.includes(best.g)) return false;
		spark({ room, h }, 13, best.at);
		return true;
	} };
}

// Seven numbers for every wall: [start, x, y, angle, end, start of the flight, its angle].
export function wallRow(v) {
	if (!v.walls?.length) return 0;
	return v.walls.flatMap(g => [round(g.at * 100), round(g.x), round(g.y), round(g.a * 100), round(g.until * 100),
		g.fly ? round(g.fly.at * 100) : 0, g.fly ? round(g.fly.a * 100) : 0]);
}
