import { stamp } from './evo-sprites.js';
import { PIKE } from '../shared/evolutions.js';

// The pennant drops with the run-up. The wake appears only when the server
// confirms the point can drive enemies apart. Warnings stay above the wake.
export function draw({ ctx, renderer, state, prev, t, tm, layer, events, own, x, y }) {
	const atlas = renderer.sprites, wake = atlas.get('evo_spearmaiden_wake');
	const alpha = own ? 1 : .40;
	if (state) {
		const [hook, axis, run] = state;
		const a = axis / 1000, ux = Math.cos(a), uy = Math.sin(a);
		if (layer === 'ground') {
			if (run === 100) {
				const width = 2.45 * PIKE.half + 4 * Math.sin(tm * 14);
				stamp(ctx, wake, hook, x + ux * 53, y + uy * 53, PIKE.reach * 1.18, width, .83 * alpha, a);
			}
			return;
		}
		const was = prev && prev[2] <= run ? prev[2] : run;
		const k = (was + (run - was) * t) / 100;
		const angle = a - (1 - k) * Math.sign(ux || 1) * 1.03;
		const mid = 19 + 39 * k;
		stamp(ctx, atlas.get('evo_spearmaiden_rank'), hook, x + Math.cos(angle) * mid,
			y - 9 + Math.sin(angle) * mid, 83 + k * 31, 51, alpha * (.5 + .5 * k), angle);
	}
	if (layer !== 'front') return;
	for (const { data } of events) {
		const [kind, start, px, py, code, axis] = data;
		const age = tm - start / 100;
		if (age < 0) continue;
		if (kind === 2 && age < .3) {
			const f = age / .3;
			stamp(ctx, wake, 2, px - code * Math.sin(axis / 1000) * f * 30,
				py + code * Math.cos(axis / 1000) * f * 30, 30 + f * 22, 38, alpha * (1 - f));
			if (f < .5) stamp(ctx, atlas.get('evo_spearmaiden_spark'), 0, px, py, 32, 32, alpha * (1 - 2 * f));
		} else if (kind === 3 && age < .36) {
			const f = age / .36, gem = atlas.get(code >= 4 ? 'gems_cool' : 'gems');
			if (f < .4) stamp(ctx, atlas.get('evo_spearmaiden_spark'), 0, px, py, 30, 30, alpha * (1 - 2.5 * f));
			const rise = Math.sin(Math.PI * f) * 24;
			stamp(ctx, gem, (code % 4) * 2 + 1, px + (x - px) * f, py + (y - py) * f - rise,
				27, 27, alpha * Math.min(1, (1 - f) * 4));
		}
	}
}
