// #752 «Полёт» → «Вираж». The dash of the witch goes on as a short flight astride: she steers it with
// the usual keys and sweeps the crowd aside. With the development every body really swept off prolongs it.
import { DASH } from '../public/shared/mobility.js';
import { distance, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';
import { brute, ordinary } from './evo-common.js';
import { clearOfHeroes, held, hold, mount } from './evo-puppet.js';

export const FLIGHT = {
	ride: .3, landingGrace: .8, speed: 2.3, turn: 520, reach: 46, blow: 1.1, again: .5,
	far: 78, air: .26, down: .6, lure: 340, more: .06, most: .78,
	range: 440, // from the start of the dash to the landing, whatever the boots
};
const cs = t => round(100 * t);

// Called on the accepted dash itself, so the first snapshot already tells the client that she flies on.
export function takeOff(room, h) {
	const s = h.arsenalState, now = room.time, seconds = DASH.duration + FLIGHT.ride;
	// The broom has its own speed: faster legs do not make the flight longer.
	mount(room, h, seconds, { speed: FLIGHT.speed / (h.mods.speedMul || 1), glide: true, turn: FLIGHT.turn });
	h.vaultUntil = now + seconds + FLIGHT.landingGrace;
	s.witchFlight = { from: now, until: now + seconds, mount: h.mount, hit: new Set(), n: 0, way: 0, boss: 0 };
	room.fx.push(['forgefx', h.pid, 50, round(h.x), round(h.y)]);
	count(h, 'witchFlight');
}

export function flight(c, old, api) {
	const { room, h, s } = c, q = s.witchFlight, now = room.time;
	if (!q) return;
	if (h.mount !== q.mount) { s.witchFlight = null; return; }
	const step = distance(old, h);
	q.way += step;
	sweep(c, q, old, api);
	// Let go of the keys: she lands at once. A silent line is not a stop.
	const stopped = s.still >= .12 && h.lastPosStill === true && now - q.from > DASH.duration + .15;
	if (now < q.until && !stopped && q.way + step <= FLIGHT.range) return;
	land(room, h, s);
}

export function land(room, h, s) {
	const q = s.witchFlight;
	if (!q) return;
	s.witchFlight = null;
	if (h.mount === q.mount) h.mount.until = Math.min(h.mount.until, room.time);
	h.vaultUntil = Math.min(h.vaultUntil, room.time + FLIGHT.landingGrace);
	room.fx.push(['forgefx', h.pid, 51, round(h.x), round(h.y)]);
}

function sweep(c, q, old, api) {
	const { room, h, s, b, power } = c, now = room.time, src = effectSource(c.src, 'witchFlight');
	const dx = h.x - old.x, dy = h.y - old.y, len = Math.hypot(dx, dy), reach = FLIGHT.reach * Math.min(1.4, c.area);
	if (len < .5) return;
	let n = 0;
	for (const e of api.nearLine(room, old, h, reach)) {
		if (e.dead || e.outpost || e.caravan || q.hit.has(e.id) || api.edge(old, h, e) > reach + e.r * .5) continue;
		if (e.boss) {
			if (now < q.boss) continue;
			q.boss = now + FLIGHT.again;
		} else q.hit.add(e.id);
		// Everybody is struck. Swept is only who leaves the fight: thrown aside or an ordinary one killed on the spot.
		const light = ordinary(e, now) && !e.hold;
		room.hurtEnemy(e, power * FLIGHT.blow, h, src);
		if (light && (e.dead || toss(c, e, old, dx / len, dy / len, s.evo))) n++;
		room.fx.push(['forgefx', h.pid, 52, round(e.x), round(e.y), round(100 * Math.atan2(dy, dx))]);
	}
	if (!n) return;
	q.n += n;
	count(h, 'witchSwept', n);
	if (!b.witchVirage) return;
	if (q.n === n) count(h, 'witchVirage');
	q.until = Math.min(q.from + FLIGHT.most, q.until + FLIGHT.more * n);
	q.mount.until = q.until;
	h.vaultUntil = q.until + FLIGHT.landingGrace;
}

// Aside and a little forward. While the double stands, towards it: she sweeps guests to the sabbath.
function toss(c, e, old, ux, uy, double) {
	const { room, h } = c, side = Math.sign(ux * (e.y - old.y) - uy * (e.x - old.x)) || (e.id % 2 ? 1 : -1);
	let vx = -uy * side * .87 + ux * .5, vy = ux * side * .87 + uy * .5, far = FLIGHT.far * (brute(e) ? .5 : 1);
	const d = double ? distance(e, double) : Infinity;
	if (d < FLIGHT.lure) {
		vx = (double.x - e.x) / (d || 1);
		vy = (double.y - e.y) / (d || 1);
		far = Math.max(0, Math.min(far * 1.7, d - 30));
	}
	const from = { x: e.x, y: e.y }, to = clearOfHeroes(room, { x: e.x + vx * far, y: e.y + vy * far }, 64);
	return hold(room, h, e, 'broom', FLIGHT.air + FLIGHT.down, { debt: false, ghost: true, data: { side: ux < 0 ? -1 : 1 }, move(body, dt, q) {
		const k = Math.min(1, (room.time - q.from) / FLIGHT.air), u = k * (2 - k);
		body.x = from.x + (to.x - from.x) * u;
		body.y = from.y + (to.y - from.y) * u;
	} });
}

// [take-off, landing, swept so far]
export const flightRow = s => (s.witchFlight ? [cs(s.witchFlight.from), cs(s.witchFlight.until), s.witchFlight.n] : 0);
// [id, thrown, back on his feet, side] of everybody the server keeps harmless now. The client believes only this.
export function sweptRow(h) {
	const out = [];
	for (const e of held(h, 'broom')) out.push(e.id, cs(e.hold.from), cs(e.hold.until), e.hold.data.side);
	return out.length ? out : 0;
}
