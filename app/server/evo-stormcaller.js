// #687. The storm caller: a live rope, a cloud on a leash and a gate with three horses.
// Her own lightning stays as it was, it only prefers those who are still on their feet.
import { distance } from './smithy-native.js';
import { usable } from './arsenal-effects.js';
import { bodies } from './evo-stormcaller-kit.js';
import * as rope from './evo-stormcaller-rope.js';
import * as cloud from './evo-stormcaller-cloud.js';
import * as troika from './evo-stormcaller-troika.js';

const live = (room, h) => room.smithyClock?.forgeLevels && h.hero === 'stormcaller' && usable(room, h);

export function aim(c, p, kind, range) {
	if (!c.h.evoHeld?.size || !live(c.room, c.h)) return undefined;
	let best = null, near = Infinity;
	for (const e of c.room.grid.query(p.x, p.y, range, [])) {
		if (e.dead || e.immuneT > c.room.time) continue;
		if (e.boss || e.elite) return undefined;
		const d = distance(p, e);
		if (e.hold || d > range || d >= near) continue;
		best = e;
		near = d;
	}
	return best ?? undefined;
}

export function fire(c) {
	if (c.kind !== 'main' || !live(c.room, c.h)) return;
	rope.plant(c);
	cloud.hang(c);
	troika.wake(c);
}

export function step(c, dt, old, api) {
	const { h, s, b, room } = c;
	if (!live(room, h)) return;
	const fin = !!room.fin;
	if (distance(h, old) > 120 || (s.stormFin ?? fin) !== fin) {
		if (s.stormcallerCloud) cloud.spill(c, s.stormcallerCloud);
		s.stormcallerBow = s.stormcallerCloud = s.stormcallerTroika = null;
	}
	s.stormFin = fin;
	if (!b.stormcallerBow) s.stormcallerBow = null;
	if (!b.stormcallerCloud) s.stormcallerCloud = null;
	if (!b.stormcallerTroika) s.stormcallerTroika = null;
	// The run without the jitter of single packets.
	const run = s.stormRun ??= { x: 0, y: 0 }, k = Math.min(1, dt / .16), speed = h.speed ?? 160;
	run.x += ((h.x - old.x) / dt / speed - run.x) * k;
	run.y += ((h.y - old.y) / dt / speed - run.y) * k;
	const l = Math.hypot(run.x, run.y);
	if (l > 1) {
		run.x /= l;
		run.y /= l;
	}
	c.edge = api.edge;
	rope.step(c, dt, api);
	cloud.step(c, dt, run);
	troika.step(c, dt, run);
}

export function extraRow(h, room) {
	const s = h.arsenalState;
	if (!s || !live(room, h)) return null;
	const { stormcallerBow: q, stormcallerCloud: k, stormcallerTroika: g } = s, led = bodies(h);
	if (!(q || k || g || led)) return null;
	return [q ? rope.row(q, room.time) : 0, k ? cloud.row(k, room.time) : 0, g ? troika.row(g) : 0, led];
}

export function shot(room, h, ...rest) {
	return live(room, h) ? rope.shot(room, h, ...rest) : null;
}
