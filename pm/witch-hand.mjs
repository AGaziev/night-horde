// #752 SIM_WITCH=1: a witch who plays her own cards on purpose, for both code variants of a comparison (see run-sim.mjs).
// She sees only what the screen shows: bodies, shots and the rows of her own moves. The attention is the same for every
// variant: one try, then a pause of SIM_WITCH_EVERY seconds. A shot nearby or low health always comes first.
//   before #752  runs onto the lying broom, passes a step beside the first pursuer while the hat waits
//   since #752   runs one circle round the place where the pack is now
// In the air both turn towards the thickest side while they have health to spare. The dash is pressed when six or more are close, by both:
// into the calm as every bot does, and with «Полёт» through the crowd, as its card asks.
// How she plays, for the search of a cause: SIM_WITCH_FLY=crowd|through|calm (into the crowd and round in it · the same dash,
// then straight out on the far side · into the calm and away), SIM_WITCH_CIRCLE=0 never circles on purpose.
const FLY = process.env.SIM_WITCH_FLY ?? 'crowd', CIRCLES = process.env.SIM_WITCH_CIRCLE !== '0';
// SIM_WITCH_AWARE=1: playing a card on foot she steps round whoever stands in her way, as a player does. Default: she does not.
const AWARE = process.env.SIM_WITCH_AWARE === '1';
const EVERY = +(process.env.SIM_WITCH_EVERY ?? 4), LONGEST = 5.5, WIDE = 115;
export const CARDS = ['witchBroom', 'witchThief', 'witchHat', 'witchToad', 'witchFlight', 'witchVirage', 'witchCircle', 'witchTsar'];
const ANSWERS = { broom: ['witchBroom'], hat: ['witchHat'], circle: ['witchCircle', 'witchTsar'] };
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
const sum = (h, ids) => ids.reduce((a, id) => a + (h.arsenalStats?.[id] ?? 0), 0);

export const pressed = (r, h) => h.hp < h.maxHp * .35 || r.enemies.filter(e => !e.dead && (e.x - h.x) ** 2 + (e.y - h.y) ** 2 < 200 * 200).length >= 6;
// Through the crowd, but with health to spare. null: into the calm.
export function dashThrough(r, h) {
	const g = FLY !== 'calm' && h.arsenal?.witchFlight && h.hp > h.maxHp * .5 ? heap(r, h, 280) : null;
	return g && Math.hypot(g.x, g.y) > 24 ? unit(g.x, g.y) : null;
}
export const start = () => ({ next: 0, act: null, tries: {}, answered: {}, got: {}, flights: 0, up: false, lord: null, landed: -9, phases: {}, falls: [] });
export const flying = (r, h) => (h.mount?.until > r.time && h.mount.glide ? h.mount : null);

function heap(r, h, reach) {
	let x = 0, y = 0, n = 0;
	for (const e of r.enemies) {
		if (e.dead || Math.hypot(e.x - h.x, e.y - h.y) > reach + (e.boss ? e.r : 0)) continue;
		x += e.x - h.x; y += e.y - h.y; n++;
	}
	return n ? { x: x / n, y: y / n, n } : null;
}
function first(r, h, reach) {
	let best = null, near = reach;
	for (const e of r.enemies) { const d = Math.hypot(e.x - h.x, e.y - h.y); if (!e.dead && !e.boss && !e.elite && d < near) { near = d; best = { x: e.x - h.x, y: e.y - h.y, d }; } }
	return best;
}
// What the cards offer on the screen right now.
function offer(r, h, extra) {
	const b = h.arsenal ?? {};
	if (b.witchBroom && extra[0]?.[0] === 1 && Math.hypot(extra[0][1] - h.x, extra[0][2] - h.y) < 320 && first(r, h, 260)) return 'broom';
	if (b.witchHat && extra[1]?.[0] === 0 && first(r, h, 230)) return 'hat';
	if (CIRCLES && b.witchCircle && (b.witchTsar || !extra[2])) { const g = heap(r, h, 260); if (g && (g.n >= 2 || r.fin)) return 'circle'; }
	return null;
}
const lead = {
	broom(r, h, extra) { return extra[0]?.[0] === 1 ? unit(extra[0][1] - h.x, extra[0][2] - h.y) : null; },
	hat(r, h, extra, a) {
		const f = first(r, h, 260);
		if (!f || extra[1]?.[0] !== 0) return null;
		const lean = f.d > 110 ? .2 : .62;
		return unit(f.x / f.d - a.side * f.y / f.d * lean, f.y / f.d + a.side * f.x / f.d * lean);
	},
	circle(r, h, extra, a) {
		const g = extra[1];
		a.ring = g?.length > 1;
		if (a.ring) return unit(g[4] - h.x, g[5] - h.y);
		if (!a.at) { const p = heap(r, h, 260); if (!p) return null; const [x, y] = unit(p.x, p.y); a.at = { x: h.x + x * WIDE, y: h.y + y * WIDE }; }
		const x = a.at.x - h.x, y = a.at.y - h.y, d = Math.hypot(x, y) || 1, pull = Math.max(-.8, Math.min(.8, (d - WIDE) / 60));
		return unit(x / d * pull - a.side * y / d, y / d * pull + a.side * x / d);
	},
};

export function steer(r, h, s, extra, vx, vy) {
	const lowHealth = h.hp < h.maxHp * .35;
	if (flying(r, h)) {
		if (h.arsenal?.witchFlight && FLY !== 'crowd') return FLY === 'calm' ? [vx, vy] : unit(h.fx || 1, h.fy || 0);
		if (lowHealth) return [vx, vy];
		const g = heap(r, h, 280);
		return g && Math.hypot(g.x, g.y) > 24 ? unit(g.x, g.y) : [vx, vy];
	}
	const danger = lowHealth || r.hostile.some(q => (q.x - h.x) ** 2 + (q.y - h.y) ** 2 < 90 * 90);
	if (!s.act) {
		if (danger || r.time < s.next) return [vx, vy];
		const kind = offer(r, h, extra);
		if (!kind) return [vx, vy];
		s.tries[kind] = (s.tries[kind] ?? 0) + 1;
		s.act = { kind, till: r.time + LONGEST, was: sum(h, ANSWERS[kind]), side: s.tries[kind] % 2 ? 1 : -1 };
	}
	const a = s.act, done = sum(h, ANSWERS[a.kind]) > a.was, dir = done || r.time > a.till ? null : lead[a.kind](r, h, extra, a);
	if (done) s.answered[a.kind] = (s.answered[a.kind] ?? 0) + 1;
	if (!dir || lowHealth) { s.act = null; s.next = r.time + EVERY; return [vx, vy]; }
	return danger ? [vx, vy] : AWARE ? around(r, h, dir) : dir;
}
// The smallest turn off the wanted way that leaves the next 95 units free.
function around(r, h, [ux, uy]) {
	const near = r.enemies.filter(e => !e.dead && !e.hold?.calm && Math.hypot(e.x - h.x, e.y - h.y) < 95 + e.r);
	let best = [ux, uy], low = Infinity;
	for (const a of [0, .35, -.35, .7, -.7, 1.05, -1.05]) {
		const x = ux * Math.cos(a) - uy * Math.sin(a), y = ux * Math.sin(a) + uy * Math.cos(a);
		let cost = Math.abs(a) * .6;
		for (const e of near) { const ex = e.x - h.x, ey = e.y - h.y; if (ex * x + ey * y > 0 && Math.abs(ey * x - ex * y) < e.r + 20) cost++; }
		if (cost < low) { low = cost; best = [x, y]; }
	}
	return best;
}

// Reads only, once per tick.
export function watch(r, h, s) {
	for (const id of CARDS) if (h.arsenal?.[id] && s.got[id] === undefined) s.got[id] = Math.round(r.time);
	const up = !!flying(r, h);
	if (up && !s.up) s.flights++;
	s.up = up;
	if (!s.lord && r.fin?.lord) s.lord = { at: r.time, stats: { ...h.arsenalStats } };
}

// What she was doing when it hurt: in the air, two seconds after a landing, playing a card on foot, or simply walking.
const phase = (r, h, s) => (h.mount?.until > r.time ? 'air' : r.time - s.landed < 2 ? 'land' : s.act?.kind ?? 'walk');
// Which part of the circle it is: quarters of the turn round the middle, or the run to the shown closing point.
const stage = a => (a?.ring ? 'closing' : 'q' + (1 + Math.min(3, Math.floor((a?.turn ?? 0) / (Math.PI / 2)))));
const row = (s, k) => (s.phases[k] ??= { sec: 0, near: 0, held: 0, shot: 0, touch: 0 });
export function ledger(r, h, s, dt) {
	if (h.st !== 0) return;
	if (h.mount?.until > r.time) s.landed = r.time;
	const q = row(s, phase(r, h, s));
	q.sec += dt;
	const a = s.act;
	if (a?.at) {
		const x = h.x - a.at.x, y = h.y - a.at.y;
		if (a.last) a.turn = (a.turn ?? 0) + Math.abs(Math.atan2(a.last.x * y - a.last.y * x, a.last.x * x + a.last.y * y));
		a.last = { x, y };
	}
	if (a?.kind === 'circle') {
		const by = q.stages ??= {}, k = stage(a);
		by[k] = (by[k] ?? 0) + dt;
	}
	for (const e of r.enemies) if (!e.dead && (e.x - h.x) ** 2 + (e.y - h.y) ** 2 < 130 * 130) { q.near += dt; if (e.hold?.calm) q.held += dt; }
}
export function wounds(r, hands) {
	const own = r.hurtPlayer;
	r.hurtPlayer = function (h, dmg, from, ...rest) {
		const s = hands.get(h.pid), was = h.taken, st = h.st, k = s && phase(r, h, s), out = own.call(this, h, dmg, from, ...rest);
		if (s && h.taken > was) {
			const q = row(s, k), by = q.by ??= {}, name = k === 'circle' ? stage(s.act) + ' ' + from : from;
			q[/:(shot|blast|aoe)$/.test(from) ? 'shot' : 'touch'] += h.taken - was;
			by[name] = (by[name] ?? 0) + (h.taken - was);
		}
		if (s && st === 0 && h.st !== 0) s.falls.push([Math.round(r.time), k, from]);
		return out;
	};
}
