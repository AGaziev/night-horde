// #687 «Раскрутка» and «Юла». A turn on the run swings the hammer around the smith,
// a straight course throws it into the thickest heap. The first one it knocks over spins as a top.
import { angle, distance, point, position, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { POSE, change, fling, free, heap, held, lay, pose, splash, wrap } from './evo-smith-folk.js';

export const TURN = .9, GROW = 1.5, FULL = 172, RIPE = 126, SNAP = .12, BACK = .34;
const TAU = Math.PI * 2, W = TAU / TURN, SPEED = 900, SEE = 300, SIGHT = 370, AWAY = 56;
// The course counts as straight SURE seconds after the last turn, the hammer leaves the hand no sooner than after LOOSEN.
const SURE = .22, LOOSEN = .48;
const START = 25 * Math.PI / 180, STRAIGHT = 7 * Math.PI / 180, KEYS = 30 * Math.PI / 180;
const LOOSE = [POSE.back, POSE.face, POSE.sit, POSE.nail, POSE.pull, POSE.flat, POSE.band, POSE.dance];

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
	return q.r0 + (grown - q.r0) * Math.min(1, t / SNAP);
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
	s.smithWhirl = { at: now, a0: angle(h, head), side, r0: Math.min(SIGHT + 90, distance(h, head)), old: position(h), head: position(head),
		hit: new Map(), bend: now, met: now, src: null, hot: h.weapons.get('orbit')?.anvilT > now, caught: null, top: false };
	count(h, 'whirl');
}

function strike(c, q, e, a, dmg, len, out) {
	const { room, h } = c, now = room.time;
	const src = q.src;
	if (free(e, h, now, LOOSE)) {
		const from = e.hold?.data.code;
		const pins = out ? knocker(c, q) : null;
		if (from === POSE.nail) room.fx.push(['forgefx', h.pid, 21, round(e.x), round(e.y)]);
		if (fling(c, e, a, len, out ? .32 : .26, out ? .55 : .4, { onWay: pins })) {
			room.hurtEnemy(e, dmg, h, src);
			q.caught = e;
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

function launch(c, q) {
	// Always reaches the heap it has chosen, and the heap is on the screen. A long swing only makes the blow wider.
	const { h, room } = c;
	const goal = heap(room, h, SIGHT, { lean: c.s.smithRun.a, big: true, fits: e => !e.dead && Math.abs(e.y - h.y) < 320 && e.hold?.data?.code !== POSE.nail });
	q.goal = goal;
	q.wide = 30 + 14 * Math.min(1, (room.time - q.at) / GROW);
	const now = room.time, a = heading(q, now);
	// The last swing carries the hammer round to the heap in the blink of an eye.
	let turn = goal ? wrap(angle(h, goal) - a) * q.side : 0;
	if (turn < -.2) turn += TAU;
	const seconds = Math.max(.1, q.bend + LOOSEN - now, Math.min(.3, Math.abs(turn) / W));
	q.swing = { at: now, a, w: q.side * Math.max(0, turn) / seconds, until: now + seconds };
}

function fly(c, q) {
	const { h, room, b } = c, now = room.time, goal = q.goal && !q.goal.dead ? q.goal : null;
	const from = position(q.head);
	const a = goal ? angle(h, goal) : heading(q, now);
	const len = goal ? Math.max(Math.min(distance(h, goal), SIGHT) + 90, 210) : reach(q, now) + 20;
	const to = point(h, a, len);
	q.out = { at: now, from, to, time: Math.max(.14, distance(from, to) / SPEED), a: angle(from, to), hit: new Set(), goal };
	q.src = null;
	if (goal) {
		count(h, 'whirlOut');
		room.fx.push(['forgefx', h.pid, 10, round(from.x), round(from.y), round(to.x), round(to.y)]);
	}
	if (b.smithTop && !held(h, 'top').length) q.top = true; // one top at a time, it lives by the lash
}

export function step(c, len, api) {
	const { h, room, s, b } = c, now = room.time;
	const v = course(c, len);
	let q = s.smithWhirl;
	if ((!q || q.landed) && s.still < .1 && !s.smithSlam) {
		const sum = turned(v);
		if (sum) { start(c, sum); q = s.smithWhirl; }
	}
	if (b.smithTop) spin(c);
	if (!q) return;
	q.power ??= c.power * (q.hot ? 1.6 : 1);
	q.src ??= api.sourceFor(c);
	const before = q.head;
	if (!q.out) {
		if (b.smithTop && !q.lashed) q.lashed = lash(c);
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
		if (q.swing?.until <= now) fly(c, q);
		return;
	}
	const t = now - q.out.at;
	if (t < q.out.time || !q.landed) {
		const k = Math.min(1, t / q.out.time);
		q.head = { x: q.out.from.x + (q.out.to.x - q.out.from.x) * k, y: q.out.from.y + (q.out.to.y - q.out.from.y) * k };
		for (const e of api.nearLine(room, before, q.head, 60)) {
			if (e.dead || q.out.hit.has(e.id) || api.edge(before, q.head, e) > e.r + q.wide * c.area) continue;
			q.out.hit.add(e.id);
			const n = q.out.hit.size, off = wrap(angle(q.head, e) - q.out.a);
			const a = q.out.a + Math.max(-.75, Math.min(.75, off * .4)) + (n % 2 ? .12 : -.12);
			const first = !q.topped && q.top && free(e, h, now, LOOSE);
			if (first) { q.topped = true; whip(c, q, e, q.out.a); }
			else strike(c, q, e, a, q.power * (e.boss ? 1.5 : 1), 200 - Math.min(80, n * 12), true);
			if (n <= 3) room.fx.push(['forgefx', h.pid, 1, round(e.x), round(e.y)]);
		}
		if (k < 1) return;
		q.landed = true;
		if (b.special) {
			const r = 60 * c.area, src = splash(c, 'special');
			room.fx.push(['forgefx', h.pid, 3, round(q.head.x), round(q.head.y), round(r)]);
			for (const e of room.grid.query(q.head.x, q.head.y, r + room.maxEnemyR, []))
				if (!e.dead && distance(e, q.head) < r + e.r * .5) room.hurtEnemy(e, q.power * .65, h, src);
			room.breakAround(q.head.x, q.head.y, r, h);
			count(h, 'special');
		}
		if (q.top && !q.topped) {
			const e = q.caught && !q.caught.dead && free(q.caught, h, now, [POSE.fly, ...LOOSE]) ? q.caught : null;
			if (e) whip(c, q, e, q.out.a);
			else if (q.out.goal?.boss) sparks(c, q.out.goal);
		}
		return;
	}
	const k = Math.min(1, (t - q.out.time) / BACK), u = k * (.58 + .42 * k);
	q.head = { x: q.out.to.x + (h.x - q.out.to.x) * u, y: q.out.to.y + (h.y - q.out.to.y) * u };
	if (k < 1) return;
	s.smithWhirl = null;
	const w = h.weapons.get('orbit');
	if (w) w.t = 0;
}

// The hammer and the chain cover the whole angle passed since the last tick.
function sweep(c, q) {
	const { h, room, b } = c, now = room.time, far = reach(q, now), a = heading(q, now);
	const r = Math.min(FULL, far); // a chain still being pulled in hits no wider than a full circle
	const last = q.angle ?? q.a0;
	const passed = Math.abs(a - last) + .02;
	q.angle = a;
	q.head = point(h, a, far);
	const arms = b.teeth ? [0, Math.PI] : [0], power = q.power * .8 * (b.teeth ? .71 : 1);
	for (const e of room.grid.query(h.x, h.y, r + AWAY + room.maxEnemyR, [])) {
		if (e.dead) continue;
		const d = distance(h, e);
		if (d < r + AWAY + e.r) q.met = now; // an empty circle lets the hammer go after them
		if (now - (q.hit.get(e.id) ?? -9) < TURN * .75) continue;
		if (d > r + 24 * c.area + e.r) continue;
		const pad = Math.min(1.2, (e.r + (d > r - 24 ? 20 : 5)) / Math.max(12, d)), at = angle(h, e);
		if (!arms.some(x => { const behind = wrap(a + x - at) * q.side; return behind > -pad && behind < passed + pad; })) continue;
		q.hit.set(e.id, now);
		if (e.hold?.data?.code === POSE.top) continue;
		strike(c, q, e, at + q.side * .55, power * (e.boss ? 1.25 : 1), 74, false);
		if (q.hit.size % 2) room.fx.push(['forgefx', h.pid, 1, round(e.x), round(e.y)]);
	}
}

// --- The top ---
const LIVES = 4, PACE = 210, RUSH = 330, LEASH = 320;
// How far it is for the eye: the screen is wide, not tall.
const gone = (h, p) => Math.hypot(p.x - h.x, (p.y - h.y) * 1.3);

function whip(c, q, e, a) {
	const { room, h, s } = c, now = room.time;
	const v = { x: Math.cos(a), y: Math.sin(a) };
	const top = { until: now + LIVES, last: now + 10, rush: now + .3, next: 0, aim: null, v, seen: new Map(), n: 0 };
	if (!pose(c, e, 'top', POSE.top, 9, { move: (body, dt) => roll(c, body, top, dt) })) return;
	room.hurtEnemy(e, q.power, h, q.src);
	s.smithTop = { e, top, power: q.power };
}
function drop(c, e) {
	const { room, h, s } = c, power = s.smithTop?.power ?? c.power;
	if (s.smithTop?.e === e) s.smithTop = null;
	lay(c, e, POSE.sit, .6);
	room.hurtEnemy(e, power, h, splash(c, 'smithTop'));
}
function roll({ room, h, s, src }, e, t, dt) {
	const now = room.time, c = { room, h, s, src, power: s.smithTop?.power ?? 0 };
	const rush = now < t.rush, far = gone(h, e) > LEASH;
	if (now >= t.next) {
		t.next = now + .35;
		let near = null, best = 330;
		for (const o of room.grid.query(e.x, e.y, 190 + room.maxEnemyR, [])) {
			if (o === e || o.dead || o.hold || (t.seen.get(o.id) ?? 0) > now) continue;
			if (far && gone(h, o) > LEASH) continue;
			const d = distance(e, o) + distance(h, o) * .7;
			if (d < best) { best = d; near = o; }
		}
		if (!rush) t.aim = near; // out of the chain's reach it takes only those on its way back
	}
	const goal = t.aim && !t.aim.dead && !(t.seen.get(t.aim.id) > now) ? t.aim : null;
	if (goal) {
		const d = distance(e, goal) || 1, k = Math.min(1, dt * 9);
		t.v.x += ((goal.x - e.x) / d - t.v.x) * k;
		t.v.y += ((goal.y - e.y) / d - t.v.y) * k;
	} else if (!rush) { // nobody to knock over: circles the smith and waits for the chain
		const to = point(h, angle(h, e) + .7, 140), d = distance(e, to) || 1, k = Math.min(1, dt * 7);
		t.v.x += ((to.x - e.x) / d - t.v.x) * k;
		t.v.y += ((to.y - e.y) / d - t.v.y) * k;
	}
	for (const p of room.heroes.values()) {
		if (p.st !== 0 || p.offline || distance(p, e) > 90) continue;
		const d = distance(p, e) || 1;
		t.v = { x: (e.x - p.x) / d, y: (e.y - p.y) / d };
		t.aim = null;
	}
	const l = Math.hypot(t.v.x, t.v.y) || 1, pace = rush ? RUSH : far ? PACE * 1.5 : PACE;
	e.x += t.v.x / l * pace * dt;
	e.y += t.v.y / l * pace * dt;
	for (const o of room.grid.query(e.x, e.y, 38 + t.n * 10 + room.maxEnemyR, [])) {
		if (o === e || o.dead || distance(o, e) > 38 + t.n * 10 + o.r || (t.seen.get(o.id) ?? 0) > now) continue;
		const a = angle(e, o);
		if (free(o, h, now, LOOSE)) {
			t.seen.set(o.id, now + 1.2);
			if (!fling(c, o, a, rush ? 104 : 76, .26, .6)) continue;
			room.hurtEnemy(o, c.power * .5, h, splash(c, 'smithTop'));
			count(h, 'smithTop');
			continue;
		}
		if (o.hold) continue;
		t.seen.set(o.id, now + .5);
		room.hurtEnemy(o, c.power * .6, h, splash(c, 'smithTop'));
		if (!o.dead && !o.boss && !(o.windT > 0) && !o.outpost && !o.caravan) room.stun(o, .4);
		count(h, 'smithTop');
		room.fx.push(['forgefx', h.pid, 1, round(o.x), round(o.y)]);
		t.v = { x: -Math.cos(a), y: -Math.sin(a) };
		t.aim = null;
		t.next = now + .3;
	}
	if (now >= t.until) drop(c, e);
}

// A lone boss has no small folk around: sparks spin instead.
function sparks(c, boss) {
	const now = c.room.time;
	c.s.smithSpark = { boss, until: now + 3, last: now + 6, next: now + .15, at: now, rush: 0 };
}
function spin(c) {
	const { room, h, s, power } = c, now = room.time, q = s.smithSpark;
	if (!q) return;
	if (q.boss.dead || now >= q.until) { s.smithSpark = null; return; }
	if (now < q.next) return;
	q.next = now + (now < q.rush ? .25 : .5);
	room.hurtEnemy(q.boss, power * .4, h, splash(c, 'smithTop'));
	count(h, 'smithTop');
}

function lash(c) {
	const { room, h, s } = c, now = room.time, live = s.smithTop, q = s.smithSpark;
	const goal = live && live.e.hold?.key === 'top' ? live.e : q && !q.boss.dead ? q.boss : null;
	if (!goal || distance(h, goal) > 340) return false;
	const t = goal === live?.e ? live.top : q;
	if (now - (t.lashed ?? -9) < .8) return false;
	t.lashed = now;
	t.until = Math.min(t.last, t.until + 1.5);
	t.rush = now + .8;
	if (live && goal === live.e) {
		t.aim = heap(room, goal, 280, { fits: o => o !== goal && free(o, h, now, []) && distance(o, h) > 90 && gone(h, o) < LEASH + 60 });
		if (t.aim) { const a = angle(goal, t.aim); t.v = { x: Math.cos(a), y: Math.sin(a) }; }
		t.n = Math.min(3, t.n + 1);
		change(goal.hold, POSE.top, now, t.n / 16 * TAU); // each lash makes it wider
	}
	count(h, 'smithLash');
	room.fx.push(['forgefx', h.pid, 11, round(goal.x), round(goal.y)]);
	return true;
}

// Written once per phase and only appended to, so the client replays the swing on its own clock.
export function row(s, area) {
	const q = s.smithWhirl;
	if (!q) return 0;
	const out = [round(q.at * 100), round(q.a0 * 1000), q.side, round(q.r0), Number(!!q.hot) | (s.gear.teeth ? 2 : 0), round(area * 100)];
	if (q.swing) out.push(round(q.swing.at * 1000), round(q.swing.a * 1000), round(q.swing.w * 1000));
	if (q.out) out.push(round(q.out.at * 1000), round(q.out.from.x), round(q.out.from.y), round(q.out.to.x), round(q.out.to.y), round(q.out.time * 1000));
	return out;
}
export const sparkRow = s => s.smithSpark ? [s.smithSpark.boss.id, round(s.smithSpark.at * 100)] : 0;
