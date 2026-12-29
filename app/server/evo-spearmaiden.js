// #685, #687, #760. Run: the lowered spear runs the first ones through and parts the rest. The bodies ride
// on the shaft and bleed until they die or she stops. With the full spear the shaft is twice as long and a stop
// tears it out: all of them fall at once. The dash belongs to the fence, a sharp turn back to the sweep.
import { PIKE } from '../public/shared/evolutions.js';
import { distance, round } from './smithy-native.js';
import { castLamp, count } from './arsenal-effects.js';
import { heldBy, hold, release } from './evo-puppet.js';
import { ASIDE, big, dot, fallen, fell, near, note, pin, spin, strike, take, track, unit, walker, wrap } from './evo-spearmaiden-bodies.js';
import * as fence from './evo-spearmaiden-fence.js';
import * as sweep from './evo-spearmaiden-sweep.js';

const RUN = 52, STAGGER = .96, RIDE = 'spearRide', SEAT = 40, STEP = 19;
const HELM = 300 * Math.PI / 180, BACK = Math.cos(110 * Math.PI / 180);
// A rider bleeds BLEED of a blow every BEAT. On the full spear the wound does not finish anyone for MERCY seconds.
const BEAT = .4, BLEED = .3, MERCY = 4;
const kit = b => (b.spearmaidenFull ? { seats: 10, tip: PIKE.long } : { seats: 5, tip: PIKE.reach });
const load = v => (v?.riders ?? []).filter(Boolean);

export function dash(room, h) {
	const s = h.arsenalState;
	if (!s || !room.forgeLevels) return;
	fence.dash(room, h);
	// The point stays low during a dash and is ready at once if the run goes on.
	if (h.dash && h.arsenal?.ranks) {
		const v = s.spearWedge, a = Math.atan2(h.dash.y, h.dash.x);
		s.spearWedge = { ...v, a, back: v?.back || !!v && Math.cos(a - v.a) < BACK, run: RUN, epoch: h.moveEpoch, finale: !!room.fin };
	}
}

// The hero prefers a free body: the ones on the shaft are hers already.
export function aim(c, p, kind, range, api) {
	const { room, h } = c, t = api.targetFor(c, p, range);
	if (!t || !heldBy(t, h)) return t;
	let best = null, d = range;
	for (const e of near(room, p, range)) {
		if (e.dead || heldBy(e, h) || distance(p, e) >= d) continue;
		best = e;
		d = distance(p, e);
	}
	return best ?? t;
}

function part(c, v) {
	const { room, h, b } = c, now = room.time, dir = unit(v.a), { tip } = kit(b), wide = PIKE.half;
	let sparks = 0, aside = 0;
	for (const e of h.evoHeld ?? []) if (heldBy(e, h, ASIDE)) aside++;
	for (const e of near(room, h, tip)) {
		if (e.dead || e.hold && e.hold.h !== h) continue;
		const x = e.x - h.x, y = e.y - h.y, along = x * dir.x + y * dir.y, cross = y * dir.x - x * dir.y;
		if (along < -e.r || along > tip + e.r || Math.abs(cross) > e.r + wide - Math.max(0, along) * (wide - 9) / tip) continue;
		if (big(e) && (e.pokeAt ?? 0) <= now) {
			e.pokeAt = now + STAGGER;
			strike(c, e, .45, 'ranks');
			if (b.spearmaidenFull && !e.dead && e.ai === 'sniper' && e.windT > 0 && !e.outpost && !e.caravan) room.stun(e, STAGGER);
			count(h, 'ranks');
			note(c, 60, e.x - dir.x * e.r, e.y - dir.y * e.r);
			continue;
		}
		if (!walker(e, now) || e.pikeUntil > now) continue;
		// A thin wave still has to fill the shaft: the first ones are taken from a wider lane.
		if (along > 12 && Math.abs(cross) < (load(v).length < 3 ? 34 : 26) && mount(c, v, e)) continue;
		if (e.hold) continue;
		const side = Math.sign(cross) || (e.id & 1 ? 1 : -1), width = wide + 12 + e.r - Math.abs(cross);
		const px = e.x, py = e.y;
		e.pikeUntil = now + STAGGER;
		// knock() vetoes a shift toward a teammate: then the body only staggers where it stands.
		room.knock(e, px + dir.y * side, py - dir.x * side, width);
		room.stun(e, STAGGER);
		if (aside < 14 && hold(room, h, e, ASIDE, STAGGER, { move: o => pin(room, o), data: { side } })) aside++;
		strike(c, e, .45, 'ranks');
		count(h, 'ranks');
		if (sparks++ < 2) note(c, 61, px, py, side, round(v.a * 1000));
	}
}

function mount(c, v, e) {
	const { room, h, b } = c, { seats } = kit(b), riders = v.riders ??= [];
	let i = 0;
	while (i < seats && riders[i]) i++;
	if (i >= seats || !take(c, e, RIDE, 1, { ghost: true, debt: false, data: { at: room.time, x: e.x, y: e.y, lamp:c.lamp, beat: room.time + .12 } })) return false;
	riders[i] = e;
	count(h, 'ranks');
	note(c, 62, e.x, e.y);
	return true;
}

// Rigid on the shaft: a body goes where the spear goes and nowhere else.
function carry(c, v) {
	const { room, h, b } = c, now = room.time;
	if (!v?.riders?.length) return;
	const dir = unit(v.a);
	for (const [i, e] of v.riders.entries()) {
		const q = e && !e.dead && heldBy(e, h, RIDE);
		if (!q) { v.riders[i] = null; continue; }
		const k = Math.min(1, (now - q.data.at) / .1), d = SEAT + STEP * i;
		e.x = q.data.x + (h.x + dir.x * d - q.data.x) * k;
		e.y = q.data.y + (h.y + dir.y * d - q.data.y) * k;
		q.until = now + 1;
		pin(room, e);
		if (now < q.data.beat) continue;
		q.data.beat = now + BEAT;
		const hit = castLamp(c, q.data.lamp);
		if (b.spearmaidenFull && now < q.data.at + MERCY && e.hp <= hit.power * BLEED * 1.5) continue;
		strike(hit, e, BLEED, 'ranks');
	}
}

// She turned back or stopped: they slide off in front of the point and lie for a moment.
function slip(c, v) {
	const dir = unit(v.a);
	for (const [i, e] of load(v).entries()) {
		const side = i & 1 ? 1 : -1;
		fell(c, e, { x: e.x + dir.x * 16 - dir.y * side * 14, y: e.y + dir.y * 16 + dir.x * side * 14 }, { lie: .6, rest: .5 });
	}
	v.riders = [];
}

// The full spear is torn out by a stop. The fuller it was, the harder the blow for everybody on it.
function tear(c, v) {
	const { room, h } = c, riders = load(v), n = riders.length, dir = unit(v.a);
	v.riders = [];
	const line = v.run < RUN ? [] : near(room, { x: h.x + dir.x * PIKE.long / 2, y: h.y + dir.y * PIKE.long / 2 }, PIKE.long / 2 + 20).filter(e => {
		const x = e.x - h.x, y = e.y - h.y, along = dot({ x, y }, dir);
		return big(e) && !e.dead && along > 0 && along < PIKE.long + e.r && Math.abs(y * dir.x - x * dir.y) < e.r + 16;
	});
	if (!n && !line.length) return;
	note(c, 63, h.x, h.y, round(v.a * 1000), n);
	count(h, 'spearmaidenFull');
	riders.forEach((e, i) => {
		const side = i & 1 ? 1 : -1;
		fell(c, e, { x: e.x - dir.x * 14 - dir.y * side * 10, y: e.y - dir.y * 14 + dir.x * side * 10 }, { leap: .16, lie: .9, dmg: .5 + .1 * n, id: 'spearmaidenFull', rest: .6 });
	});
	// The big ones cannot be carried: the long point goes into them instead.
	for (const e of line) strike(c, e, 1 + .15 * n, 'spearmaidenFull');
}

function wedge(c, dt, old) {
	const { room, h, s, b } = c, len = distance(h, old);
	let v = s.spearWedge;
	if (h.dash || h.dashPath) {
		if (!v) return;
		if (v.back) { v.back = false; slip(c, v); }
		if (h.dash) v.a = Math.atan2(h.dash.y, h.dash.x);
		return carry(c, v);
	}
	const waiting = h.lastPosT > 0 && !h.lastPosStill && h.lastPosT === v?.posAt;
	if (len > 120 || v && (v.epoch !== h.moveEpoch || v.finale !== !!room.fin)) {
		for (const e of load(v)) if (heldBy(e, h, RIDE)) release(e);
		s.spearWedge = null;
		return;
	}
	// A late packet is not a stop, but never retain the stance indefinitely.
	if (v && s.still >= (waiting ? .38 : .16) - 1e-8) {
		(b.spearmaidenFull ? tear : slip)(c, v);
		s.spearWedge = null;
		return;
	}
	if (len < .01) return carry(c, v);
	const to = Math.atan2(h.y - old.y, h.x - old.x);
	v ??= s.spearWedge = { a: to, run: 0, epoch: h.moveEpoch, finale: !!room.fin };
	v.posAt = h.lastPosT;
	if (Math.cos(to - v.a) < BACK) { slip(c, v); v.a = to; v.run = 0; }
	v.a = wrap(spin(v.a, to, HELM * Math.max(dt, 1 / 15)));
	v.run = Math.min(RUN, v.run + len);
	if (v.run >= RUN) part(c, v);
	carry(c, v);
}

export function step(c, dt, old) {
	const { room, h, b, s } = c;
	if (!room.forgeLevels || h.hero !== 'spearmaiden' || c.id !== 'spear') return;
	if (!b.ranks && !b.spearmaidenFence && !b.spearmaidenSweep) return;
	// A fall or a lost connection: the bodies are free already, nothing may stay on the field without them.
	if (room.time - (s.spearSeen ?? room.time) > .06) s.spearWedge = s.spearFence = s.spearFenceAt = s.spearSweep = s.spearDrag = null;
	s.spearSeen = room.time;
	const now = track(c, old);
	if (b.ranks) wedge(c, dt, old);
	if (b.spearmaidenFence) fence.step(c, dt, old);
	if (b.spearmaidenSweep) sweep.step(c, dt, old, now, load(s.spearWedge).length);
}

const alive = (h, room) => room.forgeLevels && h.arsenalState && h.arsenal && !h.st && !h.offline;

// [axis, run, seats of the shaft: a body or 0, bodies pushed aside with their side as a sign, dragged spear or 0, long shaft]
export function row(h, room) {
	if (!alive(h, room) || !h.arsenal.ranks && !h.arsenal.spearmaidenSweep) return null;
	const v = h.arsenalState.spearWedge, aside = [], drag = sweep.row(h.arsenalState, room);
	for (const e of h.evoHeld ?? []) {
		const q = heldBy(e, h, ASIDE);
		if (q) aside.push(e.id * q.data.side);
	}
	if (!v?.run && !aside.length && !drag) return null;
	return [round((v?.a ?? h.arsenalState.spearDrag?.a ?? 0) * 1000), Math.floor((v?.run ?? 0) / RUN * 100), (v?.riders ?? []).map(e => (e && !e.dead ? e.id : 0)), aside, drag, h.arsenal.spearmaidenFull ? 1 : 0];
}

// [fallen bodies, fence]
export function extraRow(h, room) {
	if (!alive(h, room)) return null;
	const down = fallen(h), out = [down.length ? down : 0, fence.row(h.arsenalState)];
	return out.some(Boolean) ? out : null;
}
