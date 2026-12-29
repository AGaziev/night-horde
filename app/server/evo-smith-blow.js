// #750 «Сплеча» and «Раскол». The smith stops, the hammer goes up and falls on the nearest heap: everybody
// under it is hurt and stunned. With the second card the ground splits from there, straight through the chase.
import { angle, distance, point, position, round } from './smithy-native.js';
import { castLamp, count, later } from './arsenal-effects.js';
import { heavy } from './evo-common.js';
import { heap, splash } from './evo-smith-folk.js';
import { radius, struck } from './evo-smith-anvil.js';

const WHOLE = 2.8; // a big one takes the whole blow, a stop must not cost damage
const SMALL = 1.5, STUN = 1.2;
const STOP = .12, LIFT = .2, NEAR = 178, R = 96, ANVIL = 130;
const LONG = 340, SPEED = 1100, HALF = 34, SPLIT = 1.2;

const anyone = (room, at, r) => room.grid.query(at.x, at.y, r + room.maxEnemyR, []).some(e => !e.dead && distance(at, e) <= r + e.r);
// An anvil at hand is a better place for the blow, as long as its ring has somebody to reach.
const anvil = c => {
	const { room, h, s } = c, q = s.smithAnvil;
	return q && distance(h, q) <= ANVIL && anyone(room, q, radius(c)) ? q : null;
};
const reason = c => anyone(c.room, c.h, NEAR) || !!anvil(c);

// Standing: the usual throw gives way to the blow from above.
export const busy = c => !!c.b.smithBlow && (!!c.s.smithSlam || c.s.still >= STOP && reason(c));

function hotCast(c) {
	return c.h.weapons.get('orbit')?.anvilT > c.room.time ? { ...c, power: c.power * 1.6 } : c;
}

function begin(c) {
	const { room, h, s } = c, now = room.time, chase = s.smithRun?.a ?? null;
	const look = { near: 66, lean: chase === null ? null : chase + Math.PI };
	// Whoever made him stop is within reach of the blow, even when nobody stands closer.
	const goal = anvil(c) ?? heap(room, h, 130, look) ?? heap(room, h, NEAR + room.maxEnemyR, look);
	// The hammer is torn back from wherever it is.
	const i = s.evo?.findIndex(q => q.main && !(q.flags & 2)) ?? -1, w = s.smithWhirl;
	const from = i >= 0 ? s.evo.splice(i, 1)[0].head : w ? w.head : position(h);
	s.smithWhirl = null;
	const at = goal ? position(goal) : point(h, (chase ?? 0) + Math.PI, 50);
	const cast = h.smithy?.paths ? hotCast(c) : null;
	s.smithSlam = { cast, lamp: c.lamp, at: now, hit: now + LIFT, x: at.x, y: at.y, from: { x: from.x - h.x, y: from.y - h.y } };
}

function hurt(c, e, power, src, dx, dy) {
	const { room, h } = c;
	if (!(room.hurtEnemy(e, power, h, src, dx, dy) > 0) || e.dead || e.boss || e.outpost || e.caravan) return;
	if (heavy(e)) room.slowEnemy(e, .55, 2, h);
	else if (!(e.windT > 0)) room.stun(e, STUN);
}

function blow(c, api) {
	const { room, h, s, b } = c, now = room.time, q = s.smithSlam;
	c = q.cast ?? castLamp(c, q.lamp);
	const power = q.cast ? c.power : hotCast(c).power;
	const rank = h.smithy?.paths?.smithBlow ?? 0;
	const r = (rank ? 135 : R) * Math.sqrt(c.area), src = api.sourceFor(c), under = new Set();
	s.smithSlam = null;
	s.smithNext = now + Math.max(.6, c.k.tempo * h.mods.cdMul / c.k.rate - LIFT);
	const w = h.weapons.get('orbit');
	if (w) w.t = Math.max(w.t, .3);
	const impact = scale => {
		for (const e of room.grid.query(q.x, q.y, r + room.maxEnemyR, [])) {
			if (e.dead || distance(e, q) > r + e.r * .5) continue;
			under.add(e.id);
			hurt(c, e, power * scale * (e.boss || heavy(e) ? WHOLE : SMALL), src, e.x - q.x, e.y - q.y);
		}
	};
	impact(1);
	if (rank >= 2) later(c, .35, () => {
		if (h.arsenalState !== s) return;
		impact(.6);
		room.fx.push(['forgefx', h.pid, 20, round(q.x), round(q.y), round(r)]);
	});
	if (rank === 3) api.fire(c, h, 'path');
	struck(c, q, q, null, power);
	room.breakAround(q.x, q.y, r, h);
	count(h, 'smithBlow');
	room.fx.push(['forgefx', h.pid, 20, round(q.x), round(q.y), round(r)]);
	if (b.special) {
		const wide = splash(c, 'special');
		for (const e of room.grid.query(q.x, q.y, r + 50 + room.maxEnemyR, []))
			if (!e.dead && !under.has(e.id) && distance(e, q) < r + 50) room.hurtEnemy(e, power * .65, h, wide, e.x - q.x, e.y - q.y);
		count(h, 'special');
	}
	if (!b.smithCrack) return;
	const a = distance(h, q) > 12 ? angle(h, q) : (s.smithRun?.a ?? 0) + Math.PI, to = point(q, a, LONG * Math.sqrt(c.area));
	s.smithCrack = { cast: h.smithy?.paths ? c : null, at: now, from: position(q), to, head: position(q), power, src: splash(c, 'smithCrack'), hit: under, long: distance(q, to) };
	room.fx.push(['forgefx', h.pid, 31, round(q.x), round(q.y), round(to.x), round(to.y)]);
	count(h, 'smithCrack');
}

// The split runs through the ground faster than anybody walks, and an anvil on its way answers.
function split(c, api) {
	const { room, s } = c, q = s.smithCrack, before = q.head, k = Math.min(1, (room.time - q.at) * SPEED / q.long);
	q.head = { x: q.from.x + (q.to.x - q.from.x) * k, y: q.from.y + (q.to.y - q.from.y) * k };
	c = q.cast ?? c;
	const src = q.src, half = HALF * Math.sqrt(c.area);
	for (const e of api.nearLine(room, before, q.head, half)) {
		if (e.dead || q.hit.has(e.id) || api.edge(before, q.head, e) > e.r * .5 + half) continue;
		q.hit.add(e.id);
		hurt(c, e, q.power * SPLIT, src, q.to.x - q.from.x, q.to.y - q.from.y);
	}
	struck({ ...c, src }, before, q.head, q, q.power, 0);
	if (k >= 1) s.smithCrack = null;
}

export function step(c, api) {
	const { room, h, s, b } = c, now = room.time;
	if (!b.smithBlow) return;
	if (s.smithCrack) split(c, api);
	if (s.smithSlam) { if (now + 1e-6 >= s.smithSlam.hit) blow(c, api); }
	else if (s.still >= STOP && h.lastPosStill && now >= (s.smithNext ?? 0) && !(s.smithWhirl?.out && !s.smithWhirl.landed) && reason(c)) begin(c);
}

export function row(s) {
	const q = s.smithSlam ?? null;
	return q ? [round(q.at * 100), round(q.hit * 100), round(q.x), round(q.y), round(q.from.x), round(q.from.y)] : 0;
}
