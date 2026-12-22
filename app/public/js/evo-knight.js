// #685. World coordinates. The deployed line stays behind warning zones and
// enemies, short moving strikes are in front of bodies but under hostile shots.
function paint(ctx, sheet, x, y, angle, scale, alpha, frame = 0) {
	if (!sheet || alpha <= 0) return;
	const { img, cw, ch, ax, ay } = sheet;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(angle);
	ctx.scale(scale, scale);
	ctx.globalAlpha *= alpha;
	ctx.drawImage(img, frame * cw, 0, cw, ch, -ax, -ay, cw, ch);
	ctx.restore();
}

function cut(view, data, alpha) {
	const { ctx, renderer, tm, x, y } = view;
	const [, start, axis, reach, sign, bits, ox, oy] = data;
	const f = (tm - start / 100) / .2;
	if (f < 0 || f > 1.24) return;
	const hand = bits & 2, px = hand ? x : ox, py = hand ? y : oy;
	const blade = renderer.sprites.get('evo_knight_sword');
	const half = bits & 1 ? 1.04 : 1.38;
	const dir = u => axis / 100 + sign * half * (2 * u * u * (3 - 2 * u) - 1);
	const angle = dir(Math.min(1, f));
	const opacity = alpha * (bits & 8 ? 1 : .65) * Math.min(1, (1.24 - f) / .24);
	// The afterimages follow the path already swept, never the uncut arc.
	for (const offset of [.16, .08, 0]) {
		if (f < offset) continue;
		paint(ctx, blade, px, py, dir(Math.min(1, f - offset)), reach / 266, opacity * (offset ? .2 : 1));
	}
	if (bits & 4) {
		paint(ctx, renderer.sprites.get('evo_knight_spark'), px + Math.cos(angle) * reach,
			py + Math.sin(angle) * reach, angle, .59, opacity);
	}
}

function wave({ ctx, renderer, tm }, data, alpha) {
	const [, start, x, y, axis, reach, width] = data;
	const f = (tm - start / 100) / .18;
	if (f < 0 || f > 1) return;
	const angle = axis / 100, d = reach + 155 * f;
	paint(ctx, renderer.sprites.get('blade_steel'), x + Math.cos(angle) * d, y + Math.sin(angle) * d,
		angle, width / 100, alpha, 1);
}

function shield(view, alpha) {
	const { ctx, renderer, x, y, state, prev, tm, t, layer, row } = view;
	const [flags, start, ox, oy, axis, span, returns, bx, by] = state;
	const plate = renderer.sprites.get('evo_knight_shield');
	if (layer === 'front') {
		if (flags & 1) paint(ctx, plate, x + (row[10] < 0 ? -22 : 22), y - 3, 0, .39, alpha);
		if (flags & 2) paint(ctx, renderer.sprites.get('evo_knight_spark'), x, y - 30, tm * 2, .4, alpha);
	}
	if (start == null) return;
	const age = tm - start / 100;
	if (age < 0) return;
	const a = axis / 100, dx = Math.cos(a), dy = Math.sin(a);
	const u = Math.min(1, age / .28);
	const px = ox + dx * 188 * u, py = oy + dy * 188 * u;
	if (bx != null && age >= 2.28) {
		if (layer !== 'front') return;
		const prior = prev?.[1] === start && prev.length === 9;
		const fromX = prior ? prev[7] : px, fromY = prior ? prev[8] : py;
		paint(ctx, plate, fromX + (bx - fromX) * t, fromY + (by - fromY) * t, (age - 2.28) * 17, .54, alpha);
		return;
	}
	if (u < 1) {
		if (layer !== 'front') return;
		// Expanding shoulders ride the front of the push.
		for (const side of [-1, 1]) {
			const d = side * (19 + u * 35);
			paint(ctx, plate, px - dy * d, py + dx * d, a + Math.PI / 2, .45, alpha * .76);
		}
		paint(ctx, plate, px, py, a + Math.PI / 2, .69, alpha);
	} else if (span && layer === 'ground') {
		const fade = Math.max(0, Math.min(1, (2.31 - age) / .2));
		for (let i = -2; i <= 2; i++) {
			const d = i * span / 2;
			paint(ctx, plate, px - dy * d, py + dx * d, a + Math.PI / 2,
				i ? span / 146 : .74, alpha * (i ? fade * .88 : returns ? 1 : fade));
		}
		if (returns && age > 1.95) {
			paint(ctx, renderer.sprites.get('evo_knight_spark'), px, py, age * 8, .65 * (1 - fade), alpha);
		}
	}
}

export function draw(view) {
	const { ctx, renderer, layer, events, own, state } = view;
	const alpha = own ? 1 : .43;
	if (state) shield(view, alpha);
	if (layer !== 'front') return;
	for (const { data, age } of events ?? []) {
		if (data[0] === 1) cut(view, data, alpha);
		if (data[0] === 3) wave(view, data, alpha);
		if (data[0] === 2 && age < .17) {
			paint(ctx, renderer.sprites.get('evo_knight_spark'), data[1], data[2], age * 2, .35 + age, alpha * (1 - age / .17));
		}
	}
}
