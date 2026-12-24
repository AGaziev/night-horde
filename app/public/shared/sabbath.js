// The same three arcs locate both the visible witches and the mouths of their
// spells. A copy rises from the double exactly once on its first visitor.
const perches = [[-92, -65], [92, -65], [0, -133]];
export function copyPosition(x, y, slot, age) {
	const [ox, oy] = perches[slot];
	const t = Math.min(1, Math.max(0, age / .32)), k = 1 - (1 - t) ** 3;
	return {
		x: x + ox * k + Math.sin(age * 3 + slot * 1.6) * 5 * k,
		y: y + oy * k - (Math.sin(t * Math.PI) * 15 + Math.sin(age * 5 + slot) * 4) * k,
	};
}
