// #685, #687. Run: the lowered spear parts the crowd and follows the run. With the skewer the
// bodies met by the point ride on the shaft until a sharp turn flings them on.
// Dash and stop belong to the fence and the maypole.
import { PIKE } from '../public/shared/evolutions.js';
import { distance, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { brute } from './evo-common.js';
import { deferred, heldBy, hold, pass, release } from './evo-puppet.js';
import { ASIDE, big, dot, fallen, halted, near, note, pin, spin, strike, take, tumble, turning, unit, walker, wrap } from './evo-spearmaiden-bodies.js';
import * as fence from './evo-spearmaiden-fence.js';
import * as pole from './evo-spearmaiden-pole.js';

const RUN = 52, TIP = PIKE.reach, BEAM = PIKE.half, STAGGER = .96;
const HELM = 300 * Math.PI / 180, BACK = Math.cos(110 * Math.PI / 180);
const RIDE = 'spearRide', THROWN = 'spearThrown', SEATS = 5, SEAT = 40, STEP = 19, CARRY = 5;
const SPEED = 620, LANE = 40, FAR = 320, CUT = 6;

export function dash(room, h) {
	const s = h.arsenalState;
	if (!s || !room.forgeLevels) return;
	fence.dash(room, h);
	const v = s.spearWedge, to = Math.atan2(h.dash?.y ?? 0, h.dash?.x ?? 1);
	if (v?.riders?.length) v.throwTo = to;
	// The point stays low during a dash and is ready at once if the run goes on.
	if (h.dash && h.arsenal?.ranks) s.spearWedge = { ...v, a: to, run: RUN, epoch: h.moveEpoch, finale: !!room.fin };
}

// The hero prefers a free body, the led ones take the throw only when nobody else is in reach.
export function aim(c, p, kind, range, api) {
	const { room, h } = c, t = api.targetFor(c, p, range);
	if (!t?.hold || t.hold.h !== h || !deferred(t, h, c.src)) return t;
	let best = null, d = range;
	for (const e of near(room, p, range)) {
		if (e.dead || e.hold && deferred(e, h, c.src) || distance(p, e) >= d) continue;
		best = e;
		d = distance(p, e);
	}
	return best ?? t;
}

function part(c, v) {
	const { room, h } = c, now = room.time, dir = unit(v.a);
	let sparks = 0, aside = 0;
	for (const e of h.evoHeld ?? []) if (heldBy(e, h, ASIDE)) aside++;
	for (const e of near(room, h, TIP)) {
		if (e.dead || e.hold && e.hold.h !== h) continue;
		const x = e.x - h.x, y = e.y - h.y, along = x * dir.x + y * dir.y, cross = y * dir.x - x * dir.y;
		if (along < -e.r || along > TIP + e.r || Math.abs(cross) > e.r + BEAM - Math.max(0, along) * (BEAM - 9) / TIP) continue;
		if (big(e) && (e.pokeAt ?? 0) <= now) {
			e.pokeAt = now + STAGGER;
			strike(c, e, .45, 'ranks');
			count(h, 'ranks');
			note(c, 1, e.x - dir.x * e.r, e.y - dir.y * e.r);
			continue;
		}
		if (!walker(e, now) || e.pikeUntil > now) continue;
		// A thin wave still has to fill the shaft: the first ones are taken from a wider lane.
		if (c.b.spearmaidenSkewer && along > 12 && Math.abs(cross) < ((v.riders?.length ?? 0) < 3 ? 34 : 26) && mount(c, v, e)) continue;
		if (e.hold) continue;
		const side = Math.sign(cross) || (e.id & 1 ? 1 : -1), width = BEAM + 12 + e.r - Math.abs(cross);
		const px = e.x, py = e.y;
		e.pikeUntil = now + STAGGER;
		// knock() vetoes a shift toward a teammate: then the body only staggers where it stands.
		room.knock(e, px + dir.y * side, py - dir.x * side, width);
		room.stun(e, STAGGER);
		if (aside < 14 && hold(room, h, e, ASIDE, STAGGER, { move: b => pin(room, b), data: { side } })) {
			aside++;
			v.cut = now - (v.cutAt ?? 0) < .9 ? v.cut + 1 : 1;
			v.cutAt = now;
		}
		strike(c, e, .45, 'ranks');
		count(h, 'ranks');
		if (sparks++ < 2) note(c, 2, px, py, side, round(v.a * 1000));
	}
}

// Out on the far side of a crowd: both walls of the lane fall over behind her.
function topple(c, v) {
	const { room, h, s } = c;
	if (!(v.cut >= CUT) || room.time - v.cutAt < .2) return;
	v.cut = 0;
	// The bodies are wanted for a throw or for the fence.
	if (v.riders?.length || s.spearFence || s.spearFenceAt) return;
	const dir = unit(v.a);
	let n = 0, x = 0, y = 0;
	for (const e of [...(h.evoHeld ?? [])]) {
		const q = heldBy(e, h, ASIDE);
		if (!q || e.dead) continue;
		n++;
		x += e.x;
		y += e.y;
		tumble(c, e, { x: e.x + dir.y * q.data.side * 38, y: e.y - dir.x * q.data.side * 38 }, { lie: .8 });
	}
	if (n > 2) note(c, 3, x / n, y / n, round(v.a * 1000));
}

function mount(c, v, e) {
	const { room, h } = c, riders = v.riders ??= [];
	if (riders.length >= SEATS || !take(c, e, RIDE, CARRY + 2, { ghost: true, data: { at: room.time, x: e.x, y: e.y } })) return false;
	if (!riders.length) v.loadAt = room.time;
	riders.push(e);
	count(h, 'spearmaidenSkewer');
	note(c, 10, e.x, e.y);
	return true;
}

function carry(c, v) {
	const { room, h } = c;
	if (!v?.riders?.length) return;
	v.riders = v.riders.filter(e => !e.dead && heldBy(e, h, RIDE));
	const dir = unit(v.a);
	v.riders.forEach((e, i) => {
		const q = e.hold, k = Math.min(1, (room.time - q.data.at) / .1), d = SEAT + STEP * i;
		e.x = q.data.x + (h.x + dir.x * d - q.data.x) * k;
		e.y = q.data.y + (h.y + dir.y * d - q.data.y) * k;
		pin(room, e);
	});
}

// Turns the throw by up to 20 degrees to the thickest part of the crowd ahead. Nobody there: wider steps,
// the side she turned away from first, and at last over the shoulder. Grass is no answer to a full shaft.
const SECTORS = [[0, 1, 2], [3, 4, 5, 6, 7], [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]];
function assist(c, at, a, reach, side) {
	const { room, h } = c;
	const list = near(room, at, FAR).filter(e => !e.dead && (!e.hold || heldBy(e, h, ASIDE)) && (walker(e, room.time) || big(e)));
	let one = null;
	for (const [i, steps] of SECTORS.entries()) {
		const far = i > 1 ? FAR : reach;
		let best = a, most = 0;
		for (const j of steps) for (const turn of j ? [j * side, -j * side] : [0]) {
			const to = a + turn * Math.PI / 18, u = unit(to);
			let n = 0;
			for (const e of list) {
				const x = e.x - at.x, y = e.y - at.y, d = x * u.x + y * u.y;
				if (d > 0 && d < far && Math.abs(y * u.x - x * u.y) < LANE) n++;
			}
			if (n > most) { most = n; best = to; }
		}
		const found = { a: best, reach: far };
		// A loner ahead is a poor target when a group stands a bit to the side.
		if (one) return most > 2 ? found : one;
		if (most > 1 || most && i) return found;
		if (most) one = found;
	}
	return { a, reach };
}

function fling(c, v, a, reach, to = a) {
	const { room, h, s } = c, riders = v.riders ?? [];
	v.riders = [];
	v.throwTo = null;
	if (!riders.length) return;
	const at = { x: h.x + Math.cos(v.a) * 60, y: h.y + Math.sin(v.a) * 60 };
	({ a, reach } = assist(c, at, a, reach, -Math.sign(wrap(to - a)) || 1));
	const list = riders.filter(e => pass(e, h, THROWN, 2, { ghost: true }));
	const n = list.length;
	const seats = list.map((e, i) => ({ e, x: e.x - at.x, y: e.y - at.y, X: ((i % 2) - .5) * 26, Y: (i - (n - 1) / 2) * 15 }));
	// One bundle in the air: a second turn within the flight drops the first where it is.
	if (s.spearBundle) scatter(c, s.spearBundle);
	s.spearBundle = { ...at, a, born: room.time, left: reach, list: seats, hit: new Set(), epoch: h.moveEpoch };
	note(c, 11, at.x, at.y, round(a * 1000), n);
}

function scatter(c, b) {
	const { room, h, s } = c, dir = unit(b.a);
	s.spearBundle = null;
	const n = b.list.length;
	b.list.forEach(({ e }, i) => {
		if (e.dead || !heldBy(e, h, THROWN)) return;
		if (fence.catchBody(c, e)) return;
		const a = b.a + (n > 1 ? (i / (n - 1) - .5) * 2.6 : 0), r = 34 + 26 * (i % 2);
		tumble(c, e, { x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r }, { dmg: .6, id: 'spearmaidenSkewer', rest: 1 });
	});
	note(c, 12, b.x + dir.x * 14, b.y + dir.y * 14, n);
}

function fly(c, dt) {
	const { room, h, s } = c, b = s.spearBundle;
	if (!b) return;
	b.list = b.list.filter(q => !q.e.dead && heldBy(q.e, h, THROWN));
	if (!b.list.length) { s.spearBundle = null; return; }
	const dir = unit(b.a), go = Math.min(b.left, SPEED * dt), k = Math.min(1, (room.time - b.born) / .12);
	b.x += dir.x * go;
	b.y += dir.y * go;
	b.left -= go;
	for (const q of b.list) {
		const X = q.X * dir.x - q.Y * dir.y, Y = q.X * dir.y + q.Y * dir.x;
		q.e.x = b.x + q.x + (X - q.x) * k;
		q.e.y = b.y + q.y + (Y - q.y) * k;
		pin(room, q.e);
	}
	for (const e of near(room, b, LANE)) {
		if (e.dead || b.hit.has(e) || distance(e, b) > LANE + e.r) continue;
		if (big(e)) {
			strike(c, e, .8 + .3 * b.list.length, 'spearmaidenSkewer');
			b.x -= dir.x * 30;
			b.y -= dir.y * 30;
			return scatter(c, b);
		}
		if (e.hold && !heldBy(e, h, ASIDE) || !walker(e, room.time)) continue;
		b.hit.add(e);
		const side = Math.sign((e.y - b.y) * dir.x - (e.x - b.x) * dir.y) || 1;
		if (b.hit.size <= 4) note(c, 13, e.x, e.y);
		tumble(c, e, { x: e.x + dir.x * 58 - dir.y * side * 26, y: e.y + dir.y * 58 + dir.x * side * 26 }, { dmg: .5, id: 'spearmaidenSkewer' });
		count(h, 'spearmaidenSkewer');
	}
	if (pole.catchBodies(c, b, b.list)) return;
	if (fence.meets(c, b) || b.left <= 0) scatter(c, b);
}

function wedge(c, dt, old, turn) {
	const { room, h, s } = c, len = distance(h, old);
	let v = s.spearWedge;
	if (v && v.throwTo != null) fling(c, v, v.throwTo, 320);
	if (h.dash || h.dashPath) {
		if (v && h.dash) v.a = Math.atan2(h.dash.y, h.dash.x);
		return;
	}
	const waiting = h.lastPosT > 0 && !h.lastPosStill && h.lastPosT === v?.posAt;
	const changed = v && (v.epoch !== h.moveEpoch || v.finale !== !!room.fin);
	if (len > 120 || changed) {
		for (const e of v?.riders ?? []) if (heldBy(e, h, RIDE)) release(e);
		s.spearWedge = null;
		return;
	}
	// A late packet is not a stop, but never retain the stance indefinitely.
	if (v && s.still >= (waiting ? .38 : .16) - 1e-8) {
		if (v.riders?.length && !pole.catchBodies(c, h, v.riders.map(e => ({ e })))) fling(c, v, v.a, 200);
		s.spearWedge = null;
		return;
	}
	if (len < .01) return carry(c, v);
	const to = Math.atan2(h.y - old.y, h.x - old.x);
	v ??= s.spearWedge = { a: to, run: 0, epoch: h.moveEpoch, finale: !!room.fin };
	v.posAt = h.lastPosT;
	if (v.riders?.length && (turn || room.time - v.loadAt > CARRY)) {
		// By inertia: the bundle leaves where the hero was running a moment ago.
		fling(c, v, turn ? Math.atan2(turn.from.y, turn.from.x) : v.a, 320, turn ? Math.atan2(turn.to.y, turn.to.x) : v.a);
	}
	if (Math.cos(to - v.a) < BACK) { v.a = to; v.run = 0; }
	v.a = wrap(spin(v.a, to, HELM * Math.max(dt, 1 / 15)));
	v.run = Math.min(RUN, v.run + len);
	if (v.run >= RUN) { part(c, v); topple(c, v); }
	carry(c, v);
}

export function step(c, dt, old) {
	const { room, h, b } = c;
	if (!room.forgeLevels || h.hero !== 'spearmaiden' || c.id !== 'spear') return;
	if (!b.ranks && !b.spearmaidenFence && !b.spearmaidenMaypole) return;
	const s = c.s;
	// A fall or a lost connection: the bodies are free already, nothing may stay on the field without them.
	if (room.time - (s.spearSeen ?? room.time) > .06) s.spearWedge = s.spearBundle = s.spearFence = s.spearFenceAt = s.spearPole = null;
	s.spearSeen = room.time;
	const turn = turning(c, old);
	// The pole goes first: a stop with a load hands the riders to its ribbons.
	if (b.spearmaidenMaypole) pole.step(c, dt, old, halted(c));
	if (b.ranks) {
		wedge(c, dt, old, turn);
		fly(c, dt);
	}
	if (b.spearmaidenFence) fence.step(c, dt, old, turn);
}

const alive = (h, room) => room.forgeLevels && h.arsenalState && h.arsenal && !h.st && !h.offline;

// [axis, run, riders on the shaft, bodies pushed aside with their side as a sign]
export function row(h, room) {
	if (!alive(h, room) || !h.arsenal.ranks) return null;
	const v = h.arsenalState.spearWedge, aside = [];
	for (const e of h.evoHeld ?? []) {
		const q = heldBy(e, h, ASIDE);
		if (q) aside.push(e.id * q.data.side);
	}
	if (!v?.run && !aside.length) return null;
	return [round((v?.a ?? 0) * 1000), Math.floor((v?.run ?? 0) / RUN * 100), (v?.riders ?? []).filter(e => !e.dead).map(e => e.id), aside];
}

// [fallen bodies, bundle, fence, pole]
export function extraRow(h, room) {
	if (!alive(h, room)) return null;
	const s = h.arsenalState, down = fallen(h, room.time), b = s.spearBundle;
	const out = [down.length ? down : 0, b ? [round(b.x), round(b.y), round(b.a * 1000), ...b.list.map(q => q.e.id)] : 0,
		fence.row(s, room), pole.row(s, room)];
	return out.some(Boolean) ? out : null;
}
