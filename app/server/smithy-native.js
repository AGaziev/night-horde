// Shared by the native weapons in both generations of the forge.
export const round = Math.round;
export const distance = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
export const angle = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
export const point = (p, a, r) => ({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
export const position = ({ x, y }) => ({ x, y });

export const shotKind = { spear: 'spear', knives: 'knife', bolt: 'bolt' };

// In v91.1, several independently firing weapons covered the growing packs. One throw must
// keep pace with the group HP curve after the third minute. Do not copy that curve onto bosses.
export const waves = [1.12, 1.31, 1.88, 2.8, 3.35, 3.9, 4.5, 5.2];
export const boss = [1, 1, 1.1, 1.2, 1.26, 1.3, 1.35, 1.4];
export const lord = [1.22, 1.22, 1.68, 2.24, 2.45, 2.6, 2.77, 3];

export function aim(c) {
	const { room, h, id, L, area } = c;
	if (id === 'spear' || id === 'lightning') {
		const target = room.toughest(h, id === 'spear' ? 500 : 600);
		if (!target || target.boss || target.elite || distance(h, target) < 260) return target;
		return room.toughest(h, 260) ?? target;
	}
	if (id === 'whip') return room.densestPoints(h, 1, L.range * area + 20)[0];
	if (id === 'flask') return room.densestPoints(h, 1, 330)[0];
	return room.nearestEnemies(h.x, h.y, 1, id === 'bolt' ? 700 : id === 'knives' ? 550 : 280)[0];
}

export function ring(c, p, r, color, inward = false) {
	const fx = ['buildring', round(p.x), round(p.y), round(r), color];
	if (inward) fx.push(1);
	c.room.fx.push(fx);
}

export function hitCircle(c, p, r, dmg, src = c.src, onHit = null) {
	const { room, h } = c;
	for (const e of room.grid.query(p.x, p.y, r + room.maxEnemyR, [])) {
		if (e.dead || (p.x - e.x) ** 2 + (p.y - e.y) ** 2 > (r + e.r * 0.5) ** 2) continue;
		room.hurtEnemy(e, typeof dmg === 'function' ? dmg(e) : dmg, h, src, e.x - p.x, e.y - p.y);
		if (onHit && !e.dead) onHit(e);
	}
	room.breakAround(p.x, p.y, r, h);
}

// Keep «Таран»'s growing pierce damage (Room.updateProjectiles) and outward kick. Never knock
// on a return or push through somebody else's position, even after an ally crosses the lane.
export function spearKick(c, p, e) {
	if (e.boss || e.outpost || e.caravan || (p.returns && p.outT <= 0)) return;
	const { room, h } = c, dx = e.x - h.x, dy = e.y - h.y;
	if (dx * p.vx + dy * p.vy <= 0) return;
	for (const o of room.heroes.values()) {
		if (o !== h && (e.x - o.x) * dx + (e.y - o.y) * dy < 0) return;
	}
	room.knock(e, h.x, h.y, c.L.kb * h.trait.spearKb);
}

export function zap(c, from, to, dmg) {
	const fx = ['zap', round(from.x), round(from.y), round(to.x), round(to.y)];
	// Far from the hero nobody could tell whose it is.
	if (c.own) fx.push(c.h.pid);
	c.room.fx.push(fx);
	if (to.id && !to.dead) c.room.hurtEnemy(to, dmg, c.h, c.src, to.x - from.x, to.y - from.y);
}
