// Painter's atlas frames in world coordinates. Canvas and alpha are restored
// for the next weapon and the enemy warning layer.
export function stamp(ctx, sheet, frame, x, y, w, h = w, opacity = 1, rot = 0) {
	if (!sheet || opacity <= 0 || !w || !h) return;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= Math.min(1, opacity);
	ctx.translate(x, y);
	if (rot) ctx.rotate(rot);
	const { img, cw, ch } = sheet;
	ctx.drawImage(img, frame * cw, 0, cw, ch, -w * .5, -h * .5, w, h);
	ctx.restore();
}

export function drawEvolutionLanding(ctx, sprites, flights, tm) {
	for (const [, , landed, x, y, radius] of flights ?? []) {
		if (landed === null) continue;
		const age = tm - landed;
		if (!(age >= 0 && age < .62)) continue;
		const art = sprites.get('evolution_earth') ?? sprites.get('evo_herald_dust');
		if (!art) continue;
		const size = radius * 2 * (1 + .075 * age / .62);
		const frame = Math.min(art.frames - 1, Math.floor(age * 5));
		stamp(ctx, art, frame, x, y, size, size, Math.min(1, (.62 - age) * 5));
	}
}
