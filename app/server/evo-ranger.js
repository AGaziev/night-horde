// The same knives, released from the same origin. A step taken before the
// movement sampler runs must already cancel the focus on this very cast.
import { distance, round } from './smithy-native.js';
import { count, usable } from './arsenal-effects.js';
import { held, releaseAll } from './evo-puppet.js';
import * as recall from './evo-ranger-recall.js';
import * as rope from './evo-ranger-rope.js';

function focused(c, kind) {
	const { b, h, s } = c;
	return b.focus && (kind === 'main' || kind === 'spring') && !h.dash && !h.dashPath
		&& s.still >= .18 && distance(h, s.old) <= .01;
}

function preferred(room, p, range, idle = []) {
	const target = room.toughest(p, range);
	if (target?.boss || target?.elite) return target;
	return room.nearestFrom(p, idle, range) ?? (idle.length ? room.nearestFrom(p, [], range) : null);
}

// Those already led by a move are the last targets. A tied sheaf stays a target: one knife wounds everybody.
function led(h) {
	return held(h).filter(e => e.hold.key !== rope.SHEAF || h.arsenalState.rangerSheaf?.mode !== 2);
}

export function aim(c, p, kind, range) {
	const idle = led(c.h), q = c.s.rangerSheaf;
	// While they are tied, one knife wounds all of them: no better target around.
	if (q?.mode === 2) {
		const near = rope.tied(q).filter(e => !e.dead && distance(p, e) < range).sort((a, b) => distance(p, a) - distance(p, b))[0];
		if (near) return near;
	}
	if (focused(c, kind)) return preferred(c.room, p, range, idle);
	if (idle.length) return c.room.nearestFrom(p, idle, range) ?? undefined;
}

export function fire(c, src, api) {
	if (c.b.rangerSheaf && c.kind === 'main') rope.launch(c);
	if (!focused(c, c.kind)) return false;
	const { b, h, p, area, room, target } = c;
	const sides = b.teeth ? 2 : 1;
	// Knives advance 20 units per tick. Aim through the centre half of the
	// target so a step between collision samples cannot skip its outer edge.
	const step = Math.min(.026, .5 * (target.r + 5 * area) / (sides * Math.max(1, distance(p, target))));
	const mul = c.mul * (b.teeth ? .78 : 1);
	for (let j = -sides; j <= sides; j++) {
		const shot = api.missile(c, p, c.a + step * j, mul, j === 0);
		if (b.pierce) shot.pierce = 2;
		const lodge = shot.onHit;
		if (lodge || j === 0) shot.onHit = (q, enemy) => {
			// A penetrating knife can leave only one sheath, at the end of its path.
			if (q.pierce === 1) lodge?.(q, enemy);
			if (j === 0) {
				if (q.hit.length > 1) count(h, 'pierce');
				room.fx.push(['forgefx', h.pid, 81, round(enemy.x), round(enemy.y), q.hit.length]);
			}
		};
		if (!j) room.fx.push(['forgefx', h.pid, 80, shot.id, +(!!b.pierce)]);
	}
	count(h, 'focus');
	return true;
}

// The client follows the actual target id. No reticle after a step, a missed
// target or a respawn, and no new aiming input.
export function row(h, room) {
	const s = h.arsenalState;
	if (!s || !focused({ b: h.arsenal, h, s }, 'main')) return null;
	const target = preferred(room, h, s.k.range, led(h));
	if (!target) return null;
	return [target.id, round(target.r), Number(!!h.arsenal.pierce)];
}

export function dash(room, h) {
	if (h.arsenal.rangerRecall && h.arsenalState && usable(room, h)) recall.call(room, h);
}

export function step(c, dt, old, api) {
	const { h, s, b, room } = c;
	if (!b.rangerRecall && !b.rangerSheaf) return;
	if (distance(h, old) > 120 || s.rangerFinale !== undefined && s.rangerFinale !== room.fin) {
		releaseAll(h);
		recall.reset(s);
		rope.reset(s);
		s.rangerFinale = room.fin;
		return;
	}
	s.rangerFinale = room.fin;
	c.api = api;
	if (b.rangerSheaf) rope.tick(c, dt, old);
	if (b.rangerRecall) recall.tick(c, dt);
}

export const shot = rope.shot;
export const thrown = recall.thrown;
export const land = recall.land;

// [sheaf, knives in the ground, knives on their way home]
export function extraRow(h, room) {
	const s = h.arsenalState;
	if (!s) return null;
	const out = [rope.sheafRow(s), recall.groundRow(s), recall.flightRow(s)];
	while (out.length && !out.at(-1)) out.pop();
	return out.length ? out : null;
}
