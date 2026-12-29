import { stamp } from './evo-sprites.js';

export function drawRicochet(ctx, sprites, rows, time) {
	const sheet = sprites.get('path_ranger'),
		knife = sheet ?? sprites.get('knife');
	const spark = sheet ?? sprites.get('evo_ranger_pop');
	const spinFrame = sheet && (sheet.img.width ?? sheet.frames * sheet.cw) >= 4 * sheet.cw ? 3 : 0;
	const knives = new Set(),
		contacts = new Map();
	// В точный момент стыка двух отрезков у ножа одно положение.
	// После ловли этот же нож уже нарисован в руке перед плащом.
	for (let j = rows.length - 1; j >= 0; j--) {
		const e = rows[j];
		if (e[0] === 'knifeRest') {
			const age = time - e[2] / 1000;
			if (age < 0 || age >= 0.17) continue;
			knives.add(e[6]);
			if (e[5]) continue;
			const size = 36 * Math.sqrt(1 - age / 0.17);
			stamp(ctx, knife, 0, e[3], e[4] + age * 55, size, size, 1, 0.8 + age * 7);
		} else if (e[0] === 'knifeTravel') {
			const start = e[1] / 1000,
				end = e[2] / 1000;
			if (time < start || time > end) continue;
			const u = (time - start) / (end - start);
			for (let i = 3; i < e.length; i += 6) {
				const id = e[i],
					stage = e[i + 1];
				if (knives.has(id)) continue;
				knives.add(id);
				const x = e[i + 2],
					y = e[i + 3],
					dx = e[i + 4] - x,
					dy = e[i + 5] - y;
				// На обратном пути остриё смотрит к руке, после рикошета клинок кувыркается.
				const heading = Math.atan2(dy, dx);
				const spin = stage === 5 ? 0.13 * Math.sin(time * 21) : stage ? time * 24 + id * 1.7 : 0;
				const angle = heading + spin;
				const size = stage === 0 ? 44 : stage === 5 ? 56 : 62 - 2 * Math.min(stage, 3);
				stamp(ctx, knife, stage ? spinFrame : 0, x + dx * u, y + dy * u, size, size, 1, angle);
			}
		} else {
			const age = time - e[3] / 1000;
			if (age < 0 || age >= 0.14) continue;
			const full = e[6] === 0 ? 72 : e[6] === 5 ? 54 : 67 - e[6] * 4;
			const size = full * Math.sqrt(1 - age / 0.14);
			const id = e[4][0], previous = contacts.get(id);
			if (!previous || e[3] > previous.at || (e[3] === previous.at && size > previous.size)) {
				contacts.set(id, { at: e[3], size, point: e[5], angle: Math.sin(e[7] + e[6]) * 0.8 });
			}
		}
	}
	for (const { size, point, angle } of contacts.values()) {
		stamp(ctx, spark, sheet ? 1 : 0, point[0], point[1], size, size, 1, angle);
	}
}

export function drawCatch(ctx, sprites, rows, time, game) {
	const seen = new Set(),
		pos = {};
	for (let i = rows.length - 1; i >= 0; i--) {
		const e = rows[i];
		if (e[0] !== 'knifeRest' || !e[5] || seen.has(e[1])) continue;
		const age = time - e[2] / 1000;
		if (age < 0 || age >= 0.17) continue;
		seen.add(e[1]);
		const owner = game.playerPos(e[1], pos);
		const x = owner ? owner.x + e[7] : e[3],
			y = owner ? owner.y + e[8] : e[4];
		const sheet = sprites.get('path_ranger'),
			size = 43 * (1 - (0.18 * age) / 0.17);
		stamp(ctx, sheet ?? sprites.get('knife'), sheet ? 2 : 0, x, y, size, size);
	}
}
