// #687. The rope with its hopping post, the cloud and the troika of the storm caller.
// Everything lasting is read from the row, events only add dust and sparks.
import { ENEMY_TYPES } from '/shared/content.js';

const POSE = { hop: 1, bird: 2, soot: 3, gulp: 4, belly: 5, fall: 6, seat: 7, toss: 8, queue: 9 };
const HOP = .42, XRAY = .55, LASH = .25, BACK = .2, SHADE = 125, CLOUD = 108;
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

// A thing that moves on the server is drawn between two snapshots, like the enemies.
function moving(now, before, t, far = 160) {
	if (!before || Math.hypot(now[0] - before[0], now[1] - before[1]) > far) return { x: now[0], y: now[1] };
	return { x: mix(before[0], now[0], t), y: mix(before[1], now[1], t) };
}

export function draw(view) {
	const { extra, prevExtra, t, layer } = view;
	const [rope, cloud, troika, led] = extra || [];
	if (cloud) weather(view, cloud, moving(cloud, prevExtra?.[1], t), led || []);
	if (troika) sledge(view, troika, prevExtra?.[2]);
	if (rope) tether(view, rope, moving(rope, prevExtra?.[0], t));
	for (const fx of view.events) if (fx.data[0] >= 10) spark(view, fx.data, fx.age, layer);
}

// ---- the rope

// Where the hero was during the last quarter of a second: the rope leaves its own afterimages.
const trails = new WeakMap();
function trail({ game, row, tm, x, y }, p) {
	if (!trails.has(game)) trails.set(game, new Map());
	const all = trails.get(game), list = all.get(row[0]) ?? [];
	if (list.at(-1)?.tm !== tm) list.push({ tm, x, y, px: p.x, py: p.y });
	while (list.length && (list[0].tm < tm - .26 || list[0].tm > tm)) list.shift();
	all.set(row[0], list);
	return list;
}

// How far the belly of the whip is thrown out. The same bow as in server/evo-stormcaller-rope.js on the way there,
// then it recoils to the other side and settles.
function whip(tm, from, belly) {
	const age = tm - from / 100;
	if (!from || age < 0 || age > LASH + BACK + .15) return 0;
	if (age < LASH) return belly * age / LASH;
	return belly * (age < LASH + BACK ? 1 - 1.8 * (age - LASH) / BACK : -.8 * (1 - (age - LASH - BACK) / .15));
}

function strand(view, a, b, hot, alpha, swing = 0, lash = 0) {
	const x1 = a.x, y1 = a.y - 30, x2 = b.x, y2 = b.y - 12;
	const len = Math.hypot(x2 - x1, y2 - y1);
	if (len < 14) return;
	const n = Math.max(3, Math.round(len / (lash ? 22 : 34))), nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
	const drop = 20 * (1 - Math.min(1, Math.abs(lash) / 40));
	const at = u => {
		const sag = 4 * u * (1 - u), shake = hot ? wave(view.tm, 9, u * 2.3) * 3 * sag : 0;
		const out = swing * sag + shake + lash * Math.sin(Math.PI * clamp(u)) ** .6;
		// The hand and the top of the post are above the ground, the thrown belly lies on it.
		return [mix(x1, x2, u) + nx * out, mix(y1, y2, u) + sag * drop + ny * out + Math.min(1, Math.abs(lash) / 40) * sag * 20];
	};
	let p = at(0);
	for (let i = 1; i <= n; i++) {
		const q = at(i / n), l = Math.hypot(q[0] - p[0], q[1] - p[1]);
		const frame = hot ? 1 + (i + Math.floor(view.tm * 16)) % 2 : 0;
		art(view, 'wire', frame, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, .5,
			{ mid: true, alpha, rot: Math.atan2(q[1] - p[1], q[0] - p[0]), sx: l * 1.12 / 32, sy: hot ? (lash ? 2.9 : 2.3) : 1.5 });
		p = q;
	}
	return at;
}

function tether(view, q, p) {
	const { layer, tm, x, y } = view, [, , struck, hop, birds, from, belly, turn] = q;
	const list = trail(view, p), hopping = hop && tm < hop / 100 + .27;
	const u = hopping ? clamp((tm - hop / 100) / .26) : 0;
	const base = { x: p.x, y: p.y - (hopping ? Math.sin(u * Math.PI) * 46 : 0) };
	const old = list.length > 2 ? list[Math.max(0, list.length - 6)] : null;
	const lash = whip(tm, from, belly), flying = from && tm >= from / 100 && tm < from / 100 + LASH + BACK;
	// White means that somebody is hit. A rope that is only dragged along stays blue.
	const hot = struck || flying ? 1 : 0;
	let swing = 0;
	if (old && !lash) {
		const dx = x - p.x, dy = y - p.y, l = Math.hypot(dx, dy) || 1;
		swing = -Math.max(-22, Math.min(22, ((x - old.x) * -dy + (y - old.y) * dx) / l * .55));
	}
	if (layer === 'ground') {
		if (flying) for (let i = 1; i < 5; i++) {
			const was = whip(tm - i * .035, from, belly);
			if (was) strand(view, base, { x, y }, 1, .42 - i * .08, 0, was);
		} else if (hot) for (let i = 0; i < list.length - 1; i += Math.max(1, Math.floor(list.length / 5))) {
			const o = list[i];
			strand(view, { x: o.px, y: o.py }, o, 1, .34 * clamp(1 - (tm - o.tm) / .26) + .05, swing);
		}
		return;
	}
	const at = strand(view, base, { x, y }, hot, hot ? 1 : .72, swing, lash);
	const land = clamp(1 - (tm - hop / 100 - .27) / .16), sitting = !hopping && hop && land > 0 && tm > hop / 100 + .27;
	const frame = hopping ? (u < .14 ? 1 : 2) : sitting ? 3 : 0;
	const lean = lash ? clamp(Math.abs(lash) / 60) * .45 * Math.sign(lash * (y - p.y) || 1) * -1 : wave(tm, .7) * .05;
	art(view, 'post', frame, base.x, base.y + 7, .62, { flip: x < p.x, rot: hopping ? wave(tm, 3) * .12 : lean });
	if (!at) return;
	for (let i = 0; i < birds; i++) {
		// Nobody to catch after a turn: they flutter up and sit down again.
		const [bx, by] = at((i + 1) / (birds + 1.4) + .05), stir = tm - turn / 100, up = stir > 0 && stir < .4 ? Math.sin(stir / .4 * Math.PI) * 14 : 0;
		const flap = hopping || hot || up, look = Math.floor(tm * 1.3 + i * .7) % 3 === 0;
		art(view, 'bird', flap ? 2 + Math.floor(tm * 12 + i) % 2 : look ? 1 : 0, bx, by + 3 - (flap ? 8 : 0) - up, .58, { flip: i % 2 ? look : !look });
	}
}

// ---- the cloud

function weather(view, q, p, led) {
	const { layer, tm, x, y } = view, [, , n, load, fed, boom, mood] = q;
	const since = tm - boom / 100, after = boom && since < .5;
	if (layer === 'ground') {
		if (!n && !load && !after) {
			// Hungry: only the hem of the shade, so the field stays clean.
			for (let i = 0; i < 12; i++) {
				const a = i * Math.PI / 6 + tm * .12;
				art(view, 'curl', 0, p.x + Math.cos(a) * (SHADE - 6), p.y + Math.sin(a) * (SHADE - 6), .62, { mid: true, rot: a + Math.PI / 2, alpha: .5 });
			}
			return;
		}
		const pulse = after ? .1 * (1 - since / .5) : 0;
		art(view, 'shade', n >= 8 || load ? 1 : 0, p.x, p.y, 1 + pulse, { mid: true, alpha: load || n >= 8 ? .64 : .24 + .045 * n + pulse * 2 });
		return;
	}
	const gulp = clamp(1 - (tm - fed / 100) / .2) * (n || load ? 1 : 0);
	const size = load ? 1.12 : .62 + .045 * n;
	const growl = n >= 8 ? wave(tm, 11) * 1.6 : 0;
	const frame = n >= 8 ? 3 : n >= 4 ? 2 : n ? 1 : 0;
	const cy = p.y - CLOUD + wave(tm, .6) * 4 - (mood === 2 ? 16 : 0);
	for (let i = 0; i < led.length; i += 4) {
		if (led[i + 1] !== POSE.soot) continue;
		const age = tm - led[i + 2] / 100, e = view.game.enemyPos(led[i], {});
		if (e && age >= 0 && age < .22) bolt(view, p.x + (e.x - p.x) * .25, cy + 16, e.x, e.y + 6, age, n);
	}
	const shut = after ? 1 - .22 * (1 - since / .5) : 1;
	if (load) {
		const late = mood === 1 ? wave(tm, 13) * 3.4 : 0, k = size * (1 + .1 * gulp) * (mood === 1 ? 1.06 + .04 * wave(tm, 6) : 1);
		// As many pairs of legs as there are bodies inside.
		for (let i = 0; i < load; i++) {
			const at = (i - (load - 1) / 2) * Math.min(32, 132 / load);
			art(view, 'legs', Math.floor(tm * (mood ? 12 : 8) + i * .7) % 2, p.x + late + at, cy + 66 + wave(tm, 2.3, i * .3) * 3, .74, { flip: i % 2 === 1, rot: wave(tm, 1.7, i * .4) * .16 });
		}
		art(view, 'full', mood === 1 ? 1 : 0, p.x + late, cy, k, { mid: true, alpha: Math.hypot(x - p.x, y - 20 - cy) < 60 ? .7 : .95,
			sy: (mood === 2 ? 1.12 : 1) + .03 * wave(tm, 1.4), sx: mood === 2 ? .92 : 1 });
		return;
	}
	art(view, 'cloud', frame, p.x + growl, cy, size * (1 + .14 * gulp) * shut, { mid: true,
		alpha: Math.hypot(x - p.x, y - 20 - cy) < 60 ? .62 : .9, sy: 1 - .1 * gulp + .03 * wave(tm, 1.4), flip: x < p.x - 6 });
}

function bolt(view, x, y, tx, ty, age, seed) {
	const s = view.renderer.sprites.get('evo_stormcaller_bolt');
	if (!s) return;
	const len = Math.hypot(tx - x, ty - y), k = len / s.ch;
	art(view, 'bolt', 0, (x + tx) / 2, (y + ty) / 2, k, { mid: true, rot: Math.atan2(ty - y, tx - x) - Math.PI / 2,
		sx: Math.min(1.3, .62 / k) * (1 - age * 2), flip: (seed + Math.floor(age * 20)) % 2 === 1, alpha: clamp((.24 - age) * 8) });
}

// ---- the gate, the sledge and the queue

function sledge(view, now, before) {
	const { layer, tm, t, game } = view, [, next, stop] = now, was = before?.[1];
	// The gate flashes and the sledge tips over when the clock reaches the snapshot. Until then all is as it was.
	const early = before && !(tm >= game.view.b.tm), ride = early ? was && (next || was) : next;
	const gate = early && next && !was ? before[0] : now[0];
	if (stop) {
		const [x, y, born, until, n] = stop, age = tm - born / 100, left = until / 100 - tm;
		if (layer === 'front') {
			const lit = left < 1.2 ? Math.floor(tm * 7) % 2 : 1;
			art(view, lit ? 'lamp' : 'unlit', 0, x, y + 8, .95, { sy: age < .2 ? .4 + age * 3 : 1, rot: wave(tm, .8) * (n ? .05 : .02), alpha: clamp(left * 4) });
		}
	}
	if (gate) {
		const [x, y, born, open, until] = gate, age = tm - born / 100, left = until / 100 - tm;
		if (layer === 'front') {
			const pop = age < .4 ? 1 + .22 * Math.sin(clamp(age / .4) * Math.PI) : 1;
			const frame = open ? 1 : age < .14 ? 2 : 0;
			art(view, 'gate', frame, x + (open ? wave(tm, 14) * 2 : 0), y + 26, 1.02, { sx: 2 - pop, sy: pop, alpha: open ? 1 : clamp(left * 2.5) });
			if (age < .22) bolt(view, x, y - 330, x, y + 10, age, 1);
		}
	}
	if (ride) {
		const dx = ride[2] / 100, dy = ride[3] / 100, age = tm - ride[4] / 100, on = 420 * Math.max(0, tm - (game.view.a?.tm ?? tm));
		const p = next ? moving(ride, was, t) : { x: was[0] + dx * on, y: was[1] + dy * on };
		const step = Math.floor(tm * 13), bump = Math.abs(wave(tm, 3.2)) * 5;
		if (layer === 'ground') {
			for (let i = 1; i < 7; i++) {
				const d = 40 + i * 30, side = i % 2 ? 14 : -14;
				if (d / 460 > age) break;
				art(view, 'dust', 0, p.x - dx * d - dy * side, p.y - dy * d + dx * side + 14, .3 + i * .05, { mid: true, alpha: .75 - i * .1, rot: i * 1.7 + step * .2 });
			}
			return;
		}
		const grow = clamp(age / .12) * .4 + .6;
		if (Math.abs(dx) > .5) {
			const flip = dx < 0, rot = Math.atan2(dy * (flip ? -1 : 1), Math.abs(dx)) * .8;
			art(view, 'sled', 0, p.x - dx * 62 * grow, p.y - dy * 62 * grow - 14 - bump * .4, .98 * grow, { flip, rot, mid: true });
			art(view, 'horses', step % 4, p.x + dx * 48 * grow, p.y + dy * 48 * grow - 20 - bump, 1.05 * grow, { flip, rot, mid: true });
		} else {
			const down = dy > 0, horses = () => art(view, 'horses', (down ? 4 : 6) + step % 2, p.x, p.y + dy * 44 * grow + 34 - bump, 1.05 * grow);
			if (!down) horses();
			art(view, 'sled', down ? 1 : 2, p.x, p.y - dy * 52 * grow + 34 - bump * .4, .92 * grow);
			if (down) horses();
		}
	}
}

// ---- short contacts

function spark(view, d, age, layer) {
	const [kind, x, y, a, b, c] = d, front = layer === 'front';
	const puff = (px, py, k, life) => age < life && art(view, 'dust', 0, px, py, k * (.6 + age / life * .7), { mid: true, alpha: clamp((life - age) * 5), rot: px });
	const star = (px, py, k, life) => age < life && art(view, 'star', 0, px, py, k * (.7 + age / life * .6), { mid: true, alpha: clamp((life - age) * 7), rot: px + age * 3 });
	if (!front) {
		if (kind === 11) puff(x, y + 6, .42, .35);
		if (kind === 23 && age < 1) art(view, 'ghoul', 7, x, y + 13, .5, { alpha: clamp((1 - age) * 3) });
		if (kind === 32 || kind === 33) puff(x, y + 8, 1.25, .5);
		return;
	}
	const e = kind === 10 || kind === 13 || kind === 22 || kind === 34 ? view.game.enemyPos(kind === 34 ? a : a, {}) : null;
	if (kind === 10 || kind === 13) star(e?.x ?? x, (e?.y ?? y) - 6, .62, .26);
	else if (kind === 12) {
		star(x, y - 4, .6, .24);
		if (age < .4) art(view, 'spray', 0, x, y - 4, .5 + age, { mid: true, alpha: clamp((.4 - age) * 4) });
	} else if (kind === 25) {
		puff(x, y + 6, .8, .4);
		if (age < .42) art(view, 'bowl', 0, x, y + 8, .45 + age * (a ? 3.1 : 1.6), { mid: true, alpha: clamp((.42 - age) * 6) });
		star(x, y - 6, a ? 1.05 : .6, .18);
		if (a && age < .55) art(view, 'stars', Math.floor(age * 10) % 2, x, y - 30 - age * 22, .75, { mid: true, alpha: clamp((.55 - age) * 5) });
	} else if (kind === 15) {
		puff(x, y + 6, .7, .42);
		if (age < .5) art(view, 'stars', Math.floor(age * 10) % 2, x, y - 26 - age * 16, .5, { mid: true, alpha: clamp((.5 - age) * 5) });
	} else if (kind === 20) star(x, y - CLOUD, .8, .25);
	else if (kind === 21) {
		if (a >= 8) star(x, y - 10, 2.6, .24);
		star(x, y - CLOUD + 20, a >= 8 ? 1.5 : .9, .2);
		if (b && age < .5) art(view, 'swirl', 0, x, y + 16, 1.35, { sx: 1 - age * .5, flip: Math.floor(age * 16) % 2 === 1, alpha: clamp((.5 - age) * 4) });
	} else if (kind === 22) {
		const px = e?.x ?? x, py = e?.y ?? y;
		for (let i = 0; i < (b ? 3 : 1); i++) if (age > i * .14 && age < i * .14 + .22) {
			bolt(view, px + (i - 1) * 24, py - 170, px, py, age - i * .14, i);
			star(px, py, b ? 1.5 : 1, i * .14 + .22);
		}
	} else if (kind === 30) puff(x, y + 20, .95, .4);
	else if (kind === 31) star(x, y - 20, 1.7, .22);
	else if (kind === 32 && age < .9) art(view, 'sled', 3, x, y + 24 - Math.abs(Math.sin(Math.min(1, age / .4) * Math.PI)) * 34, .98,
		{ flip: a < 0, rot: age < .4 ? (1 - age / .4) * 1.4 : 0, alpha: clamp((.9 - age) * 5) });
	else if (kind === 33 && age < .8) {
		star(x, y, 1.9, .3);
		art(view, 'crash', 0, x, y + 6, 1.1 + age * .4, { mid: true, alpha: clamp((.8 - age) * 4) });
		art(view, 'rear', 0, x - (a < 0 ? -40 : 40), y + 20 - age * 20, 1.05, { flip: a < 0, alpha: clamp((.7 - age) * 4) });
	} else if (kind === 34) star(e?.x ?? x, e?.y ?? y, .9, .3);
}

// ---- the led bodies

const TYPE = Object.fromEntries(ENEMY_TYPES.map((id, i) => [i, id]));
// Ghoul strip: 0 knees up, 1 and 2 on the backside, 3 waits in the line, 4 and 5 a skeleton inside, 6 head down, 7 a heap of ash.
const BODY = { hop: [0], sit: [1, 2], line: [3], bone: [4, 5], fall: [6] };
const POSES = {
	ghoul: { ghoul: BODY, soot: { soot: [0, 1] } },
	skel: { skel: { hop: [0], sit: [1, 2], line: [3] }, ghoul: { bone: [4, 5] }, soot: { soot: [2] } },
	brute: { brute: { sit: [0], bone: [1], fall: [2] }, sootbig: { soot: [0] } },
	bat: { bat: { bone: [0] }, soot: { soot: [3] } },
	wisp: { bat: { bone: [0] }, soot: { soot: [4] } },
};
// Spitters and bloaters keep their own body until the lightning goes through it.
const OTHER = { ghoul: { bone: [4, 5] }, soot: { soot: [0, 1] } };

function drawn(type, what, n = 0) {
	for (const [sheet, poses] of Object.entries(POSES[type] ?? OTHER)) {
		const f = poses[what];
		if (f) return { sheet: 'evo_stormcaller_' + sheet, frame: f[n % f.length] };
	}
	return { frame: 0 };
}

export function skins(view, enemy) {
	const led = view.extra?.[3], { game, tm } = view;
	if (!led) return;
	const b = game.view.b;
	for (let i = 0; i < led.length; i += 4) {
		const id = led[i], at = b.eIdx.get(id);
		if (at === undefined) continue;
		const skin = look(view, TYPE[b.e[at + 1]], led[i + 1], tm - led[i + 2] / 100, led[i + 3], id);
		if (skin) enemy(id, { calm: true, alpha: 1, ...skin });
	}
}

function look(view, type, m, age, v, id) {
	const { tm } = view, seed = id * .37, small = type === 'bat' || type === 'wisp';
	const dizzy = { over: (ctx, x, y) => art({ ...view, ctx }, 'stars', Math.floor(tm * 6 + seed) % 2, x, y - (type === 'brute' ? 40 : 27), .42, { mid: true }) };
	const sit = (t, lean = 0) => {
		const s = drawn(type, 'sit', Math.floor(tm * 2.6 + seed)), squash = 1 - .38 * clamp(1 - t / .16);
		// Every landing raises its own dust.
		const under = t < .34 ? (ctx, x, y) => art({ ...view, ctx }, 'dust', 0, x, y + 9, .5 + t * 1.5, { mid: true, alpha: clamp((.34 - t) * 7), rot: seed }) : null;
		return { ...s, ...dizzy, under, scale: 1 + .22 * clamp(1 - t / .3), sx: 2 - squash, sy: s.sheet ? squash : squash * .72, rot: (s.sheet ? wave(tm, 1.6, seed) * .07 : .5) + lean };
	};
	switch (m) {
		case POSE.hop: {
			if (age >= HOP) return sit(age - HOP);
			const u = clamp(age / HOP), s = drawn(type, 'hop');
			return { ...s, lift: 70 * Math.sin(u * Math.PI), scale: 1 + .22 * clamp(u * 4), sy: u < .12 ? .7 : 1.12, sx: u < .12 ? 1.25 : .95, rot: wave(u, 1, seed) * .22 };
		}
		case POSE.bird: {
			const u = clamp((age - .1) / .64), up = Math.min(1, u * 6, (1 - u) * 7), hold = clamp(age / .12);
			return { ...drawn(type, 'hop'), lift: 52 * up, rot: wave(tm, 2.2, seed) * .3, over: (ctx, x, y) =>
				art({ ...view, ctx }, 'bird', 2 + Math.floor(tm * 13 + v) % 2, x + wave(tm, 2.2, seed) * -5, y - (type === 'wisp' ? 6 : 24) - (1 - hold) * 60, .92, { flip: v % 2 === 1 }) };
		}
		case POSE.soot: {
			if (age < 0) return { frame: 0 };
			if (age < XRAY) return { ...drawn(type, 'bone', Math.floor(age * 14)), scale: small ? 1 : 1.18, sx: 1 + wave(age, 11) * .07, lift: 5 };
			const t = age - XRAY, blink = Math.floor(tm * 3.1 + seed) % 4 === 0 ? 1 : 0, puffs = Math.floor(t * 1.4 + seed), w = (t * 1.4 + seed) % 1;
			return { ...drawn(type, 'soot', blink), rot: t < .3 ? wave(t, 9) * .14 : 0, sy: t < .16 ? 1.18 : 1, over: (ctx, x, y) =>
				art({ ...view, ctx }, 'smoke', w > .55 ? 1 : 0, x + (puffs % 2 ? 7 : -5), y - (type === 'brute' ? 46 : small ? 16 : 32) - w * 20, .3 + w * .22, { mid: true, alpha: .85 * clamp((1 - w) * 3) }) };
		}
		case POSE.gulp: {
			const u = clamp(age / .42);
			return { ...drawn(type, 'fall'), lift: u * u * 88, scale: 1 - .55 * u, rot: u * 9 };
		}
		case POSE.belly: return { hide: true };
		case POSE.fall: {
			if (age < 0) return { hide: true };
			const T = v / 100, u = clamp(age / T);
			if (u >= 1) return sit(age - T);
			return { ...drawn(type, 'fall'), lift: 104 * (1 - u * u), rot: wave(tm, 3, seed) * .35, sy: 1.1 };
		}
		case POSE.seat: return { ...drawn(type, 'hop'), lift: (Math.abs(view.extra[2]?.[1]?.[2] ?? 100) > 50 ? 22 : 36) + Math.abs(wave(tm, 3.2, v * .13)) * 6, rot: wave(tm, 2.1, v * .3) * .2 };
		case POSE.toss: {
			const T = v / 100, u = clamp(age / T);
			if (u < 1) return { ...drawn(type, 'fall'), lift: 44 * Math.sin(u * Math.PI), rot: u * 6.3 * (id % 2 ? 1 : -1) };
			return id % 3 ? sit(age - T) : { ...drawn(type, 'fall'), ...dizzy, rot: wave(tm, 2.4, seed) * .3 };
		}
		case POSE.queue: {
			if (!v) return { rot: wave(tm, 3, seed) * .08 };
			const s = drawn(type, 'line'), stop = view.extra?.[2]?.[2], e = view.game.enemyPos(id, {});
			const shove = Math.max(0, wave(tm, .8, v * .21)) ** 6;
			return { ...s, flip: stop && e ? e.x > stop[0] : false, lift: shove * 9, rot: wave(tm, .9, v * .17) * .11, sy: 1 + shove * .08 };
		}
	}
	return null;
}

export function status(id, { extra }) {
	if (id === 'stormcallerSparrows' && extra?.[0]?.[4]) return 'птиц ' + extra[0][4];
	if (id === 'stormcallerCloud' && extra?.[1]?.[2] >= 8) return 'сыта';
	if (id === 'stormcallerRain' && extra?.[1]?.[3]) return 'улов ' + extra[1][3];
	if (id === 'stormcallerTroika' && extra?.[2]?.[0]) return 'ворота';
	if (id === 'stormcallerQueue' && extra?.[2]?.[2]?.[4]) return 'очередь ' + extra[2][2][4];
	return '';
}
