// #751 «Громовая стрела» and «Бог троицу любит». The bolt leaves a thunder stone in the ground a little off her way.
// She brushes it on the run, and by the time the pursuit is there the sky strikes the same place again.
import { distance, point, round } from './smithy-native.js';
import { castLamp, count } from './arsenal-effects.js';
import { segmentDistance2 } from '../public/shared/mobility.js';
import { crowd, FX, hurt, noise, open, tell } from './evo-stormcaller-kit.js';
import { feed, FEED, MODE } from './evo-stormcaller-cloud.js';

export const ARROW = { first: .8, pause: 3, life: 7, next: 3.4, touch: 50, fuse: .9, off: 200, ahead: 235, need: 430, cloud: 75 };
export const THUNDER = [{ r: 105, power: 2.1 }, { r: 125, power: 2.7 }, { r: 150, power: 3.6 }];

export function plant(c, v, at, step) {
	const now = c.room.time;
	v.list.push({ x: at.x, y: at.y, born: now, until: now + (step > 1 ? ARROW.next : ARROW.life), lit: 0, step });
	tell(c, FX.stuck, at.x, at.y, step);
}

// Off her way to one side, then to the other. She sees it before her and never has to turn back.
function heading(v, run) {
	const a = Math.hypot(run.x, run.y) > .2 ? Math.atan2(run.y, run.x) : v.turn * 2.4;
	v.turn++;
	return a;
}

function light(c, v, g, run, remote) {
	const { h } = c;
	if (h.smithy?.paths) g.cast = c;
	g.lamp = c.lamp;
	g.lit = c.room.time + ARROW.fuse;
	if (g.step === 1) {
		for (const other of v.list) if (other !== g && other.step === 1) other.gone = true;
	}
	tell(c, FX.touch, g.x, g.y, g.step);
	count(h, 'stormcallerArrow');
	if (remote) return;
	feed(c, FEED.arrow);
	if (c.b.stormcallerThird && g.step < THUNDER.length) {
		const angle = heading(v, run) + (v.turn % 2 ? .35 : -.35);
		plant(c, v, point(h, angle, ARROW.ahead), g.step + 1);
	}
}

function strike(c, g, api) {
	const { room, h } = c, rank = h.smithy?.paths?.stormcallerArrow ?? 0;
	const { r: base, power } = THUNDER[g.step - 1], r = base * (rank >= 2 ? 1.4 : 1);
	const ids = [];
	if (!rank) tell(c, FX.thunder, g.x, g.y, r, g.step);
	noise(c, 'boom', g.x, g.y, r, 3);
	for (const e of crowd(room, g, r)) if (open(room, e) && distance(e, g) <= r + e.r * .5) {
		if (hurt(c, e, power, g.step > 1 ? 'stormcallerThird' : 'stormcallerArrow') > 0 && rank) ids.push(e.id);
		if (!e.dead) room.slowEnemy(e, .5, .8, h);
	}
	if (rank) {
		tell(c, FX.thunder, g.x, g.y, r, g.step);
		room.fx.push(['pathContact', h.pid, FX.thunder, round(room.time * 1000), ids]);
	}
	if (rank === 3) api.fire(c, g, 'path');
	if (g.step > 1) count(h, 'stormcallerThird');
}

export function step(c, old, run, api) {
	const { room, h, s, b } = c, now = room.time;
	if (!b.stormcallerArrow) return void (s.stormcallerArrow = null);
	const v = s.stormcallerArrow ??= { list: [], next: now + ARROW.first, turn: h.pid }, k = s.stormcallerPet;
	// Если в одном такте достигнуты разные камни, направление выбирает сама героиня.
	const touched = v.list.find(g => !g.lit && now < g.until
		&& segmentDistance2(g.x, g.y, old.x, old.y, h.x, h.y) < ARROW.touch ** 2);
	for (const g of v.list.slice()) {
		if (g.gone) continue;
		if (g.lit) {
			if (now < g.lit) continue;
			g.gone = true;
			strike(g.cast ?? castLamp(c, g.lamp), g, api);
		} else if (now >= g.until) g.gone = true;
		else if (g === touched) light(c, v, g, run, false);
		else if (!touched && k?.mode === MODE.hunt && distance(k, g) < ARROW.cloud) light(k.cast ?? c, v, g, run, true);
	}
	const had = v.list.length;
	v.list = v.list.filter(g => !g.gone);
	if (v.list.length) return;
	if (had) v.next = now + ARROW.pause;
	if (now < v.next) return;
	v.next = now + .3;
	if (!crowd(room, h, ARROW.need).some(e => open(room, e))) return;
	const angle = heading(v, run), side = v.turn % 2 ? .55 : -.55;
	plant(c, v, point(h, angle + side, ARROW.off), 1);
	if (h.smithy?.paths?.stormcallerArrow) plant(c, v, point(h, angle - side, ARROW.off), 1);
}

export const row = v => v.list.flatMap(g => [round(g.x), round(g.y), round(g.born * 100), round(g.until * 100), round(g.lit * 100), g.step]);
