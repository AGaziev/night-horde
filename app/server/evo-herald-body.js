// #687. What the bell does to a body: it tumbles through the air, lands, stays down and gets up.
// A blow of the move lands together with the body, so even the weakest one has its flight.
import { angle, distance, point, round } from './smithy-native.js';
import { brute } from './evo-common.js';
import { hold, release, flight, clearOfHeroes, loose } from './evo-puppet.js';

// The client draws a body by its kind, see evo-herald.js there.
export const FLY = 1, LIE = 2, DUCK = 3, SLIP = 4, DOMINO = 5, TRIP = 6, SNORE = 7, YAWN = 8, BURIED = 9;
export const KEY = 'heraldBody';
const AIR = .32;

// The feet are really still: a packet that came after the last motion says so. Silence is only a late packet.
export const stopped = (h, v, now) => h.lastPosStill === true && h.lastPosT > v.moved && now - h.lastPosT < .3 && !h.dash && !h.dashPath;

export const movable = (e, now) => loose(e, now) && !(e.windT > 0) && !(e.frozenT > now) && !(e.rootT > now);
// The puppet lets in fewer bodies than we knock down: a held one is always refused there.
export const free = (e, now) => !e.hold && movable(e, now);

const pose = (room, kind, a) => ({ kind, at: room.time, a });

export function lie({ room, h }, e, kind, a, seconds) {
	return hold(room, h, e, KEY, seconds, { any: true, debt: false, data: pose(room, kind, a) });
}

// The body stays on the ground for the whole time, then all the blows it has slept through land at once.
export function sleepOff({ room, h }, e, kind, a, seconds, owed) {
	if (!hold(room, h, e, KEY, seconds, { any: true, data: pose(room, kind, a) })) {
		for (const d of owed) if (!e.dead) room.hurtEnemy(e, d.dmg, d.h, d.src);
	} else e.hold.owed = owed.length ? owed : null;
}

// Takes the debt off a led body. Whoever calls it has to pay.
export function debtOf(e) {
	const owed = e.hold?.owed ?? [];
	if (e.hold) e.hold.owed = null;
	return owed;
}

// blow: { a, dist, dmg, src, kind, down, rest, air, land, owed }. With owed the body pays only when it gets up.
export function tumble(c, e, blow) {
	const { room, h } = c, { a, kind = FLY, down = .7, rest = LIE, air = AIR } = blow;
	if (!free(e, room.time)) return false;
	const big = brute(e), to = clearOfHeroes(room, point(e, a, blow.dist * (big ? .35 : 1)), 60);
	const land = b => {
		if (blow.owed) {
			const owed = debtOf(b);
			release(b);
			blow.land?.(b);
			sleepOff(c, b, rest, a, down, [...owed, { h, src: blow.src, dmg: blow.dmg }]);
			return;
		}
		release(b);
		if (blow.dmg > 0 && !b.dead) room.hurtEnemy(b, blow.dmg, h, blow.src);
		blow.land?.(b);
		if (!b.dead) lie(c, b, rest, a, big ? down * .7 : down);
	};
	if (!hold(room, h, e, KEY, air + 1, { any: true, ghost: true, move: flight(e, to, air, land), data: pose(room, kind, a) })) return false;
	if (blow.owed?.length) e.hold.owed = blow.owed;
	return true;
}

// [enemy id, kind, since in hundredths, direction in hundredths of a radian], flat
export function bodies(h) {
	const out = [];
	for (const e of h.evoHeld ?? []) {
		const d = !e.dead && e.hold?.key === KEY && e.hold.data;
		if (d) out.push(e.id, d.kind, round(d.at * 100), round(d.a * 100));
	}
	return out;
}

export const near = (room, p, r) => room.grid.query(p.x, p.y, r + room.maxEnemyR, []);

// The direction with most bodies in the lane, preferring the present one.
export function thickest(room, p, a, { reach, spread, lane, skip }) {
	const around = near(room, p, reach).filter(e => !e.dead && !e.hold && !skip?.has(e.id) && distance(p, e) < reach);
	let best = null, top = 0;
	for (let i = 0; i <= 12; i++) {
		const side = i % 2 ? 1 : -1, turn = side * Math.ceil(i / 2) * spread / 6, dir = a + turn;
		const ux = Math.cos(dir), uy = Math.sin(dir);
		let n = 0;
		for (const e of around) {
			const dx = e.x - p.x, dy = e.y - p.y, u = dx * ux + dy * uy;
			if (u > -e.r && Math.abs(dx * uy - dy * ux) < lane + e.r) n += e.boss ? 3 : 1.25 - u / reach * .5;
		}
		n *= 1 - Math.abs(turn) * .16;
		if (n > top + .01) {
			top = n;
			best = dir;
		}
	}
	return best;
}

// The nearest body to run into, the one ahead first. Used by the small bells that hunt one by one.
export function prey(room, p, a, reach, skip) {
	let best = null, min = Infinity;
	for (const e of near(room, p, reach)) {
		if (e.dead || skip?.has(e.id) || (e.hold && e.hold.key !== KEY)) continue;
		const d = distance(p, e), turn = Math.abs(Math.atan2(Math.sin(angle(p, e) - a), Math.cos(angle(p, e) - a)));
		if (d > reach || (d < 70 && turn > 1.9)) continue;
		if (d * (1 + .3 * turn) < min) {
			min = d * (1 + .3 * turn);
			best = e;
		}
	}
	return best;
}
export const turnTo = (a, to, most) => {
	const d = Math.atan2(Math.sin(to - a), Math.cos(to - a));
	return a + Math.max(-most, Math.min(most, d));
};
