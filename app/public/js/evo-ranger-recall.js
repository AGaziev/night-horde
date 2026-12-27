// #762 «Все ко мне» and «Второй бросок»: handles in the grass, then all of them fly to the hand.
import { stamp } from './evo-sprites.js';
const mix = (a, b, t) => a + (b - a) * t;

function places(row, step) {
	const out = new Map();
	for (let i = 0; row && i + step <= row.length; i += step) out.set(row[i], row.slice(i + 1, i + step));
	return out;
}

// Open from the hand during the first tenth of a second, then settle onto the projectile paths.
export function drawVolleyKnife(ctx, renderer, sheet, shot, tm, own) {
	const angle = Math.atan2(shot.vy, shot.vx), age = tm - shot.st;
	const spacing = age < .1 ? mix(6, 22, age / .1) : 22 * Math.max(0, (.32 - age) / .22);
	const offset = shot.volleyLane * spacing;
	const x = shot.x - Math.sin(angle) * offset, y = shot.y - 8 + Math.cos(angle) * offset;
	if (!renderer.visible(x, y)) return;
	stamp(ctx, sheet, Math.floor(age * 18) % 3, x, y, 60, 20, own ? 1 : .7, angle + Math.PI);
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
	for (const { data: [kind, px, py, dir], age } of events) {
		if (kind === 31 && age < .18) stamp(ctx, snatch, Math.min(2, Math.floor(age / .06)), x, y - 12, 44, 44, alpha);
		if (kind === 32 && age < .2) {
			const angle = dir / 100, reach = 14 + age * 85;
			stamp(ctx, renderer.sprites.get('evo_ranger_bite'), Math.floor(age * 20),
				px + Math.cos(angle) * reach, py - 8 + Math.sin(angle) * reach, 64, 40, own ? 1 : .8, angle);
		}
	}
}
