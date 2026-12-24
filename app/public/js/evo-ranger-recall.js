// #762 «Все ко мне» and «Второй бросок»: handles in the grass, then all of them fly to the hand.
import { stamp } from './evo-sprites.js';
const mix = (a, b, t) => a + (b - a) * t;

function places(row, step) {
	const out = new Map();
	for (let i = 0; row && i + step <= row.length; i += step) out.set(row[i], row.slice(i + 1, i + step));
	return out;
}

export function drawKnives(view, hear) {
	const { ctx, renderer, layer, extra, prevExtra, x, y, tm, t, own, events } = view, alpha = own ? 1 : .5;
	const planted = renderer.sprites.get('evo_ranger_planted'), flying = renderer.sprites.get('evo_ranger_recall'), snatch = renderer.sprites.get('evo_ranger_catch');
	const ground = places(extra?.[1], 4), flight = places(extra?.[2], 3);
	if (layer === 'ground') {
		for (const [id, [kx, ky, a]] of ground) {
			const lean = Math.cos(a / 100), glint = Math.floor(tm * 1.5 + id * .37) % 9 === 0;
			stamp(ctx, planted, glint ? 3 : lean > .5 ? 1 : lean < -.5 ? 2 : 0, kx, ky - 6, 30, 30, alpha);
		}
		for (const fx of events) {
			const [kind, px, py] = fx.data;
			if (kind === 30) hear(view, fx, ['hook', view.row[0], 0, .01]);
			if (kind === 31) hear(view, fx, ['snap', px, py]);
			if (kind === 32) hear(view, fx, ['icesh', px, py]);
		}
		return;
	}
	const before = places(prevExtra?.[2], 3), stood = places(prevExtra?.[1], 4);
	for (const [id, [bx, by]] of flight) {
		const from = before.get(id) ?? stood.get(id) ?? [bx, by], kx = mix(from[0], bx, t), ky = mix(from[1], by, t) - 8;
		// Its picture flies to the left.
		stamp(ctx, flying, Math.floor(tm * 18 + id) % 3, kx, ky, 60, 20, alpha, Math.atan2(y - 8 - ky, x - kx) + Math.PI);
	}
	for (const { data: [kind], age } of events) if (kind === 31 && age < .18) stamp(ctx, snatch, Math.min(2, Math.floor(age / .06)), x, y - 12, 44, 44, alpha);
}
