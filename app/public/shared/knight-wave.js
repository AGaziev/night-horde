// Передняя кромка листа path_knight_crest, в пикселях относительно якоря (35, 64).
// Более частые точки у концов сохраняют остриё при увеличении рисунка.
export const crest = [
	[10,0],[20,8],[24,16],[28,24],[30,32],[32,40],[34,48],[34,56],[35,64],
	[34,72],[33,80],[31,88],[30,96],[27,104],[23,112],[18,120],[10,127],
];

export const cutDuration = .42;
export const openPhase = .25;

// Первый гребень лежит вдоль стали, от гарды до острия. Все три крыла
// начинаются на одной кромке и расходятся от кончика по собственным осям.
export function wavePose(data, phase) {
	const [, , x, y, axis, reach, , travel, bladeAxis, sign] = data;
	const blade = bladeAxis / 100, a = axis / 100;
	const dx = Math.cos(blade), dy = Math.sin(blade);
	const nx = Math.cos(a), ny = Math.sin(a);
	const half = (reach - 8) / 2;
	const open = Math.min(1, phase / openPhase);
	// Пока сталь отпускает гребень, все три рисунка и зоны совпадают.
	// Затем крылья расходятся от общей кромки, сохраняя стык с серединой.
	const fan = Math.max(0, (phase - openPhase) / (1 - openPhase));
	const middle = (open - fan) * 56 / 64;
	const end = fan * 80 / 64;
	const along = reach - half * (1 - phase) + travel * (phase - fan);
	return {
		x: x + dx * along + nx * travel * fan,
		y: y + dy * along + ny * travel * fan,
		// Векторы одного пикселя по ширине и глубине нарисованной складки.
		tx: sign * dx * half/64 * (1-open) - dy * middle - ny * end,
		ty: sign * dy * half/64 * (1-open) + dx * middle + nx * end,
		c: sign * dy * .22 * (1-open) + dx * middle + nx * end,
		s: -sign * dx * .22 * (1-open) + dy * middle + ny * end,
	};
}

export function crestPoints(pose) {
	return crest.map(([x, y]) => ({
		x: pose.x + (x-35)*pose.c + (y-64)*pose.tx,
		y: pose.y + (x-35)*pose.s + (y-64)*pose.ty,
	}));
}
