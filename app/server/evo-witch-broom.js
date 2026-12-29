// #687 «Метла» → «Угонщик». A living broom waits beside the road. Run onto it, steer with the
// usual keys over the heads, let go to jump off. With the thief the flown curve becomes a road
// back: an enemy steals the broom and bowls it through his own pack.
import { ENEMIES } from '../public/shared/content.js';
import { segmentDistance2 } from '../public/shared/mobility.js';
import { inTechniqueDash } from './mobility.js';
import { angle, distance, point, round } from './smithy-native.js';
import { castLamp, count, effectSource } from './arsenal-effects.js';
import { clearOfHeroes, heldBy, hold, mount, pass } from './evo-puppet.js';
import { light, thickest, tumble, winged } from './evo-witch-tumble.js';

export const BROOM = {
	ahead: 270, side: 90, seat: 38, far: 420, hop: .4, again: 1.1, behind: 40, mob: 60, ring: 190, close: 78, toad: 95,
	ride: 1.7, speed: 1.75, turn: 560, comb: 56, whip: 60, clap: 84, rest: 4.5, restThief: 5.5,
	call: 240, shout: 340, shy: .45, wait: 1.6, back: 410, beyond: 180, bowl: 60, crash: 92, wide: 460, high: 190,
};
const cs = t => round(100 * t);

// Where the runner's own pursuit will be when the broom lands. Lying bodies stay where they are.
function pursuit(room, h, r) {
	const out = [];
	for (const e of room.grid.query(h.x, h.y, r + room.maxEnemyR, [])) {
		if (e.dead) continue;
		const d = distance(e, h), k = e.hold || d < 1 ? 0 : Math.min(1, e.speed * (BROOM.hop + .3) / d);
		out.push({ x: e.x + (h.x - e.x) * k, y: e.y + (h.y - e.y) * k, r: e.r, d, a: Math.atan2(e.y - h.y, e.x - h.x) });
	}
	return out;
}

// The middle of the widest gap in a tight ring, or null if there is a way out without the broom.
function pocket(foes) {
	const ring = foes.filter(e => e.d < BROOM.ring).map(e => e.a).sort((a, b) => a - b);
	if (ring.length < 6) return null;
	let wide = 0, to = 0;
	ring.forEach((a, i) => {
		const gap = (ring[i + 1] ?? ring[0] + Math.PI * 2) - a;
		if (gap > wide) { wide = gap; to = a + gap / 2; }
	});
	return wide < 1.9 ? to : null;
}

// On the road, but never straight ahead: a runner who does not want the broom passes by.
// Inside a ring it drops at her feet, towards the thinnest side.
function spot(c) {
	const { room, h, s } = c, out = [], moving = s.still < .3 && (s.vx || s.vy), foes = pursuit(room, h, 460);
	const a = moving ? Math.atan2(s.vy, s.vx) : Math.atan2(h.fy, h.fx), free = pocket(foes);
	if (free !== null) for (const j of [0, .5, -.5]) out.push([point(h, free + j, BROOM.close), Math.abs(j)]);
	else if (moving) {
		const p = point(h, a, BROOM.ahead);
		for (const j of [-1, 1]) out.push([point(p, a + Math.PI / 2, BROOM.side * j), 0]);
		for (const j of [.8, -.8, 1.4, -1.4]) out.push([point(h, a + j, 190), Math.abs(j) * 2]);
	} else for (let j = 0; j < 6; j++) out.push([point(h, a + 1.2 + j * .77, 96), 0]);
	let best = out[0][0], least = Infinity;
	for (const [p, turn] of out) {
		if (room.fin && distance(p, { x: room.fin.cx, y: room.fin.cy }) > room.fin.r - 40) continue;
		let n = turn;
		for (const e of foes) {
			if (distance(e, p) < 90 + e.r) n++;
			else if (Math.sqrt(segmentDistance2(e.x, e.y, h.x, h.y, p.x, p.y)) < 40 + e.r) n += .5;
		}
		if (s.witchToad && distance(p, s.witchToad) < BROOM.toad) n += 20;
		if (n < least) { least = n; best = p; }
	}
	return best;
}

function lay(c, from) {
	const p = spot(c), now = c.room.time;
	c.s.witchBroom = { st: 1, x: p.x, y: p.y, from, start: now, at: now + BROOM.hop, look: now + BROOM.hop + BROOM.again };
}

// It plays along like a dog: overtaken or surrounded, it runs ahead again. Never from under the hand.
function passed(c, q) {
	const { room, h, s } = c, d = distance(h, q), v = Math.hypot(s.vx || 0, s.vy || 0);
	if (d > BROOM.far || s.witchToad && distance(q, s.witchToad) < BROOM.toad - 20) return true;
	const along = v && s.still < .2 ? ((q.x - h.x) * s.vx + (q.y - h.y) * s.vy) / v : 0;
	if (along > d * .88 && d < BROOM.ahead + 40) return false;
	if (along < -BROOM.behind) return true;
	let n = 0;
	for (const e of room.grid.query(q.x, q.y, BROOM.mob + room.maxEnemyR, [])) if (!e.dead && !e.hold && distance(e, q) < BROOM.mob + e.r) n++;
	return n >= 3 || d > BROOM.close + 60 && pocket(pursuit(room, h, BROOM.ring)) !== null;
}

export function broom(c, dt, old, api) {
	const { room, h, s } = c, now = room.time, q = s.witchBroom;
	if (!q) {
		if (!(s.broomRest > now)) lay(c, null);
		return;
	}
	if (q.st === 1) lie(c, q, old, api);
	else if (q.st === 2) ride(castLamp(c,q.lamp), q, old, api);
	else steal(castLamp(c,q.lamp), q, dt, api);
}

function lie(c, q, old, api) {
	const { room, h, s } = c, now = room.time, moved = distance(old, h);
	if (now >= q.at - .1 && moved > .5 && api.edge(old, h, q) < BROOM.seat) {
		const v = { speed: BROOM.speed, glide: true, turn: BROOM.turn };
		mount(room, h, BROOM.ride, v);
		h.vaultUntil = now + BROOM.ride + .25;
		s.witchBroom = { st: 2, lamp: c.lamp, from: now, until: now + BROOM.ride, trail: [{ x: h.x, y: h.y }], hit: new Set(), whip: 0 };
		room.fx.push(['forgefx', h.pid, 10, round(q.x), round(q.y)]);
		count(h, 'witchBroom');
		return;
	}
	// A dash leaves it behind at once, usually in the middle of those she has escaped from.
	if (inTechniqueDash(h)) q.look = Math.min(q.look, q.at + .05);
	if (now < q.look || h.dash || h.dashPath) return;
	q.look = now + .1;
	if (passed(c, q)) lay(c, { x: q.x, y: q.y });
}

function ride(c, q, old, api) {
	const { room, h, s, power, src } = c, now = room.time;
	// A dash carries the broom along, the flight is counted from its end.
	if (inTechniqueDash(h)) {
		if (now - q.from < .15) q.until = now + BROOM.ride;
		h.mount.until = q.until;
		h.vaultUntil = q.until + .25;
	}
	if (distance(q.trail.at(-1), h) > 6) q.trail.push({ x: h.x, y: h.y });
	comb(c, q, old, api);
	if (now < q.until && !(s.still >= .12 && h.lastPosStill === true && now - q.from >= .3)) return;
	h.mount.until = Math.min(h.mount.until, now);
	h.vaultUntil = now + .3;
	const r = BROOM.clap * c.area;
	for (const e of room.grid.query(h.x, h.y, r + room.maxEnemyR, [])) {
		if (light(e, now) && !e.hold && distance(e, h) < r + e.r) tumble(c, e, { x: e.x - h.x, y: e.y - h.y }, 62, .5);
	}
	count(h, 'broomLand');
	const thief = !!c.b.witchThief;
	s.broomRest = now + (thief ? BROOM.restThief : BROOM.rest);
	room.fx.push(['forgefx', h.pid, 11, round(h.x), round(h.y), +thief]);
	s.witchBroom = thief ? { st: 3, lamp: q.lamp, x: h.x, y: h.y, from: now, until: now + BROOM.wait, trail: q.trail, foe: null } : null;
}

function comb(c, q, old, api) {
	const { room, h, s, power, src } = c, now = room.time, straw = effectSource(src, 'witchBroom');
	const dx = h.x - old.x, dy = h.y - old.y, len = Math.hypot(dx, dy);
	if (len < .5) return;
	let combed = 0;
	for (const e of api.nearLine(room, old, h, BROOM.whip)) {
		if (e.dead) continue;
		const d = api.edge(old, h, e);
		if (e.boss) {
			if (d > BROOM.whip + e.r || now < q.whip) continue;
			q.whip = now + .5;
			room.hurtEnemy(e, power, h, straw);
		} else {
			if (d > BROOM.comb + e.r * .5 || q.hit.has(e.id)) continue;
			q.hit.add(e.id);
			if (light(e, now)) {
				// Someone else's prank keeps its body.
				if (e.hold) continue;
				const side = Math.sign(dx * (e.y - old.y) - dy * (e.x - old.x)) || 1;
				tumble(c, e, { x: -dy * side + dx * .5, y: dx * side + dy * .5 }, 52, .75, power * .5, straw);
				combed++;
				continue;
			}
			room.hurtEnemy(e, power * .5, h, straw);
		}
		room.fx.push(['forgefx', h.pid, 12, round(e.x), round(e.y - e.r * .6), round(100 * Math.atan2(dy, dx))]);
	}
	if (combed) count(h, 'broomComb', combed);
}

// The road back: the flown curve reversed and a run-out beyond the take-off.
function road(c, q) {
	const path = q.trail.slice().reverse();
	path[0] = { x: q.x, y: q.y };
	let len = 0;
	for (let i = 1; i < path.length; i++) len += distance(path[i - 1], path[i]);
	if (len < 100) {
		const p = thickest(c.room, q, 340) ?? point(q, Math.atan2(-c.s.vy || 0, -c.s.vx || 1), 200);
		return [path[0], point(q, angle(q, p), Math.max(280, distance(q, p) + 90))];
	}
	const n = path.length, a = path[Math.max(0, n - 4)], b = path[n - 1];
	return [...path, point(b, angle(a, b), BROOM.beyond)];
}

// A body with arms and legs makes the joke, so it is called from farther away. A bat or a wisp
// gets the broom only when nobody better is near or about to stand up.
function rider(c, q) {
	const { room, h } = c, now = room.time;
	let best = null, least = Infinity, soon = false;
	for (const e of room.grid.query(q.x, q.y, BROOM.shout + room.maxEnemyR, [])) {
		const d = distance(e, q), small = winged(e);
		if (!light(e, now) || d > (small ? BROOM.call : BROOM.shout)) continue;
		if (e.hold && !(heldBy(e, h, 'tumble') && now > e.hold.data.land)) {
			if (!small && heldBy(e, h, 'tumble')) soon = true;
			continue;
		}
		const cost = d + (small ? 1000 : 0);
		if (cost < least) { least = cost; best = e; }
	}
	return best && winged(best) && (soon || now < q.from + BROOM.shy) ? null : best;
}

function steal(c, q, dt, api) {
	const { room, h, s, power } = c, now = room.time, hat = s.witchHat;
	if (q.st === 3) {
		if (!q.foe) {
			const worn = hat?.st === 2 && hat.foe;
			if (worn && !worn.dead && distance(worn, q) < BROOM.call && pass(worn, h, 'thief', 9, { ghost: true })) q.foe = worn;
			if (!q.foe) q.foe = rider(c, q);
			if (q.foe && q.foe !== worn && !(q.foe.hold ? pass(q.foe, h, 'thief', 9, { ghost: true }) : hold(room, h, q.foe, 'thief', 9, { ghost: true }))) q.foe = null;
			if (q.foe) {
				q.jump = { x: q.foe.x, y: q.foe.y };
				q.start = now;
				// A far one has to run for it first.
				q.run = Math.max(.22, distance(q.foe, q) / 800);
				q.until = now + q.run + .02;
				count(h, 'witchThief');
			}
		}
		if (q.foe) {
			const k = Math.min(1, (now - q.start) / q.run);
			q.foe.x = q.jump.x + (q.x - q.jump.x) * k;
			q.foe.y = q.jump.y + (q.y - q.jump.y) * k;
		}
		if (now < q.until) return;
		Object.assign(q, { st: 4, path: road(c, q), i: 1, off: 0, hit: new Set(), went: 0, a: 0, from: now, base: { x: q.x, y: q.y } });
		room.fx.push(['forgefx', h.pid, 13, round(q.x), round(q.y)]);
	}
	if (q.foe && (q.foe.dead || !heldBy(q.foe, h, 'thief'))) q.foe = null;
	const before = { x: q.x, y: q.y };
	let left = BROOM.back * Math.min(1, .35 + (now - q.from) * 3) * dt;
	while (left > 0 && q.i < q.path.length) {
		const to = q.path[q.i], d = distance(q.base, to);
		if (d > 0) q.a = angle(q.base, to);
		if (d <= left) { q.base = to; q.i++; left -= d; } else { q.base = point(q.base, q.a, left); left = 0; }
	}
	// It leans towards the nearest pack, but keeps to the drawn road.
	let want = 0, near = 100;
	const nx = -Math.sin(q.a), ny = Math.cos(q.a);
	for (const e of room.grid.query(q.base.x, q.base.y, 100, [])) {
		const ahead = (e.x - q.base.x) * Math.cos(q.a) + (e.y - q.base.y) * Math.sin(q.a), d = distance(e, q.base);
		if (e.dead || e.hold || ahead < 0 || d > near) continue;
		near = d;
		want = Math.max(-40, Math.min(40, (e.x - q.base.x) * nx + (e.y - q.base.y) * ny));
	}
	q.off += Math.max(-160 * dt, Math.min(160 * dt, want - q.off));
	const at = clearOfHeroes(room, { x: q.base.x + nx * q.off, y: q.base.y + ny * q.off }, now - q.from < .25 ? 0 : 60);
	q.x = at.x;
	q.y = at.y;
	if (q.foe) { q.foe.x = q.x; q.foe.y = q.y; }
	// The crash is the punchline, it must stay on the screen.
	const gone = Math.abs(q.x - h.x) > BROOM.wide || Math.abs(q.y - h.y) > BROOM.high;
	let crash = q.i >= q.path.length || gone && now - q.from > .4;
	const src = effectSource(c.src, 'witchThief');
	for (const e of api.nearLine(room, before, q, BROOM.bowl)) {
		if (e.dead || e === q.foe || q.hit.has(e.id) || api.edge(before, q, e) > BROOM.bowl + e.r * .5) continue;
		if (e.boss) { crash = true; continue; }
		q.hit.add(e.id);
		if (light(e, now) && (!e.hold || heldBy(e, h, 'tumble'))) {
			const side = Math.sign((e.x - q.x) * nx + (e.y - q.y) * ny) || 1;
			tumble(c, e, { x: nx * side + Math.cos(q.a) * .9, y: ny * side + Math.sin(q.a) * .9 }, 84, .8, power * .9, src);
			count(h, 'broomBowl');
		} else room.hurtEnemy(e, power * .9, h, src);
	}
	if (crash) finish(c, q, src);
}

function finish(c, q, src) {
	const { room, h, s, power } = c, now = room.time, r = BROOM.crash * c.area;
	const foe = q.foe;
	q.foe = null;
	if (foe) {
		if (s.witchHat?.foe === foe && s.witchHat.st === 2) {
			pass(foe, h, 'hat', 9, { ghost: true });
			s.witchHat.now = true; // his whole escort is already here
		} else tumble(c, foe, { x: Math.cos(q.a), y: Math.sin(q.a) }, 96, .6, power * 2, src);
	}
	for (const e of room.grid.query(q.x, q.y, r + room.maxEnemyR, [])) {
		if (e.dead || e === foe || distance(e, q) > r + e.r * .5) continue;
		if (light(e, now) && !e.hold) tumble(c, e, { x: e.x - q.x, y: e.y - q.y }, 70, .6, power * 1.3, src);
		else room.hurtEnemy(e, power * 1.3, h, src);
	}
	room.breakAround(q.x, q.y, r, h);
	room.fx.push(['forgefx', h.pid, 14, round(q.x), round(q.y)]);
	s.witchBroom = null;
	s.broomRest = Math.max(s.broomRest, now + 1.6);
}

// Bats and wisps are painted as riders of their own: the usual body is too small to be seen there.
const kind = e => (e && winged(e) ? [e.def === ENEMIES.bat ? 1 : 2] : []);

// 0 none · [1, x, y, landing, from x, from y] waits · [2, until, take-off] ridden ·
// [3, x, y, until, thief, 1 bat 2 wisp] left behind · [4, x, y, heading, thief, 1 bat 2 wisp] stolen
export function broomRow(s) {
	const q = s.witchBroom;
	if (!q) return 0;
	if (q.st === 1) return [1, round(q.x), round(q.y), cs(q.at), ...(q.from ? [round(q.from.x), round(q.from.y)] : [])];
	if (q.st === 2) return [2, cs(q.until), cs(q.from)];
	if (q.st === 3) return [3, round(q.x), round(q.y), cs(q.until), q.foe?.id ?? 0, ...kind(q.foe)];
	return [4, round(q.x), round(q.y), round(100 * q.a), q.foe?.id ?? 0, ...kind(q.foe)];
}
