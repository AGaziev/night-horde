// Policies for pm/evo687/trial.mjs: a player who runs from the crowd, stops for a moment when there is room and runs again.
const seen = new WeakMap();
export const escape = ({ h, room, near }) => {
	const m = seen.get(h) ?? { x: 1, y: 0 }, now = room.time;
	seen.set(h, m);
	let x = 0, y = 0, close = 0;
	for (const e of near) {
		const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 1;
		if (d < 110) close++;
		if (d < 320) { const k = (1 - d / 320) ** 2; x += dx / d * k; y += dy / d * k; }
	}
	// He comes back for the crystals as soon as there is room.
	let g = null, far = 340;
	for (const q of room.gems) { const d = Math.hypot(q.x - h.x, q.y - h.y); if (d < far) { far = d; g = q; } }
	const free = { x, y };
	if (g) { x += (g.x - h.x) / far * .45; y += (g.y - h.y) / far * .45; }
	const l = Math.hypot(x, y), want = l > .05 ? { x: x / l, y: y / l } : m;
	// A hand turns the run, it does not flip it: a third of a second for a half turn.
	const a = Math.atan2(m.y, m.x), turn = Math.atan2(Math.sin(Math.atan2(want.y, want.x) - a), Math.cos(Math.atan2(want.y, want.x) - a)), step = Math.max(-.3, Math.min(.3, turn * .25));
	m.x = Math.cos(a + step); m.y = Math.sin(a + step);
	// Pressed when it gets tight, at once out of the crowd.
	const out = Math.hypot(free.x, free.y);
	return close >= 3 && out > .05 && now >= (h.dashReadyAt ?? 0) ? { x: free.x / out, y: free.y / out, dash: true } : { x: m.x, y: m.y };
};
// Stops when the nearest one is a second and a half away and there is somebody to throw at, leaves when it gets tight or the flask is ripe.
export const brew = v => {
	const { h, room, near } = v, m = seen.get(h) ?? { x: 1, y: 0 }, go = escape(v), q = seen.get(h) ?? m;
	const gap = Math.min(...near.map(e => Math.hypot(e.x - h.x, e.y - h.y) - e.r), 999);
	if (q.since !== undefined) {
		if (gap < 75 || room.time - q.since > 1.85) { q.since = undefined; q.rest = room.time + 1.5; return go; }
		return { x: 0, y: 0 };
	}
	if (gap > 150 && near.length >= 4 && room.time > (q.rest ?? 0) && !go.dash) { q.since = room.time; return { x: 0, y: 0 }; }
	return go;
};
export const policies = { alchemistGlass: brew };
