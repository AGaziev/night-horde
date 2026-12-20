// Visual event flag. Keep the offset origin in world space, even near
// the hand, and show the approach on weapons normally drawn only at impact.
export const FIXED_ORIGIN = 16;

// One set of strokes per original volley, independent of burst size, fans
// and echoes. Local coordinates are fractions of reach along and across aim.
const stroke = (x, y, delay = 0, fromX = 0, fromY = 0) => ({x, y, delay, fromX, fromY});
export const patterns = {
	rear: { base: 65, gain: 20, strokes: [stroke(-1, 0)] },
	wings: { base: 36, gain: 12, strokes: [stroke(0, 1), stroke(0, -1)] },
	phalanx: { base: 32, gain: 10, strokes: [stroke(.95, .36, 0, 0, .36), stroke(.95, -.36, 0, 0, -.36)] },
	scissors: { base: 42, gain: 14, strokes: [stroke(.8, .36, 0, 0, -.36), stroke(.8, -.36, 0, 0, .36)] },
	windmill: { base: 24, gain: 8, strokes: [
		stroke(.64, .64), stroke(-.64, .64, .1), stroke(-.64, -.64, .2), stroke(.64, -.64, .3),
	] },
	cascade: { base: 28, gain: 10, strokes: [stroke(.4, 0, .1), stroke(.8, 0, .2, .4), stroke(1.2, 0, .3, .8)] },
};

export function patternPower(id, level) {
	const {base, gain} = patterns[id];
	return base + (level - 1) * gain;
}
