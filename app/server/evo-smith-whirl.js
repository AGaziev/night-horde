// #687 «Раскрутка», #750 «Два молота». A turn on the run swings the hammer around the smith, a straight
// course throws it into the thickest heap. The second hammer runs opposite and follows into the next heap.
import { angle, distance, point, position, round } from './smithy-native.js';
import { castLamp, count } from './arsenal-effects.js';
import { POSE, fling, free, heap, splash, wrap } from './evo-smith-folk.js';
import { GRAZED, struck } from './evo-smith-anvil.js';

export const TURN = .9, GROW = 1.5, FULL = 172, RIPE = 126, SNAP = .12, BACK = .34;
const TAU = Math.PI * 2, W = TAU / TURN, SPEED = 900, SEE = 300, SIGHT = 370, AWAY = 56;
// The course counts as straight SURE seconds after the last turn, the hammer leaves the hand no sooner than after LOOSEN.
const SURE = .22, LOOSEN = .48;
const START = 25 * Math.PI / 180, STRAIGHT = 7 * Math.PI / 180, KEYS = 30 * Math.PI / 180;
const LOOSE = [POSE.back];
// The heap of the second hammer is another one, when there is another one.
const APART = 110;

// The course is read off the walked path, never off the look: movement arrives in 15 Hz steps.
export function course({ h, room, s }, len) {
	const v = s.smithRun ??= { ...position(h), a: null, turns: [] }, now = room.time;
	while (v.turns.length && v.turns[0].t < now - .7) v.turns.shift();
	if (len > .01 && distance(v, h) >= 10) {
		const a = angle(v, h);
		if (v.a !== null) v.turns.push({ t: now, d: wrap(a - v.a) });
		v.a = a;
		v.x = h.x;
		v.y = h.y;
	}
	return v;
}
const bent = (v, since) => {
	let sum = 0;
	for (let i = v.turns.length - 1; i >= 0 && v.turns[i].t >= since; i--) sum += v.turns[i].d;
	return sum;
};
function turned(v) {
	let sum = 0;
	for (let i = v.turns.length - 1; i >= 0; i--) if (Math.abs(sum += v.turns[i].d) >= START) return sum;
	return 0;
}

export const reach = (q, now) => {
	const t = now - q.at, grown = RIPE + (FULL - RIPE) * Math.min(1, Math.max(0, t - SNAP) / GROW);
	return q.r0 + (grown * (q.wider ? 1.4 : 1) - q.r0) * Math.min(1, t / SNAP);
};
export const heading = (q, now) => q.swing && now > q.swing.at
	? q.swing.a + q.swing.w * (now - q.swing.at) : q.a0 + q.side * W * (now - q.at);

function start(c, sum) {
	const { h, room, s } = c, now = room.time, w = s.smithWhirl;
	let side = Math.sign(sum);
	const near = room.grid.query(h.x, h.y, SEE, []).filter(e => !e.dead);
	if (!near.length) return;
	// About-face: both ways are a turn, so meet the pursuers.
	if (Math.abs(sum) > 2.6) {
		let n = 0;
		for (const e of near) n += Math.sign(Math.sin(angle(h, e) - s.smithRun.a)) * Math.max(0, 1 - distance(h, e) / SEE);
		if (Math.abs(n) > .2) side = -Math.sign(n);
	}
	// The chain tightens from wherever the hammer is now.
	const i = s.evo?.findIndex(q => q.main && !(q.flags & 2)) ?? -1;
	const head = i >= 0 ? s.evo.splice(i, 1)[0].head : w ? w.head : point(h, s.smithRun.a - side * .6, 26);
	s.smithWhirl = { wider: !!h.smithy?.paths?.whirl, at: now, a0: angle(h, head), side, r0: Math.min(SIGHT + 90, distance(h, head)), old: position(h), head: position(head),
		hit: new Map(), bend: now, met: now, src: null, hot: h.weapons.get('orbit')?.anvilT > now };
	count(h, 'whirl');
}

function strike(c, q, e, a, dmg, len, out) {
	const { room, h } = c, now = room.time;
	const src = q.src;
	if (free(e, h, now, LOOSE)) {
		if (fling(c, e, a, len, out ? .32 : .26, out ? .55 : .4, out ? knocker(c, q) : null)) {
			room.hurtEnemy(e, dmg, h, src);
			return true;
		}
	}
	const dealt = room.hurtEnemy(e, dmg, h, src) > 0;
	if (dealt && !e.dead && !e.boss && !e.hold && !(e.windT > 0) && !e.outpost && !e.caravan) room.stun(e, .2);
	return dealt;
}

// A body from the throw drops everybody it brushes, those drop nobody.
function knocker(c, q) {
	const { room, h } = c, seen = new Set();
	return body => {
		if (seen.size > 7) return;
		for (const o of room.grid.query(body.x, body.y, 34 + room.maxEnemyR, [])) {
			if (o === body || seen.has(o) || distance(body, o) > 24 + o.r || !free(o, h, room.time, LOOSE)) continue;
			seen.add(o);
			const a = angle(body, o);
			if (fling(c, o, a, 46, .22, .6)) room.hurtEnemy(o, q.power * .45, h, splash(c, 'whirl'));
		}
	};
}

const seen = h => e => !e.dead && Math.abs(e.y - h.y) < 320;

function launch(c, q) {
	// Always reaches the heap it has chosen, and the heap is on the screen. A long swing only makes the blow wider.
	const { h, room } = c;
	const goal = heap(room, h, SIGHT, { lean: c.s.smithRun.a, big: true, fits: seen(h) });
	q.goal = goal;
	q.wide = 30 + 14 * Math.min(1, (room.time - q.at) / GROW);
	const now = room.time, a = heading(q, now);
	// The last swing carries the hammer round to the heap in the blink of an eye.
	let turn = goal ? wrap(angle(h, goal) - a) * q.side : 0;
	if (turn < -.2) turn += TAU;
	const seconds = Math.max(.1, q.bend + LOOSEN - now, Math.min(.3, Math.abs(turn) / W));
	q.swing = { at: now, a, w: q.side * Math.max(0, turn) / seconds, until: now + seconds };
}

function fly(c, q, m = q) {
	const { h, room } = c, now = room.time, goal = m.goal && !m.goal.dead ? m.goal : null;
	const from = position(m.head);
	const a = goal ? angle(h, goal) : heading(m, now);
	const len = goal ? Math.max(Math.min(distance(h, goal), SIGHT) + 90, 210) : reach(q, now) + 20;
	const to = point(h, a, h.smithy?.paths?.whirl >= 2 ? Math.min(600, 2 * len) : len);
	m.out = { at: now, from, to, time: Math.max(.14, distance(from, to) / SPEED), a: angle(from, to), hit: new Set(), goal };
	q.src = null;
	if (!goal) return;
	count(h, m === q ? 'whirlOut' : 'smithTwin');
	room.fx.push(['forgefx', h.pid, 10, round(from.x), round(from.y), round(to.x), round(to.y)]);
}

// The first has just left. The second is still on its half of the circle and goes round to its own heap.
function follow(c, q) {
	const { h, room, s } = c, now = room.time, first = q.out.goal, fits = seen(h);
	const look = { lean: s.smithRun.a, big: true };
	const goal = heap(room, h, SIGHT, { ...look, fits: e => fits(e) && !(first && distance(e, first) < APART) }) ?? first;
	const a = heading(q, now) + Math.PI;
	let turn = goal ? wrap(angle(h, goal) - a) * q.side : Math.PI;
	if (turn < 0) turn += TAU;
	const seconds = Math.max(.12, Math.min(.36, turn / (W * 1.6)));
	q.twin = { side: q.side, goal, angle: a, head: point(h, a, reach(q, now)), swing: { at: now, a, w: q.side * turn / seconds, until: now + seconds } };
}

// One hammer in the air: there, a blow, and back to the hand. True once it is caught.
function glide(c, q, m, api) {
	const { h, room, b } = c, now = room.time, o = m.out, t = now - o.at, before = m.head;
	if (t < o.time || !m.landed) {
		const k = Math.min(1, t / o.time);
		m.head = { x: o.from.x + (o.to.x - o.from.x) * k, y: o.from.y + (o.to.y - o.from.y) * k };
		struck(c, before, m.head, m, q.power);
		for (const e of api.nearLine(room, before, m.head, 60)) {
			if (e.dead || o.hit.has(e.id) || api.edge(before, m.head, e) > e.r + q.wide * c.area) continue;
			o.hit.add(e.id);
			const n = o.hit.size, off = wrap(angle(m.head, e) - o.a);
			const a = o.a + Math.max(-.75, Math.min(.75, off * .4)) + (n % 2 ? .12 : -.12);
			strike(c, q, e, a, q.power * (e.boss ? 1.5 : 1), 200 - Math.min(80, n * 12), true);
			if (n <= 3) room.fx.push(['forgefx', h.pid, 1, round(e.x), round(e.y)]);
		}
		if (k < 1) return false;
		m.landed = true;
		if (m === q && h.smithy?.paths?.whirl === 3) api.fire(c, m.head, 'path');
		if (b.special) {
			const r = 60 * c.area, src = splash(c, 'special');
			room.fx.push(['forgefx', h.pid, 3, round(m.head.x), round(m.head.y), round(r)]);
			for (const e of room.grid.query(m.head.x, m.head.y, r + room.maxEnemyR, []))
				if (!e.dead && distance(e, m.head) < r + e.r * .5) room.hurtEnemy(e, q.power * .65, h, src);
			room.breakAround(m.head.x, m.head.y, r, h);
			count(h, 'special');
		}
		return false;
	}
	const k = Math.min(1, (t - o.time) / BACK), u = k * (.58 + .42 * k);
	m.head = { x: o.to.x + (h.x - o.to.x) * u, y: o.to.y + (h.y - o.to.y) * u };
	return k >= 1;
}

export function step(c, len, api) {
	const { h, room, s, b } = c, now = room.time;
	const v = course(c, len);
	let q = s.smithWhirl;
	if ((!q || q.landed && (!q.twin || q.twin.landed)) && s.still < .1 && !s.smithSlam) {
		const sum = turned(v);
		if (sum) { start(c, sum); q = s.smithWhirl; }
	}
	if (!q) return;
	q.lamp ??= c.lamp;
	c = q.cast ?? castLamp(c, q.lamp);
	q.power ??= c.power * (q.hot ? 1.6 : 1);
	if (h.smithy?.paths) c = q.cast ??= { ...c, power: q.power };
	q.src ??= api.sourceFor(c);
	if (!q.out) {
		// One corner of the keys is one turn, though the path rounds it over a few steps.
		if (now - q.bend > .15 && Math.abs(bent(v, now - .1)) >= KEYS) {
			q.bend = now;
			// It took the course for a straight one too early: the circle goes on.
			if (q.swing?.straight) q.swing = { at: now, a: heading(q, now), w: q.side * W };
		}
		const smooth = Math.abs(bent(v, now - SURE + .02)) < STRAIGHT;
		const straight = now >= q.bend + SURE && smooth;
		if (!q.swing?.until && now - q.at >= .3 && (straight || s.still >= .16 || now - q.met >= .5 || now - q.at >= 3)) {
			launch(c, q);
			q.swing.straight = straight && now - q.at < 3;
		}
		sweep(c, q);
		if (q.swing?.until <= now) {
			fly(c, q);
			if (h.smithy?.paths?.hammerYoke) api.whirlSides(c, q.out.to);
			if (b.smithTwin) follow(c, q);
		}
		return;
	}
	const m = q.twin;
	if (m && !m.out) {
		sweep(c, q, m);
		if (m.swing.until <= now) {
			fly(c, q, m);
			q.src ??= api.sourceFor(c);
		}
	} else if (m && !m.done) m.done = glide(c, q, m, api);
	if (!q.done) q.done = glide(c, q, q, api);
	if (!q.done || m && !m.done) return;
	s.smithWhirl = null;
	const w = h.weapons.get('orbit');
	if (w) w.t = 0;
}

// The hammers and their chains cover the whole angle passed since the last tick.
function sweep(c, q, m = q) {
	const { h, room, b } = c, now = room.time, far = reach(q, now), a = heading(m, now);
	const r = Math.min(FULL * (q.wider ? 1.4 : 1), far); // a chain still being pulled in hits no wider than a full circle
	const last = m.angle ?? q.a0;
	const passed = Math.abs(a - last) + .02;
	m.angle = a;
	m.head = point(h, a, far);
	const n = m !== q ? 1 : 1 + !!b.teeth + !!b.smithTwin, arms = Array.from({ length: n }, (_, i) => i * TAU / n);
	const power = q.power * .8 * (b.teeth ? .71 : 1), pause = TURN * .75 / (b.smithTwin ? 1 + !!b.teeth + 1 : 1);
	for (const x of arms) struck(c, point(h, last + x, far), point(h, a + x, far), null, q.power, undefined, GRAZED);
	for (const e of room.grid.query(h.x, h.y, r + AWAY + room.maxEnemyR, [])) {
		if (e.dead) continue;
		const d = distance(h, e);
		if (d < r + AWAY + e.r) q.met = now; // an empty circle lets the hammer go after them
		if (now - (q.hit.get(e.id) ?? -9) < pause) continue;
		if (d > r + 24 * c.area + e.r) continue;
		const pad = Math.min(1.2, (e.r + (d > r - 24 ? 20 : 5)) / Math.max(12, d)), at = angle(h, e);
		if (!arms.some(x => { const behind = wrap(a + x - at) * q.side; return behind > -pad && behind < passed + pad; })) continue;
		q.hit.set(e.id, now);
		strike(c, q, e, at + q.side * .55, power * (e.boss ? 1.25 : 1), 74, false);
		if (q.hit.size % 2) room.fx.push(['forgefx', h.pid, 1, round(e.x), round(e.y)]);
	}
}

// Written once per phase and only appended to, so the client replays the swing on its own clock.
const thrown = o => [round(o.at * 1000), round(o.from.x), round(o.from.y), round(o.to.x), round(o.to.y), round(o.time * 1000)];
const swung = w => [round(w.at * 1000), round(w.a * 1000), round(w.w * 1000)];
export function row(s, area) {
	const q = s.smithWhirl;
	if (!q) return 0;
	const out = [round(q.at * 100), round(q.a0 * 1000), q.side, round(q.r0), Number(!!q.hot) | (s.gear.teeth ? 2 : 0) | (s.gear.smithTwin ? 4 : 0) | (q.wider ? 8 : 0), round(area * 100)];
	if (q.swing) out.push(...swung(q.swing));
	if (q.out) out.push(...thrown(q.out));
	if (q.twin) out.push(...swung(q.twin.swing));
	if (q.twin?.out) out.push(...thrown(q.twin.out));
	return out;
}
