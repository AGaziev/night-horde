import { stamp } from './evo-sprites.js';

const clamp = v => Math.max(0, Math.min(1, v));
const goldSheets = new WeakMap();

// Preserve the exact silhouette, feet, highlights and shadows of the original
// enemy. This palette is computed once per loaded sheet, not on every frame.
function gild(img) {
	const canvas = document.createElement('canvas');
	canvas.width = img.width;
	canvas.height = img.height;
	const ctx = canvas.getContext('2d');
	ctx.drawImage(img, 0, 0);
	const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height), p = pixels.data;
	const palette = [[42, 24, 23], [105, 54, 18], [151, 83, 15], [203, 121, 21],
		[248, 172, 37], [255, 213, 79], [255, 241, 150], [255, 251, 224]];
	for (let i = 0; i < p.length; i += 4) {
		if (!p[i + 3]) continue;
		const l = p[i] * .32 + p[i + 1] * .54 + p[i + 2] * .14;
		const shade = l < 26 ? 0 : l < 46 ? 1 : l < 69 ? 2 : l < 93 ? 3 : l < 116 ? 4 : l < 145 ? 5 : l < 181 ? 6 : 7;
		p.set(palette[shade], i);
	}
	ctx.putImageData(pixels, 0, 0);
	return canvas;
}

export function statueSheet(sheet) {
	if (!goldSheets.has(sheet)) goldSheets.set(sheet, { ...sheet, img: gild(sheet.img), flip: gild(sheet.flip) });
	return goldSheets.get(sheet);
}

// Fields 4–6 in 'lob' and 5–7 in 'zk' distinguish ordinary flasks, mercury and gold.
export function flask(ctx, sprites, l, u) {
	const sheet = sprites.get('evo_quick');
	if (!sheet) return false;
	const x = l.x0 + (l.x1 - l.x0) * u;
	const y = l.y0 + (l.y1 - l.y0) * u - 53 * Math.sin(u * Math.PI);
	const size = l.kind === 4 ? 36 : 49;
	stamp(ctx, sheet, l.kind - 1, x, y, size, size, 1, (u - .5) * 3);
	return true;
}

export function puddle(ctx, sprites, kind, id, x, y, r) {
	const size = 2.2 * r;
	stamp(ctx, sprites.get('evo_tide'), kind - 2, x, y, size, size, .42, (id % 5) * 1.26);
}

function trail(ctx, sheet, coords, at, origin, life, tm, alpha) {
	for (let i = 0; i < coords.length; i += 2) {
		const x = coords[i], y = coords[i + 1];
		const age = at === null ? -1 : tm - at - .05 * Math.abs(i / 2 - origin);
		if (age < 0) {
			stamp(ctx, sheet, age > -.08 ? 2 : (i / 2) % 2, x, y, 52, 86, alpha * .56);
		} else if (age < life) {
			const frame = age < .09 ? 3 : 4 + Math.floor(age * 7 + i / 2) % 2;
			const heat = alpha * clamp((life - age) / .16);
			stamp(ctx, sheet, frame, x, y - 10, 58, 76, heat * .84);
		}
	}
}

export function draw({ ctx, renderer, state, prev, t, tm, layer, events, own, x, y }) {
	const art = renderer.sprites, bottle = art.get('evo_quick'), splash = art.get('evo_tide');
	const alpha = own ? 1 : .6;
	if (layer === 'ground') {
		if (!state) return;
		const [, , waves, trace, burns] = state;
		const oil = art.get('evo_fuel');
		if (oil) {
			trail(ctx, oil, trace, null, 0, 0, tm, alpha);
			for (const [at, origin, life, ...path] of burns) trail(ctx, oil, path, at / 100, origin, life / 100, tm, alpha);
		}
		for (const [wx, wy, at, r, gold] of waves) {
			const age = tm - at / 100;
			const size = 2.26 * r * clamp(age / .35);
			stamp(ctx, splash, gold ? 0 : 1, wx, wy, size, size, alpha * .83 * clamp((.53 - age) / .19));
		}
		return;
	}
	if (state) {
		const [drop, charge] = state;
		if (drop) {
			const [nx, ny, ready, radius, end] = drop;
			const from = prev?.[0]?.[2] === ready ? prev[0] : drop;
			const dx = from[0] + (nx - from[0]) * t, dy = from[1] + (ny - from[1]) * t;
			const age = tm - ready / 100, grow = clamp(1 + age / .46);
			const size = 2.52 * radius * (.26 + .74 * grow);
			const frame = age < 0 ? 0 : Math.floor(9 * age) % 3;
			const opacity = alpha * clamp((end / 100 - tm) / .32);
			stamp(ctx, bottle, frame, dx, dy - size * .18, size, size, opacity, Math.sin(age * 7) * .14);
		}
		if (charge) stamp(ctx, bottle, charge === 2 ? 5 : 4, x + 24, y - 47, 33, 33, alpha);
	}
	for (const { data, age } of events) {
		if (age >= .22) continue;
		const [type, ex, ey] = data, u = age / .22;
		if (type === 1) {
			const side = 58 - u * 32;
			stamp(ctx, bottle, 0, ex + (x + 24 - ex) * u, ey + (y - 47 - ey) * u, side, side, alpha * (1 - u));
		} else stamp(ctx, splash, 2, ex, ey, 32 + 28 * u, 32 + 28 * u, alpha * (1 - u));
	}
}
