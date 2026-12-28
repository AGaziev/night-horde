// Общая для обеих версий рука. Видит свободный проход, ближайшую группу и летящие снаряды.
const turns = [0, 20, -20, 40, -40, 60, -60].map(deg => deg * Math.PI / 180);
const motion = new WeakMap();
const norm = (x, y) => { const length = Math.hypot(x, y) || 1; return [x / length, y / length]; };

function obstacles(room, hero, distance) {
	return room.enemies.filter(e => !e.dead && !e.hold?.calm && Math.hypot(e.x - hero.x, e.y - hero.y) < distance + e.r + 20);
}

function blocked(foes, hero, x, y, reach) {
	let count = 0;
	for (const e of foes) {
		const dx = e.x - hero.x, dy = e.y - hero.y;
		const ahead = dx * x + dy * y;
		if (ahead <= 0) continue;
		const t = Math.min(reach, ahead);
		if (Math.hypot(dx - t * x, dy - t * y) < e.r + 20) count++;
	}
	return count;
}

export function safeDash(room, hero, dir, reach) {
	if (!dir) return null;
	const foes = obstacles(room, hero, reach);
	for (const angle of turns) {
		const x = dir[0] * Math.cos(angle) - dir[1] * Math.sin(angle), y = dir[0] * Math.sin(angle) + dir[1] * Math.cos(angle);
		if (!blocked(foes, hero, x, y, reach)) return [x, y];
	}
	return null;
}

export function steer(room, hero, vx, vy) {
	if (!hero.arsenal?.rangerSheaf || hero.hp < hero.maxHp * .35 ||
		room.hostile.some(q => Math.hypot(q.x - hero.x, q.y - hero.y) < 90)) {
		motion.delete(hero);
		return [vx, vy];
	}
	let m = motion.get(hero);
	if (!m || room.time - m.start >= 7) {
		const nearby = obstacles(room, hero, 220).filter(e => !e.boss && !e.elite);
		if (nearby.length < 3) return [vx, vy];
		const target = nearby.reduce((a, b) => a.hp >= b.hp ? a : b);
		m = { x: target.x, y: target.y, start: room.time, side: vx * (target.y - hero.y) - vy * (target.x - hero.x) > 0 ? 1 : -1 };
		motion.set(hero, m);
	}
	const age = room.time - m.start;
	if (age > 4) return [vx, vy];
	const dx = hero.x - m.x, dy = hero.y - m.y, d = Math.hypot(dx, dy) || 1;
	const pull = Math.max(-1.3, Math.min(1.3, (125 - d) / 45));
	const [ux, uy] = age > 2.8 ? norm(dx, dy) : norm(dx * pull - m.side * dy, dy * pull + m.side * dx);
	const near = obstacles(room, hero, 95);
	let best = [vx, vy], fewest = Infinity;
	for (const angle of turns) {
		const x = ux * Math.cos(angle) - uy * Math.sin(angle), y = ux * Math.sin(angle) + uy * Math.cos(angle);
		const n = blocked(near, hero, x, y, 95);
		if (n < fewest) { fewest = n; best = [x, y]; }
		if (!n) break;
	}
	return best;
}
