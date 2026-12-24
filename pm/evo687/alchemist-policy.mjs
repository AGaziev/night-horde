// Policies for pm/evo687/trial.mjs: a player who knows what the card is for.
const D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Kites as usual. When the dash is ready, looks for the direction with the most pools on the line and the most bodies around them.
const pour = ({ h, room, extra, near, walk }) => {
	const w = walk();
	w.dash = false;
	if (room.time < (h.dashReadyAt ?? 0) || !extra?.[3]?.length) return w;
	const pools = [];
	for (let i = 0; i + 4 <= extra[3].length; i += 4) pools.push({ x: extra[3][i], y: extra[3][i + 1], r: extra[3][i + 2] });
	let best = null, top = 2;
	for (let k = 0; k < 16; k++) {
		const a = k * Math.PI / 8, x = Math.cos(a), y = Math.sin(a);
		let bodies = 0, pits = 0;
		for (const p of pools) {
			const u = Math.max(0, Math.min(180, (p.x - h.x) * x + (p.y - h.y) * y));
			if (Math.hypot(p.x - h.x - x * u, p.y - h.y - y * u) > 60 + p.r) continue;
			pits++;
			for (const e of near) if (D(e, p) < p.r * 1.2 + 30) bodies += e.boss ? 6 : 1;
		}
		const end = { x: h.x + x * 180, y: h.y + y * 180 }, crush = near.filter(e => D(e, end) < 60).length;
		const n = pits + bodies * .6 - crush * 1.2;
		if (n > top) { top = n; best = { x, y, dash: true }; }
	}
	return best ?? w;
};
export const policies = { alchemistReaction: pour };
