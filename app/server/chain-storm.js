// Основной удар и повтор работают по тем же телам. Повтор не выбирает новых целей.
import { later } from './arsenal-effects.js';
import { position, round } from './smithy-native.js';
import { CHAIN_STORM } from '../public/shared/weapon-paths.js';

const THUNDER_POWER = .74;

export const chainTargets = rank => CHAIN_STORM.targets[rank];

export const shapedStorm = paths => paths?.chainStorm || paths?.forkedStorm || paths?.thunderclap;

// Сначала выделяем стволы в разных направлениях, затем поровну делим перескоки.
export function stormRoutes(c) {
	const { room, p, range } = c, paths = c.h.smithy.paths;
	const fork = paths.forkedStorm ?? 0, depth = chainTargets(paths.chainStorm ?? 0);
	const count = [1, 2, 3, 5][fork], seen = [];
	let first = c.target;
	while (first && first.immuneT > room.time) {
		seen.push(first);
		first = room.nearestFrom(p, seen, range);
	}
	if (!first) return [];
	const routes = [{ from: p, targets: [first] }];
	seen.push(first);
	const direction = e => Math.atan2(e.y - p.y, e.x - p.x);
	if (count > 1) {
		const candidates = room.grid.query(p.x, p.y, range + room.maxEnemyR, []).filter(e =>
			!e.dead && !(e.immuneT > room.time) && Math.hypot(e.x - p.x, e.y - p.y) <= range);
		for (let i = 1; i < count; i++) {
			const angle = direction(first) + i * 2 * Math.PI / count;
			let best, score = -Infinity;
			for (const e of candidates) {
				if (seen.includes(e)) continue;
				const fit = Math.cos(direction(e) - angle);
				if (fit > score) { best = e; score = fit; }
			}
			if (!best) break;
			routes.push({ from: p, targets: [best] });
			seen.push(best);
		}
	}
	let links = routes.length;
	for (let i = 1; i < depth && links < 12; i++) {
		for (const route of routes) {
			const from = route.targets.at(-1);
			let e = room.nearestFrom(from, seen, CHAIN_STORM.jump * c.area);
			while (e && e.immuneT > room.time) {
				seen.push(e);
				e = room.nearestFrom(from, seen, CHAIN_STORM.jump * c.area);
			}
			if (e) { seen.push(e); route.targets.push(e); links++; }
			if (links === 12) break;
		}
	}
	return routes;
}

function thunder(c, centers, damage, src) {
	const { room, h } = c, radius = 59 * c.area, hits = new Map();
	for (const { at, fx } of centers.slice(0, 6)) {
		const bodies = [];
		fx.push(round(radius), bodies);
		for (const e of room.grid.query(at.x, at.y, radius + room.maxEnemyR, [])) {
			const n = hits.get(e.id) ?? 0;
			if (n >= 2 || e.dead || Math.hypot(at.x - e.x, at.y - e.y) > radius + e.r * .5) continue;
			if (room.hurtEnemy(e, damage * THUNDER_POWER, h, src, e.x - at.x, e.y - at.y) > 0) {
				hits.set(e.id, n + 1);
				bodies.push(e.id);
			}
		}
	}
}

function focusedPower(c, routes, held, damage) {
	const { forkedStorm, chainStorm, thunderclap = 0 } = c.h.smithy.paths;
	if (!forkedStorm || routes.length !== 1 || routes[0].targets.length !== 1) return 0;
	// Удержанная цепь набирает звенья постепенно: одно звено ещё не означает, что вокруг пусто.
	const { from, targets: [target] } = routes[0];
	if (held && c.room.grid.query(from.x, from.y, c.range + c.room.maxEnemyR, []).some(e =>
		e !== target && !e.dead && !(e.immuneT > c.room.time) && Math.hypot(e.x - from.x, e.y - from.y) <= c.range)) return 0;

	// Из бюджета одного ствола вычитаем уже обещанные той же цели раскат и обратный проход.
	const budget = [0, 1.12, 1.12, 1.4][forkedStorm] - .1 * thunderclap;
	const promised = damage * (1 + (thunderclap ? THUNDER_POWER : 0) + (chainStorm === 3 ? CHAIN_STORM.repeat : 0));
	return Math.max(0, c.power * c.mul * budget - promised);
}

export function chainStrike(c, src, routes, held = false) {
	const { h, room } = c, rank = h.smithy.paths.chainStorm;
	const { forkedStorm = 0, thunderclap = 0 } = h.smithy.paths;
	const gold = !!h.pathFlash || forkedStorm === 3 || c.kind === 'path';
	const damage = c.power * c.mul * [1, .7, .6, .45][forkedStorm];
	const refund = focusedPower(c, routes, held, damage);
	const hit = (from, e, amount, style = 0) => {
		const end = position(e);
		if (room.hurtEnemy(e, amount, h, src, e.x - from.x, e.y - from.y) <= 0) return false;
		const fx = ['zap', round(from.x), round(from.y), round(end.x), round(end.y),
			h.pid, round(room.time * 1000), e.id, style | +gold];
		room.fx.push(fx);
		return fx;
	};
	const struck = [], centers = [];
	const thin = routes.length > 1 && room.heroes.size >= 8 && h.thinBranches;
	if (routes.length > 1) h.thinBranches = !h.thinBranches;
	for (const [index, { from, targets }] of routes.entries()) {
		const branch = [];
		let prev = from;
		for (const e of targets) {
			const fx = hit(prev, e, damage + refund, refund ? 8 : index && thin ? 4 : 0);
			if (!fx) continue;
			prev = position(e);
			branch.push({ e, at: prev, fx });
		}
		struck.push(...branch);
		if (!branch.length) continue;
		if (thunderclap === 3) centers.push(...branch);
		else if (thunderclap) {
			if (thunderclap === 2 && branch.length > 1) centers.push(branch[0]);
			centers.push(branch.at(-1));
		}
	}
	if (centers.length) {
		if (!held) thunder(c, centers, damage, src);
		else if (room.time >= (c.s.holdThunderAt ?? 0)) {
			c.s.holdThunderAt = room.time + .8;
			thunder(c, [struck.at(-1)], damage, src);
		}
	}
	if (h.bossItems?.ids.includes('pipes')) c.chain = struck.map(({ e }) => e.id);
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
