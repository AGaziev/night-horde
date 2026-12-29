// #687. Shared vocabulary of the weapon paths. A body is "tough" when it would
// survive several blows of this very weapon now: a ghoul in the first minutes,
// a brute later. So a move that needs one never waits for a rare enemy type.
import { ENEMIES } from '../public/shared/content.js';
import { distance } from './smithy-native.js';

const HITS = 2.2;

export const brute = e => e.def === ENEMIES.brute;
export const heavy = e => !!(e.boss || e.bk || e.elite || e.champion || e.def.special || e.def.body || brute(e));
export const tough = (e, power) => !e.dead && (heavy(e) || e.hp > HITS * power);

// Free to be pushed, carried, frightened or held. Never a guard, a special with
// its own attack, a body in a windup or one already owned by another control.
export function ordinary(e, now) {
	return !e.dead && !e.boss && !e.bk && !e.elite && !e.champion && !e.ai && !e.chain && !e.def.body && !e.def.special &&
		!e.outpost && !e.caravan && !e.bs && !(e.windT > 0) &&
		!(e.statueUntil > now || e.goldUntil > now || e.glassUntil > now || e.frozenT > now || e.rootT > now);
}

// Тело уже может ехать на Рогах, двигаться вместе с приёмом или стоять на якоре после натяжения цепи.
export function freeOrdinary(e, now) {
	return ordinary(e, now) && !e.hold && !e.hornCarrier && !(e.anchorUntil > now);
}

export function canShoveOrdinary(e, now) {
	return freeOrdinary(e, now) && !(e.nail?.end > now || e.stunT > now || e.sandUntil > now);
}

// The sturdiest body around `at`, the nearest of equals. `fits` narrows the choice.
export function toughest(room, at, r, fits = () => true) {
	let best = null, hp = 0, near = Infinity;
	for (const e of room.grid.query(at.x, at.y, r + room.maxEnemyR, [])) {
		if (e.dead || e.outpost || e.caravan || !fits(e)) continue;
		const d = distance(at, e);
		if (d > r + e.r || e.maxHp < hp || (e.maxHp === hp && d >= near)) continue;
		best = e;
		hp = e.maxHp;
		near = d;
	}
	return best;
}

// Read by Room.moveEnemies: a frightened body runs from the nearest hero.
export function frighten(room, e, seconds) {
	if (!ordinary(e, room.time)) return false;
	e.panicUntil = Math.max(e.panicUntil ?? 0, room.time + seconds);
	return true;
}

// Read by both body contact checks: a vaulting hero is above the crowd. Shots,
// bosses, elites and marked attacks still reach her.
// h.bumpId / h.bumpUntil: the one big body she has just bounced off.
export const overhead = (h, e, t) => h.bumpUntil > t && h.bumpId === e.id || h.vaultUntil > t && !e.boss && !e.bk && !e.elite && !e.champion;
