import { P } from './game.js';

// #751. The cloud that hunts, the lightning that does not go out and the thunder stone of the storm caller.
// Everything lasting is read from the row, events only add flashes.
const FULL = 12, FAT = 8, PLUMP = 4, MODE = { home: 0, hunt: 1, back: 2 };
const THUNDER = [105, 125, 150], FUSE = .9;
const clamp = v => Math.min(1, Math.max(0, v));
const mix = (a, b, t) => a + (b - a) * t;
const wave = (t, hz, seed = 0) => Math.sin((t * hz + seed) * Math.PI * 2);

// A cell in world pixels. (x, y) is the middle of its bottom edge, or its centre.
function art(view, name, frame, x, y, k = 1, o = {}) {
	const s = view.renderer.sprites.get('evo_stormcaller_' + name), { ctx } = view;
	const alpha = (o.alpha ?? 1) * (view.own ? 1 : .5);
	if (!s || alpha <= 0 || k <= 0) return;
	const w = s.cw * k * (o.sx ?? 1), h = s.ch * k * (o.sy ?? 1);
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= Math.min(1, alpha);
	ctx.translate(x, y);
	if (o.rot) ctx.rotate(o.rot);
	if (o.flip) ctx.scale(-1, 1);
	ctx.drawImage(s.img, (frame % s.frames) * s.cw, 0, s.cw, s.ch, -w / 2, o.mid ? -h / 2 : -h, w, h);
	ctx.restore();
}

export function draw(view) {
	const { extra, prevExtra, t, layer } = view, [cloud] = extra || [];
	// До границы снимка на экране ещё действует прежняя цепь.
	const [, hold, arrows, paths] = (t < 1 ? prevExtra : extra) || [];
	view.stormPaths = paths;
	if (arrows) stones(view, arrows);
	view.cloud = cloud && moving(cloud, prevExtra?.[0], t);
	if (cloud) weather(view, cloud, view.cloud);
	if (hold && layer === 'ground') recoil(view, hold);
	if (hold) burning(view, hold);
	// В кадре остаётся только последний обрыв этой героини.
	const snap = view.events.findLast(fx => fx.data[0] === 74 && (fx.start ?? view.tm) <= view.tm);
	for (const fx of view.events) {
		if (fx.data[0] !== 74 || fx === snap) flash(view, fx.data, fx.age, layer, fx.fixed);
	}
}

// A thing that moves on the server is drawn between two snapshots, like the enemies.
function moving(now, before, t, far = 160) {
	if (!before || Math.hypot(now[0] - before[0], now[1] - before[1]) > far) return { x: now[0], y: now[1] };
	return { x: mix(before[0], now[0], t), y: mix(before[1], now[1], t) };
}

// Первые 60 мс держим жар. Затем выбираем экспозицию того же рисунка
// и сужаем его. В толпе пересечения рисуются обычным наложением спрайтов.
const cooling = (age, life) => clamp((age - .06) / (life - .06));
const filament = cool => .06 + .94 * (1 - cool) ** 2;
function exposure(view, cool) {
	if (cool >= .70) return 3; // тёмно-синее послесвечение
	if (cool >= .38) return 2; // синий
	if (cool > 0 || !view.own) return 1; // голубой
	return 0; // раскалённый белый
}

// Одна нарисованная жила на всю связь. Оба конца спрайта лежат на средней строке.
function streak(view, x1, y1, x2, y2, n, { wide = 1, seed = 0, stage = 0, first = false, cool = 0 } = {}) {
	const dx = x2 - x1, dy = y2 - y1, length = Math.hypot(dx, dy);
	if (!length) return;
	const height = stage
		? CHARGE_HEIGHT[stage] * wide * Math.min(1, Math.max(first ? .76 : 0, length / 96))
		: Math.min(6 + length * .8, (32 + n * 9) * wide);
	const rot = Math.atan2(dy, dx) + (seed & 2 ? Math.PI : 0);
	const shade = exposure(view, cool);
	let frame = shade;
	if (stage) {
		// В атласе сначала три ступени и белая вспышка, затем три холодных кадра и пик союзника.
		frame = shade ? 3 + shade : stage - 1;
		if (stage === 4 && !view.own && cool === 0) frame = 7;
	}
	art(view, stage ? 'charge' : 'vein', frame, (x1 + x2) / 2, (y1 + y2) / 2, 1, {
		mid: true, rot, flip: !!(seed & 1), sx: length / 384, sy: height * filament(cool) / (stage ? 128 : 64),
	});
}

// ---- the cloud

// Low at her shoulder, high over the crowd. A big one keeps clear of her head.
const height = (view, p, n) => Math.max(60 + 3.2 * n, 104 * clamp(Math.hypot(p.x - view.x, p.y - view.y) / 190));

function weather(view, q, p) {
	const { layer, tm, x, y } = view, [, , tenths, mode] = q, n = tenths / 10;
	if (layer === 'ground') return art(view, 'shade', 1, p.x, p.y + 8, .16 + .014 * n, { mid: true, sy: .45, alpha: .6 });
	const shot = view.events.findLast(fx => fx.data[0] === 26 || fx.data[0] === 71), spit = clamp(1 - (shot?.age ?? 1) / .2);
	const frame = n >= FAT ? 3 : n >= PLUMP ? 2 : n >= 1 ? 1 : 0, size = .5 + .052 * n;
	// Full, it cannot sit still: that is the moment for a dash.
	const ripe = mode === MODE.home && n >= FULL - .5, shake = ripe ? wave(tm, 9) * 1.8 : 0;
	const cy = p.y - height(view, p, n) + wave(tm, .6) * 4 - 8 * spit, near = Math.hypot(x - p.x, y - 24 - cy) < 44;
	art(view, spit ? 'spit' : 'cloud', frame, p.x + shake, cy, size * (ripe ? 1 + .05 * wave(tm, 1.6) : 1), { mid: true, alpha: near ? .7 : mode === MODE.back ? .75 : .95,
		sx: mode === MODE.back ? 1.2 : 1 + .12 * spit, sy: (mode === MODE.back ? .82 : 1) - .16 * spit + .03 * wave(tm, 1.4), flip: x < p.x - 6 });
	// Little discharges run over a strong one.
	if (n >= PLUMP && mode !== MODE.back) for (let i = 0; i < (n >= FAT ? 2 : 1); i++) {
		const beat = Math.floor(tm * 5 + i * .5), a = beat * 2.4 + i * 3;
		if ((beat + i) % 3) art(view, 'spark', beat % 2, p.x + Math.cos(a) * 44 * size, cy + Math.sin(a) * 24 * size, .55 + .02 * n, { mid: true, rot: a });
	}
}

// #699. The main lightning comes out of the cloud while it is at home: more legs and thicker when it is strong.
function legs(view, [, x, y, n, ...feet], age) {
	const { tm } = view, left = 1 - age / .3;
	if (left <= 0) return;
	// Her staff gives the order: a flash there and a comet up into the cloud, never a line of its own.
	const sx = view.x, sy = view.y - 46, top = y - height(view, { x, y }, n === 3 ? 10 : n * 3), up = clamp(age / .16);
	art(view, 'star', exposure(view, cooling(age, .3)), sx, sy, .34 * left + .16, { mid: true, rot: tm * 3 });
	if (up < 1) art(view, 'spark', Math.floor(tm * 16) % 2, mix(sx, x, up), mix(sy, top, up), .6, { mid: true, rot: Math.atan2(top - sy, x - sx) });
	bolts(view, x, top, n, feet, age);
}

function bolts(view, x, top, n, feet, age) {
	const cool = cooling(age, .3), shade = exposure(view, cool);
	const same = feet[0] === feet[2] && feet[1] === feet[3];
	for (let i = 0; i * 2 < feet.length; i++) {
		const hip = (i - (feet.length / 2 - 1) / 2) * 22, x2 = feet[i * 2] + (same ? hip * .7 : 0), y2 = feet[i * 2 + 1];
		streak(view, x + hip, top + 4 + 4 * n, x2, y2, n, { cool, seed: i });
		art(view, 'foot', shade, x2, y2 + 14, (.5 + .16 * n) * (1 - .65 * cool));
	}
}

// ---- the lightning that burns on

const MAX_HELD = 12, CHARGE_HEIGHT = [0, 54, 92, 138, 138];
const secondsHeld = (tm, since) => since ? Math.max(0, Math.min(3, tm - since / 100)) : 0;

// Короткий толчок на том же плече, через которое сейчас проходит свет.
function recoil({ renderer, tm, own }, hold) {
	if (renderer.lite || !hold[0]) return;
	const seconds = secondsHeld(tm, hold[0]), count = Math.min(MAX_HELD, hold.length - 1);
	const beat = tm * 7, index = Math.floor(beat) % (count + 2);
	if (seconds < 1 || index >= count) return;
	const lift = (own ? 1 : .5) * seconds * (1 - (beat % 1));
	const lifts = renderer.lightningLift ??= new Map();
	const id = hold[index + 1];
	lifts.set(id, Math.max(lifts.get(id) ?? 0, lift));
}

// Рука с искрой в клетке героини. При развороте она зеркалится вместе с телом.
function handX({ own, game, row, t }) {
	const current = row?.[P.fx] ?? 1;
	const before = game.view?.a?.pMap.get(row[P.pid]);
	const fx = own ? game.local?.fx ?? current : mix(before?.[P.fx] ?? current, current, t);
	return fx < -.2 ? -16 : 16;
}
const shoulderX = (from, x) => x + (from > x ? 4 : -4);

function contact(view, x, y, size, alpha, reverse, frame = 0) {
	art(view, 'contact', frame, x, y, size, { mid: true, alpha, flip: reverse });
}

function burning(view, hold) {
	const { game, tm, renderer } = view, since = hold[0];
	const count = Math.min(hold.length - 1, MAX_HELD);
	const seconds = secondsHeld(tm, since), stage = Math.floor(seconds);
	const front = view.layer === 'front';
	if (!front && !stage) return;
	const pulse = Math.floor(tm * 7) % (count + 2);
	const hand = view.x + handX(view), top = view.y - 8;
	let x = hand, y = top, visible = false;
	const pos = {};
	for (let i = 0; i < count; i++) {
		const branches = Math.min(count, [1, 2, 2, 3][view.stormPaths?.[0] ?? 0]);
		if ((branches >= 2 && i === Math.floor(count / branches)) || (branches === 3 && i === Math.floor(2 * count / 3))) {
			x = hand; y = top;
		}
		const id = hold[i + 1];
		let e = game.enemyPos(id, pos);
		// Следующий снимок уже без цели, но до его показа действует прежнее удержание.
		if (!e && view.t < 1) {
			const before = game.view?.a, offset = before?.eIdx.get(id);
			if (offset !== undefined) {
				pos.x = before.e[offset + 2];
				pos.y = before.e[offset + 3];
				e = pos;
			}
		}
		if (!e) {
			x = null;
			continue;
		}
		const ex = x === null ? e.x : shoulderX(x, e.x), ey = e.y - 8 - (renderer.lightningLift?.get(id) ?? 0);
		const lit = i === pulse;
		// Толстый ствол лежит за телами и предупреждениями. На плече виден только контакт.
		if (x !== null && (!front || stage === 0)) {
			const live = renderer.lite ? 1 : 1 + .065 * wave(tm, 3, i * .37) + (lit ? .035 : 0);
			const wide = i > 0 ? live * (stage ? .50 : .72) : live;
			streak(view, x, y, ex, ey, 1, { wide, seed: i, stage, first: i === 0 });
		}
		if (front) contact(view, ex, ey, (lit ? .62 : .44) + .025 * seconds, lit ? 1 : .76, x !== null && x > ex);
		x = ex;
		y = ey;
		visible = true;
	}
	if (front && visible && seconds > 0) {
		art(view, 'star', 0, hand, top, .14 + .20 * seconds, { mid: true, rot: renderer.lite ? 0 : tm * 3, alpha: clamp(seconds * 2) });
	}
}

// Первый отблеск проходит по всей цепи сразу. Искры на дальних плечах остывают последними.
function breaking(view, data, age) {
	if (age < 0 || age >= .29) return;
	let x = data[1] + handX(view), y = data[2] - 8;
	const strength = clamp(data[3] / 165), cool = cooling(age, .18);
	for (let i = 4; i + 1 < data.length && i < 4 + 2 * MAX_HELD; i += 2) {
		const j = (i - 4) / 2;
		const ex = shoulderX(x, data[i]), ey = data[i + 1] - 8;
		if (view.layer === 'ground') {
			if (age < .18) {
				const wide = (j ? .50 : 1) * (1.24 + .08 * strength);
				streak(view, x, y, ex, ey, 2, { seed: j, stage: 4, first: j === 0, wide, cool });
			}
		} else {
			const life = .20 + j * .012;
			if (age < life) {
				const tail = cooling(Math.max(0, age - j * .012), .20);
				contact(view, ex, ey, (.87 + .18 * strength) * (1 - .78 * tail), 1, x > ex, exposure(view, tail));
			}
		}
		x = ex;
		y = ey;
	}
}

// ---- the thunder stone

function stones(view, q) {
	const { layer, tm } = view;
	for (let i = 0; i < q.length; i += 6) {
		const [x, y, born, until, lit, step] = q.slice(i, i + 6), age = tm - born / 100, left = until / 100 - tm, k = .82 + .16 * step;
		if (lit) {
			const u = clamp(1 - (lit / 100 - tm) / FUSE), r = THUNDER[step - 1] * (view.stormPaths?.[1] ? 1.4 : 1);
			// The place of the blow draws together round the stone.
			if (layer === 'ground' && view.stormPaths?.[1] && view.renderer.sprites.get('path_thunder')) {
				const sheet = view.renderer.sprites.get('path_thunder');
				view.ctx.drawImage(sheet.img, 2 * sheet.cw, 0, sheet.cw, sheet.ch, x - r, y - r, 2 * r, 2 * r);
			} else if (layer === 'ground') for (let j = 0; j < 14; j++) {
				const a = j / 14 * Math.PI * 2 + tm * .8, d = r * (1.25 - .25 * u);
				art(view, 'wire', 1 + (j + Math.floor(tm * 14)) % 2, x + Math.cos(a) * d, y + Math.sin(a) * d * .8, .55, { mid: true, rot: Math.atan2(Math.cos(a) * .8, -Math.sin(a)), alpha: .3 + .5 * u });
			} else {
				art(view, 'stone', 1, x + wave(tm, 15) * 2 * u, y + 12, k, {});
				art(view, 'star', 0, x, y - 26 * k, .4 + u * .9, { mid: true, rot: tm * 7, alpha: .95 });
			}
			continue;
		}
		if (layer === 'ground') continue;
		const pale = left < 1.2 ? .45 + .55 * (Math.floor(tm * 8) % 2) : 1;
		art(view, 'stone', Math.floor(tm * 5 + i) % 3 ? 0 : 1, x, y + 12, k * (age < .16 ? .6 + age * 2.5 : 1), { alpha: pale * clamp(left * 5) });
		const beat = Math.floor(tm * 6), a = beat * 2.4;
		if (beat % 3) art(view, 'spark', beat % 2, x + Math.cos(a) * 18 * k, y - 18 * k + Math.sin(a) * 14, .6, { mid: true, rot: a, alpha: pale });
	}
}

// ---- short contacts

function flash(view, d, age, layer, fixed) {
	const [kind, x, y, a, b] = d;
	const star = (px, py, k, life) => age < life && art(view, 'star', 0, px, py, k * (.7 + age / life * .6), { mid: true, alpha: clamp((life - age) * 7), rot: px + age * 3 });
	const strikeStar = (px, py, k, life) => {
		if (age >= life) return;
		const cool = cooling(age, life);
		art(view, 'star', exposure(view, cool), px, py, k * (.92 - .76 * cool), { mid: true, rot: px + age * 3 });
	};
	const puff = (px, py, k, life) => age < life && art(view, 'dust', 0, px, py, k * (.6 + age / life * .7), { mid: true, alpha: clamp((life - age) * 5), rot: px });
	if (kind === 74) return breaking(view, d, age);
	if (layer !== 'front') {
		if (kind === 75) puff(x, y + 8, .9, .4);
		if ((kind === 72 || kind === 77) && age < 1.2) art(view, 'scorch', 0, x, y + 6, a / 64, { mid: true, sy: .8, alpha: clamp((1.2 - age) * 1.6) });
		return;
	}
	if (kind === 26) return legs(view, d, age);
	// It flies on while it strikes, the bolts stay with it.
	if (kind === 71) return age < .3 && bolts(view, fixed ? x : view.cloud?.x ?? x, (fixed ? y : view.cloud?.y ?? y) - 100, a >= FAT ? 3 : a >= PLUMP ? 2 : 1, d.slice(4), age);
	if (kind === 70) star(x, y - 62, 1.5, .28);
	else if (kind === 72) {
		strikeStar(x, y - 96, 1.9, .26);
		if (age < .3) for (let i = 0; i < 6; i++) {
			const w = i / 6 * Math.PI * 2 + .3;
			bolts(view, x, y - 104, 3, [x + Math.cos(w) * a * .68, y + Math.sin(w) * a * .55], age);
		}
		ring(view, x, y, a, age);
	} else if (kind === 73) star(x, y - 62, .6, .2);
	else if (kind === 75) {
		if (age < .22) streak(view, x + 24, y - 330, x, y, 1 + (a > 1), { cool: cooling(age, .22) });
		strikeStar(x, y - 6, .9, .2);
	} else if (kind === 76) star(x, y - 22, 1.4, .24);
	else if (kind === 77) {
		if (age < .34) {
			const wide = 1.6 + .7 * b, cool = cooling(age, .34);
			streak(view, x + 30, y - 470, x - 14, y - 220, 3, { cool, wide, seed: 1 });
			streak(view, x - 14, y - 220, x, y + 4, 3, { cool, wide });
			strikeStar(x, y - 8, 1.6 + .4 * b, .3);
		}
		const sheet = fixed && view.renderer.sprites.get('path_thunder');
		if (sheet && age < .35) {
			view.ctx.drawImage(sheet.img, Math.min(2, Math.floor(age * 9)) * sheet.cw, 0, sheet.cw, sheet.ch, x - a, y - a, 2 * a, 2 * a);
		} else if (!sheet) ring(view, x, y, a, age);
	}
}

function ring(view, x, y, r, age) {
	if (age < .42) art(view, 'burst', age < .12 ? 0 : age < .26 ? 1 : 2, x, y, r / 60 * (.8 + age * .5), { mid: true, sy: .8 });
}

export function status(id, { extra }) {
	const [cloud, hold, arrows] = extra || [];
	if (id === 'stormcallerPet' && cloud) return cloud[3] === MODE.hunt ? 'на охоте' : cloud[2] >= (FULL - .5) * 10 ? 'полна' : '';
	if (id === 'stormcallerHold' && hold) return '×' + (hold.length - 1);
	if (id === 'stormcallerArrow' && arrows) return arrows[4] ? 'сейчас грянет' : 'искрит';
	if (id === 'stormcallerThird' && arrows && arrows.at(-1) > 1) return arrows.at(-1) === 2 ? 'вторая' : 'третья';
	return '';
}
