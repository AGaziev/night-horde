import { HEROES } from '../public/shared/content.js';

export const pos = p => ({ x: p.x, y: p.y });
export const distance2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const available = (room, e) => e && !e.dead && !(e.immuneT > room.time);
export const near = (room, p, r) => room.grid.query(p.x, p.y, r + room.maxEnemyR, []);

export function nearest(room, p, range, skip) {
	let best, d = range * range;
	for (const e of near(room, p, range)) {
		if (!available(room, e) || skip?.has(e)) continue;
		const l = distance2(e, p);
		if (l <= d) { best = e; d = l; }
	}
	return best;
}

export function fx(root, kind, a, b, r, life = 0.18, count = 1) {
	const { room, h } = root;
	room.fx.push(['living', h.pid, kind, Math.round(a.x), Math.round(a.y), Math.round(b.x),
		Math.round(b.y), Math.round(r), Math.round(life * 1000), count]);
}

export function livingHeal(room, h, amount, leech = false) {
	if (h.st !== 0 || amount <= 0) return 0;
	const actual = Math.min(amount, h.maxHp - h.hp);
	h.hp += actual;
	if (amount > actual && (leech || h.build.bloodshield)) {
		h.guard += amount - actual;
		h.guardUntil = room.time + 5;
	}
	return actual;
}

export function deal(root, e, base, cause, periodic = false) {
	const { h, room, b } = root;
	if (!available(room, e) || base <= 0) return 0;
	const chance = 0.05 + (b.crit || 0) * 0.10 + (periodic ? (b.galvanism || 0) * 0.08 : 0);
	const tiers = Math.floor(chance) + Number(Math.random() < chance % 1);
	let damage = base * (1 + tiers * (1 + (b.ferocity || 0) * 0.30));
	if (b.close && distance2(h, e) < 120 ** 2) damage *= 1 + b.close * 0.2;
	if (b.aim && e === root.toughest) damage *= 1 + b.aim * 0.15;
	if (b.finish) damage *= 1 + b.finish * 0.30 * (1 - e.hp / e.maxHp);
	if (b.weight) damage *= 1 + b.weight * (0.08 + 0.14 * (room.time - root.at));
	const source = { weapon: HEROES[h.hero].weapon, living: true, cause, crit: tiers > 0, perk: true, react: true, tags: [] };
	const hp = e.hp;
	const amount = room.hurtEnemy(e, damage, h, source);
	if (amount > 0) {
		root.targets.add(e);
		root.damage += Math.min(hp, amount);
		const n = root.targets.size, best = h.livingBest;
		if (!best || n > best.targets || (n === best.targets && root.damage > best.damage))
			h.livingBest = { targets: n, damage: root.damage };
	}
	return tiers;
}

export function contact(path, e) {
	deal(path.root, e, path.power, path.kind);
}
