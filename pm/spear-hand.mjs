// Одинаковые жесты для старых и новых карт. Бот видит только своё здоровье, границу арены,
// расположение врагов и снарядов. Чтение поля не расходует случайные числа симуляции.
const angles = [0, 20, -20, 40, -40, 60, -60];
const armed = h => h.arsenal?.ranks || h.arsenal?.spearmaidenFence ||
	h.arsenal?.spearmaidenMaypole || h.arsenal?.spearmaidenSweep;
const danger = (r, h) => h.hp < h.maxHp * .35 ||
	r.hostile.some(p => Math.hypot(p.x - h.x, p.y - h.y) < 90);
const inside = (r, x, y) => !r.fin || Math.hypot(x - r.fin.cx, y - r.fin.cy) <= r.fin.r - 22;

function nearby(r, h, reach) {
	return r.enemies.filter(e => !e.dead && !e.hold?.calm && Math.hypot(e.x - h.x, e.y - h.y) < reach + e.r);
}

function obstacles(near, h, dx, dy, reach) {
	let count = 0;
	for (const e of near) {
		const x = e.x - h.x, y = e.y - h.y, along = x * dx + y * dy;
		if (along > 0 && along < reach + e.r && Math.abs(y * dx - x * dy) < 20 + e.r) count++;
	}
	return count;
}

export function steer(r, h, vx, vy) {
	const near = nearby(r, h, 190);
	// При опасности сразу отдаём управление обычному уклонению.
	// Одна короткая остановка и один поворот к погоне за цикл доступны обеим сторонам.
	const phase = r.time % 5;
	if (armed(h) && !danger(r, h) && near.length &&
		near.every(e => Math.hypot(e.x - h.x, e.y - h.y) > 65 + e.r)) {
		if (phase < .5) return [0, 0];
		if (phase < .85) {
			const target = near.reduce((a, b) => Math.hypot(a.x - h.x, a.y - h.y) <= Math.hypot(b.x - h.x, b.y - h.y) ? a : b);
			const d = Math.hypot(target.x - h.x, target.y - h.y);
			vx = (target.x - h.x) / d;
			vy = (target.y - h.y) / d;
		}
	}
	let best = [vx, vy], lowest = Infinity;
	for (const degrees of angles) {
		const a = degrees * Math.PI / 180;
		const dx = vx * Math.cos(a) - vy * Math.sin(a), dy = vx * Math.sin(a) + vy * Math.cos(a);
		if (!inside(r, h.x + 45 * dx, h.y + 45 * dy)) continue;
		const cost = obstacles(near, h, dx, dy, 95);
		if (cost < lowest) { best = [dx, dy]; lowest = cost; }
		if (!cost) break;
	}
	return best;
}

export function dash(r, h, human, distance) {
	const near = nearby(r, h, distance + 130);
	if (!danger(r, h) && near.filter(e => Math.hypot(e.x - h.x, e.y - h.y) < 200).length < (human ? 8 : 6)) return null;
	let best = null, lowest = Infinity;
	for (let k = 0; k < 16; k++) {
		const dx = Math.cos(k * Math.PI / 8), dy = Math.sin(k * Math.PI / 8);
		const x = h.x + distance * dx, y = h.y + distance * dy;
		if (!inside(r, x, y) || obstacles(near, h, dx, dy, distance)) continue;
		if (r.hostile.some(p => Math.hypot(p.x - x, p.y - y) < 80)) continue;
		let cost = 0;
		for (const e of near) {
			const gap = Math.hypot(e.x - x, e.y - y) - e.r;
			if (gap < 55) { cost = Infinity; break; }
			cost += Math.max(0, 130 - gap);
		}
		if (cost < lowest) { lowest = cost; best = [dx, dy]; }
	}
	return best;
}
