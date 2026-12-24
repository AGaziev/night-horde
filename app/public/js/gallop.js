// #730. «Шпора»: the hero leans into the run, dust follows his feet and the crowd he throws aside lies there for a moment.
// p[16][10][4] marks the gallop of any hero, forgefx 60 is its start, 61 the bodies that have just been shoved.
import { stamp } from './evo-sprites.js';

const STEP = 26, PUFF = .5, CLOD = .42, HOP = .26, LIE = .72, UP = .95; // the last three as on the server
const clamp = v => Math.max(0, Math.min(1, v));

export function gallopSkins({ game, row, events, tm }, now, skins, heroSkins) {
	const pid = row[0], ride = row[16]?.[10];
	if (ride?.[4] && tm < ride[1] / 100 && !heroSkins.has(pid)) {
		const own = pid === game.me, side = (own ? game.local.fx : row[10]) < 0 ? -1 : 1;
		// A canter: up and down with every beat, always leaning where he runs.
		const beat = Math.abs(Math.sin(now * 13));
		heroSkins.set(pid, { rot: side * (.17 + .07 * Math.sin(now * 13)), lift: 7 * beat, sy: 1 + .05 * beat, sx: 1 - .03 * beat });
	}
	for (const { data, age } of events) {
		if (data[0] !== 61 || age >= UP) continue;
		// Thrown over the shoulder, lies on the side, gets up.
		const air = clamp(age / HOP), up = clamp((age - LIE) / (UP - LIE)), lift = 30 * Math.sin(Math.PI * air);
		for (let i = 1; i < data.length; i += 4) {
			const id = data[i], turn = data[i + 3];
			if (!skins.has(id)) skins.set(id, { lift, calm: true, rot: turn * (air < 1 ? 1.5 * air : 1.5 * (1 - up)), sy: air < 1 ? 1.08 : 1 });
		}
	}
}

export function drawGallop({ ctx, renderer, game, row, events, tm, x, y }) {
	const pid = row[0], ride = row[16]?.[10], own = pid === game.me, trails = renderer.gallops ??= new Map();
	let trail = trails.get(pid);
	if (trail && !(tm >= trail.tm)) { // a new run starts its own clock
		trails.delete(pid);
		trail = null;
	}
	if (ride?.[4] && tm < ride[1] / 100) {
		if (!trail) trails.set(pid, trail = { puffs: [], x, y, n: 0 });
		const d = Math.hypot(x - trail.x, y - trail.y), step = game.visual?.effects === 'lite' ? STEP * 2 : STEP;
		if (d > step) {
			// Hooves fall to the left and to the right of the way.
			const side = trail.n++ % 2 ? 7 : -7, ux = (x - trail.x) / d, uy = (y - trail.y) / d;
			if (d < 90) trail.puffs.push({ x: x - ux * 10 - uy * side, y: y + 13 - uy * 6 + ux * side * .5, at: tm, big: .85 + .3 * ((trail.n * .618) % 1) });
			trail.x = x;
			trail.y = y;
		}
	}
	if (trail) {
		trail.tm = tm;
		trail.puffs = trail.puffs.filter(p => tm - p.at < PUFF);
		const sheet = renderer.sprites.get('evo_ranger_dust');
		for (const p of trail.puffs) {
			const k = (tm - p.at) / PUFF, size = p.big * (.8 + .35 * k);
			stamp(ctx, sheet, Math.min(2, Math.floor(k * 3)), p.x, p.y - 12 * k, 72 * size, 49 * size, (own ? .85 : .5) * (1 - k * k));
		}
		if (!trail.puffs.length && !ride?.[4]) trails.delete(pid);
	}
	const sod = renderer.sprites.get('evo_knight_sod');
	for (const { data, age } of events) {
		if (data[0] !== 61 || age >= CLOD) continue;
		const k = age / CLOD;
		for (let i = 1; i < data.length; i += 4)
			stamp(ctx, sod, Math.min(2, Math.floor(k * 3)), data[i + 1] - data[i + 3] * 30, data[i + 2] - 4 - 14 * clamp(k * 2), 62, 46, (own ? .95 : .5) * (1 - k * k));
	}
}
