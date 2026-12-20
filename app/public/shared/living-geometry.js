// Width is the full thickness in world pixels. Rate counts original casts per second.
const weapons = {
	knight: ['arc', 'phys', 30, 1.15, 54, 150],
	thrust: ['thrust', 'phys', 30, 1.15, 38, 240],
	witch: ['spark', 'magic', 27, 1.5, 28, 430],
	ranger: ['knife', 'phys', 10.5, 1.8, 26, 410],
	herald: ['beam', 'magic', 16, 1.7, 46, 420],
	smith: ['hammer', 'phys', 17, 1.2, 160, 90],
	stormcaller: ['thunder', 'shock', 36, 1.05, 70, 390],
	alchemist: ['flask', 'poison', 21, 1, 118, 340],
	spearmaiden: ['line', 'phys', 31, 0.96, 34, 340],
};

// Extra paths share the weapon's power. Add the cost once per build,
// never again on a return, a child path or a status tick. The second
// crescent duplicates every outgoing path, the first only bends it.
// Values are added to the divisor in hundredths, first copy then repeats.
const costs = {
	fork:[80,36], back:[25,12], barb:[8,4], vise:[20,7], crescent:[4,32],
	echo:[14,8], jump:[12,5], thread:[7,4], orbit:[16,7], homing:[4,2],
	ricochet:[10,5], mirror:[9,5], rear:[6,2], wings:[7,2], phalanx:[8,2],
	scissors:[13,4], windmill:[9,3], cascade:[10,3], counter:[12,6],
};
export function strikeScale(build) {
	let total = 100;
	for (const id in costs) if (build[id]) {
		const [first,repeat] = costs[id];
		total += first + repeat * (build[id] - 1);
	}
	return 100 / total;
}

export const returnCount = (fork = 0, back = 0) => (1 + 2 * fork) * (1 + fork) * back;
export const fanAngle = (i, count) => (i - (count - 1) / 2) * Math.min(0.19, 2.8 / count);

export function geometry(hero, build = {}, thrust = false) {
	const [kind, element, power, speed, width, reach] = weapons[hero === 'knight' && thrust ? 'thrust' : hero];
	const { fork = 0, back = 0, barb = 0, time = 0 } = build;
	const haste = 0.10 * (build.rate || 0) + 0.08 * time;
	const clock = 1 + haste * time * 0.6;
	const range = reach * (1 + 0.10 * (build.range || 0));
	// A longer hammer strike keeps its inner edge in melee range.
	const diameter = kind === 'hammer' ? width + 2 * (range - reach) : width;
	return {
		kind, element, clock, baseWidth: diameter, burst: kind === 'knife' ? 3 : 1,
		shotScale: kind === 'spark' ? 0.6 : 1,
		damage: power * (1 + 0.10 * (build.power || 0)) * strikeScale(build), rate: speed * (1 + haste),
		width: diameter * (1 + 0.10 * (build.width || 0)), range,
		count: 1 + 2 * fork, returns: returnCount(fork, back),
		hold: barb ? 1 + 0.5 * barb : 0, delay: 0.27 / clock,
	};
}

export function elements(type, build, damage) {
	const { furnace = 0, permafrost = 0, winding = 0, vitriol = 0 } = build;
	const part = damage / (2 + furnace + permafrost + winding + vitriol);
	const out = { [type]: 2 * part };
	if (furnace) out.fire = furnace * part;
	if (permafrost) out.cold = permafrost * part;
	if (winding) out.shock = (out.shock || 0) + winding * part;
	if (vitriol) out.poison = (out.poison || 0) + vitriol * part;
	return out;
}

export function bounce(dx, dy, nx, ny) {
	const k = 2 * (dx * nx + dy * ny) / (nx * nx + ny * ny || 1);
	return { x: dx - k * nx, y: dy - k * ny };
}

// Return the first shared point along a→b, including overlaps on the same line.
export function crossing(a, b, c, d) {
	const dx = b.x - a.x, dy = b.y - a.y, ux = d.x - c.x, uy = d.y - c.y;
	const den = dx * uy - dy * ux, x = c.x - a.x, y = c.y - a.y;
	let t;
	if (Math.abs(den) < 1e-8) {
		const l = dx * dx + dy * dy;
		if (!l || Math.abs(x * dy - y * dx) > 1e-8) return null;
		const t1 = (x * dx + y * dy) / l, t2 = t1 + (ux * dx + uy * dy) / l;
		t = Math.max(0, Math.min(t1, t2));
		if (t > Math.min(1, Math.max(t1, t2))) return null;
	} else {
		const u = (x * dy - y * dx) / den;
		t = (x * uy - y * ux) / den;
		if (t < 0 || t > 1 || u < 0 || u > 1) return null;
	}
	return { x: a.x + t * dx, y: a.y + t * dy };
}
