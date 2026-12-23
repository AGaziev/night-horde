// #687 «Скакалка» and «Воробьи». A live lightning rope between the staff and a hopping post.
// Along the run it only hangs there. A turn cracks it like a whip: the belly flies into the pack.
import { movingCircleImpact } from '../public/shared/combat-geometry.js';
import { distance, point, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { big, crowd, free, glide, hurt, lead, noise, pose, POSE, tell, trip } from './evo-stormcaller-kit.js';

const LONG = 310, LIMIT = 400, HOP = .26, WIDTH = 8, BORED = 1.1;
const SWING = 62; // px/s across. A keyboard turn gives over a hundred, a correction of the course less
const SIT = 1.15, AGAIN = 1.9;
const TURN = Math.cos(Math.PI / 4), LASH = .25, BACK = .2, AIM = .3, BELLY = 78, WIDE = 104, REST = .55, PATIENCE = .55;
const BIRDS = 6, REACH = 220, CARRY = 250, FLY = .62;

// The post is a rascal: it settles right behind the backs of the nearest pack, so the rope lies
// among their feet. Nearer bodies count for more, those already down do not count.
function perch(c, fallback) {
	const { room, h } = c;
	let x = 0, y = 0, sum = 0, w = 0;
	for (const e of crowd(room, h, 300)) {
		const d = distance(e, h);
		if (e.dead || e.hold || d > 300 || d < 1) continue;
		const k = 1 - d / 330;
		x += (e.x - h.x) / d * k;
		y += (e.y - h.y) / d * k;
		sum += d * k;
		w += k;
	}
	if (!w || Math.hypot(x, y) < .2 * w) return { ...point(h, fallback, 130), n: 0 };
	// On the run it stays at the tail: straight running must leave the rope idle.
	const run = c.s.stormRun, tail = run && Math.hypot(run.x, run.y) > .5 ? Math.atan2(-run.y, -run.x) : null;
	let a = Math.atan2(y, x);
	if (tail !== null) a = tail + Math.max(-.38, Math.min(.38, Math.atan2(Math.sin(a - tail), Math.cos(a - tail))));
	return { ...point(h, a, Math.max(140, Math.min(270, sum / w + 70))), n: w };
}

export function plant(c) {
	const { room, h, s } = c;
	if (s.stormcallerBow || !c.b.stormcallerBow) return;
	const p = perch(c, Math.atan2(-(s.vy ?? 0), -(s.vx ?? 1)));
	s.stormcallerBow = { x: p.x, y: p.y, prev: { x: h.x, y: h.y }, trail: [], hop: null, hot: 0, last: 0, way: null, turn: 0, want: 0, lash: null, crack: null, rest: 0, sat: room.time, force: 0, birds: 0, birdAt: room.time + .3 };
	tell(c, 11, p.x, p.y);
}

function jump(q, now, x, y, sec = HOP) {
	q.hop = { x: q.x, y: q.y, tx: x, ty: y, from: now, sec };
}

function strike(c, q, e, dx, dy) {
	const { room, h } = c, now = room.time;
	if (e.boss || big(e)) {
		if ((e.stormZap ?? 0) > now) return false;
		e.stormZap = now + (e.boss ? .6 : .9);
		hurt(c, e, e.boss ? .4 : .3, 'stormcallerBow');
		if (!e.dead && !e.boss) room.slowEnemy(e, .4, .7, h);
		tell(c, 10, e.x, e.y, e.id);
	} else {
		if ((e.stormHop ?? 0) > now || !trip(c, e, SIT, dx, dy)) return false;
		e.stormHop = now + AGAIN;
		hurt(c, e, .2, 'stormcallerBow');
	}
	count(h, 'stormcallerBow');
	q.last = now;
	return true;
}

function sweep(c, q, api) {
	const { room, h } = c, now = room.time, from = q.trail[0], dt = now - from.t;
	const len = distance(q, h);
	if (len < 12 || dt <= 0) return;
	const nx = -(h.y - q.y) / len, ny = (h.x - q.x) / len;
	const across = ((h.x - from.x) * nx + (h.y - from.y) * ny) / dt;
	const forced = q.force > now, lash = q.lash;
	if (Math.abs(across) < SWING && !forced && !lash) return;
	if (forced) q.hot = now;
	const side = Math.sign(across) || 1, a = q.prev, dx = h.x - q.x, dy = h.y - q.y;
	const turn = (a.x - q.x) * dy - (a.y - q.y) * dx;
	const bow = lash ? whip(now - lash.from, lash.belly) : 0;
	let hit = 0;
	for (const e of api.nearLine(room, q, h, WIDTH + distance(a, h) + (lash ? Math.abs(lash.belly) : 0))) {
		if (e.dead || e.hold || e.immuneT > now || e.outpost || e.caravan) continue;
		if (lash && caught(q, h, e, bow)) {
			if (strike(c, q, e, nx * Math.sign(bow) * 30, ny * Math.sign(bow) * 30)) hit++;
			continue;
		}
		if (Math.abs(across) < SWING && !forced) continue;
		const u = Math.max(0, Math.min(1, ((e.x - q.x) * dx + (e.y - q.y) * dy) / (len * len)));
		if (!forced && Math.abs(across) * u < 20) continue;
		if (api.edge(q, h, e) > e.r + WIDTH) {
			// Between the previous and the present rope: positions come rarer than ticks.
			const s1 = (a.x - q.x) * (e.y - q.y) - (a.y - q.y) * (e.x - q.x), s2 = dx * (e.y - q.y) - dy * (e.x - q.x);
			const s3 = (h.x - a.x) * (e.y - a.y) - (h.y - a.y) * (e.x - a.x);
			if (Math.abs(turn) < 1 || s1 * turn < 0 || s2 * turn > 0 || s3 * turn < 0) continue;
		}
		if (strike(c, q, e, nx * side * 26, ny * side * 26)) hit++;
	}
	if (hit) q.hot = now;
	if (hit && now - (q.rang ?? 0) > .2) {
		q.rang = now;
		// For its zing and sparks only, the event's own straight thread would double the rope.
		const x = (q.x + h.x) / 2, y = (q.y + h.y) / 2;
		noise(c, 'wire', x, y, x + 1, y, 1);
	}
}

// Out to one side, then the recoil to the other. The same curve as in the client.
function whip(age, belly) {
	if (age < LASH) return belly * Math.max(.01, age / LASH);
	return belly * (1 - 1.8 * Math.min(1, (age - LASH) / BACK)) || .01;
}

// Inside the bow between the straight rope and its belly. The client bends the drawing the same way.
function caught(q, h, e, belly) {
	const dx = h.x - q.x, dy = h.y - q.y, len = Math.hypot(dx, dy) || 1;
	const u = ((e.x - q.x) * dx + (e.y - q.y) * dy) / (len * len), side = ((e.y - q.y) * dx - (e.x - q.x) * dy) / len;
	if (u < -.04 || u > 1.06) return false;
	const s = side * Math.sign(belly), pad = e.r + WIDTH;
	return s > -pad && s < Math.abs(belly) * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** .6 + pad;
}

const standing = (e, now) => free(e) && !(e.immuneT > now) && !e.outpost && !e.caravan && ((big(e) ? e.stormZap : e.stormHop) ?? 0) <= now;

// The sharp change of the course. The old course is forgotten slowly, so a wide loop counts too.
function turned(q, h, dt) {
	const from = q.trail[0], t = q.trail.at(-1).t - from.t, vx = h.x - from.x, vy = h.y - from.y, l = Math.hypot(vx, vy);
	if (t < .05 || l / t < 60) return false;
	const x = vx / l, y = vy / l, w = q.way;
	if (!w || w.x * x + w.y * y < TURN) {
		q.way = { x, y };
		return !!w;
	}
	const k = Math.min(1, dt / 1.2);
	w.x += (x - w.x) * k;
	w.y += (y - w.y) * k;
	const n = Math.hypot(w.x, w.y) || 1;
	w.x /= n;
	w.y /= n;
	return false;
}

// How far she gets in AIM seconds: the pace of the whole trail, the direction of the last step only.
function heading(q, h) {
	const t = q.trail, from = t.findLast(p => distance(p, h) > 1);
	if (!from) return { x: 0, y: 0 };
	let way = 0;
	for (let i = 1; i < t.length; i++) way += distance(t[i - 1], t[i]);
	const k = way / Math.max(.03, t.at(-1).t - t[0].t) * AIM / distance(from, h);
	return { x: (h.x - from.x) * k, y: (h.y - from.y) * k };
}

function reach(q, h, near, belly) {
	let n = 0;
	for (const e of near) if (caught(q, h, e, belly)) n += e.boss ? 2 : 1;
	return n;
}

// The whip goes where more of them are. If the rope hangs aside of everybody, the post first hops
// to the spot from which the crack takes the most.
function crack(c, q, api) {
	const { room, h } = c, now = room.time;
	if (now < q.rest || q.hop && q.sought || q.lash) return;
	// Aimed where she will be when the belly is out, not where she stands at the turn.
	const run = heading(q, h);
	const near = api.nearLine(room, q, h, WIDE + 40).filter(e => standing(e, now)), soon = { x: h.x + run.x, y: h.y + run.y };
	let best = 0, belly = 0;
	if (!q.hop) for (const b of [BELLY, -BELLY, WIDE, -WIDE]) {
		const n = reach(q, soon, near, b);
		if (n > best) {
			best = n;
			belly = b;
		}
	}
	if (best < 3 && !q.sought && !h.dash) {
		q.sought = true;
		const all = crowd(room, h, 270).filter(e => standing(e, now));
		let spot = null, most = best;
		// Where she will be by the middle of the crack, the pack follows her at about half her pace.
		const to = { x: h.x + run.x / 2, y: h.y + run.y / 2 };
		for (let i = 0; i < 48; i++) {
			const p = point(to, i * Math.PI / 8, 150 + (i >> 4) * 65), n = Math.max(reach(p, to, all, WIDE), reach(p, to, all, -WIDE));
			if (n > most) {
				most = n;
				spot = { x: p.x + run.x / 2, y: p.y + run.y / 2 };
			}
		}
		if (spot) {
			q.want = now + PATIENCE;
			jump(q, now, spot.x, spot.y, .2);
			q.hop.seek = true;
			q.seekAt = now;
			return;
		}
	}
	if (q.hop || !best || best < 2 && now < q.want - .3) return;
	q.lash = q.crack = { from: now, belly };
	q.hot = now;
	q.want = 0;
	q.rest = now + REST;
}

// Everybody on the rope takes one enemy by the collar: first those still on their feet and close to her.
function flock(c, q, api) {
	const { room, h } = c, dx = h.x - q.x, dy = h.y - q.y;
	const prey = api.nearLine(room, q, h, REACH).filter(e => !e.dead && !(e.immuneT > room.time) && !e.outpost && !e.caravan &&
		(free(e) || pose(e, h) === POSE.hop) && api.edge(q, h, e) <= REACH);
	prey.sort((a, b) => !!a.hold - !!b.hold || distance(a, h) - distance(b, h));
	const n = q.birds;
	let i = 0;
	for (const e of prey) {
		if (i >= n) break;
		if (big(e)) {
			hurt(c, e, .3, 'stormcallerSparrows');
			tell(c, 13, e.x, e.y, e.id);
			i++;
			continue;
		}
		if (carry(c, e, i, n)) i++;
	}
	if (!i) return;
	q.birds -= i;
	q.birdAt = room.time + .9;
	q.flew = q.hot = room.time;
	tell(c, 14, q.x, q.y, h.x, h.y, i);
	noise(c, 'blink', h.x, h.y - 30);
	count(h, 'stormcallerSparrows', i);
}

function carry(c, e, i, n) {
	const { room, h, s } = c, k = s.stormcallerCloud;
	const a = Math.atan2(e.y - h.y, e.x - h.x) + (i - (n - 1) / 2) * .13;
	let to = point(h, a, Math.max(190, distance(h, e)) + CARRY);
	if (k && distance(k, e) < 320 && !k.load?.length && distance(k, h) > 60) to = { x: k.x + (i % 3 - 1) * 34, y: k.y + (i % 2) * 30 - 10 };
	const fly = glide(e, to, FLY, .14);
	let t = 0;
	return lead(c, e, POSE.bird, FLY + .14, { v: i, ghost: true, move(b, dt, own) {
		t += dt;
		fly(b, dt);
		if (t < FLY + .1) return;
		// Dropped on the heads of the rear.
		tell(c, 15, b.x, b.y);
		own.data.dropped = true;
		if (!lead(c, b, POSE.toss, .85, { v: 1 })) return;
		hurt(c, b, .2, 'stormcallerSparrows');
		for (const o of crowd(room, b, 44)) if (o !== b && free(o) && !big(o) && distance(o, b) < 44) trip(c, o, .6);
	} });
}

export function step(c, dt, api) {
	const { room, h, s } = c, q = s.stormcallerBow, now = room.time;
	if (!q) return;
	q.trail.push({ x: h.x, y: h.y, t: now });
	while (q.trail.length > 1 && q.trail[1].t <= now - .1) q.trail.shift();
	if (c.b.stormcallerSparrows && q.birds < BIRDS && now >= q.birdAt) {
		q.birds++;
		q.birdAt = now + .5;
	}
	if (h.dash) {
		// A dash out of the crowd cracks the whip at once, and once more from the place she left if that took nobody.
		if (!q.dash) {
			q.turn = now;
			q.want = now + PATIENCE;
		}
		q.dash ??= { x: q.prev.x, y: q.prev.y, at: now };
	} else if (q.dash) {
		if (q.last < q.dash.at) q.want = now + PATIENCE + HOP;
		q.sought = true;
		jump(q, now, q.dash.x, q.dash.y);
		q.dash = null;
	}
	if (!h.dash && turned(q, h, dt)) {
		q.turn = now;
		q.want = now + PATIENCE;
		// Another turn does not call the hopping post back.
		q.sought = !!q.hop?.seek || now < (q.seekAt ?? 0) + .6;
	}
	if (q.birds && now < q.turn + .4 && now > (q.flew ?? 0) + .5) flock(c, q, api);
	if (q.lash && now > q.lash.from + LASH + BACK) q.lash = null;
	if (now < q.want) crack(c, q, api);
	const d = distance(q, h);
	if (q.hop) {
		const p = q.hop, u = Math.min(1, (now - p.from) / p.sec);
		q.x = p.x + (p.tx - p.x) * u;
		q.y = p.y + (p.ty - p.y) * u;
		if (u >= 1) {
			q.hop = null;
			q.sat = now;
			tell(c, 11, q.x, q.y);
		}
	} else {
		sweep(c, q, api);
		if (q.lash) {
			// The whip is out, the post holds on.
		} else if (!h.dash && (d > LIMIT || (d > LONG && now - q.last > .25))) {
			const p = perch(c, Math.atan2(q.y - h.y, q.x - h.x));
			jump(q, now, p.x, p.y);
		} else if (!h.dash && now - q.last > BORED && now - q.sat > BORED) {
			// Nobody by the rope for a while: hop over to where they are.
			const p = perch(c, 0), a = Math.atan2(q.y - h.y, q.x - h.x) - Math.atan2(p.y - h.y, p.x - h.x);
			if (p.n > .8 && Math.cos(a) < .8) jump(q, now, p.x, p.y);
			else q.sat = now;
		}
	}
	q.prev = { x: h.x, y: h.y };
}

export function row(q, now) {
	return [round(q.x), round(q.y), +(now - q.hot < .2), q.hop ? round(q.hop.from * 100) : 0, q.birds,
		...(q.crack && now < q.crack.from + .5 ? [round(q.crack.from * 100), q.crack.belly] : [0, 0]), round(q.turn * 100)];
}

// Sweep the shot against the rope as it hung after the last tick.
function crossing(a, b, x, y, dx, dy, r) {
	const len = distance(a, b);
	if (len < 1) return null;
	const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
	const along = (x - a.x) * ux + (y - a.y) * uy;
	const side = (y - a.y) * ux - (x - a.x) * uy;
	const lateral = dy * ux - dx * uy;
	const t = Math.abs(side) < r ? 0 : (Math.sign(side) * r - side) / lateral;
	const at = along + t * (dx * ux + dy * uy);
	let first = t >= 0 && t < 1 && at >= 0 && at <= len &&
		(Math.abs(side) < r || side * lateral < 0) ? t : null;
	for (const p of [a, b]) {
		const k = movingCircleImpact(x, y, x + dx, y + dy, p.x, p.y, p.x, p.y, r);
		if (k !== null && (first === null || k < first)) first = k;
	}
	return first;
}

export function shot(room, h, shot, radius, start, step, ox, oy) {
	if (shot.from !== 'spitter:shot' && shot.from !== 'sniper:shot') return null;
	const s = h.arsenalState, q = s?.stormcallerBow;
	if (!q) return null;
	const k = crossing(q, q.prev, ox, oy, shot.vx * step, shot.vy * step, radius + WIDTH);
	return k === null ? null : { at: start + k * step, resolve() {
		if (s !== h.arsenalState || q !== s.stormcallerBow) return false;
		count(h, 'stormcallerShield');
		tell({ room, h }, 12, ox + shot.vx * k * step, oy + shot.vy * k * step);
		return true;
	} };
}
