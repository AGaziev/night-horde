// #687 «Сноп» and «Волоком». The hero trails a rope. Closed around a pack, it ties everyone
// into one bundle that hops after him, or is dragged behind as a flail.
import { distance, position, round } from './smithy-native.js';
import { castLamp, count, effectSource } from './arsenal-effects.js';
import { ordinary } from './evo-common.js';
import { clearOfHeroes, hold, heldBy, loose, owe, pass, release } from './evo-puppet.js';
import { movingCircleImpact } from '../public/shared/combat-geometry.js';
import { FALL, HEADS, fall } from './evo-ranger-heads.js';

export const SHEAF = 'rangerSheaf';
const GRAIN = 20, LENGTH = 1200, AGE = 7.5, CLOSE = 95, LOOP = 250, AREA = 8000, MOST = 14;
const PULL = .26, LIFE = 4.2, TOW = 5, LINE = 125, WIDE = 46, ROLL = .42;
const FEW = 3; // a bundle this small does not keep the hand from a new loop
const cs = t => round(100 * t);

function inside(poly, e, pad = 60) {
	let odd = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const a = poly[i], b = poly[j];
		if ((a.y > e.y) !== (b.y > e.y) && e.x < (b.x - a.x) * (e.y - a.y) / (b.y - a.y) + a.x) odd = !odd;
		const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((e.x - a.x) * dx + (e.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
		if ((e.x - a.x - u * dx) ** 2 + (e.y - a.y - u * dy) ** 2 < pad * pad) return true;
	}
	return odd;
}

const area = poly => Math.abs(poly.reduce((a, p, i) => { const q = poly[(i + 1) % poly.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2;

export function reset(s) {
	s.rangerRope = s.rangerSheaf = s.rangerWrap = null;
}

function catchable(e, h, now) {
	if (e.hold) return !!(heldBy(e, h, HEADS) || heldBy(e, h, FALL));
	return loose(e, now);
}

// Runs only when the hero has moved one grain further and an old part of the rope is close.
function close(c, r) {
	const { room, h, s } = c, pts = r.pts, head = pts.at(-1), now = room.time;
	r.glow = 0;
	const near = [];
	for (let i = 0; i < pts.length; i++) {
		if (head.way - pts[i].way < LOOP) break;
		const d = distance(head, pts[i]);
		if (d < 170) near.push([i, d]);
	}
	if (!near.length) return;
	let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
	for (let i = near[0][0]; i < pts.length; i++) {
		x0 = Math.min(x0, pts[i].x); x1 = Math.max(x1, pts[i].x);
		y0 = Math.min(y0, pts[i].y); y1 = Math.max(y1, pts[i].y);
	}
	const x = (x0 + x1) / 2, y = (y0 + y1) / 2;
	const all = room.grid.query(x, y, Math.hypot(x1 - x0, y1 - y0) / 2 + 80, []).filter(e => !e.dead && !e.outpost && !e.caravan);
	let best = null;
	for (let n = 0; n < near.length; n += Math.max(1, Math.floor(near.length / 6))) {
		const [i, d] = near[n], poly = pts.slice(i);
		if (area(poly) < AREA) continue;
		const caught = all.filter(e => inside(poly, e)), small = caught.filter(e => catchable(e, h, now));
		const big = caught.filter(e => !e.hold && !loose(e, now) && (e.boss || e.elite || e.champion || e.ai));
		if (small.length < 2 && !big.length) continue;
		r.glow = 1;
		if (d <= CLOSE && (!best || caught.length > best.count)) best = { count: caught.length, small, big, from: pts[i].at };
	}
	if (best && best.small.length <= FEW && !best.big.some(e => e.boss)) {
		// The loop has touched the edge of a pack. The rope waits for the rest of the circle.
		const out = room.grid.query(h.x, h.y, 320, []).filter(e => !best.small.includes(e) && distance(e, h) < 320 && catchable(e, h, now));
		if (out.length >= 5) return;
	}
	if (best && !(s.rangerSheaf && now - s.rangerSheaf.at < 1)) tie(c, best);
}

function tie(c, { small, big, from }) {
	const { room, h, s, b } = c, now = room.time, src = effectSource(c.src, SHEAF);
	if (s.rangerSheaf) burst(c, s.rangerSheaf);
	s.rangerRope = null;
	const mid = small.length ? { x: small.reduce((a, e) => a + e.x, 0) / small.length, y: small.reduce((a, e) => a + e.y, 0) / small.length } : position(big[0]);
	const at = clearOfHeroes(room, mid, 90);
	small.sort((p, q) => distance(p, mid) - distance(q, mid));
	const q = { lamp: c.lamp, at: now, x: at.x, y: at.y, vx: 0, vy: 0, mode: 0, since: now, hops: 0, jolt: 0, bodies: [], seen: new Map(), hit: new Map(), line: 0,
		tow: !!b.rangerTow, boss: b.rangerTow ? null : big.find(e => e.boss) ?? null, until: now + PULL + (b.rangerTow ? TOW : LIFE) };
	// One body beside a boss is no bundle, it only falls.
	const n = big.length && small.length < 2 ? 0 : Math.min(MOST, small.length), wide = (small.length > FEW ? 40 : 30) * Math.min(1, Math.sqrt(n / 9));
	const own = c.power * (b.teeth ? .78 : 1);
	for (const e of small) {
		const i = q.bodies.length;
		if (i >= n) { fall(room, h, e, .8); continue; }
		const r = wide * Math.sqrt((i + .4) / n), a = i * 2.4, slot = { x: Math.cos(a) * r, y: Math.sin(a) * r * .72 }, start = position(e);
		const opts = { any: true, ghost: true, move(body) {
			const k = Math.min(1, (room.time - q.at) / PULL), u = k * k;
			body.x = start.x + (q.x + slot.x - start.x) * u;
			body.y = start.y + (q.y + slot.y - start.y) * u;
		} };
		if (!(e.hold ? pass(e, h, SHEAF, 12, opts) : hold(room, h, e, SHEAF, 12, opts))) continue;
		e.rootT = 0;
		q.bodies.push(e);
	}
	for (const e of big) {
		room.hurtEnemy(e, own * 3, h, src);
		if (!e.dead && (e.boss || e.elite && !s.rangerWrap?.e.boss)) s.rangerWrap = { e, until: now + 4 };
		room.fx.push(['forgefx', h.pid, 24, round(e.x), round(e.y)]);
		count(h, 'rangerLash');
	}
	count(h, SHEAF);
	count(h, 'rangerTied', q.bodies.length);
	room.fx.push(['forgefx', h.pid, 20, round(q.x), round(q.y), cs(from), q.bodies.length]);
	if (q.bodies.length) s.rangerSheaf = q;
}

// The lace breaks: everyone flies apart, the doomed fall there.
function burst(c, q) {
	const { room, h, s } = c, spin = Math.random() * 6;
	s.rangerSheaf = null;
	room.fx.push(['forgefx', h.pid, 22, round(q.x), round(q.y), q.bodies.length]);
	const crowd = room.grid.query(q.x, q.y, 80 + room.maxEnemyR, []).filter(e => ordinary(e, room.time) && !e.hold && distance(e, q) < 80);
	q.bodies.forEach((e, i) => {
		if (e.dead || !heldBy(e, h, SHEAF)) return;
		const a = spin + i * 2.4, from = position(e), at = room.time, r = 62 + 26 * (i % 3);
		const to = clearOfHeroes(room, { x: q.x + Math.cos(a) * r, y: q.y + Math.sin(a) * r * .8 }, 70);
		pass(e, h, FALL, 2, { any: true, ghost: true, data: { at, flung: true }, move(body) {
			const k = Math.min(1, (room.time - at) / .3);
			body.x = from.x + (to.x - from.x) * k;
			body.y = from.y + (to.y - from.y) * k;
			if (k < 1) return;
			release(body);
			if (!body.dead) fall(room, h, body, .6);
		} });
	});
	for (const e of crowd) {
		const l = distance(e, q) || 1;
		fall(room, h, e, .8, { x: (e.x - q.x) / l * 46, y: (e.y - q.y) / l * 46 });
	}
}

// One knock is felt by all: the strongest blow of the tick reaches everyone tied by half.
// Only one, or a blade that pierces the whole bundle would multiply itself by its size.
function share(c, q) {
	const { room, h } = c, got = new Map();
	let strongest = 0, origins;
	for (const e of q.bodies) {
		const hits = [];
		let total = 0;
		for (const hit of e.hold.owed ?? []) {
			const damage = hit.dmg - (q.seen.get(hit) ?? 0);
			if (damage > 0) hits.push([hit.src, damage]);
			total += damage;
		}
		got.set(e,total);
		if (total > strongest) { strongest = total; origins = hits; }
	}
	const most = strongest * .5;
	if (most < .01) return;
	// В один такт могли попасть разные герои. Передаём доли каждого источника.
	const shares = new Map();
	for (const [origin, damage] of origins) {
		const flags = (origin?.lampBoost ? 1 : 0) | (origin?.bossItem ? 2 : 0);
		shares.set(flags, (shares.get(flags) ?? 0) + damage);
	}
	for (const [flags, damage] of shares) {
		const src = effectSource({...c.src, lampBoost: !!(flags & 1), bossItem: !!(flags & 2)}, SHEAF);
		const fraction = damage / strongest;
		for (const [e, d] of got) if (d < most) owe(e, (most - d) * fraction, h, src);
		if (q.boss && !q.boss.dead) room.hurtEnemy(q.boss, most * fraction, h, src);
	}
	for (const e of q.bodies) for (const hit of e.hold?.owed ?? []) q.seen.set(hit, hit.dmg);
	if (room.time - q.jolt > .2) q.jolt = room.time;
}

function next(q, mode, now) {
	q.mode = mode;
	q.since = now;
}

function hop(c, q, dt) {
	const { room, h } = c, now = room.time, t = now - q.since;
	if (q.boss && !q.boss.dead) { // a garland behind the boss
		const a = Math.atan2(q.boss.y - h.y, q.boss.x - h.x), x = q.boss.x + Math.cos(a) * (q.boss.r + 34), y = q.boss.y + Math.sin(a) * (q.boss.r + 34);
		q.x += (x - q.x) * Math.min(1, dt * 7);
		q.y += (y - q.y) * Math.min(1, dt * 7);
	}
	if (q.mode === 1 && t >= .15) {
		q.hops++;
		next(q, 2, now);
	} else if (q.mode === 2) {
		const dx = h.x - q.x, dy = h.y - q.y, d = Math.hypot(dx, dy) || 1;
		if (d > 105 && !(q.boss && !q.boss.dead)) {
			const leap = 95 + 1.5 * Math.max(0, Math.min(150, d - 180)); // the one left behind jumps wider
			q.x += dx / d * leap * dt;
			q.y += dy / d * leap * dt;
		}
		if (t < .3) return;
		next(q, q.hops % 3 === 0 && Math.hypot(dx, dy) < 300 ? 3 : 1, now);
		room.fx.push(['forgefx', h.pid, 21, round(q.x), round(q.y), q.mode === 3 ? 1 : 0]);
	} else if (q.mode === 3 && t >= .6) next(q, 1, now);
}

// A sledge on a line. The line only pulls, so the swing of a turn stays with the load.
function drag(c, q, dt) {
	const { room, h } = c, now = room.time, d0 = distance(q, h);
	if (!q.line) q.line = Math.max(LINE, d0);
	q.line = Math.max(LINE, q.line - 420 * dt);
	const keep = .5 ** (dt / .75), old = position(q);
	q.vx *= keep;
	q.vy *= keep;
	q.x += q.vx * dt;
	q.y += q.vy * dt;
	const dx = q.x - h.x, dy = q.y - h.y, d = Math.hypot(dx, dy);
	if (d > q.line) {
		q.x = h.x + dx / d * q.line;
		q.y = h.y + dy / d * q.line;
	}
	const close = Math.hypot(dx / 88, dy / 70);
	if (close < 1) { // it goes round the hero, never over him
		const ux = d > 1 ? dx / d : -1, uy = d > 1 ? dy / d : 0, out = Math.min(d > 1 ? d / close - d : 88, 300 * dt);
		q.x += ux * out;
		q.y += uy * out;
	}
	q.vx = (q.x - old.x) / dt;
	q.vy = (q.y - old.y) / dt;
	const v = Math.hypot(q.vx, q.vy);
	if (v > 430) {
		q.vx *= 430 / v;
		q.vy *= 430 / v;
	}
	mow(c, q, v);
}

function mow(c, q, v) {
	const { room, h, b } = c, now = room.time;
	if (v < 95) return;
	c = castLamp(c, q.lamp);
	const own = c.power * (b.teeth ? .78 : 1), src = effectSource(c.src, 'rangerTow'), ux = q.vx / v, uy = q.vy / v;
	for (const e of room.grid.query(q.x, q.y, WIDE + room.maxEnemyR, [])) {
		if (e.dead || e.hold || distance(e, q) > WIDE + e.r || q.hit.get(e.id) > now) continue;
		q.hit.set(e.id, now + .8);
		if (!ordinary(e, now)) {
			room.hurtEnemy(e, own * (loose(e, now) ? .6 : 1.2), h, src);
			room.fx.push(['forgefx', h.pid, 24, round(e.x), round(e.y)]);
			count(h, 'rangerRam');
			continue;
		}
		const side = Math.sign((e.x - q.x) * -uy + (e.y - q.y) * ux) || 1;
		const px = ux * 40 - uy * side * 52, py = uy * 40 + ux * side * 52, to = clearOfHeroes(room, { x: e.x + px, y: e.y + py }, 60);
		room.hurtEnemy(e, own * .6, h, src);
		if (!e.dead) fall(room, h, e, 1, { x: to.x - e.x, y: to.y - e.y });
		if (now > (q.puff ?? 0)) {
			q.puff = now + .1;
			room.fx.push(['forgefx', h.pid, 23, round(e.x), round(e.y)]);
		}
		count(h, 'rangerMow');
	}
}

export function tick(c, dt, old) {
	const { room, h, s, b } = c, now = room.time, q = s.rangerSheaf;
	if (s.rangerWrap && (s.rangerWrap.e.dead || now > s.rangerWrap.until)) s.rangerWrap = null;
	if (q) {
		q.bodies = q.bodies.filter(e => !e.dead && heldBy(e, h, SHEAF));
		share(c, q);
		const t = now - q.at;
		if (!q.bodies.length) s.rangerSheaf = null;
		else if (t < PULL) { /* everyone is still being pulled together */ }
		else if (q.mode === 0) {
			next(q, q.tow ? 4 : 1, now);
			q.jolt = now;
			room.fx.push(['forgefx', h.pid, 21, round(q.x), round(q.y), 1]);
		} else if (q.mode === 5) { // cut loose, rolls on
			const k = .5 ** (dt / .3);
			q.x += q.vx * dt;
			q.y += q.vy * dt;
			q.vx *= k;
			q.vy *= k;
			mow(c, q, Math.max(100, Math.hypot(q.vx, q.vy)));
			if (now - q.since > ROLL) burst(c, q);
		} else if (now >= q.until) {
			if (q.tow && Math.hypot(q.vx, q.vy) > 60) next(q, 5, now);
			else burst(c, q);
		} else if (q.tow) drag(c, q, dt);
		else hop(c, q, dt);
	}
	if (s.rangerSheaf?.tow && s.rangerSheaf.bodies.length > FEW) { s.rangerRope = null; return; } // the hand is busy
	const r = s.rangerRope ??= { born: now, pts: [{ ...position(old), at: now, way: 0 }], glow: 0 };
	const last = r.pts.at(-1), d = distance(last, h);
	while (r.pts.length > 1 && (now - r.pts[0].at > AGE || last.way - r.pts[0].way > LENGTH)) r.pts.shift();
	if (d < GRAIN) return;
	r.pts.push({ ...position(h), at: now, way: last.way + d });
	close(c, r);
}

// The bundle on the line takes the shots of spitters and buglers with its bodies.
export function shot(room, h, q, radius, start, seconds, ox, oy) {
	const v = h.arsenalState?.rangerSheaf;
	if (!v?.tow || v.mode < 4 || q.from !== 'spitter:shot' && q.from !== 'sniper:shot') return null;
	const at = movingCircleImpact(ox, oy, ox + q.vx * seconds, oy + q.vy * seconds, v.x, v.y, v.x + v.vx * seconds, v.y + v.vy * seconds, radius + 38);
	return at === null ? null : { at: start + at * seconds, resolve() {
		v.jolt = room.time;
		count(h, 'rangerShield');
		return true;
	} };
}

// [time of the oldest point, almost closed]. The client keeps the path itself.
export const ropeRow = s => (s.rangerRope?.pts.length > 1 ? [cs(s.rangerRope.pts[0].at), s.rangerRope.glow, cs(s.rangerRope.born)] : 0);
// mode: 0 pulled together, 1 stands, 2 in the air, 3 has fallen over, 4 on the line, 5 torn off
export const sheafRow = s => {
	const q = s.rangerSheaf;
	return q ? [cs(q.at), round(q.x), round(q.y), q.mode, cs(q.since), cs(q.jolt), ...q.bodies.map(e => e.id)] : 0;
};
export const wrapRow = s => (s.rangerWrap ? [s.rangerWrap.e.id] : 0);
