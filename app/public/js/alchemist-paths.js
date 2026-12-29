import { stamp } from './evo-sprites.js';

function liquid(ctx, art, frame, x, y, w, h, opacity) {
	const sheet = art.get('path_alchemist');
	if (sheet) stamp(ctx, sheet, frame, x, y, w, h, opacity);
	else stamp(ctx, art.get('evo_tide'), 3, x, y, w, h, opacity);
}

export function brewGround(ctx, art, snap, time) {
	// Несколько бросков в одну точку оставляют один берег той же яркости.
	for (const site of snap.brewSites ?? []) {
		let active, warm = 0, end = 0;
		for (const row of site) {
			if (time < row[4] || time >= row[5]) continue;
			active = row;
			end = Math.max(end, row[5]);
			if (row[6]) warm = Math.max(warm, 1 - (row[5] - time) / .40);
		}
		if (!active) continue;
		const [, x, y, r] = active;
		const rise = warm * (.85 + .15 * Math.sin(time * 29));
		const drying = !warm && end - time < .15;
		const frame = warm ? 1 : drying ? 5 : 0;
		const opacity = warm ? .76 : drying ? .32 + .46 * (end-time)/.15 : .48;
		liquid(ctx, art, frame, x, y - r * .16 * rise, 2*r, 2*r + r*.32*rise, opacity);
	}
	for (const [, x, y, r, , , , born] of snap.brewBursts ?? []) {
		const age = time - born;
		if (age < 0 || age >= .32) continue;
		const u = age/.32;
		liquid(ctx, art, u < .6 ? 2 : 4, x, y-r*.12*u, 2*r, 2*r*(1+.12*u), u < .6 ? .94 : (1-u)*2.5);
	}
}

export function brewTouches(ctx, art, snap, time) {
	for (const [, , , ms, , points] of snap.brewTouches ?? []) {
		const age = time - ms/1000;
		if (age < 0 || age >= .14) continue;
		for (let i=0; i<points.length; i+=2) {
			liquid(ctx, art, 4, points[i], points[i+1] - age*38, 22, 21, 1-age/.14);
		}
	}
}
