// #685. Artwork is sampled on the moving collision front. Stable angles
// prevent individual scales from jumping sideways as the wave expands.
const TAU = Math.PI * 2;
const HALF = Math.PI / 4;
const clamp = n => Math.max(0, Math.min(1, n));

function stamp(ctx, sheet, x, y, w, h, opacity, rotation = 0) {
	if (!sheet || opacity <= 0) return;
	ctx.save();
	ctx.translate(x, y);
	if (rotation) ctx.rotate(rotation);
	ctx.globalAlpha *= opacity;
	ctx.drawImage(sheet.img, -w / 2, -h / 2, w, h);
	ctx.restore();
}

function rim(ctx, sheet, r, limit, dir, span, alpha, heavy, inward = false) {
	if (!sheet || r < 5 || alpha <= 0) return;
	const n = Math.max(6, Math.ceil(limit * span / (heavy ? 39 : 33)));
	const length = r * span / n * 1.21;
	ctx.save();
	ctx.globalAlpha *= alpha * clamp(r / 18);
	ctx.rotate(dir - span / 2 + span / (2 * n));
	const width = heavy ? 16 : 9;
	for (let i = 0; i < n; i++) {
		ctx.save();
		ctx.translate(r, 0);
		ctx.rotate(inward ? -Math.PI / 2 : Math.PI / 2);
		ctx.drawImage(sheet.img, -length / 2, -width / 2, length, width);
		ctx.restore();
		ctx.rotate(span / n);
	}
	ctx.restore();
}

function wave(ctx, sprites, data, tm, own) {
	const [x, y, start, radius, kind, angle] = data;
	const elapsed = tm - start / 100;
	const arc = kind === 2 || kind === 3;
	const speed = kind === 4 ? 370 : arc ? 550 : 465;
	const limit = radius + (arc ? 165 : 0);
	const travel = limit / speed;
	const back = kind === 3 && elapsed > travel;
	if (elapsed < 0 || elapsed > (back ? 2 * travel + 0.09 : travel + 0.07)) return;
	const r = back ? Math.min(limit, (2 * travel + 0.09 - elapsed) * speed) : Math.min(limit, elapsed * speed);
	const crest = sprites.get('evo_herald_crest'), blue = sprites.get('evo_herald_back');
	const opacity = own ? 1 : 0.38;
	ctx.save();
	ctx.translate(x, y);
	if (!back) {
		const fade = clamp(1 - (elapsed - radius / speed) / 0.07);
		rim(ctx, kind === 4 ? blue : crest, Math.min(r, radius), radius, arc ? angle / 1000 + Math.PI : 0,
			arc ? TAU - 2 * HALF : TAU, opacity * fade * (kind === 0 ? 0.39 : 0.72), false);
	}
	if (arc) {
		const fade = kind === 2 ? clamp(1 - (elapsed - travel) / 0.07) : 1;
		rim(ctx, back ? blue : crest, r, limit, angle / 1000, 2 * HALF, opacity * fade, true, back);
		if (back) stamp(ctx, blue, 0, 0, 32, 8, opacity * clamp(r / 55));
	}
	ctx.restore();
}

function bell(ctx, sprites, data, tm, own, x, y, ground) {
	const [bx, by, born, beat, strike, radius, chime] = data;
	const age = tm - born / 100, since = tm - strike / 100;
	if (age < 0) return;
	const alpha = (own ? 1 : 0.55) * (beat === 3 ? clamp((0.65 - since) / 0.18) : 1);
	const d = Math.hypot(x - bx, y - by);
	if (ground) {
		if (!chime || !own || beat === 3 || d <= 24) return;
		ctx.save();
		ctx.translate(bx, by);
		const dir = Math.atan2(y - by, x - bx);
		rim(ctx, sprites.get('evo_herald_crest'), radius, radius, dir, 2 * HALF, beat === 2 ? 0.68 : 0.47, false);
		for (const a of [dir - HALF, dir, dir + HALF]) {
			stamp(ctx, sprites.get('evo_herald_spark'), radius * Math.cos(a), radius * Math.sin(a), 14, 14, 0.88);
		}
		ctx.restore();
		return;
	}
	const fall = 1 - clamp(age / 0.13);
	const lift = 42 + 38 * clamp((84 - d) / 50) + 32 * fall * fall;
	// The hero can pass directly in front of a planted bell. Dim the body
	// at the crossing without displacing its ground origin or the wave.
	const clearance = Math.hypot(x - bx, y - 18 - (by - lift));
	const visible = alpha * (0.25 + 0.75 * clamp((clearance - 16) / 32));
	const swing = (beat === 2 ? -1 : 1) * 0.39 * Math.sin(14 * since) * Math.exp(-5 * Math.abs(since));
	stamp(ctx, sprites.get('evo_herald_bell'), bx, by - lift, 48, 48, visible, swing);
	if (own) {
		for (let i = 0; i < 3; i++) {
			stamp(ctx, sprites.get('evo_herald_spark'), bx + (i - 1) * 11, by - lift - 28, 12, 12,
				alpha * (i < 3 - beat + (since < 0 ? 1 : 0) ? 1 : 0.23));
		}
	}
}

export function draw({ ctx, renderer, state, prev, tm, layer, own, x, y }) {
	if (!state) return;
	const sprites = renderer.sprites, ground = layer === 'ground';
	const current = state[0];
	// The next snapshot can already contain the strike while playback is
	// interpolating toward it. Keep the held pose until the actual beat.
	const held = current && prev?.[0] && current[2] === prev[0][2] && tm < current[4] / 100 ? prev[0] : current;
	if (held) bell(ctx, sprites, held, tm, own, x, y, ground);
	for (const q of state[1]) {
		if (ground) wave(ctx, sprites, q, tm, own);
		else if (q[6]) {
			for (const [hx, hy, hit] of q[6]) {
				const u = (tm - hit / 100) / 0.18;
				if (u >= 0 && u < 1) stamp(ctx, sprites.get('evo_herald_spark'), hx, hy - 10 - 8 * u,
					20, 20, (own ? 1 : 0.36) * (1 - u));
			}
		}
	}
}
