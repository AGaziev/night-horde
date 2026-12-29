// #687 «Головы долой» and «Чья голова?». A dash throws five knives over the pursuit, they
// come home through its backs with the heads. Bodies without a head run in circles.
import { distance, position, round } from './smithy-native.js';
import { castLamp, lampPower, count, effectSource } from './arsenal-effects.js';
import { ordinary } from './evo-common.js';
import { hold, held, heldBy, loose, owe, release } from './evo-puppet.js';
import { movingCircleImpact } from '../public/shared/combat-geometry.js';
import { DASH } from '../public/shared/mobility.js';

export const HEADS = 'rangerHeads', FALL = 'rangerFall';
const KNIVES = 5, GAP = 44, FLIGHT = .36, REACH = 420, HALF = 22, FILL = 3, LEAVE = 140;
const BARE = 3, CHASE = 2.1, WANT = 6, ROLL = .5, ROLL_PATH = 180, DIG = .8, PILE = 5.5, FALLS = 14;
const SHOTS = new Set(['spitter:shot', 'sniper:shot', 'boss:shot', 'gunner:shot']);
const cs = t => round(100 * t);

// Lies on the ground for a moment, thrown aside by `push`. Never lands on a hero.
export function fall(room, h, e, seconds, push = null) {
	if (!ordinary(e, room.time) || held(h, FALL).length >= FALLS) return false;
	const from = position(e), at = room.time;
	return !!hold(room, h, e, FALL, seconds, {
		debt: false, ghost: true, data: { at, flung: !!push },
		move(body) {
			if (!push) return;
			const k = Math.min(1, (room.time - at) / .26), u = 1 - (1 - k) ** 2;
			body.x = from.x + push.x * u;
			body.y = from.y + push.y * u;
		},
	});
}

const store = s => (s.rangerHeads ??= { cast: null, pile: null, bare: new Map(), worn: new Map() });

export function reset(s) {
	const v = s.rangerHeads;
	if (!v) return;
	v.cast = v.pile = null;
	v.bare.clear();
	v.worn.clear();
}

// Called with the dash accepted, the hero still stands at its start.
export function launch(room, h, s) {
	const v = store(s), dir = h.dash, start = position(h);
	if (!dir) return;
	const end = { x: start.x + dir.x * DASH.distance, y: start.y + dir.y * DASH.distance };
	const near = room.grid.query(start.x, start.y, REACH, []).filter(e => !e.dead && distance(e, start) < REACH);
	const back = e => (e.x - start.x) * dir.x + (e.y - start.y) * dir.y < 90;
	const small = near.filter(e => loose(e, room.time));
	let group = small.filter(back);
	if (!group.length) group = small;
	if (!group.length) group = near.sort((a, b) => distance(a, start) - distance(b, start)).slice(0, 1);
	// The middle of the pack, leaning to the side the hero runs from.
	let x = -dir.x * 60, y = -dir.y * 60;
	for (const e of group) {
		x += (e.x - start.x) / group.length;
		y += (e.y - start.y) / group.length;
	}
	const l = Math.hypot(x, y) || 1, ux = x / l, uy = y / l;
	let far = 30;
	for (const e of group) {
		const along = (e.x - start.x) * ux + (e.y - start.y) * uy;
		if (Math.abs((e.x - start.x) * uy - (e.y - start.y) * ux) < GAP * 2.6) far = Math.max(far, along);
	}
	// The whole row must stand on the screen of 1280x720 after the dash.
	far += 40;
	const limit = (o, d, u, r) => (Math.abs(u) < .05 ? Infinity : (Math.sign(u) * r - (o - d)) / u);
	far = Math.max(60, Math.min(far, limit(start.x, end.x, ux, 440), limit(start.y, end.y, uy, 255)));
	const mid = { x: start.x + ux * far, y: start.y + uy * far };
	v.cast = {
		lamp:lampPower(h), at: room.time, from: start, mid, nx: -uy, ny: ux, home: false, hit: new Set(), felled: new Set(), heads: 0,
		knives: Array.from({ length: KNIVES }, (_, i) => {
			const off = (i - 2) * GAP;
			return { x: mid.x - uy * off, y: mid.y + ux * off, off, vx: 0, vy: 0, heads: [], shots: 0, home: false };
		}),
	};
	count(h, HEADS);
}

function behead(c, q, knife, e) {
	const { room, h, s } = c, v = store(s), sheaf = heldBy(e, h, 'rangerSheaf');
	if (v.bare.has(e) || knife.heads.length >= FILL) return false;
	const type = v.worn.get(e) ?? e.type;
	if (!sheaf) {
		if (heldBy(e, h, FALL)) release(e);
		const away = Math.atan2(e.y - h.y, e.x - h.x) + (Math.random() - .5);
		if (e.dead || !hold(room, h, e, HEADS, BARE, {
			any: true, ghost: true, move: run(c, e),
			data: { mode: 0, at: room.time, hx: h.x, hy: h.y, wx: 260 * Math.random() - 130, wy: 110 * Math.random() - 55, x: e.x + Math.cos(away) * 48, y: e.y + Math.sin(away) * 48, a: away + Math.PI, dir: Math.random() < .5 ? -1 : 1 },
			end: () => {
				v.bare.delete(e);
				room.fx.push(['forgefx', h.pid, 13, round(e.x), round(e.y)]);
			},
		})) return false;
	}
	e.rootT = 0;
	v.worn.delete(e);
	v.bare.set(e, type);
	knife.heads.push(type);
	q.heads++;
	owe(e, c.power * (c.b.teeth ? .78 : 1), h, effectSource(c.src, HEADS));
	room.fx.push(['forgefx', h.pid, 10, round(e.x), round(e.y), type]);
	count(h, 'rangerBare');
	return true;
}

// The circles of a headless body drift after the running hero, so the brawl goes on behind his back
// and not beyond the edge of the screen. They never drift towards him.
function chase(room, h, d, dt) {
	const hx = h.x - d.hx, hy = h.y - d.hy;
	d.hx = h.x;
	d.hy = h.y;
	if (h.dash || room.time > d.at + CHASE) return;
	const ox = d.x - h.x, oy = d.y - h.y;
	if (ox * hx + oy * hy < 0) {
		d.x += hx * .7;
		d.y += hy * .7;
	}
	// Each has a place of his own at the end of the leash, or they would run as one lump.
	const lx = ox - d.wx, ly = oy - d.wy, over = Math.hypot(lx / 250, ly / 150);
	if (over <= 1) return;
	const pull = Math.min(1 - 1 / over, 210 * dt / Math.hypot(lx, ly));
	d.x -= lx * pull;
	d.y -= ly * pull;
}

// Blind circles that stagger after the hero, or a stampede to the pile.
function run(c, e) {
	const { room, h, s } = c, v = store(s);
	return (body, dt, q) => {
		const d = q.data, speed = Math.max(150, e.speed * 1.4);
		if (d.mode === 0) {
			if (!c.b.rangerWhoseHead) chase(room, h, d, dt);
			d.a += d.dir * speed / 34 * dt;
			step(body, d.x + Math.cos(d.a) * 48, d.y + Math.sin(d.a) * 40, Math.max(speed * 1.3, 380) * dt);
			return;
		}
		const p = v.pile;
		if (!p) { d.mode = 0; d.x = body.x; d.y = body.y; return; }
		if (d.mode === 1) {
			if (step(body, p.x + Math.cos(d.seat) * 40, p.y + Math.sin(d.seat) * 26, 290 * dt) && room.time > p.at + ROLL) {
				d.mode = 2;
				d.until = room.time + DIG * (.8 + Math.random() * .4);
			}
			return;
		}
		body.x += Math.sin(room.time * 40 + e.id) * 40 * dt;
		if (room.time >= d.until) wear(c, body);
	};
}

function step(body, x, y, most) {
	const dx = x - body.x, dy = y - body.y, l = Math.hypot(dx, dy);
	if (l <= most) { body.x = x; body.y = y; return true; }
	body.x += dx / l * most;
	body.y += dy / l * most;
	return false;
}

function wear(c, e) {
	const { room, h, s } = c, v = store(s), own = v.bare.get(e), p = v.pile;
	const other = p.heads.findIndex(t => t !== own), [type] = p.heads.splice(Math.max(0, other), 1);
	release(e);
	if (e.dead || type === undefined) return;
	if (v.worn.size >= 16) v.worn.delete(v.worn.keys().next().value);
	v.worn.set(e, type);
	count(h, 'rangerWorn');
	hold(room, h, e, HEADS, .5, { any: true, debt: false });
}

// Whose heads the knives take: of everybody left on their way, those nearest to the hero.
// Counted anew every tick, a turn drags the row over others.
function prey(c, q) {
	const { room, h, s, api } = c, v = store(s), out = new Set();
	const lanes = q.knives.filter(k => !k.home && k.heads.length < FILL).map(k => {
		const d = distance(k, h) || 1, u = Math.min(1, 70 / d);
		return { k, room: FILL - k.heads.length, turn: { x: h.x + (k.x - h.x) * u + q.nx * k.off * (1 - u), y: h.y + (k.y - h.y) * u + q.ny * k.off * (1 - u) } };
	});
	if (!lanes.length) return out;
	const x = (h.x + lanes.reduce((a, l) => a + l.k.x, 0) / lanes.length) / 2, y = (h.y + lanes.reduce((a, l) => a + l.k.y, 0) / lanes.length) / 2;
	const reach = Math.max(distance(h, { x, y }), ...lanes.map(l => distance(l.k, { x, y }))) + HALF;
	const near = room.grid.query(x, y, reach + room.maxEnemyR, [])
		.filter(e => !e.dead && !v.bare.has(e) && !q.hit.has(e.id) && (loose(e, room.time) || heldBy(e, h, 'rangerSheaf')))
		.sort((a, b) => distance(a, h) - distance(b, h));
	for (const e of near) {
		let best = null;
		for (const l of lanes) {
			if (!l.room || best && best.room >= l.room) continue;
			if (Math.min(api.edge(l.k, l.turn, e), api.edge(l.turn, h, e)) < e.r + HALF) best = l;
		}
		if (!best) continue;
		best.room--;
		out.add(e);
	}
	return out;
}

function comeHome(c, q, dt) {
	const { room, h } = c, wanted = prey(c, q), speed = Math.min(980, 420 + 1100 * (room.time - q.home));
	for (const k of q.knives) {
		if (k.home) continue;
		const from = position(k), d = distance(k, h), wide = Math.max(0, Math.min(1, (d - 25) / 80));
		const tx = h.x + q.nx * k.off * wide - k.x, ty = h.y + q.ny * k.off * wide - k.y, l = Math.hypot(tx, ty) || 1;
		const go = Math.min(speed * dt, l);
		k.x += tx / l * go;
		k.y += ty / l * go;
		k.vx = (k.x - from.x) / dt;
		k.vy = (k.y - from.y) / dt;
		for (const e of c.api.nearLine(room, from, k, HALF)) {
			if (e.dead || q.hit.has(e.id) || c.api.edge(from, k, e) >= e.r + HALF) continue;
			if (wanted.has(e) && behead(c, q, k, e)) { q.hit.add(e.id); continue; }
			const big = !loose(e, room.time), key = big ? e.id + ':' + k.off : e.id;
			if (q.hit.has(key)) continue;
			q.hit.add(key);
			room.hurtEnemy(e, c.power * (c.b.teeth ? .78 : 1), h, effectSource(c.src, HEADS));
			if (big) room.fx.push(['forgefx', h.pid, 11, round(e.x), round(e.y)]);
		}
		if (distance(k, h) < 26) k.home = true;
	}
	if (q.knives.every(k => k.home)) caught(c, q);
}

function caught(c, q) {
	const { room, h, s, b } = c, v = store(s);
	v.cast = null;
	room.fx.push(['forgefx', h.pid, 12, round(h.x), round(h.y), q.heads, ...q.knives.flatMap(k => k.heads).slice(0, 8)]);
	if (!b.rangerWhoseHead || !q.heads) return;
	// Where the hero is running now, so a turn made afterwards leaves the pile aside.
	const l = Math.hypot(s.vx || 0, s.vy || 0), a = l ? Math.atan2(s.vy, s.vx) : Math.atan2(h.fy || 0, h.fx || 1);
	v.pile = { x: h.x, y: h.y, from: position(h), a, at: room.time, heads: q.knives.flatMap(k => k.heads), felled: new Set() };
	count(h, 'rangerWhoseHead');
	let i = 0;
	for (const e of held(h, HEADS)) {
		if (!v.bare.has(e) || e.hold.data?.mode !== 0) continue;
		e.hold.data.mode = 1;
		e.hold.data.seat = i++ * 2.4;
		e.hold.until = room.time + WANT;
	}
}

function pile(c, p) {
	const { room, h, s } = c, v = store(s), t = room.time - p.at;
	if (t > PILE || t > ROLL + .4 && !held(h, HEADS).some(e => v.bare.has(e))) {
		v.pile = null;
		return;
	}
	if (t > ROLL + .05) return;
	const k = Math.min(1, t / ROLL), u = 1 - (1 - k) ** 2;
	p.x = p.from.x + Math.cos(p.a) * ROLL_PATH * u;
	p.y = p.from.y + Math.sin(p.a) * ROLL_PATH * u;
	for (const e of room.grid.query(p.x, p.y, 34 + room.maxEnemyR, [])) {
		if (p.felled.has(e.id) || distance(e, p) > 34 + e.r || e.hold) continue;
		p.felled.add(e.id);
		const side = Math.sign((e.x - p.x) * -Math.sin(p.a) + (e.y - p.y) * Math.cos(p.a)) || 1, a = p.a + side * .8;
		if (fall(room, h, e, .8, { x: Math.cos(a) * 60, y: Math.sin(a) * 60 })) count(h, 'rangerBowl');
	}
}

// Headless bodies trip those who still have a head. One query for all of them.
function trip(c) {
	const { room, h, s } = c, v = store(s);
	if (!v.bare.size || room.tickNo % 3) return;
	const runners = held(h, HEADS).filter(e => v.bare.has(e) && e.hold.data?.mode < 2);
	if (!runners.length) return;
	const x = runners.reduce((a, e) => a + e.x, 0) / runners.length, y = runners.reduce((a, e) => a + e.y, 0) / runners.length;
	const r = Math.min(420, Math.max(...runners.map(e => distance(e, { x, y }))) + 30);
	for (const o of room.grid.query(x, y, r + room.maxEnemyR, [])) {
		if (o.dead || o.hold || o.rangerTrip > room.time) continue;
		const e = runners.find(b => distance(b, o) < b.r + o.r + 5);
		if (!e) continue;
		const a = Math.atan2(o.y - e.y, o.x - e.x);
		if (!fall(room, h, o, .75, { x: Math.cos(a) * 34, y: Math.sin(a) * 34 })) continue;
		o.rangerTrip = room.time + 2.2;
		if (e.hold.data.mode === 0) e.hold.data.dir *= -1;
		count(h, 'rangerTrip');
	}
}

export function tick(c, dt) {
	const { room, h, s } = c, v = s.rangerHeads;
	if (!v) return;
	for (const e of v.bare.keys()) if (e.dead || e.hold?.h !== h) v.bare.delete(e);
	for (const e of v.worn.keys()) if (e.dead) v.worn.delete(e);
	const q = v.cast;
	if (q?.home) comeHome(castLamp(c,q.lamp), q, dt);
	else if (q && room.time >= q.at + FLIGHT + .22 && !h.dash) {
		q.stop ??= position(h);
		const age = room.time - q.at - FLIGHT, dx = Math.abs(q.mid.x - h.x), dy = Math.abs(q.mid.y - h.y);
		q.lean = Math.min(1, distance(h, q.stop) / LEAVE);
		if (q.lean >= 1 || age > 1.8 || dx > 600 || dy > 335) {
			q.home = room.time;
			room.fx.push(['forgefx', h.pid, 14, round(q.mid.x), round(q.mid.y)]);
		}
	}
	if (v.pile) pile(c, v.pile);
	trip(c);
}

// A knife on its way home cuts up to three shots.
export function shot(room, h, q, radius, start, seconds, ox, oy) {
	const cast = h.arsenalState?.rangerHeads?.cast;
	if (!cast?.home || !SHOTS.has(q.from)) return null;
	let best = null;
	for (const k of cast.knives) {
		if (k.home || k.shots >= 3) continue;
		const at = movingCircleImpact(ox, oy, ox + q.vx * seconds, oy + q.vy * seconds,
			k.x, k.y, k.x + k.vx * seconds, k.y + k.vy * seconds, radius + 14);
		if (at === null || best && start + at * seconds >= best.at) continue;
		best = { at: start + at * seconds, resolve() {
			if (k.shots >= 3) return false;
			k.shots++;
			room.fx.push(['forgefx', h.pid, 15, round(ox + q.vx * seconds * at), round(oy + q.vy * seconds * at)]);
			count(h, 'rangerCut');
			return true;
		} };
	}
	return best;
}

export const row = (s) => {
	const v = s.rangerHeads, q = v?.cast;
	if (!q) return 0;
	if (!q.home) return [1, cs(q.at), round(q.from.x), round(q.from.y), round(q.mid.x), round(q.mid.y), round(Math.atan2(q.ny, q.nx) * 100), round((q.lean || 0) * 100)];
	return [2, cs(q.home), ...q.knives.flatMap(k => (k.home ? [0, 0, -1] : [round(k.x), round(k.y), k.heads.reduce((a, t) => a * 16 + t + 1, 0)]))];
};

// [id, look] pairs. look: 0 runs without a head, 1 digs in the pile, 10 + type wears that head.
export const bodies = s => {
	const v = s.rangerHeads, out = [];
	if (!v) return 0;
	for (const e of v.bare.keys()) out.push(e.id, e.hold?.data?.mode === 2 ? 1 : 0);
	for (const [e, type] of v.worn) out.push(e.id, 10 + type);
	return out.length ? out : 0;
};

export const pileRow = s => {
	const p = s.rangerHeads?.pile;
	return p ? [cs(p.at), round(p.x), round(p.y), p.heads.length, round(p.a * 100)] : 0;
};
