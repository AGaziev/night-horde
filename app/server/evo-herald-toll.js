// #759 «Набат» and «Три удара». On the run the hand bell swings wider and wider. He stops, and one heavy stroke
// carries the crowd away with its wave. With the second card he may stand on for two more, each one wider.
import { distance, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { stopped } from './evo-herald-push.js';

const LEAST = 90, FULL = 420;          // steps behind him: the first stroke worth ringing and the loudest one
const R = 130, WIDER = 110, POWER = 1.6, STRONGER = 2;
const AGAIN = .6, NEXT = [1, 1.15, 1.3];
const STILL = .08;

const charge = (v, h) => Math.min(1, Math.max(0, (v.run - LEAST) / ((h?.smithy?.paths?.heraldAlarm ? 240 : FULL) - LEAST)));
const radius = (c, k, n) => (R + WIDER * k) * NEXT[n] * Math.sqrt(c.area) * (c.h.smithy?.paths?.heraldAlarm >= 2 ? 1.4 : 1);

const near = (room, h, r) => room.grid.query(h.x, h.y, r + room.maxEnemyR, []).some(e => !e.dead && distance(e, h) <= r + e.r);

function strike(c, v, k, n, api) {
	const { room, h } = c, r = radius(c, k, n), power = c.power * (POWER + STRONGER * k) * (n ? 1.15 : 1);
	if (!n && h.smithy?.paths?.heraldAlarm === 3) api.tower();
	api.ring(c, h, 0, r, power, n);
	// The big bell answers from where it stands.
	if (c.b.heraldCall && v.bell && distance(v.bell, h) > 60) api.ring(c, v.bell, .12, r * .65, power * .5, n);
	room.fx.push(['forgefx', h.pid, 52, round(h.x), round(h.y), n]);
	room.breakAround(h.x, h.y, r, h);
	count(h, n ? 'heraldStrikes' : 'heraldAlarm');
	api.rang(2);
}

export function step(c, v, moved, api) {
	const { room, h, s } = c, now = room.time;
	if (moved > .5) {
		// The dash itself is not a run, it would load the bell for nothing.
		if (!h.dash && !h.dashPath) v.run += moved;
		v.toll = null;
		return;
	}
	if (v.toll) {
		if (now < v.toll.at) return;
		const { k, n, cast } = v.toll;
		strike(cast ?? c, v, k, n, api);
		v.toll = n < 2 ? { k, cast, n: n + 1, at: now + AGAIN } : null;
		return;
	}
	if (v.run < LEAST || s.still < STILL || !stopped(h, v, now)) return;
	const k = charge(v, h);
	if (!near(room, h, radius(c, k, 0) * .8)) return; // nobody to push yet: the bell stays raised
	strike(c, v, k, 0, api);
	v.run = 0;
	if (c.b.heraldStrikes) v.toll = { k, cast: h.smithy?.paths ? c : null, n: 1, at: now + AGAIN };
}

// 0 hangs, 1..3 how wide it swings now.
export const row = (v, h) => (v.run < LEAST ? 0 : 1 + Math.floor(charge(v, h) * 2));
