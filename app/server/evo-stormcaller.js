// #751. The storm obeys her: a cloud goes hunting on a dash, the lightning burns on and grows while she stands,
// and a thunder stone calls the sky down on the pursuit.
import { distance } from './smithy-native.js';
import { usable } from './arsenal-effects.js';
import * as cloud from './evo-stormcaller-cloud.js';
import * as hold from './evo-stormcaller-hold.js';
import * as arrow from './evo-stormcaller-arrow.js';

const live = (room, h) => room.smithyClock?.forgeLevels && h.hero === 'stormcaller' && usable(room, h);

export function fire(c, src, api) {
	if (c.kind !== 'main' && c.kind !== 'shutter' || !live(c.room, c.h)) return;
	if (hold.stands(c.s) && hold.pulse(c, src, api)) return true;
	if (!cloud.home(c.s.stormcallerPet)) return;
	cloud.legs(c, src, api);
	return true;
}

// Called with the dash accepted, she still stands at its start.
export function dash(room, h, cast) {
	const s = h.arsenalState;
	if (s && live(room, h)) s.stormDashed = cast ?? true;
}

export function step(c, dt, old, api) {
	const { h, s, room } = c;
	if (!live(room, h)) return;
	const fin = !!room.fin;
	// A teleport or another arena: everything starts anew.
	if (distance(h, old) > 120 || (s.stormFin ?? fin) !== fin) s.stormcallerPet = s.stormcallerHold = s.stormcallerArrow = null;
	s.stormFin = fin;
	// The run without the jitter of single packets.
	const run = s.stormRun ??= { x: 0, y: 0 }, u = Math.min(1, dt / .16), speed = h.speed ?? 160;
	run.x += (Math.max(-1, Math.min(1, (h.x - old.x) / dt / speed)) - run.x) * u;
	run.y += (Math.max(-1, Math.min(1, (h.y - old.y) / dt / speed)) - run.y) * u;
	cloud.hang(c);
	hold.step(c, api);
	if (s.stormDashed) cloud.launch(s.stormDashed === true ? c : s.stormDashed);
	s.stormDashed = false;
	cloud.step(c, dt, api);
	arrow.step(c, old, run, api);
}

export function extraRow(h, room) {
	const s = h.arsenalState;
	if (!s || !live(room, h)) return null;
	const k = s.stormcallerPet, q = hold.held(s), v = s.stormcallerArrow;
	if (!(k || q || v?.list.length)) return null;
	const parts = [k ? cloud.row(k) : 0, q ? hold.row(q) : 0, v?.list.length ? arrow.row(v) : 0];
	const paths = h.smithy?.paths;
	if (paths?.forkedStorm || paths?.stormcallerArrow >= 2) parts.push([paths.forkedStorm ?? 0, +(paths.stormcallerArrow >= 2)]);
	return parts;
}
