// #759. How a player who has read the cards of the ringer moves, for pm/evo687/trial.mjs.
const len = (h, e) => Math.hypot(e.x - h.x, e.y - h.y) || 1;
const swing = extra => extra?.[1] ?? 0;
function call({ h, s, near, walk }) {
	const b = s?.evo?.bell;
	if (!b) return null;
	const w = walk(), d = len(h, b), out = { x: (h.x - b.x) / d, y: (h.y - b.y) / d };
	// Kites, but keeps 200..380 from the big bell and drifts so that the crowd stays between.
	const k = d < 200 ? .8 : d > 380 ? -.8 : 0;
	return { x: w.x + out.x * k, y: w.y + out.y * k, dash: w.dash && near.length > 6 };
}
let until = 0, seen = 0;
function toll({ room, h, extra, near, walk }) {
	if (room.time < seen) until = 0;
	seen = room.time;
	const close = near.filter(e => len(h, e) < 130).length, long = h.arsenal.heraldStrikes;
	if (until > room.time && near.filter(e => len(h, e) < 45).length < 4) return { x: 0, y: 0 };
	if (swing(extra) >= 2 && close >= 3 || swing(extra) === 1 && close >= 7) { until = room.time + (long ? 1.45 : .25); return { x: 0, y: 0 }; }
	return walk();
}
function street({ room, h, extra, near, walk }) {
	const q = extra?.[2], x = near.reduce((a, e) => a + (e.x - h.x) / len(h, e), 0), y = near.reduce((a, e) => a + (e.y - h.y) / len(h, e), 0);
	if (q && room.time * 100 < q[4] - 20 && room.time * 100 > q[3] + 20) return { x: 0, y: 0 };
	if (room.time >= (h.dashReadyAt ?? 0) && near.filter(e => len(h, e) < 130).length >= 4) return { x, y, dash: true };
	return { ...walk(), dash: false };
}
const all = v => { const w = street(v); return w.dash || !w.x && !w.y ? w : v.near.length && swing(v.extra) >= 2 ? toll(v) : call(v) ?? w; };
export const policies = { heraldCall: call, heraldAlarm: toll, heraldStreet: street, all };
