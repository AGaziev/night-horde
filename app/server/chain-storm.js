// Основной удар и повтор работают по тем же телам. Повтор не выбирает новых целей.
import { later } from './arsenal-effects.js';
import { position, round } from './smithy-native.js';
import { CHAIN_STORM } from '../public/shared/weapon-paths.js';

export const chainTargets = rank => CHAIN_STORM.targets[rank];

export function stormRoute(c, rank) {
	const seen = [], targets = [];
	let next = c.target, from = c.p;
	while (next && targets.length < chainTargets(rank)) {
		seen.push(next);
		if (!(next.immuneT > c.room.time)) {
			targets.push(next);
			from = next;
		}
		next = c.room.nearestFrom(from, seen, targets.length ? CHAIN_STORM.jump * c.area : c.range);
	}
	return { from: c.p, targets };
}

export function chainStrike(c, src, routes) {
	const { h, room } = c, rank = h.smithy.paths.chainStorm;
	const gold = !!h.pathFlash;
	const damage = c.power * c.mul;
	const hit = (from, e, amount, style = 0) => {
		const end = position(e);
		if (room.hurtEnemy(e, amount, h, src, e.x - from.x, e.y - from.y) <= 0) return false;
		room.fx.push(['zap', round(from.x), round(from.y), round(end.x), round(end.y),
			h.pid, round(room.time * 1000), e.id, style | +gold]);
		return true;
	};
	const struck = [];
	for (const { from, targets } of routes) {
		let prev = from;
		for (const e of targets) {
			if (!hit(prev, e, damage)) continue;
			prev = position(e);
			struck.push({ e, at: prev });
		}
	}
	if (!struck.length) return;
	h.pathFlash = false;
	if (rank === 3) later(c, CHAIN_STORM.delay, () => {
		// Восьмёрке оставляем каждый второй добавочный проход целиком.
		const hide = room.heroes.size >= 8 && h.hideStormRepeat;
		h.hideStormRepeat = !h.hideStormRepeat;
		const style = hide ? 6 : 2;
		let prev = struck.length > 1 ? struck.at(-1).at : routes[0].from;
		for (const { e } of struck) {
			if (e.dead || !hit(prev, e, damage * CHAIN_STORM.repeat, style)) continue;
			prev = position(e);
		}
	});
	return struck.at(-1).at;
}
