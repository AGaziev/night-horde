// Вершина «Коромысла» проводит четверть оборота между полётом и возвратом.
export function hammerTip(ox, oy, ex, ey, handX, handY, age, out, twist) {
	const dx = ex - ox, dy = ey - oy;
	const u = Math.min(1, age / out);
	const rotation = twist ? Math.min(1, Math.max(0, (age - out) / .23)) * Math.PI / 2 : 0;
	const x = ox + (dx * Math.cos(rotation) - dy * Math.sin(rotation)) * u;
	const y = oy + (dx * Math.sin(rotation) + dy * Math.cos(rotation)) * u;
	const back = Math.min(1, Math.max(0, (age - out - .23) / .34));
	const t = back * (.58 + .42 * back);
	return { x: x + (handX - x) * t, y: y + (handY - y) * t };
}
