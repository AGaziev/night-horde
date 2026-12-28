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

// Время того кадра, который видит игрок, включая кадры между двумя снимками.
export function flightAt(view, pid) {
	return view.b.flights?.find(([owner, start, end]) => owner === pid && view.tm >= start && (end === null || view.tm < end));
}

export function flightHeight(age) {
	const rise = Math.min(1, age / .38);
	return (1 - (1 - rise) ** 2) * (134 + 4 * Math.sin(age * 3));
}

export function drawFlightLight(ctx, sprites, x, y, lift, age, eyeX, eyeY, side) {
	const plume = sprites.get('evolution_lift') ?? sprites.get('evo_smith_flame');
	const pulse = Math.sin(age * 6);
	stamp(ctx, plume, 0, x, y + 12 - lift / 2, 76 + 4 * pulse, lift + 14);

	const beam = sprites.get('evolution_eyes') ?? sprites.get('evo_stormcaller_spark');
	// Источник на рисунке находится в десятой доле ширины. При пульсации он остаётся у глаза.
	for (let eye = 0; eye < 2; eye++) {
		const far = eye === 0;
		const length = (far ? 118 : 145) + 7 * Math.sin(age * 9 + eye);
		const angle = (side < 0 ? Math.PI : 0) + side * (far ? -.085 : .045);
		const reach = length * .4;
		stamp(ctx, beam, 0, eyeX - (far ? side * 4 : 0) + Math.cos(angle) * reach,
			eyeY - (far ? 1 : 0) + Math.sin(angle) * reach, length, (far ? 14 : 19) + 2 * pulse, 1, angle);
	}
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
