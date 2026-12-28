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

// Геометрия листа: три положения ткани на героя, лицо и ступня неподвижны внутри клетки.
const airPoses = {
	knight: [0, 68, 75, 37], witch: [3, 68, 76, 39], ranger: [6, 69, 76, 33], herald: [9, 68, 76, 26],
	smith: [12, 67, 76, 27], stormcaller: [15, 67, 76, 31], alchemist: [18, 65, 79, 32], spearmaiden: [21, 68, 77, 32],
};
const breeze = [0, 1, 0, 2];

export function flightMotion(view, flight) {
	const [, start, end] = flight, age = view.tm - start;
	// Снимок с выбором уже получен. Опускаемся за оставшуюся часть интервала до серверного толчка.
	const descent = end === null ? 1 : (end - view.tm) / Math.max(.001, Math.min(.25, end - view.a.tm));
	const t = Math.max(0, Math.min(1, age / .38, descent));
	const amount = t * t * (3 - 2 * t);
	return { age, amount, lift: amount * (134 + 4 * Math.sin(age * 3)) };
}

export function drawFlightPlume(ctx, sprites, x, y, { age, lift }) {
	const plume = sprites.get('evolution_lift') ?? sprites.get('evo_smith_flame');
	// Верх света остаётся под носком ботинка, низ стоит на земле.
	stamp(ctx, plume, 0, x, y + 18 - lift / 2, 76 + 4 * Math.sin(age * 6), lift + 4);
}

export function airPose(hero, age) {
	const [base, left, right, eyeY] = airPoses[hero];
	return { frame: base + breeze[Math.floor(age * 5) % 4], left, right, eyeY };
}

export function drawEyeFlares(ctx, sprites, left, right, y, { age, amount }) {
	const art = sprites.get('evolution_eyes');
	const sheet = art ?? sprites.get('evo_stormcaller_spark');
	if (!sheet) return;
	for (const side of [-1, 1]) {
		const phase = age * 8 + (side < 0 ? 0 : 1.2);
		const flash = (.5 + .5 * Math.sin(phase)) ** 2;
		const length = art ? (15 + 32 * flash) * (.7 + .3 * amount) : 113 + 9 * flash;
		const width = art ? 4 + 8 * flash : 13 + 4 * flash;
		const angle = .53 + .16 * Math.sin(phase * .75);
		const frame = art ? Math.floor(phase / Math.PI) % 2 : 0;
		ctx.save();
		ctx.translate(side < 0 ? left : right, y);
		ctx.scale(side, 1);
		ctx.rotate(angle);
		ctx.imageSmoothingEnabled = false;
		// В обеих вспышках остриё в (2, 24), у запасной искры начало чуть глубже.
		ctx.drawImage(sheet.img, frame * sheet.cw, 0, sheet.cw, sheet.ch,
			-(art ? 2 / 144 : .1) * length, -width / 2, length, width);
		ctx.restore();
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
