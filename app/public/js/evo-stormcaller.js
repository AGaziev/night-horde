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
	const { extra, prevExtra, t, layer } = view, [cloud, hold, arrows] = extra || [];
	if (arrows) stones(view, arrows);
	view.cloud = cloud && moving(cloud, prevExtra?.[0], t);
	if (cloud) weather(view, cloud, view.cloud);
	if (hold && layer === 'front') burning(view, hold);
	for (const fx of view.events) flash(view, fx.data, fx.age, layer);
}

// A thing that moves on the server is drawn between two snapshots, like the enemies.
function moving(now, before, t, far = 160) {
	if (!before || Math.hypot(now[0] - before[0], now[1] - before[1]) > far) return { x: now[0], y: now[1] };
	return { x: mix(before[0], now[0], t), y: mix(before[1], now[1], t) };
}

// Lightning from one point to another: short pieces end to end, a single one stretched over the way would turn to mush.
// n is the thickness, 1..3.
function streak(view, x1, y1, x2, y2, n, { alpha = 1, wide = 1, seed = 0 } = {}) {
	const { tm } = view, len = Math.hypot(x2 - x1, y2 - y1) || 1, parts = Math.max(1, Math.round(len / 80)), k = len / parts / 96;
	const rot = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;
	for (let j = 0; j < parts; j++) {
		const u = (j + .5) / parts;
		art(view, 'leg', n * 2 - 2 + (seed + j + Math.floor(tm * 14)) % 2, mix(x1, x2, u), mix(y1, y2, u), k, { mid: true, rot, sx: .9 * wide / k, alpha });
	}
}

// ---- the cloud

// Low over her name, high over the crowd. A big one keeps clear of her head.
const height = (view, p, n) => Math.max(76 + 2.2 * n, 104 * clamp(Math.hypot(p.x - view.x, p.y - view.y) / 190));

function weather(view, q, p) {
	const { layer, tm, x, y } = view, [, , tenths, mode] = q, n = tenths / 10;
	if (layer === 'ground') return art(view, 'shade', 1, p.x, p.y + 8, .16 + .014 * n, { mid: true, sy: .45, alpha: .6 });
	const shot = view.events.findLast(fx => fx.data[0] === 26 || fx.data[0] === 41), spit = clamp(1 - (shot?.age ?? 1) / .2);
	const frame = n >= FAT ? 3 : n >= PLUMP ? 2 : n >= 1 ? 1 : 0, size = .5 + .052 * n;
	// Full, it cannot sit still: that is the moment for a dash.
	const ripe = mode === MODE.home && n >= FULL - .5, shake = ripe ? wave(tm, 9) * 1.8 : 0;
	const back = mode === MODE.back, came = view.events.findLast(fx => fx.data[0] === 43), hop = clamp(1 - (came?.age ?? 1) / .35);
	const cy = p.y - height(view, p, n) + wave(tm, .6) * 4 - 8 * spit - 14 * hop * (1 - hop) * 4, near = Math.hypot(x - p.x, y - 24 - cy) < 44;
	// On the way home it leaves wisps behind, and she catches it with a hop: empty and small, it must not get lost in the crowd.
	if (back) {
		const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1;
		for (let i = 4; i > 0; i--) art(view, 'cloud', 0, p.x + dx / d * 24 * i, cy + dy / d * 20 * i + wave(tm, 3, i * .3) * 4, .62 - .09 * i, { mid: true, alpha: .8 - .15 * i });
	}
	art(view, spit ? 'spit' : 'cloud', frame, p.x + shake, cy, size * (ripe ? 1 + .05 * wave(tm, 1.6) : 1) * (back ? 1.45 : 1 + .45 * hop), { mid: true,
		alpha: back || hop ? 1 : near ? .7 : .95, sx: back ? 1.15 : 1 + .12 * spit + .25 * hop, sy: (back ? .9 : 1) - .16 * spit - .15 * hop + .03 * wave(tm, 1.4), flip: x < p.x - 6 });
	// Little discharges run over a strong one.
	if (n >= PLUMP && !back) for (let i = 0; i < (n >= FAT ? 2 : 1); i++) {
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
	art(view, 'star', 0, sx, sy, .34 * left + .16, { mid: true, alpha: Math.min(1, left * 1.3), rot: tm * 3 });
	if (up < 1) art(view, 'spark', Math.floor(tm * 16) % 2, mix(sx, x, up), mix(sy, top, up), .6, { mid: true, rot: Math.atan2(top - sy, x - sx) });
	bolts(view, x, top, n, feet, age, left);
}

function bolts(view, x, top, n, feet, age, left) {
	const same = feet[0] === feet[2] && feet[1] === feet[3];
	for (let i = 0; i * 2 < feet.length; i++) {
		const hip = (i - (feet.length / 2 - 1) / 2) * 22, x2 = feet[i * 2] + (same ? hip * .7 : 0), y2 = feet[i * 2 + 1];
		streak(view, x + hip, top + 4 + 4 * n, x2, y2, n, { alpha: Math.min(1, left * 2.2), wide: .6 + .4 * left, seed: i });
		art(view, 'foot', age < .12 ? 0 : 1, x2, y2 + 14, .5 + .16 * n, { alpha: Math.min(1, left * 1.8) });
	}
}

// ---- the lightning that burns on

function burning(view, [since, ...ids]) {
	const { game, tm } = view, age = tm - since / 100, n = ids.length > 5 ? 3 : ids.length > 2 ? 2 : 1;
	const top = { x: view.x, y: view.y - 46 };
	let from = top;
	ids.forEach((id, i) => {
		const e = game.enemyPos(id, {});
		if (!e) return;
		const to = { x: e.x, y: e.y - 12 };
		streak(view, from.x, from.y, to.x, to.y, n, { wide: .85 + .25 * wave(tm, 7, i * .3), seed: i });
		from = to;
	});
	// Knots go over the lines, so every body on it is marked.
	ids.forEach((id, i) => {
		const e = game.enemyPos(id, {});
		if (e) art(view, 'star', 0, e.x, e.y - 12, .3 + .07 * wave(tm, 6, i * .37), { mid: true, rot: tm * 4 + i });
	});
	art(view, 'star', 0, top.x, top.y, .5 + .16 * Math.min(3, age) + .08 * wave(tm, 8), { mid: true, rot: tm * 5 });
}

// ---- the thunder stone

function stones(view, q) {
	const { layer, tm } = view;
	for (let i = 0; i < q.length; i += 6) {
		const [x, y, born, until, lit, step] = q.slice(i, i + 6), age = tm - born / 100, left = until / 100 - tm, k = .82 + .16 * step;
		if (lit) {
			const u = clamp(1 - (lit / 100 - tm) / FUSE), r = THUNDER[step - 1];
			// The place of the blow draws together round the stone.
			if (layer === 'ground') for (let j = 0; j < 14; j++) {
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

function flash(view, d, age, layer) {
	const [kind, x, y, a, b] = d;
	const star = (px, py, k, life) => age < life && art(view, 'star', 0, px, py, k * (.7 + age / life * .6), { mid: true, alpha: clamp((life - age) * 7), rot: px + age * 3 });
	const puff = (px, py, k, life) => age < life && art(view, 'dust', 0, px, py, k * (.6 + age / life * .7), { mid: true, alpha: clamp((life - age) * 5), rot: px });
	if (layer !== 'front') {
		if (kind === 45) puff(x, y + 8, .9, .4);
		if ((kind === 42 || kind === 47) && age < 1.2) art(view, 'scorch', 0, x, y + 6, a / 64, { mid: true, sy: .8, alpha: clamp((1.2 - age) * 1.6) });
		return;
	}
	if (kind === 26) return legs(view, d, age);
	// It flies on while it strikes, the bolts stay with it.
	if (kind === 41) return age < .3 && bolts(view, view.cloud?.x ?? x, (view.cloud?.y ?? y) - 100, a >= FAT ? 3 : a >= PLUMP ? 2 : 1, d.slice(4), age, 1 - age / .3);
	if (kind === 40) star(x, y - 62, 1.5, .28);
	else if (kind === 42) {
		star(x, y - 96, 1.9, .26);
		if (age < .3) for (let i = 0; i < 6; i++) {
			const w = i / 6 * Math.PI * 2 + .3;
			bolts(view, x, y - 104, 3, [x + Math.cos(w) * a * .68, y + Math.sin(w) * a * .55], age, 1 - age / .3);
		}
		ring(view, x, y, a, age);
	} else if (kind === 43) for (const side of [-1, 1]) puff((view.cloud?.x ?? x) + side * (14 + age * 90), (view.cloud?.y ?? y) - 70, .5, .3);
	else if (kind === 44) {
		// The thread bursts from her outwards, a moment later at every next body.
		let px = view.x, py = view.y - 46;
		for (let i = 4, j = 0; i < d.length; i += 2, j++) {
			const t = age - j * .03, ex = d[i], ey = d[i + 1] - 12;
			if (t >= 0 && t < .3) {
				streak(view, px, py, ex, ey, 3, { alpha: clamp((.3 - t) * 6), wide: 1.5 - 3 * t, seed: j });
				art(view, 'foot', t < .1 ? 0 : 1, ex, ey + 26, .5 + a / 420, { alpha: clamp((.3 - t) * 6) });
				art(view, 'star', 0, ex, ey, (.42 + a / 420) * (.8 + t * 2), { mid: true, alpha: clamp((.3 - t) * 6), rot: ex });
			}
			px = ex;
			py = ey;
		}
	} else if (kind === 45) {
		if (age < .22) streak(view, x + 24, y - 330, x, y, 1 + (a > 1), { alpha: clamp((.22 - age) * 9) });
		star(x, y - 6, .9, .2);
	} else if (kind === 46) star(x, y - 22, 1.4, .24);
	else if (kind === 47) {
		if (age < .34) {
			const wide = (1.6 + .7 * b) * (1 - age * 1.9);
			streak(view, x + 30, y - 470, x - 14, y - 220, 3, { alpha: clamp((.34 - age) * 7), wide, seed: 1 });
			streak(view, x - 14, y - 220, x, y + 4, 3, { alpha: clamp((.34 - age) * 7), wide });
			star(x, y - 8, 1.6 + .4 * b, .3);
		}
		ring(view, x, y, a, age);
	}
}

function ring(view, x, y, r, age) {
	if (age < .42) art(view, 'burst', age < .12 ? 0 : age < .26 ? 1 : 2, x, y, r / 60 * (.8 + age * .5), { mid: true, sy: .8, alpha: clamp((.42 - age) * 6) });
}

export function status(id, { extra }) {
	const [cloud, hold, arrows] = extra || [];
	if (id === 'stormcallerPet' && cloud) return cloud[3] === MODE.hunt ? 'на охоте' : cloud[2] >= (FULL - .5) * 10 ? 'полна' : '';
	if (id === 'stormcallerHold' && hold) return '×' + (hold.length - 1);
	if (id === 'stormcallerArrow' && arrows) return arrows[4] ? 'сейчас грянет' : 'искрит';
	if (id === 'stormcallerThird' && arrows && arrows.at(-1) > 1) return arrows.at(-1) === 2 ? 'вторая' : 'третья';
	return '';
}
