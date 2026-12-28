// Policies for pm/evo687/trial.mjs: a player who knows what the card is for.
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
// «Все ко мне»: kites as usual and dashes away from the knives when somebody stands between them and him.
const recall = ({ h, room, extra, near, walk }) => {
	const w = walk(), k = extra?.[1];
	w.dash = false;
	if (!k?.length || room.time < (h.dashReadyAt ?? 0)) return w;
	let best = null, top = 5;
	for (let i = 0; i < 16; i++) {
		const x = Math.cos(i * Math.PI / 8), y = Math.sin(i * Math.PI / 8), end = { x: h.x + x * 180, y: h.y + y * 180 };
		let hits = 0, behind = 0;
		for (let j = 0; j < k.length; j += 4) {
			const vx = k[j + 1] - end.x, vy = k[j + 2] - end.y, l = Math.hypot(vx, vy) || 1;
			if (vx * x + vy * y < 0) behind++;
			for (const e of near) {
				const u = ((e.x - end.x) * vx + (e.y - end.y) * vy) / l;
				if (u > 20 && u < l && Math.abs((e.x - end.x) * vy - (e.y - end.y) * vx) / l < e.r + 10) hits++;
			}
		}
		const n = behind ? hits - 3 * near.filter(e => Math.hypot(e.x - end.x, e.y - end.y) < 60).length : 0;
		if (n > top) { top = n; best = { x, y, dash: true }; }
	}
	return best ?? w;
};
// «Сноп»: runs round the one on the knife, then away. With «Удавка» keeps running until the last jerk.
const memory = new WeakMap();
const loop = ({ h, room, extra, near, walk }) => {
	const w = walk(), q = extra?.[0];
	if (!q || q[0] === 0) return w;
	const cx = q[4] - h.x, cy = q[5] - h.y, d = Math.hypot(cx, cy) || 1, away = { x: -cx / d, y: -cy / d, dash: false };
	if (q[0] === 2) return q[7] >= 0 ? { ...unit(away.x * 1.6 + w.x, away.y * 1.6 + w.y), dash: false } : w;
	const m = memory.get(h) ?? {};
	memory.set(h, m);
	if (m.at !== q[1]) { m.at = q[1]; m.side = w.x * -cy + w.y * cx >= 0 ? 1 : -1; }
	if (Math.abs(q[6]) > 520 || near.filter(e => Math.hypot(e.x - h.x, e.y - h.y) < 45).length >= 4) return away;
	const pull = Math.max(-1.4, Math.min(1.2, (d - 125) / 40));
	let x = -cy / d * m.side + cx / d * pull, y = cx / d * m.side + cy / d * pull;
	for (const e of near) { const r = Math.hypot(e.x - h.x, e.y - h.y) || 1; if (r < 50) { x -= (e.x - h.x) / r * .6; y -= (e.y - h.y) / r * .6; } }
	return { ...unit(x, y), dash: false };
};
export const policies = { rangerRecall: recall, rangerSheaf: loop };
