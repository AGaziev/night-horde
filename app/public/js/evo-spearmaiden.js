// The ready spears sit on the path. Only their flying heads deal damage.
import { blit } from './sprites.js';

function spear(ctx, sheet, frame, x, y, a, scale, alpha, width = 1) {
	if (!sheet || alpha <= 0) return;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(a);
	if (width !== 1) ctx.scale(1, width);
	ctx.globalAlpha *= alpha;
	blit(ctx, sheet, frame, 0, 0, scale, false);
	ctx.restore();
}

export function draw({ ctx, renderer, state, prev, t, tm, layer, events, own, x, y }) {
	if (layer !== 'front') return;
	const atlas = renderer.sprites, sheet = atlas.get('evo_spearmaiden_rank');
	const opacity = own ? 1 : .48;
	if (state) {
		const [hook, axis, fired] = state;
		const ready = fired ? Math.min(1, (tm - fired / 100 - .14) / .16) : 1;
		const mix = i => prev?.[i] != null && Math.abs(state[i] - prev[i]) < 100
			? prev[i] + (state[i] - prev[i]) * t : state[i];
		const a = axis / 1000;
		for (let i = 3; i < state.length; i += 2) {
			const px = mix(i), py = mix(i + 1);
			spear(ctx, sheet, hook, px, py, a, .45, opacity * ready);
		}
	}
	for (const { data } of events) {
		const [kind, start, u, v, code] = data;
		const age = tm - start / 100;
		if (age < 0) continue;
		if (kind === 1) {
			const d = age * 700;
			if (!state?.[2] || d > v) continue;
			const a = u / 1000, dx = Math.cos(a) * d, dy = Math.sin(a) * d;
			for (let i = 6; i < data.length; i += 2)
				spear(ctx, sheet, code, data[i] + dx, data[i + 1] + dy, a, .5, opacity, data[5] / 100);
		} else if (kind === 2 && age < .15) {
			spear(ctx, atlas.get('evo_spearmaiden_spark'), 0, u, v, age * 2, .54 + age, opacity * (1 - age / .15));
		} else if (kind === 3 && age < .36) {
			const f = age / .36, gem = atlas.get(code >= 4 ? 'gems_cool' : 'gems');
			if (f < .4) spear(ctx, atlas.get('evo_spearmaiden_spark'), 0, u, v, 0, .48, opacity * (1 - 2.5 * f));
			if (own && f > .12) {
				const tail = f - .12;
				spear(ctx, atlas.get('gem_spark'), 0, u + (x - u) * tail, v + (y - v) * tail, 0, .85, .85);
			}
			spear(ctx, gem, (code % 4) * 2 + 1, u + (x - u) * f, v + (y - v) * f + 9, 0, .85, opacity * Math.min(1, (1 - f) * 4));
		}
	}
}
