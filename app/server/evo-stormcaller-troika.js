// #687 «Тройка» and «Кто последний?». A carved gate grows beside the run. Whoever runs through it
// lets out three storm horses: they load the pursuit into a sledge and dump it far away.
import { angle, distance, point, round } from './smithy-native.js';
import { count, usable } from './arsenal-effects.js';
import { big, crowd, free, hurt, lead, mine, noise, pose, POSE, tell, toss, trip } from './evo-stormcaller-kit.js';

const LIFE = 5, AGAIN = 3.5, AGAIN_QUEUE = 2, GROW = .3, PASS = 55, FAR = 190;
const SPEED = 420, LONG = 390, SEATS = 7, BOARD = 78, WIDE = 110, ENOUGH = 4, CLEAR = 200;
const STOP = 7, PLACES = 8, SPACE = 25, CALL = 280, LEFT = 640;

const segment = (a, b, p) => {
	const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(.001, dx * dx + dy * dy)));
	return Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u);
};

export function wake(c) {
	if (c.b.stormcallerTroika) c.s.stormcallerTroika ??= { gate: null, next: c.room.time, ride: null, stop: null, at: new Map() };
}

function place(c, g, run) {
	const { room, h } = c, f = room.fin, near = crowd(room, h, 330).filter(e => !e.dead);
	g.look = room.time + .15;
	// A gate for two stragglers would only send an empty sledge. Those in the line are passengers too.
	const line = g.stop && !g.stop.closed ? waiting(c, g.stop).length : 0;
	if (near.filter(e => free(e) && !big(e)).length + line < ENOUGH && !near.some(e => e.boss)) return;
	const moving = Math.hypot(run.x, run.y) > .4, way = Math.atan2(run.y, run.x);
	const angles = moving ? [50, -50, 65, -65, 80, -80, 35, -35] : [0, 45, 90, 135, 180, 225, 270, 315];
	let best = null, top = -Infinity, open = null, most = -Infinity;
	for (const deg of angles) {
		const a = way + deg * Math.PI / 180, p = point(h, a, FAR);
		if (f && Math.hypot(p.x - f.cx, p.y - f.cy) > f.r - 60) continue;
		let gap = 200, path = 90;
		for (const e of near) {
			gap = Math.min(gap, distance(p, e) - e.r);
			path = Math.min(path, segment(h, p, e) - e.r);
		}
		let v = gap + path;
		if (g.stop) v += 90 - .3 * distance(p, g.stop);
		if (v > most) {
			most = v;
			open = a;
		}
		if (gap < 64 || path < 24) continue;
		if (v > top) {
			top = v;
			best = p;
		}
	}
	if (!best) {
		if (open === null) return;
		// Surrounded: the gate shoulders its way up right beside her.
		best = point(h, open, 110);
		for (const e of crowd(room, best, 80)) if (free(e) && !big(e)) {
			const a = angle(best, e);
			toss(c, e, point(best, a, 95), .5, .25);
		}
	}
	g.gate = { x: best.x, y: best.y, born: room.time, until: room.time + LIFE, open: 0 };
	tell(c, 30, best.x, best.y);
	noise(c, 'zap', best.x, best.y - 300, best.x, best.y);
}

// Eight ways out. The sledge takes the fullest lane that is not her own.
function lane(c, p, way) {
	const { room } = c, bodies = crowd(room, p, LONG).filter(e => !e.dead);
	let best = null, top = -1;
	for (const deg of [0, 35, 90, 145, 180, 215, 270, 325]) {
		const a = deg * Math.PI / 180, x = Math.cos(a), y = Math.sin(a);
		if (way && x * way.x + y * way.y > .64) continue;
		let v = 0;
		for (const e of bodies) {
			const l = (e.x - p.x) * x + (e.y - p.y) * y, w = Math.abs((e.y - p.y) * x - (e.x - p.x) * y);
			if (l > 0 && l < LONG + 60 && w < WIDE) v += (e.boss ? 6 : 1) * (1.4 - l / LONG);
		}
		if (way) v += .3 - .3 * (x * way.x + y * way.y);
		if (v > top) {
			top = v;
			best = { x, y };
		}
	}
	return best ?? { x: 1, y: 0 };
}

function launch(c, g) {
	const gate = g.gate, queue = g.stop ? waiting(c, g.stop) : [], stop = g.stop;
	const r = { x: gate.x, y: gate.y, dx: 1, dy: 0, from: c.room.time, seats: [], hit: new Set(), path: [], speed: SPEED, cap: SEATS, queue: queue.length > 0 };
	if (queue.length) {
		// Along the whole line, from its tail to the lamp and on.
		const tail = { x: stop.x + stop.dx * (30 + SPACE * queue.length), y: stop.y + stop.dy * (30 + SPACE * queue.length) };
		r.path = [tail, { x: stop.x, y: stop.y }, { x: stop.x - stop.dx * 230, y: stop.y - stop.dy * 200 }];
		r.speed = 540;
		r.cap = 12;
		r.left = 1e4;
		stop.until = c.room.time + 3;
		stop.closed = true;
	} else {
		const d = lane(c, gate, gate.way);
		// The screen is wide and low. The sledge should tip over in plain sight.
		const l = Math.abs(d.x) < .2 ? LONG * .74 : LONG;
		r.path = [{ x: gate.x + d.x * l, y: gate.y + d.y * l }];
	}
	aim(r);
	g.ride = r;
	// The flash belongs to the horses, she is still in the gate.
	// The first spot where the back of the sledge does not cover a hero.
	const way = Math.atan2(r.dy, r.dx), most = distance(gate, r.path[0]) * .6, near = [...c.room.heroes.values()].filter(o => o.st === 0);
	const clear = l => near.every(o => distance(point(gate, way, l - 62), o) > 55);
	const ahead = Math.min(most, [64, 94, 124, 154].find(clear) ?? 154), out = point(gate, way, ahead + 31);
	// Those it would have picked up on the skipped stretch still get in.
	Object.assign(r, point(gate, way, ahead), { skip: point(gate, way, Math.min(64, ahead)) });
	tell(c, 31, out.x, out.y);
	noise(c, 'boom', out.x, out.y, 56, 3);
	g.gate = null;
	g.next = c.room.time + (c.b.stormcallerQueue ? AGAIN_QUEUE : AGAIN);
	if (c.b.stormcallerQueue) g.lamp = { x: gate.x, y: gate.y, at: c.room.time + .35 };
}

function aim(r) {
	const d = distance(r, r.path[0]) || 1;
	r.dx = (r.path[0].x - r.x) / d;
	r.dy = (r.path[0].y - r.y) / d;
}

// Two rows on the bench, along the sledge.
const seat = (r, i) => {
	const l = -62 + (i % 6 - 2.5) * 13, w = i < 6 ? -5 : 5;
	return Math.abs(r.dx) > .5 ? { x: r.x + r.dx * l, y: r.y + r.dy * l + w } : { x: r.x + (i % 6 - 2.5) * 12, y: r.y - r.dy * 52 + w };
};

function board(c, r, e) {
	const from = { x: e.x, y: e.y }, i = r.seats.length;
	let t = 0;
	const ok = lead(c, e, POSE.seat, 9, { v: i, ghost: true, move(b, dt) {
		t += dt;
		const u = Math.min(1, t / .16), p = seat(r, i);
		b.x = from.x + (p.x - from.x) * u;
		b.y = from.y + (p.y - from.y) * u;
	} });
	if (!ok) return false;
	r.seats.push(e);
	e.stormRode = c.room.time;
	return true;
}

function dump(c, r, smash) {
	const { h } = c, n = r.seats.length;
	r.seats.forEach((e, i) => {
		if (!mine(e, h)) return;
		const a = i * 2.4, w = smash ? 74 : 16 + (i * 23) % 48;
		toss(c, e, { x: r.x + Math.cos(a) * w, y: r.y + Math.sin(a) * w * .7 }, 1.05, .3 + i * .02);
		hurt(c, e, r.queue ? .5 : .4, 'stormcallerTroika');
	});
	count(h, 'stormcallerTroika', Math.max(1, n));
	if (r.queue) count(h, 'stormcallerQueue', n);
	tell(c, smash ? 33 : 32, r.x, r.y, r.dx * 100, n);
	noise(c, 'boom', r.x, r.y, smash ? 110 : 64, 0);
}

function drive(c, g, dt) {
	const { room, h } = c, r = g.ride;
	const step = r.speed * dt, wide = r.seats.length > 2 ? BOARD : WIDE, d = distance(r, r.path[0]);
	r.x += r.dx * Math.min(step, d);
	r.y += r.dy * Math.min(step, d);
	const back = r.skip ?? r;
	r.skip = null;
	for (const e of crowd(room, r, wide + 14 + distance(back, r))) {
		if (e.dead || r.seats.includes(e) || r.hit.has(e.id) || e.outpost || e.caravan || e.immuneT > room.time || segment(back, r, e) > wide + e.r * .5) continue;
		if (e.boss) {
			hurt(c, e, r.queue || c.b.stormcallerQueue ? 1.2 : 1.5, 'stormcallerTroika');
			dump(c, r, true);
			g.ride = null;
			return;
		}
		if (big(e)) {
			r.hit.add(e.id);
			hurt(c, e, .9, 'stormcallerTroika');
			if (!e.dead) room.slowEnemy(e, .4, 1, h);
			tell(c, 34, e.x, e.y, e.id);
			continue;
		}
		if (!free(e) && (!mine(e, h) || [POSE.seat, POSE.belly, POSE.gulp, POSE.fall, POSE.bird].includes(pose(e, h)))) continue;
		if (r.seats.length < r.cap && board(c, r, e)) continue;
		r.hit.add(e.id);
		if (pose(e, h) === POSE.toss) continue;
		const w = Math.sign((e.y - r.y) * r.dx - (e.x - r.x) * r.dy) || 1;
		toss(c, e, { x: e.x - r.dy * w * 66 + r.dx * 20, y: e.y + r.dx * w * 66 + r.dy * 20 }, .6, .28);
	}
	if (step < d) return;
	if (r.path.length > 1) {
		r.path.shift();
		aim(r);
		return;
	}
	// Never tip over onto somebody's head.
	r.far = (r.far ?? 0) + 1;
	for (const o of room.heroes.values()) if (r.far < 9 && o.st === 0 && !o.offline && distance(o, r) < CLEAR) {
		r.path[0] = { x: r.x + r.dx * 20, y: r.y + r.dy * 20 };
		return;
	}
	dump(c, r, false);
	g.ride = null;
}

const waiting = (c, stop) => stop.line.filter(e => mine(e, c.h) && pose(e, c.h) === POSE.queue);

function light(c, g) {
	const { room, h } = c, p = g.lamp;
	g.lamp = null;
	if (g.stop) close(c, g);
	const a = Math.round((angle(h, p) + (Math.sin(angle(h, p)) > 0 ? .3 : -.3)) / (Math.PI / 4)) * Math.PI / 4;
	g.stop = { x: p.x, y: p.y, dx: Math.cos(a), dy: Math.sin(a), born: room.time, until: room.time + STOP, line: [], call: 0, closed: false };
	tell(c, 35, p.x, p.y);
}

function stand(c, g) {
	const { room, h } = c, q = g.stop, now = room.time;
	q.line = waiting(c, q);
	if (now >= q.until || distance(h, q) > LEFT) return close(c, g);
	if (q.closed || now < q.call || q.line.length >= PLACES) return;
	q.call = now + .13;
	let best = null, near = CALL;
	for (const e of crowd(room, q, CALL)) {
		if (!free(e) || big(e) || (e.stormRode ?? -9) > now - 4) continue;
		const d = distance(e, q);
		if (d < near) {
			near = d;
			best = e;
		}
	}
	if (!best) return;
	const e = best;
	const ok = lead(c, e, POSE.queue, STOP + 2, { ghost: true, move(b, dt, own) {
		const i = Math.max(0, q.line.indexOf(b)), p = { x: q.x + q.dx * (34 + i * SPACE), y: q.y + q.dy * (34 + i * SPACE) + 6 };
		const d = distance(b, p), go = Math.min(d, 210 * dt);
		own.data.v = d < 5 ? 1 + i : 0;
		if (d < .5) return;
		b.x += (p.x - b.x) / d * go;
		b.y += (p.y - b.y) / d * go;
	} });
	if (ok) q.line.push(e);
}

function close(c, g) {
	for (const e of waiting(c, g.stop)) trip(c, e, .5);
	g.stop = null;
}

export function step(c, dt, run) {
	const { room, h, s } = c, g = s.stormcallerTroika, now = room.time;
	if (!g) return;
	if (g.gate?.open && now >= g.gate.open) launch(c, g);
	else if (g.gate && !g.gate.open && now >= g.gate.until) {
		g.gate = null;
		g.next = now + (c.b.stormcallerQueue ? 1 : 2);
	}
	if (g.ride) drive(c, g, dt);
	if (g.lamp && now >= g.lamp.at) light(c, g);
	if (g.stop) stand(c, g);
	if (!g.gate && now >= g.next && now >= (g.look ?? 0) && !g.lamp) place(c, g, run);
	for (const o of room.heroes.values()) {
		const a = g.at.get(o.pid);
		g.at.set(o.pid, { x: o.x, y: o.y });
		if (!a || !g.gate || g.gate.open || now < g.gate.born + GROW || !usable(room, o)) continue;
		const d = distance(a, o);
		if (d > 120 || d < .01 || segment(a, o, g.gate) > PASS) continue;
		g.gate.open = now + .1;
		g.gate.way = { x: (o.x - a.x) / d, y: (o.y - a.y) / d };
		tell(c, 36, g.gate.x, g.gate.y);
	}
}

export function row(g) {
	const { gate, ride, stop } = g;
	return [
		gate ? [round(gate.x), round(gate.y), round(gate.born * 100), round(gate.open * 100), round(gate.until * 100)] : 0,
		ride ? [round(ride.x), round(ride.y), round(ride.dx * 100), round(ride.dy * 100), round(ride.from * 100), ride.seats.length] : 0,
		stop ? [round(stop.x), round(stop.y), round(stop.born * 100), round(stop.until * 100), stop.line.length] : 0,
	];
}
