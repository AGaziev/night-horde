// The same knives, released from the same origin. A step taken before the
// movement sampler runs must already cancel the focus on this very cast.
import { distance, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';

function focused(c, kind) {
	const { b, h, s } = c;
	return b.focus && (kind === 'main' || kind === 'spring') && !h.dash && !h.dashPath
		&& s.still >= .18 && distance(h, s.old) <= .01;
}

function preferred(room, p, range) {
	const target = room.toughest(p, range);
	if (target?.boss || target?.elite) return target;
	return room.nearestFrom(p, [], range);
}

export function aim(c, p, kind, range) {
	if (focused(c, kind)) return preferred(c.room, p, range);
}

export function fire(c, src, api) {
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
				room.fx.push(['forgefx', h.pid, 2, round(enemy.x), round(enemy.y), q.hit.length]);
			}
		};
		if (!j) room.fx.push(['forgefx', h.pid, 1, shot.id, +(!!b.pierce)]);
	}
	count(h, 'focus');
	return true;
}

// The client follows the actual target id. No reticle after a step, a missed
// target or a respawn, and no new aiming input.
export function row(h, room) {
	const s = h.arsenalState;
	if (!s || !focused({ b: h.arsenal, h, s }, 'main')) return null;
	const target = preferred(room, h, s.k.range);
	if (!target) return null;
	return [target.id, round(target.r), Number(!!h.arsenal.pierce)];
}
