// Проверяем переднюю кромку между двумя положениями. Между ключами
// каждый пиксель движется прямолинейно, в том числе при отрыве от меча.
const mix = (a, b, t) => ({x:a.x + (b.x-a.x)*t, y:a.y + (b.y-a.y)*t});
const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y);

function closest(a, b, e) {
	const dx = b.x-a.x, dy = b.y-a.y;
	const along = ((e.x-a.x)*dx + (e.y-a.y)*dy) / (dx*dx + dy*dy || 1);
	return mix(a, b, Math.min(1, Math.max(0, along)));
}

function segmentContact(a, b, c, d, e, until) {
	if (e.x+e.r < Math.min(a.x,b.x,c.x,d.x) || e.x-e.r > Math.max(a.x,b.x,c.x,d.x) ||
		e.y+e.r < Math.min(a.y,b.y,c.y,d.y) || e.y-e.r > Math.max(a.y,b.y,c.y,d.y)) return;
	const start = closest(a, b, e);
	if (distance(start, e) <= e.r) return {...start, t:0};

	const travel = Math.max(distance(a,c), distance(b,d));
	function first(lo, hi) {
		const t = (lo+hi)/2, spot = closest(mix(a,c,t), mix(b,d,t), e);
		// Ни одна точка отрезка не могла подойти ближе, чем за половину интервала.
		const movement = travel * (hi-lo)/2;
		if (distance(spot,e) > e.r + movement) return;
		if (movement < .025) return {...spot, t};
		return first(lo,t) ?? first(t,hi);
	}
	return first(0,until);
}

export function waveContact(from, to, e) {
	let first;
	for (let i=1; i<from.length; i++) {
		const hit = segmentContact(from[i-1], from[i], to[i-1], to[i], e, first?.t ?? 1);
		if (hit) first = hit;
		if (first?.t === 0) break;
	}
	return first;
}
