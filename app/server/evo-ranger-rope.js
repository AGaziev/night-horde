// #762 «Сноп» and «Удавка». One knife of the throw carries a rope. It holds the first body, the other
// end stays in the hand: whoever the taut rope touches is pressed to the first one. A few steps away
// tighten the knot. The rope is a thin sector between two places of the hero, no closed loop is looked for.
import { movingCircleImpact } from '../public/shared/combat-geometry.js';
import { angle, distance, position, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';
import { brute } from './evo-common.js';
import { hold, heldBy, loose, pass, release } from './evo-puppet.js';

export const SHEAF = 'rangerSheaf';
const THROW = 240, SPEED = 620, REST = 6, MISS = 2, PACK = 3, PATIENCE = 2.5;
const TAUT = 5.5, LEAVE = 55, LONG = 340, MOST = 24, PRESS = .42, STEP = 11.5;
const TIED = 3, SHARE = .5, KNOT = .5, SNAP = .5, LEAST = .25;
// The noose bites harder with every notch: the last jerk is the one that ends it.
const NOTCH = 30, CUTS = [.4, .5, .6, .8, 2.2], NOTCHES = CUTS.length;
const FLY = 0, LINE = 1, BOUND = 2;
const cs = t => round(100 * t);
// The end must be seen: distances to the sheaf are measured along the frame of 1280×720 and never get to its edge.
const EDGE = 470, sight = (q, h) => Math.hypot(h.x - q.x, (h.y - q.y) * 16 / 9);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const big = e => !!(e.boss || e.elite || e.champion);
const power = c => c.power * (c.b.teeth ? .78 : 1);

export function reset(s) {
	s.rangerSheaf = null;
}

// The sturdiest body in reach, among equals the one with the thickest crowd around. Nobody ties an elite or a boss.
function anchor(room, h) {
	const all = room.grid.query(h.x, h.y, THROW, []).filter(e => !e.hold && loose(e, room.time) && distance(e, h) < THROW);
	let best = null, top = -Infinity;
	for (const e of all) {
		let v = brute(e) ? 100 : 0;
		for (const o of all) if (distance(e, o) < 90) v++;
		if (distance(e, h) < 70) v -= 4;
		if (v > top) { top = v; best = e; }
	}
	return best;
}

export function launch(c) {
	const { room, h, s } = c, now = room.time;
	if (s.rangerSheaf || now < (s.rangerRopeAt ?? 0)) return;
	const e = anchor(room, h);
	if (!e) return;
	// The knife waits a little for a pack: there is nobody to tie to a lonely body.
	const pack = room.grid.query(e.x, e.y, 130, []).filter(o => o !== e && !o.hold && loose(o, now) && distance(o, e) < 130).length;
	s.rangerSeen ??= now;
	if (pack < PACK && now - s.rangerSeen < PATIENCE) return;
	s.rangerSeen = null;
	s.rangerSheaf = { mode: FLY, at: now, since: now, until: now + distance(e, h) / SPEED, e, x: e.x, y: e.y, turn: 0, notch: 0, jolt: 0, bodies: [], hit: new Map(), hp: new Map() };
	count(h, 'rangerRope');
}

function next(q, mode, now, until) {
	q.mode = mode;
	q.since = now;
	q.until = until;
}

function stick(c, q) {
	const { room, h } = c, { e } = q, now = room.time;
	if (e.dead || !hold(room, h, e, SHEAF, TAUT + TIED + 1, { any: true, ghost: true })) return drop(c, q, .6);
	room.hurtEnemy(e, power(c), h, effectSource(c.src, SHEAF));
	next(q, LINE, now, now + TAUT);
	q.a = angle(q, h);
	q.near = distance(q, h);
	room.fx.push(['forgefx', h.pid, 20, round(q.x), round(q.y)]);
}

function drop(c, q, rest) {
	const { room, h, s } = c;
	for (const e of [q.e, ...q.bodies]) if (heldBy(e, h, SHEAF)) release(e);
	s.rangerSheaf = null;
	s.rangerRopeAt = room.time + rest;
}

// Pressed to the first body: goes along with the rope and slides down it into its own place.
function gather(c, q, e) {
	const { room, h } = c, now = room.time, i = q.bodies.length + 1;
	const r = distance(q, e), a = angle(q, e), turn = q.turn, sr = 8 + STEP * Math.sqrt(i), sa = i * 2.4;
	const ok = hold(room, h, e, SHEAF, TAUT + TIED + 1, { any: true, ghost: true, debt: false, move(body) {
		const k = Math.min(1, (room.time - now) / PRESS), u = k * k * (3 - 2 * k), b = a + q.turn - turn;
		body.x = q.x + Math.cos(b) * r * (1 - u) + Math.cos(sa) * sr * u;
		body.y = q.y + Math.sin(b) * r * (1 - u) + Math.sin(sa) * sr * .75 * u;
	} });
	if (!ok) return;
	q.bodies.push(e);
	count(h, 'rangerTied');
}

function sweep(c, q, old) {
	const { room, h } = c, now = room.time, d = distance(q, h), a = angle(q, h), turn = wrap(a - q.a), side = Math.sign(turn), from = q.a;
	q.turn += turn;
	q.a = a;
	// Running along the rope touches nobody with it.
	if (d < 40 || Math.abs(turn) * d < .3 * distance(old, h)) return;
	for (const e of room.grid.query((q.x + h.x) / 2, (q.y + h.y) / 2, d / 2 + room.maxEnemyR, [])) {
		if (e === q.e || e.dead || e.outpost || e.caravan || e.hold) continue;
		const r = distance(q, e), pad = (e.r + 5) / Math.max(20, r), off = wrap(angle(q, e) - from) * side;
		if (r > d + e.r || off < -pad || off > Math.abs(turn) + pad) continue;
		if (loose(e, now)) {
			if (q.bodies.length < MOST) gather(c, q, e);
		} else if (big(e) && !(q.hit.get(e) > now)) {
			q.hit.set(e, now + .8);
			room.hurtEnemy(e, power(c), h, effectSource(c.src, SHEAF));
			// The rope slides off over the head of the big one.
			room.fx.push(['forgefx', h.pid, 24, round(e.x), round(e.y), round(100 * a), side]);
		}
	}
}

function tie(c, q) {
	const { room, h, s } = c, now = room.time, src = effectSource(c.src, SHEAF);
	next(q, BOUND, now, now + TIED);
	s.rangerRopeAt = now + REST;
	q.near = sight(q, h);
	q.jolt = now;
	count(h, SHEAF);
	room.fx.push(['forgefx', h.pid, 21, round(q.x), round(q.y), q.bodies.length]);
	// The first body was kept alive for the rope. From now on every blow lands at once.
	if (heldBy(q.e, h, SHEAF)) pass(q.e, h, SHEAF, TIED + 1, { any: true, ghost: true, debt: false });
	wound(c, q, KNOT, src);
}

export const tied = q => (q.e.dead ? q.bodies : [q.e, ...q.bodies]);

// One blow for everybody is one number over the sheaf: two dozen of them would hide it.
function strike(c, q, blows, src) {
	const { room, h } = c, from = room.fx.length;
	let sum = 0;
	for (const [e, dmg] of blows) if (!e.dead) room.hurtEnemy(e, dmg, h, src);
	for (const f of room.fx.splice(from)) f[0] === 'hit' ? sum += f[3] : room.fx.push(f);
	if (sum) room.fx.push(['hit', round(q.x), round(q.y - 34), round(sum)]);
	remember(q);
}

const wound = (c, q, k, src) => strike(c, q, tied(q).map(e => [e, power(c) * k]), src);

function remember(q) {
	q.hp.clear();
	for (const e of tied(q)) if (!e.dead) q.hp.set(e, e.hp);
}

// The strongest blow of the tick reaches everyone tied by half. Only one, or a blade
// that goes through the whole sheaf would multiply itself by its size.
function share(c, q) {
	let most = 0;
	const lost = new Map();
	for (const [e, hp] of q.hp) {
		const v = hp - Math.max(0, e.dead ? 0 : e.hp);
		lost.set(e, v);
		most = Math.max(most, v);
	}
	most *= SHARE;
	if (most < .01) return;
	strike(c, q, [...lost].filter(([, v]) => v < most).map(([e, v]) => [e, most - v]), effectSource(c.src, SHEAF));
	if (c.room.time - q.jolt > .2) q.jolt = c.room.time;
}

// «Удавка»: every few steps away is one more notch, and the noose cuts all of them at once.
function tighten(c, q) {
	const { room, h } = c, d = sight(q, h);
	q.near = Math.min(q.near, d);
	if (d < q.near + NOTCH && d < EDGE) return;
	q.near += NOTCH;
	q.notch++;
	q.jolt = room.time;
	q.until = Math.max(q.until, room.time + .5);
	count(h, 'rangerNoose');
	room.fx.push(['forgefx', h.pid, 22, round(q.x), round(q.y), q.notch]);
	wound(c, q, CUTS[q.notch - 1], effectSource(c.src, 'rangerNoose'));
	if (q.notch >= NOTCHES) q.until = room.time + .12;
}

export function tick(c, dt, old) {
	const { room, h, s, b } = c, q = s.rangerSheaf, now = room.time;
	if (!q) return;
	if (!q.e.dead) { q.x = q.e.x; q.y = q.e.y; }
	if (q.mode === FLY) {
		if (now >= q.until) stick(c, q);
		return;
	}
	q.bodies = q.bodies.filter(e => !e.dead && heldBy(e, h, SHEAF));
	if (q.mode === LINE) {
		sweep(c, q, old);
		const d = distance(q, h), lost = q.e.dead || !heldBy(q.e, h, SHEAF);
		q.near = Math.min(q.near, d);
		if (lost || now >= q.until || d > LONG || sight(q, h) > EDGE || q.bodies.length >= MOST || q.bodies.length && d > q.near + LEAVE)
			q.bodies.length ? tie(c, q) : drop(c, q, MISS);
		return;
	}
	share(c, q);
	q.bodies = q.bodies.filter(e => !e.dead);
	if (b.rangerNoose && q.notch < NOTCHES) tighten(c, q);
	const alive = tied(q).some(e => !e.dead), far = !b.rangerNoose && now >= q.since + LEAST && sight(q, h) > EDGE;
	if (alive && now < q.until && !far) return;
	// The last jerk of «Удавка» has already ended it.
	if (alive && q.notch < NOTCHES) wound(c, q, SNAP, effectSource(c.src, SHEAF));
	room.fx.push(['forgefx', h.pid, 23, round(q.x), round(q.y), q.bodies.length]);
	drop(c, q, 0);
	s.rangerRopeAt = Math.max(now, q.since + REST);
}

// За уже затянутым снопом можно укрыться от обычной стрелы или плевка.
export function shot(room, h, projectile, radius, start, step, ox, oy) {
	const q = h.arsenalState?.rangerSheaf;
	if (q?.mode !== BOUND || (projectile.from !== 'sniper:shot' && projectile.from !== 'spitter:shot')) return null;
	const x = ox + projectile.vx * step, y = oy + projectile.vy * step;
	let first = Infinity;
	for (const e of tied(q)) {
		if (e.dead || !heldBy(e, h, SHEAF)) continue;
		const hit = movingCircleImpact(ox, oy, x, y, e.x, e.y, e.x, e.y, radius + e.r);
		if (hit !== null) first = Math.min(first, hit);
	}
	if (!Number.isFinite(first)) return null;
	return { at: start + first * step, resolve() {
		count(h, 'rangerCover');
		return true;
	} };
}

// mode: 0 the knife flies, 1 the rope is taut, 2 tied. Notches: -1 without «Удавка». The line itself is drawn whole by the client.
export const sheafRow = s => {
	const q = s.rangerSheaf;
	return q ? [q.mode, cs(q.since), cs(q.until), q.e.dead ? 0 : q.e.id, round(q.x), round(q.y), cs(q.turn), s.gear?.rangerNoose ? q.notch : -1, cs(q.jolt), ...q.bodies.map(e => e.id)] : 0;
};
