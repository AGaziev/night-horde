// #687. The storm caller: a bolt that plays leapfrog, a cloud on a leash and a gate with three horses.
// Her own lightning stays as it was, it only prefers those who are still on their feet.
import { distance } from './smithy-native.js';
import { usable } from './arsenal-effects.js';
import { bodies } from './evo-stormcaller-kit.js';
import * as leap from './evo-stormcaller-leap.js';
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

export function fire(c, src, api) {
	const main = c.kind === 'main';
	if (!main && c.kind !== 'shutter' || !live(c.room, c.h)) return;
	if (main) {
		cloud.hang(c);
		troika.wake(c);
	}
	const k = c.s.stormcallerCloud;
	if (!main && !k) return;
	// The bolt is out skipping over the heads, this is the very same one.
	if (leap.busy(c.s)) leap.load(c, src);
	else if (!k) return;
	else if (cloud.waits(k, c.room.time)) k.held.push({ c, src });
	else cloud.legs(c, src, api);
	return true;
}

// The shots that waited for the thunder. Meanwhile the leapfrog may have begun, then they are its own.
function late(c, api) {
	const k = c.s.stormcallerCloud;
	if (!k?.held.length || cloud.waits(k, c.room.time)) return;
	for (const shot of k.held.splice(0)) {
		if (leap.busy(c.s)) leap.load(shot.c, shot.src);
		else cloud.legs(shot.c, shot.src, api);
	}
}

export function step(c, dt, old, api) {
	const { h, s, b, room } = c;
	if (!live(room, h)) return;
	const fin = !!room.fin;
	if (distance(h, old) > 120 || (s.stormFin ?? fin) !== fin) {
		if (s.stormcallerCloud) cloud.spill(c, s.stormcallerCloud);
		leap.drop(c);
		s.stormcallerCloud = s.stormcallerTroika = null;
	}
	s.stormFin = fin;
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
	if (b.stormcallerLeap) leap.step(c, distance(h, old), api);
	else if (s.stormcallerLeap || s.stormRelay || s.stormWound) leap.drop(c);
	cloud.step(c, dt, run);
	late(c, api);
	troika.step(c, dt, run);
}

export function extraRow(h, room) {
	const s = h.arsenalState;
	if (!s || !live(room, h)) return null;
	const { stormcallerCloud: k, stormcallerTroika: g } = s, q = leap.row(s), led = bodies(h);
	if (!(q || k || g || led)) return null;
	return [q, k ? cloud.row(k, room.time) : 0, g ? troika.row(g) : 0, led];
}
