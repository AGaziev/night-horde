// #685. The snapshot fixes the throw and (once locked) the pivot. Between
// snapshots the grip follows the rendered player, including local prediction.
function sprite(ctx, sheet, frame, x, y, angle, scale) {
	if (!sheet) return;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(angle);
	const { img, cw, ch, ax, ay } = sheet;
	ctx.drawImage(img, frame * cw, 0, cw, ch, -ax * scale, -ay * scale, cw * scale, ch * scale);
	ctx.restore();
}

function chain(ctx, sheet, x, y, dx, dy, taut) {
	const len = Math.hypot(dx, dy);
	if (!sheet || len < 23) return;
	const n = Math.ceil(len / 11);
	const sag = taut ? 0 : Math.min(15, len * .1);
	const angle = Math.atan2(dy, dx);
	for (let i = 1; i < n; i++) {
		const f = i / n;
		const bow = 4 * f * (1 - f) * sag;
		const a = angle + (i % 2 ? .2 : -.2);
		sprite(ctx, sheet, taut ? 1 : 0, x + dx * f, y + dy * f + bow, a, .5);
	}
}

function hammer({ ctx, renderer, x, y, own, tm }, q, dense) {
	const [born, ox, oy, ex, ey, flags, size, spin, px, py] = q;
	const age = tm - born / 100;
	if (age < 0) return;
	const main = flags & 16, side = flags & 2;
	const sx = flags & 1 ? x : ox, sy = flags & 1 ? y : oy;
	const dx = ex - ox, dy = ey - oy;
	const length = Math.hypot(dx, dy);
	const out = Math.max(.22, length / 811);
	const past = age - out - .23;
	const duration = spin ? .54 : .34;
	if (past > duration) return;
	const dir = Math.atan2(dy, dx);
	const u = Math.min(1, age / out);
	const back = Math.max(0, past / duration);
	const k = back * (.58 + .42 * back);
	let hx = ox + dx * u + (sx - ex) * k;
	let hy = oy + dy * u + (sy - ey) * k;
	if (spin && past >= 0) {
		const a = Math.atan2(ey - py, ex - px) + spin * (2 * Math.PI / 3) * Math.min(1, past / .36);
		const r = Math.hypot(ex - px, ey - py) * Math.min(1, (.54 - past) / .18);
		hx = sx + Math.cos(a) * r;
		hy = sy + Math.sin(a) * r;
	}
	const lean = Math.atan2(hy - sy, hx - sx);
	const art = renderer.sprites;
	ctx.save();
	ctx.globalAlpha *= (main ? side ? .78 : 1 : dense ? .38 : .65) * (own ? 1 : .45);
	chain(ctx, art.get('evo_smith_link'), sx, sy, hx - sx, hy - sy, past >= 0);
	if (own && (flags & 4) && past < 0) {
		const cross = ((sy - oy) * dx - (sx - ox) * dy) / length;
		if (Math.abs(cross) > 5) {
			const a = dir + Math.sign(cross) * Math.PI / 2;
			ctx.save();
			if (Math.abs(cross) < 29) ctx.globalAlpha *= .4;
			sprite(ctx, art.get('evo_smith_turn'), 0, hx + 31 * Math.cos(a), hy + 31 * Math.sin(a), a, .5);
			ctx.restore();
		}
	}
	if (spin && past >= 0 && past <= .36) {
		const heading = lean + spin * Math.PI / 2;
		sprite(ctx, art.get('evo_smith_wake'), 0, hx - 29 * Math.cos(heading), hy - 29 * Math.sin(heading), heading - .35, .5);
	}
	// The anchor is the striking face, not the midpoint of the handle.
	const a = (past >= 0 ? lean : dir) + Math.PI / 2 + (u - 1) * Math.PI * 2;
	const hot = past >= 0 || (flags & 8);
	sprite(ctx, art.get('evo_smith_hammer'), hot ? 1 : 0, hx, hy, a, .5 * size / 100);
	ctx.restore();
}

export function draw(view) {
	const { ctx, renderer, layer, events, own, state, prev, t } = view;
	if (layer === 'front') {
		if (state) for (const q of state) hammer(view, q, state.length > 3);
		// Finish the final few frames of a catch between the last two samples.
		if (prev && t < 1) for (const q of prev) {
			if (!state?.some(o => o[0] === q[0] && o[3] === q[3] && o[4] === q[4])) hammer(view, q, false);
		}
	}
	for (const { data, age } of events ?? []) {
		const [kind, x, y, radius] = data;
		const spark = kind === 1;
		if (spark !== (layer === 'front') || age < 0) continue;
		const u = age / (spark ? .19 : kind === 2 ? .36 : .25);
		if (u >= 1) continue;
		ctx.save();
		ctx.globalAlpha *= (own ? 1 : .4) * Math.min(1, (1 - u) * 2);
		if (spark) sprite(ctx, renderer.sprites.get('evo_smith_hit'), 0, x, y, .5 * u, .5);
		else if (kind === 4) {
			ctx.globalAlpha *= .7;
			sprite(ctx, renderer.sprites.get('evo_smith_tremor'), 1, x, y, 0, radius / 92);
		} else if (kind === 3) sprite(ctx, renderer.sprites.get('evo_smith_hit'), 0, x, y, 0, radius / 31);
		else if (kind === 2) sprite(ctx, renderer.sprites.get('evo_smith_tremor'), u < .42 ? 0 : 1, x, y, 0, radius / 92);
		ctx.restore();
	}
}
