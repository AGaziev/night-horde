import { stamp as frame } from './evo-sprites.js';
import { P } from './game.js';
import { ENEMIES, ENEMY_TYPES, ST } from '/shared/content.js';

// #685. Artwork is sampled on the moving collision front. Stable angles
// prevent individual scales from jumping sideways as the wave expands.
// #759. The arc of sound between the two bells, the heavy stroke of the hand bell and the street cut by a dash.
const BIG = new Set(ENEMY_TYPES.flatMap((type, i) => ENEMIES[type].boss ? [i] : []));
const TAU = Math.PI * 2, RIGHT = Math.PI / 2;
const TOLL = 5, TOLL_SPEED = 640, NEAR = 110, PAST = 70, BEHIND = 26;
const clamp = n => Math.max(0, Math.min(1, n));
const mix = (a, b, t) => a + (b - a) * t;

function stamp(ctx, sheet, x, y, w, h, opacity, rotation = 0) {
	if (!sheet || opacity <= 0) return;
	ctx.save();
	ctx.translate(x, y);
	if (rotation) ctx.rotate(rotation);
	ctx.globalAlpha *= opacity;
	ctx.drawImage(sheet.img, -w / 2, -h / 2, w, h);
	ctx.restore();
}

function rim(ctx, sheet, r, alpha) {
	if (!sheet || r < 5 || alpha <= 0) return;
	const n = Math.max(6, Math.ceil(r * TAU / 33)), length = r * TAU / n * 1.21, width = 11;
	ctx.save();
	ctx.globalAlpha *= alpha * clamp(r / 18);
	ctx.rotate(-Math.PI + Math.PI / n);
	for (let i = 0; i < n; i++) {
		ctx.save();
		ctx.translate(r, 0);
		ctx.rotate(RIGHT);
		ctx.drawImage(sheet.img, -length / 2, -width / 2, length, width);
		ctx.restore();
		ctx.rotate(TAU / n);
	}
	ctx.restore();
}

// Диаметр рисунка в пикселях, лист, колонка и верхний диаметр волны в мире.
// На дальних размерах используем четверти. Дополнительные размеры удерживают
// ширину световой полосы при росте радиуса.
const pealSizes = [
	[96, 'path_peal', 0], [144, 'path_peal', 2], [192, 'path_peal', 4], [384, 'path_peal', 6],
	[640, 'path_peal_large', 0],
	[800, 'path_peal_far', 0, 890], [1100, 'path_peal_far', 1, 1230], [1500, 'path_peal_far', 2, 1700],
	[2080, 'path_peal_outer', 0, 2360], [3000, 'path_peal_outer', 1, 3400],
];

function crest(ctx, sprites, x, y, radius, echo, elapsed, travel, alpha, zoom) {
	const d = 2 * radius, pixels = d * zoom;
	// Первый доступный близкий размер. Пока большой лист в пути,
	// соседний меньший подходит только в пределах четверти родного размера.
	let choice, sheet;
	for (const tier of pealSizes) {
		const [size, id, , limit = size] = tier;
		if (echo && id !== 'path_peal') break;
		if (pixels > size * 1.25) continue;
		const candidate = sprites.get(id);
		if (candidate) {
			choice = tier;
			sheet = candidate;
		}
		if (d <= limit && choice) break;
	}
	if (!choice) {
		ctx.save();
		ctx.translate(x, y);
		rim(ctx, sprites.get(echo ? 'evo_herald_back' : 'evo_herald_crest'), radius, alpha);
		ctx.restore();
		return;
	}
	const [size, id, base] = choice;
	// С последней четверти гаснет сначала трава, затем серпы и последними огоньки.
	const dissolve = clamp(4 * elapsed / travel - 3);
	const phase = dissolve < .45 ? 0 : dissolve < .86 ? 1 : 2;
	const glow = phase === 0 ? 1 - .32 * dissolve / .45
		: phase === 1 ? 1 - .6 * (dissolve - .45) / .41 : 1;
	const sx = (base + Number(echo)) * sheet.cw, sy = phase * sheet.cw;
	ctx.save();
	ctx.translate(x, y);
	const heading = .62 * Math.sin(.033 * x + .077 * y);
	ctx.rotate(heading + .065 * Math.sin(2.8 * elapsed) + .028 * elapsed);
	ctx.imageSmoothingEnabled = false;
	ctx.globalCompositeOperation = 'lighter';
	ctx.globalAlpha *= alpha * glow * (.92 + .08 * Math.cos(7 * elapsed));
	if (id === 'path_peal_far' || id === 'path_peal_outer') {
		const side = size / 2;
		for (let quarter = 0; quarter < 4; quarter++) {
			ctx.drawImage(sheet.img, sx, sy, side, side, 0, 0, radius, radius);
			if (quarter !== 3) ctx.scale(quarter % 2 ? 1 : -1, quarter % 2 ? -1 : 1);
		}
	} else {
		ctx.drawImage(sheet.img, sx, sy, size, size, -radius, -radius, d, d);
	}
	ctx.restore();
}

function pealStrike(ctx, sprites, x, y, elapsed, echo, light) {
	const sheet = sprites.get('path_peal_strike');
	const w = (echo ? 40 : 62) + 22 * clamp(elapsed / .09);
	const alpha = light * clamp((.15 - elapsed) / .065);
	if (sheet) frame(ctx, sheet, Number(echo), x, y - 5, w, w * 48 / 88, alpha);
	else frame(ctx, sprites.get('evo_alchemist_strike'), 0, x, y, w, w, alpha);
}

function pealFront([x, y, start, radius, kind], tm) {
	const elapsed = tm - start / 100, speed = kind === 4 ? 370 : 465;
	const travel = radius / speed;
	if (elapsed < 0 || elapsed >= travel + .07) return null;
	return { x, y, r: Math.min(radius, elapsed * speed), elapsed, travel, fade: clamp((elapsed - travel) / .07) };
}

function wave(view, data) {
	const { ctx, renderer, tm, own } = view, sprites = renderer.sprites;
	const [x, y, , radius, kind] = data;
	const echo = kind === 4;
	const light = (own ? 1 : .52) * (kind === 0 ? .68 : 1), zoom = renderer.zoom ?? 1;
	if (data[7]) {
		const age = tm - data[7] / 100;
		if (age >= 0 && age < .08) pealStrike(ctx, sprites, x, y, age, true, light);
		if (age * 465 > 14 && age < .36) {
			crest(ctx, sprites, x, y, Math.min(radius, age * 465), true, age, .36, light * clamp((.36 - age) / .06), zoom);
		}
	}
	const front = pealFront(data, tm);
	if (!front) return;
	const { r, elapsed, travel } = front;
	if (elapsed < .15) pealStrike(ctx, sprites, x, y, elapsed, echo, light);
	if (r > 14) {
		crest(ctx, sprites, x, y, r, echo, elapsed, travel, light * clamp((travel + .07 - elapsed) / .05), zoom);
	}
}

// Колокола второй ступени начинают по очереди, третьей — одновременно.
// Находим пересечения текущих гребней на земле, в том числе у волн разных радиусов.
function belfryCrossings({ ctx, tm, renderer, state, own }) {
	const waves = state[1], spark = renderer.sprites.get('evo_herald_spark');
	const front = q => {
		const r = (tm - q[2] / 100) * 465;
		return q[4] === 1 && q[6] && r >= 14 && r <= q[3] ? r - 1 - .36 * Math.min(.46 * r, 14 + .038 * r, 44) : 0;
	};
	for (let i = 0; i < waves.length; i++) {
		const a = waves[i], ra = front(a);
		if (!ra) continue;
		for (let j = i + 1; j < waves.length; j++) {
			const b = waves[j], rb = front(b);
			if (!rb || Math.abs(a[2] - b[2]) > 36) continue;
			const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
			if (!d || d > ra + rb || d < Math.abs(ra - rb)) continue;
			const along = (d*d + ra*ra - rb*rb) / (2*d);
			const across = Math.sqrt(Math.max(0, ra*ra - along*along));
			const x = a[0] + dx * along / d, y = a[1] + dy * along / d;
			frame(ctx, spark, 0, x - dy * across / d, y + dx * across / d, 26, 22, own ? 1 : .52);
			if (across > 6) frame(ctx, spark, 0, x + dy * across / d, y - dx * across / d, 26, 22, own ? 1 : .52);
		}
	}
}

function bell(ctx, sprites, data, tm, own, x, y, ground) {
	const [bx, by, born, beat, strike, , plain] = data;
	const age = tm - born / 100, since = tm - strike / 100;
	if (age < 0) return;
	const alpha = (own ? 1 : .47) * (beat === 3 ? clamp((.65 - since) / .18) : 1);
	const d = Math.hypot(x - bx, y - by);
	if (ground) {
		if (!plain) frame(ctx, sprites.get('evo_herald_palm'), 0, bx, by, 40, 16, alpha);
		if (age >= .13 && age < .48) {
			const u = (age - .13) / .35;
			frame(ctx, sprites.get('evo_herald_dust'), Math.floor(5 * u), bx, by, 68, 28, alpha * (1 - u));
		}
		return;
	}
	const fall = 1 - clamp(age / .13);
	if (plain) {
		// The big one stands on the grass for as long as he walks around with the small one. Two frames of its swing show the ring.
		const swing = since > 0 && since < 1.1 ? Math.sin(12 * since) * Math.exp(-2.2 * since) : 0;
		frame(ctx, sprites.get('evo_herald_tower'), swing > .12 ? 2 : swing < -.12 ? 1 : 0, bx, by - 42 - 60 * fall * fall, 104, 104, alpha * (d < 40 ? .5 : 1));
		return;
	}
	const lift = 50 + 34 * clamp((90 - d) / 55) + 32 * fall * fall;
	const clearance = Math.hypot(x - bx, y - 18 - (by - lift));
	const visible = alpha * (.31 + .69 * clamp((clearance - 16) / 32));
	const swing = (beat === 2 ? -1 : 1) * .28 * Math.sin(13 * since) * Math.exp(-5 * Math.abs(since));
	stamp(ctx, sprites.get('evo_herald_bell'), bx, by - lift, 60, 60, visible, swing);
	if (own && beat < 3 && !plain) {
		for (let i = 0; i < 3; i++) {
			stamp(ctx, sprites.get('evo_herald_spark'), bx + (i - 1) * 14, by - lift - 33, 15, 15,
				alpha * (i < 3 - beat + (since < 0 ? 1 : 0) ? 1 : .2));
		}
	}
}

// --- between the two bells ---

// Верёвка провисает у ног и выпрямляется, когда герой отходит на дальность первого звона.
function bellRope({ ctx, renderer, x, y, row, tm, own, extra }, bell) {
	const [bx, by, born] = bell, d = Math.hypot(x - bx, y - by), call = extra?.[0];
	const release = call ? (call[0] === 0 ? clamp(1 - (tm - call[1] / 100) / .18) : 0) : 1;
	const alpha = release * clamp((tm - born / 100 - .13) / .2) * clamp((d - 24) / 25)
		* clamp((180 - d) / 35) * (own ? .85 : .4);
	if (!alpha) return;
	const sheet = renderer.sprites.get('thread');
	const dx = x + (row[10] < 0 ? -20 : 20) - bx, dy = y - 4 - (by - 27);
	const slack = 20 * clamp((NEAR - d) / (NEAR - 40));
	let px = bx, py = by - 27;
	for (let i = 1; i <= 4; i++) {
		const u = i / 4, tx = bx + dx * u, ty = by - 27 + dy * u + 4 * slack * u * (1 - u);
		frame(ctx, sheet, 0, (tx + px) / 2, (ty + py) / 2, Math.hypot(tx - px, ty - py) + .5, 8,
			alpha, Math.atan2(ty - py, tx - px));
		px = tx;
		py = ty;
	}
}

// The front of the present arc, the same way the server counts it.
function front({ extra, state, tm, x, y }) {
	const q = extra?.[0], big = state?.[0];
	if (!q || !big) return null;
	const [leg, start, time, half] = q, u = (tm - start / 100) / (time / 100), back = leg % 2;
	if (u < 0 || u > 1.12) return null;
	const startAt = back ? { x, y } : { x: big[0], y: big[1] }, endAt = back ? { x: big[0], y: big[1] } : { x, y };
	const bend = q.length > 4 ? { x: q[4], y: q[5] } : null;
	const a = bend && q[6] ? bend : startAt, b = bend && !q[6] ? bend : endAt;
	const d = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), nx = (b.x - a.x) / d, ny = (b.y - a.y) / d;
	const from = back ? -PAST : -BEHIND, s = from + (d + PAST + BEHIND) * Math.min(1, u);
	return { x: a.x + nx * s, y: a.y + ny * s, a: Math.atan2(ny, nx), u, gone: s - Math.max(from, 0), half, trip: leg >> 1, back, fade: clamp((1.12 - u) / .12) };
}

function arc({ ctx, own, renderer }, f) {
	const alpha = (own ? 1 : .55) * f.fade, h = f.half * 2.2 * (1 + .1 * f.trip), sheet = renderer.sprites.get('evo_herald_arc');
	ctx.save();
	ctx.translate(f.x, f.y - 8);
	ctx.rotate(f.a);
	// Its echoes stretch back to the bell it has left: that is how one sees who rang.
	for (let k = 3; k >= 0; k--) if (!k || f.gone > 40 * k) {
		const size = h * (1 - .12 * k);
		frame(ctx, sheet, +!!f.back, -8 - 40 * k, 0, size * .44, size, alpha * [1, .42, .24, .12][k]);
	}
	ctx.restore();
}

// --- the heavy stroke ---

function tollFront([x, y, start, radius, kind], tm) {
	const age = tm - start / 100, travel = radius / TOLL_SPEED;
	if (kind < TOLL || age < 0 || age >= travel + .16) return null;
	return { x, y, r: Math.min(radius, age * TOLL_SPEED), beat: kind - TOLL, fade: clamp((age - travel) / .16) };
}

function swell(view, q) {
	const f = tollFront(q, view.tm);
	if (!f) return;
	const { ctx, own, renderer } = view, d = 2 * f.r, sheet = renderer.sprites.get('evo_herald_swell');
	const light = (own ? 1 : .55), hot = (1 - f.fade) ** 2;
	if (!sheet) {
		// Полноразмерный гребень лежит слева в каждой клетке базового кольца Кузнеца.
		const ring = renderer.sprites.get('evo_smith_ring');
		if (ring && d > 0) {
			ctx.save();
			ctx.globalAlpha *= light * (1 - f.fade);
			ctx.drawImage(ring.img, (f.fade ? 2 : 0) * ring.cw, 0, ring.ch, ring.ch, f.x - f.r, f.y - f.r, d, d);
			ctx.restore();
		}
		return;
	}
	frame(ctx, sheet, f.beat, f.x, f.y, d, d, light * hot);
	// Гребень сжимается к той же внешней кромке, пока золото сменяется медью.
	frame(ctx, sheet, 3, f.x, f.y, d, d, light * (1 - hot) * Math.max(1 / 48, 1 - f.fade));
}

// --- the street ---

const wallAt = ([, , , , , , was, target, beat], tm) => Math.min(target, was + 260 * Math.max(0, tm - beat / 100));

function currentStreet(lane, before, tm) {
	return lane && before && before[3] === lane[3] && tm < lane[8] / 100 ? before : lane;
}

function streetFront(q, tm) {
	const [x, y, angle, start, until, long, , , beat, rung] = q;
	const age = tm - start / 100, left = until / 100 - tm;
	if (age < 0 || left <= 0) return null;
	const far = Math.min(long, 46 + age * 1500), since = tm - beat / 100;
	// Рывок открывает улицу. Каждый новый звон посылает по бокам следующий гребень.
	const opened = (long - 46) / 1500;
	const drift = rung ? since * 860 : long + (age - opened) * 640;
	const head = far < long ? far : drift % (long + 200);
	return { x, y, a: angle / 1000, age, left, wide: wallAt(q, tm), far, long, head };
}

function walls(ctx, sheet, f, alpha) {
	if (!sheet) return;
	const { cw, ch, img } = sheet, { far, long, wide, head, left } = f, cap = 36, turn = 32;
	const width = cw * far / long, join = turn * long / cw;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= alpha;
	// Удлиняется только середина ближней дуги. Толщина гребня на обоих стыках сохраняется.
	ctx.drawImage(img, 0, 0, width, cap, 0, -wide, far, cap);
	ctx.drawImage(img, 0, cap, turn, ch - 2 * cap, 0, cap - wide, join, 2 * (wide - cap));
	ctx.drawImage(img, 0, ch - cap, width, cap, 0, wide - cap, far, cap);
	const from = Math.max(join, head - 200), length = Math.min(head, far) - from;
	if (length > 0) {
		ctx.globalAlpha *= clamp(left / .5) ** 2 * clamp(length / 64);
		ctx.drawImage(img, cw, 0, cw, cap, from, -wide, length, cap);
		ctx.drawImage(img, cw, ch - cap, cw, cap, from, wide - cap, length, cap);
	}
	ctx.restore();
}

// Та же трава, чуть сдвинутая от колокола наружу. Следующий кадр восстанавливает
// поляну позади фронта. Этот слой идёт до декора, фигур и предупреждений.
const grassPatterns = new WeakMap();
function shiftedGrass(ctx, grass, scale, dx, dy, alpha) {
	let pattern = grassPatterns.get(grass);
	if (!pattern) {
		pattern = ctx.createPattern(grass, 'repeat');
		if (!pattern) return;
		grassPatterns.set(grass, pattern);
	}
	ctx.save();
	ctx.translate(dx, dy);
	ctx.scale(scale, scale);
	ctx.fillStyle = pattern;
	ctx.globalAlpha *= alpha;
	ctx.fill('evenodd');
	ctx.restore();
}

export function bendBellGrass(ctx, game, grass, scale) {
	const { b, tm } = game.view;
	for (const row of b.p) {
		const gear = row[P.arsenal];
		if ((!gear?.[8] && !gear?.[9]) || row[P.st] || game.meta(row[P.pid]).hero !== 'herald') continue;
		for (const q of gear[8]?.[1] ?? []) {
			const toll = q[4] >= TOLL;
			const f = toll ? tollFront(q, tm) : pealFront(q, tm);
			if (!f || f.r < 8) continue;
			const width = toll ? f.r * (.12 + .025 * f.beat) : Math.min(.46 * f.r, 20 + .038 * f.r, 50);
			const shift = toll ? 2 + f.beat : q[4] === 4 ? 2 : 4;
			const stretch = 1 + shift * (1 - f.fade) / f.r;
			ctx.beginPath();
			ctx.arc(f.x, f.y, f.r, 0, TAU);
			ctx.moveTo(f.x + f.r - width, f.y);
			ctx.arc(f.x, f.y, f.r - width, 0, TAU, true);
			shiftedGrass(ctx, grass, scale * stretch, f.x * (1 - stretch), f.y * (1 - stretch), 1 - f.fade);
		}
		const lane = gear[9]?.[2];
		if (!lane) continue;
		const before = game.view.a?.pMap?.get(row[P.pid])?.[P.arsenal]?.[9]?.[2];
		const f = streetFront(currentStreet(lane, before, tm), tm);
		if (!f) continue;
		const from = Math.max(32, f.head - 200), length = Math.min(f.head, f.far) - from;
		if (length <= 0) continue;
		for (const side of [-1, 1]) {
			ctx.save();
			ctx.translate(f.x, f.y);
			ctx.rotate(f.a);
			ctx.beginPath();
			ctx.rect(from, side * f.wide - (side > 0 ? 14 : 0), length, 14);
			ctx.restore();
			const bend = side * 3 * clamp(length / 64) * clamp(f.left / .5);
			shiftedGrass(ctx, grass, scale, -bend * Math.sin(f.a), bend * Math.cos(f.a), .8);
		}
	}
}

function street(view, q) {
	const f = streetFront(q, view.tm);
	if (!f) return;
	const { ctx, renderer, own } = view, { x, y, a, age, left, wide, far } = f;
	const alpha = (own ? 1 : .7) * Math.max(1 / 32, clamp(left / .5));
	const lane = renderer.sprites.get('evo_herald_lane'), sheet = renderer.sprites.get('evo_herald_walls');
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(a);
	for (let i = 0; i < (renderer.lite ? 8 : 16); i++) {
		const u = 24 + (i * 157 + i * i * 31) % 380, w = (i * 83 + i * i * 17) % 331 - 165;
		if (u < far && Math.abs(w) < wide - 14) frame(ctx, lane, i % 3, u, w, 58, 26, .46 * alpha, -a);
	}
	walls(ctx, sheet, f, alpha);
	if (age < .3) {
		const light = alpha * clamp((.3 - age) / .12);
		frame(ctx, renderer.sprites.get('evo_herald_arc'), 1, -age * 230, 0, 44, 96, light, Math.PI);
	}
	ctx.restore();
}

// --- the bell in his hand ---

// Удар руки и гребень идут по времени одной серверной волны. Координаты
// события 52 отличают ручной колокол от запоздалого ответа большого.
function handStrikeStart({ game, row, tm }) {
	for (let i = game.snaps.length - 1; i >= 0; i--) {
		const snap = game.snaps[i];
		if (tm - snap.tm >= .42) break;
		if (snap.tm > game.view.b.tm) continue;
		const waves = snap.pMap.get(row[P.pid])?.[P.arsenal]?.[8]?.[1];
		if (!waves?.length) continue;
		for (const ev of snap.fx) {
			if (ev?.[0] !== 'forgefx' || ev[1] !== row[P.pid] || ev[2] !== 52) continue;
			const hit = waves.find(q => q[4] === TOLL + ev[5] && q[0] === ev[3] && q[1] === ev[4]);
			if (hit && tm - hit[2] / 100 < .42) return hit[2] / 100;
		}
	}
	return null;
}

function handBell(view, hero, start) {
	const { renderer, extra, events, tm, now, own, row } = view, q = extra?.[2];
	const pending = start !== null && tm < start;
	const swing = (pending ? view.prevExtra?.[1] : extra?.[1]) ?? 0;
	const stroke = start !== null && !pending;
	const answer = events.find(e => e.data[0] === 51 && e.age < .3);
	const raised = q && tm >= q[3] / 100 && tm - q[3] / 100 < .45;
	const wide = [.1, .45, .85, 1.35][swing], beat = [2, 6, 7.5, 9][swing], size = stroke ? 92 : raised ? 64 : answer ? 58 : [30, 38, 48, 60][swing];
	hero(row[0], { over(ctx, x, y, dir) {
		const side = (dir?.fx ?? 1) < 0 ? -1 : 1, sheet = renderer.sprites.get('evo_herald_hand');
		let rot = wide * Math.sin(now * beat), dx = 20 * side, dy = -4;
		if (stroke) { rot = -side * 1.5 * (1 - (tm - start) / .42); dx = 18 * side; dy = -4; }
		else if (raised) { rot = .7 * Math.sin(now * 30); dx = 9 * side; dy = -48; }
		else if (answer) rot = 1.1 * Math.sin(answer.age * 34) * (1 - answer.age / .3);
		ctx.save();
		ctx.translate(x + dx, y + dy);
		ctx.rotate(rot);
		frame(ctx, sheet, stroke || answer ? 1 : 0, 0, size * .4, size, size, own ? 1 : .7);
		ctx.restore();
	} });
}

export function skins(view, enemy, hero) {
	const { game, extra, state } = view;
	const start = state?.[1]?.some(q => q[4] >= TOLL) || view.events.some(e => e.data[0] === 52)
		? handStrikeStart(view) : null;
	if (extra || state?.[0]?.[6] || start !== null) handBell(view, hero, start);
	if (!extra) return;
	// Everybody the arc has just passed flinches: that is how one sees whom it struck.
	const f = front(view);
	if (f) {
		const nx = Math.cos(f.a), ny = Math.sin(f.a), b = game.view.b, step = b.e.length / (b.eIdx?.size || 1);
		for (let i = 0; i < b.e.length; i += step) {
			// Whoever is about to strike keeps his own look and his warning, and the big ones do not flinch at all.
			if (b.e[i + 5] & (ST.elite | ST.guard | ST.windup) || BIG.has(b.e[i + 1])) continue;
			const p = game.enemyPos(b.e[i], {});
			if (!p) continue;
			const dx = p.x - f.x, dy = p.y - f.y, along = dx * nx + dy * ny, side = Math.abs(dy * nx - dx * ny);
			if (along > 6 || along < -80 || side > f.half + 10) continue;
			const k = Math.sin(Math.PI * clamp(-along / 80));
			enemy(b.e[i], { sx: 1 + .22 * k, sy: 1 - .22 * k, lift: 5 * k });
		}
	}
}

// The two bells are told apart by ear as well: the big one is low, the one in his hand is high.
const VOICE = { 50: ['down', 41, 1.4, .34], 51: ['snap', 65, .5, .2], 52: ['boom', 53, 1.2, .3], 53: ['blink', 60, .5, .16], 54: ['down', 48, .9, .3], 55: ['snap', 55, .6, .22] };
function sound({ game, own }, e) {
	e.heard = true;
	const s = game.sound, [kind, x, y, n = 0] = e.data, tune = VOICE[kind];
	if (!tune || !s?.ready?.()) return;
	try {
		const [key, midi, dur, vol] = tune, v = s.at(key, game, x, y, vol * (own ? 1 : .45), 0, dur);
		if (!v) return;
		// The heavier the stroke, the lower it goes; the arc and the street climb with every ring.
		s.bell(v.out, v.t, kind === 52 ? midi - 5 * n : kind === 54 ? midi : midi + 2 * n, dur, .8);
		if (kind === 52 || kind === 54) s.thump(v.out, v.t, 150, 45, .2, .9);
	} catch { /* a voice never breaks the frame */ }
}

export function draw(view) {
	const { ctx, renderer, state, prev, extra, tm, layer, own, x, y, events } = view;
	const sprites = renderer.sprites, ground = layer === 'ground';
	const part = fn => { ctx.save(); fn(); ctx.restore(); };
	if (state) {
		const current = state[0];
		const held = current && prev?.[0] && current[2] === prev[0][2] && tm < current[4] / 100 ? prev[0] : current;
		for (const other of (view.t < 1 ? prev : state)?.[2] ?? []) bell(ctx, sprites, other, tm, own, x, y, ground);
		if (ground && held?.[6]) bellRope(view, held);
		if (held) bell(ctx, sprites, held, tm, own, x, y, ground);
		for (const q of state[1]) {
			if (q[4] >= TOLL) { if (ground) swell(view, q); }
			else if (ground) wave(view, q);
			else if (q[5]) {
				for (const [hx, hy, hit, id] of q[5]) {
					if (id !== undefined && view.t < 1 && hit / 100 > (view.game.view.a?.tm ?? -Infinity)) continue;
					const u = (tm - hit / 100) / .18;
					if (u >= 0 && u < 1) stamp(ctx, sprites.get('evo_herald_spark'), hx, hy - 10 - 8 * u,
						20, 20, (own ? 1 : .36) * (1 - u));
				}
			}
		}
		if (ground && state[2]?.length) belfryCrossings(view);
	}
	if (ground && extra?.[2]) {
		street(view, currentStreet(extra?.[2], view.prevExtra?.[2], view.tm));
	}
	if (!ground) {
		const f = front(view);
		if (f) part(() => arc(view, f));
	}
	// A shot knocked down by the sound bursts into a spark where it was.
	if (!ground) for (const e of events ?? []) if (e.data[0] === 56 && e.age < .3) {
		const u = e.age / .3, size = 22 + 22 * u;
		stamp(ctx, sprites.get('evo_herald_spark'), e.data[1], e.data[2], size, size, (own ? 1 : .5) * (1 - u));
	}
	for (const e of events ?? []) if (!e.heard && VOICE[e.data[0]]) sound(view, e);
}

export function status(id, { extra, state }) {
	if (id === 'heraldCall' || id === 'heraldPeal') return extra?.[0] ? 'звенит' : '';
	if (!extra) return '';
	if (id === 'heraldAlarm') return extra[1] === 3 ? 'полный замах' : extra[1] ? 'встань' : '';
	if (id === 'heraldStreet') return extra[2] ? 'держит' : '';
	return '';
}
