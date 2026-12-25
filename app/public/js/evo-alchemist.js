import { stamp } from './evo-sprites.js';
import { P } from './game.js';

const clamp = v => Math.max(0, Math.min(1, v));
const goldSheets = new WeakMap();
const GOLD = [[42, 24, 23], [105, 54, 18], [151, 83, 15], [203, 121, 21],
	[248, 172, 37], [255, 213, 79], [255, 241, 150], [255, 251, 224]];

// Preserve the exact silhouette, feet, highlights and shadows of the original
// enemy. This palette is computed once per loaded sheet, not on every frame.
const glassSheets = new WeakMap();
const GLASS = [[4, 40, 34], [8, 78, 60], [16, 116, 84], [30, 156, 108],
	[62, 196, 138], [124, 228, 176], [198, 250, 218], [250, 255, 252]];

function gild(img, palette = GOLD) {
	const canvas = document.createElement('canvas');
	canvas.width = img.width;
	canvas.height = img.height;
	const ctx = canvas.getContext('2d');
	ctx.drawImage(img, 0, 0);
	const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height), p = pixels.data;
	for (let i = 0; i < p.length; i += 4) {
		if (!p[i + 3]) continue;
		const l = p[i] * .32 + p[i + 1] * .54 + p[i + 2] * .14;
		const shade = l < 26 ? 0 : l < 46 ? 1 : l < 69 ? 2 : l < 93 ? 3 : l < 116 ? 4 : l < 145 ? 5 : l < 181 ? 6 : 7;
		p.set(palette[shade], i);
	}
	ctx.putImageData(pixels, 0, 0);
	return canvas;
}

export function statueSheet(sheet) {
	if (!goldSheets.has(sheet)) goldSheets.set(sheet, { ...sheet, img: gild(sheet.img), flip: gild(sheet.flip) });
	return goldSheets.get(sheet);
}

// #758. The same figure in cloudy bottle glass: dark, with sharp light, so it is never taken for the pale ice.
export function glassSheet(sheet) {
	if (!glassSheets.has(sheet)) glassSheets.set(sheet, { ...sheet, img: gild(sheet.img, GLASS), flip: gild(sheet.flip, GLASS) });
	return glassSheets.get(sheet);
}

// Fields 4–6 in 'lob' and 5–7 in 'zk' distinguish ordinary flasks, mercury and gold.
export function flask(ctx, sprites, l, u) {
	const sheet = sprites.get('evo_quick');
	if (!sheet) return false;
	const x = l.x0 + (l.x1 - l.x0) * u;
	const y = l.y0 + (l.y1 - l.y0) * u - 53 * Math.sin(u * Math.PI);
	const size = l.kind === 4 ? 36 : 49;
	stamp(ctx, sheet, l.kind - 1, x, y, size, size, 1, (u - .5) * 3);
	return true;
}

export function puddle(ctx, sprites, kind, id, x, y, r) {
	const size = 2.2 * r;
	stamp(ctx, sprites.get('evo_tide'), kind - 2, x, y, size, size, .42, (id % 5) * 1.26);
}

// --- Ash that stays on the ground after a burnt body. Drawing only, one short list per game.
const grounds = new WeakMap();
const ASH = 1.5;
function decals(game) {
	if (!grounds.has(game)) grounds.set(game, []);
	return grounds.get(game);
}

// Ready voices of the sound engine. A row of boiling pools climbs in pitch.
function say(game, kind, x, y) {
	const s = game.sound;
	if (!s?.at || !s.ready?.()) return;
	try {
		if (kind === 'strike') return s.fx(['dashcut', game.me], game);
		const v = s.at('snap', game, x, y, .24, 0, .3);
		if (!v) return;
		if (kind === 'ripe') {
			for (const [f, at] of [[1568, 0], [2093, .07]]) s.tone(v.out, v.t + at, 'sine', f, f, .22, .4);
		} else if (kind === 'pour') {
			s.hiss(v.out, v.t, 'highpass', 5200, 2600, .9, .14, .7);
			s.tone(v.out, v.t, 'triangle', 2400, 900, .16, .3);
		} else if (kind === 'ring') {
			// One long ring for the whole flask, however many bodies break: a chord that scatters downwards.
			for (const [f, at, l] of [[2637, 0, .5], [3520, .05, .42], [2093, .12, .5], [2960, .2, .36], [1568, .3, .6], [2349, .42, .4]]) {
				s.tone(v.out, v.t + at, 'sine', f, f * .99, l, .26);
				s.tone(v.out, v.t + at, 'sine', f * 2.76, f * 2.7, l * .3, .09);
			}
			s.hiss(v.out, v.t, 'highpass', 6500, 3600, .8, .34, .5);
		} else if (kind === 'burst') { s.thump(v.out, v.t, 95, 45, .18, .8); s.hiss(v.out, v.t, 'bandpass', 2400, 500, 1.2, .3, .8); }
	} catch { /* A lost sound never breaks a frame. */ }
}

const rung = new WeakMap(); // game -> the alchemists whose last flask has already rung
// An event is heard and laid on the ground once, whichever layer meets it first.
function meet(game, fx, own, pid) {
	if (fx.met) return;
	fx.met = true;
	const [type, x, y] = fx.data, list = decals(game), at = fx.start;
	if (list.length > 60) list.splice(0, 20);
	if (type === 10) { say(game, 'strike', x, y); if (own) game.shake = Math.max(game.shake || 0, 3); }
	if (type === 13) list.push({ x, y, at, own });
	if (type !== 40 && type !== 41) return;
	if (!rung.has(game)) rung.set(game, new Set());
	const heard = rung.get(game);
	if (type === 40) { heard.delete(pid); say(game, 'pour', x, y); if (own) game.shake = Math.max(game.shake || 0, 2.5); }
	else if (!heard.has(pid)) { heard.add(pid); say(game, 'ring', x, y); if (own) game.shake = Math.max(game.shake || 0, 2); }
}

// --- Oil, fire and the salamander
const OIL = 28, READY = 220, PACE = .035, BURN = .9, LIZARD = 380, PART = { head: 0, body: 3, tail: 6 };
const walk = (points, i) => ({ x: points[2 * i], y: points[2 * i + 1] });
function lean(points, i, n) {
	const a = walk(points, Math.max(0, i - 1)), b = walk(points, Math.min(n - 1, i + 1));
	return Math.atan2(b.y - a.y, b.x - a.x);
}

function oil(ctx, art, trace, x, y, tm, alpha) {
	const sheet = art.get('evo_alchemist_oil'), glint = art.get('evo_alchemist_glint'), n = trace.length / 2;
	if (!n) return;
	const tail = walk(trace, n - 1), gap = Math.hypot(x - tail.x, y - tail.y);
	// The line reaches the boots between two samples.
	if (gap > 6 && gap < 90) stamp(ctx, sheet, n % 4, (x + tail.x) / 2, (y + tail.y) / 2 + 10, gap + 22, 24, alpha, Math.atan2(y - tail.y, x - tail.x));
	for (let i = 0; i < n; i++) {
		const p = walk(trace, i), dry = clamp((i + 1) / 5);
		stamp(ctx, sheet, Math.abs(p.x + p.y) % 4, p.x, p.y + 10, 52, 26 * (.45 + .55 * dry), alpha * (.5 + .5 * dry), lean(trace, i, n));
	}
	const ready = n - Math.ceil((READY - gap) / OIL);
	for (let i = 0; i < ready; i++) {
		const u = (tm * 1.4 + i * .37) % 1, p = walk(trace, i);
		if (u < .5) stamp(ctx, glint, Math.floor(u * 6), p.x + (i * 13 % 17) - 8, p.y + 5 + (i * 7 % 9), 22, 22, alpha);
	}
}

function fire(ctx, art, [at, origin, ...path], tm, alpha, front) {
	const flame = art.get('evo_alchemist_flame'), char = art.get('evo_alchemist_char'), sheet = art.get('evo_alchemist_oil'), n = path.length / 2;
	for (let i = 0; i < n; i++) {
		const p = walk(path, i), age = tm - at / 100 - PACE * Math.min(Math.abs(i - origin), n - 1 - i);
		if (!front) {
			if (age < 0) stamp(ctx, sheet, Math.abs(p.x + p.y) % 4, p.x, p.y + 10, 52, 26, alpha, lean(path, i, n));
			else stamp(ctx, char, i % 3, p.x, p.y + 10, 52, 26, alpha * clamp((BURN + .5 - age) / .4), lean(path, i, n));
			continue;
		}
		if (age < 0 || age > BURN) continue;
		const grow = clamp(age / .09), out = clamp((BURN - age) / .25), k = grow * (.55 + .45 * out) * (age < .2 ? 1.18 : 1) * (1 - (i % 3) * .11);
		stamp(ctx, flame, (Math.floor(tm * 11) + i) % 4, p.x + (i % 2 ? 7 : -7), p.y + 14 - 28 * k + (i % 3) * 3, 46 * (.7 + .3 * k), 62 * k, alpha * (.4 + .6 * out));
	}
}

// A burning pool: a low dark flash, then coals along the rim. The line and the running torches stay the brightest.
const TONGUES = [[-.1, -.6, .85], [-.62, -.06, .9], [.58, -.1, 1], [-.22, .32, 1.1], [.4, .58, 1]];
function flare(ctx, art, age, x, y, r, high, tm, alpha) {
	if (age >= .9) return;
	const low = art.get('evo_alchemist_low'), coal = art.get('evo_alchemist_coal'), out = clamp((.9 - age) / .3), rim = clamp((age - .08) / .15);
	for (let i = 0; i < (high ? 4 : 3); i++) {
		const a = i * (high ? 1.57 : 2.09) + x % 6;
		stamp(ctx, coal, (Math.floor(tm * 6) + i) % 4, x + Math.cos(a) * r * .74, y + Math.sin(a) * r * .6 + 4, 53, 22, alpha * rim * out);
	}
	if (!high || age >= .42) return;
	const fade = clamp((.42 - age) / .14);
	for (const [i, [dx, dy, size]] of TONGUES.entries()) {
		const k = clamp((age - Math.hypot(dx, dy) * .08) / .08) * size * (.45 + .55 * fade);
		if (k) stamp(ctx, low, (Math.floor(tm * 11) + i) % 4, x + dx * r * .9, y + dy * r * .8 + 8 - 14 * k, 58 * k, 29 * k, alpha * (.4 + .6 * fade));
	}
}

function lizard(ctx, art, [startCs, endCs, loop, jx, jy, jump, ...path], tm, alpha, front) {
	const n = path.length / 2, start = startCs / 100, end = endCs / 100, points = Array.from({ length: n }, (_, i) => walk(path, i));
	const at = [0];
	for (let i = 1; i < n + loop; i++) at.push(at[i - 1] + Math.hypot(points[i % n].x - points[i - 1].x, points[i % n].y - points[i - 1].y));
	const full = at.at(-1);
	const spot = s => {
		s = loop ? ((s % full) + full) % full : Math.max(0, Math.min(full, s));
		let i = 1;
		while (i < at.length - 1 && at[i] < s) i++;
		const a = points[i - 1], b = points[i % n], u = (s - at[i - 1]) / (at[i] - at[i - 1] || 1);
		return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
	};
	const out = clamp((end - tm) / .3);
	if (!front) {
		// The rails: a scorched loop with live embers.
		const char = art.get('evo_alchemist_char');
		const count = Math.min(30, Math.floor(full / 34));
		for (let i = 0; i < count; i++) {
			const p = spot(i * full / count), q = spot(i * full / count + 8);
			stamp(ctx, char, (i + Math.floor(tm * 5)) % 3, p.x, p.y + 8, 46, 24, alpha * clamp((tm - start) * 4) * (.4 + .6 * out), Math.atan2(q.y - p.y, q.x - p.x));
		}
		return;
	}
	const dive = art.get('evo_alchemist_dive');
	const run = (tm - start) * LIZARD, parts = [['tail', 104], ['body', 72], ['body', 40], ['head', 6]];
	if (run < 0) {
		if (!jump) return;
		const u = clamp(1 + (tm - start) / .25), to = points[0], a = Math.atan2(to.y - jy, to.x - jx), lift = Math.sin(u * Math.PI) * 58;
		for (const [part, back] of parts) stamp(ctx, art.get('evo_alchemist_lizard'), PART[part], jx + (to.x - jx) * u - Math.cos(a) * back, jy + (to.y - jy) * u - Math.sin(a) * back - lift, 56, 56, alpha, a);
		return;
	}
	const flame = art.get('evo_alchemist_flame');
	for (let j = 4; j > 0; j--) if (run > 104 + j * 20 && out > .5) {
		const p = spot(run - 104 - j * 20), k = 1 - j * .17;
		stamp(ctx, flame, (Math.floor(tm * 12) + j) % 4, p.x, p.y - 16 * k, 30 * k, 44 * k, alpha * k);
	}
	const sink = loop ? out : 1;
	for (const [i, [part, back]] of parts.entries()) {
		const s = run - back + 14;
		if (s < 0 || !loop && s > full) continue;
		const p = spot(s), q = spot(s + 9), a = Math.atan2(q.y - p.y, q.x - p.x), sway = Math.sin(run / 13 - i * 1.4) * 3.5;
		const frame = PART[part] + (part === 'body' ? [0, 1, 2, 1][(Math.floor(run / 16) + i * 2) % 4] : part === 'head' ? (tm * 2.2 % 1 < .3 ? 1 : 0) : Math.floor(run / 24) % 2);
		const size = 56 * (.3 + .7 * sink);
		stamp(ctx, art.get('evo_alchemist_lizard'), frame, p.x - Math.sin(a) * sway, p.y + Math.cos(a) * sway - 4, size, size, alpha, a);
	}
	if (run < 130) stamp(ctx, dive, 0, points[0].x, points[0].y - 6, 50 + run * .3, 50 + run * .3, alpha * (1 - run / 130));
	if (loop && out < 1) { const p = spot(run); stamp(ctx, dive, 0, p.x, p.y - 6, 74 - 24 * out, 74 - 24 * out, alpha * (1 - Math.abs(out - .4))); }
}

// --- The flask in the hand and the glass
const each = (list, n, visit) => { for (let i = 0; i + n <= list.length; i += n) visit(...list.slice(i, i + n)); };
const STAGES = [.5, 1.1, 1.8]; // as in server/evo-alchemist-glass.js
const HUE = ['#6fae8f', '#58d68d', '#3ff0c0', '#eafff2'];

export function skins({ renderer, extra, tm, own }, enemy) {
	const torch = renderer.sprites.get('evo_alchemist_torch'), alpha = own ? 1 : .7;
	if (extra) each(extra[1], 3, (id, end, kind) => {
		if (kind < 1) return;
		const age = 1 - (end / 100 - tm), leap = age < .26 ? Math.sin(clamp(age / .26) * Math.PI) * 26 : Math.abs(Math.sin(tm * 15 + id)) * 8;
		enemy(id, {
			calm: true, lift: leap, rot: Math.sin(tm * 19 + id) * .17, sx: age < .1 ? .8 : 1, sy: age < .1 ? 1.25 : 1,
			over: (c, x, y, { flip, foot, h }) => {
				const f = (Math.floor(tm * 14) + id) % 4, size = Math.max(44, h * 1.25);
				c.save();
				c.translate(x + (flip ? 1 : -1) * size * .16, y + foot - size * .42);
				if (flip) c.scale(-1, 1);
				stamp(c, torch, f, 0, 0, size, size, alpha);
				c.restore();
			},
		});
	});
}

// It grows and brightens in three steps; at the last one it blinks once.
const ripe = new WeakMap();
function hand(ctx, art, game, [since, level, until], tm, x, y, alpha, own) {
	const age = level ? 9 : tm - since / 100, n = level || STAGES.filter(q => age >= q).length;
	if (age < .1) return;
	const boil = level ? 1 : clamp(age / STAGES[2]), pop = level ? 0 : Math.max(0, ...STAGES.map(q => (age >= q ? 1 - (age - q) / .22 : 0)));
	const size = 24 + 7 * n + 8 * pop, px = x + 19 + Math.sin(tm * 31) * .8 * boil, py = y - 34 - n * 2;
	const glow = ctx.createRadialGradient(px, py, 2, px, py, size * .95);
	ctx.save();
	glow.addColorStop(0, HUE[n]);
	glow.addColorStop(1, 'rgba(60,220,160,0)');
	ctx.globalAlpha *= alpha * (.16 + .16 * n + .3 * pop);
	ctx.fillStyle = glow;
	ctx.fillRect(px - size, py - size, 2 * size, 2 * size);
	ctx.restore();
	bottle(ctx, px, py, size, n, tm, alpha, Math.sin(tm * 9) * .1 * boil);
	ctx.save();
	ctx.globalAlpha *= alpha;
	ctx.fillStyle = HUE[n];
	for (let i = 0; i < 1 + 2 * n; i++) { const u = (tm * 1.6 + i * .37) % 1; ctx.fillRect(Math.round(px + Math.sin(i * 2.4 + tm * 5) * 6), Math.round(py - size * .4 - u * 18), 2 + (i % 2), 2 + (i % 2)); }
	ctx.restore();
	if (n === 3 && !level) {
		if (own && ripe.get(game) !== since) { ripe.set(game, since); say(game, 'ripe', x, y); }
		star(ctx, px + 5, py - 6, 26 * clamp(1 - (age - STAGES[2]) / .35), alpha);
	}
}

function bottle(ctx, x, y, size, n, tm, alpha, rot) {
	const r = size * .34;
	ctx.save();
	ctx.globalAlpha *= alpha;
	ctx.translate(x, y);
	ctx.rotate(rot);
	ctx.lineWidth = 2;
	ctx.strokeStyle = '#06281f';
	ctx.fillStyle = '#0f5a44';
	ctx.beginPath();
	ctx.rect(-r * .34, -r * 1.75, r * .68, r);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = '#b98a4e';
	ctx.fillRect(-r * .42, -r * 2.05, r * .84, r * .42);
	ctx.fillStyle = '#11644b';
	ctx.beginPath();
	ctx.arc(0, 0, r, 0, 7);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = HUE[n];
	ctx.beginPath();
	ctx.arc(0, 0, r * .82, .25 - n * .22, Math.PI - .25 + n * .22);
	ctx.fill();
	ctx.fillStyle = '#fff';
	ctx.fillRect(-r * .5, -r * .55, r * .28, r * .5);
	ctx.restore();
}

function star(ctx, x, y, r, alpha) {
	if (r < 1) return;
	ctx.save();
	ctx.globalAlpha *= alpha;
	ctx.fillStyle = '#fff';
	ctx.beginPath();
	for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? r * .14 : r; ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
	ctx.fill();
	ctx.restore();
}

const BITS = ['#f2fff8', '#a8debe', '#58b48c', '#1e7a58'];
function shards(ctx, x, y, r, age, count, wide, alpha, seed) {
	const u = age / .5;
	if (u >= 1) return;
	ctx.save();
	ctx.globalAlpha *= alpha * clamp((1 - u) * 2.2);
	for (let i = 0; i < count; i++) {
		const a = i * 2.4 + seed, far = r * .4 + wide * (.45 + .55 * ((i * 7 + seed) % 5) / 4) * (1 - (1 - u) ** 2), size = 4 + (i * 3 + seed) % 5;
		const px = x + Math.cos(a) * far, py = y + Math.sin(a) * far * .7 - Math.sin(u * Math.PI) * (16 + (i % 3) * 9), t = a + u * 9 * (i % 2 ? 1 : -1);
		ctx.fillStyle = BITS[i % 4];
		ctx.beginPath();
		ctx.moveTo(px + Math.cos(t) * size, py + Math.sin(t) * size);
		ctx.lineTo(px + Math.cos(t + 2) * size * .7, py + Math.sin(t + 2) * size * .7);
		ctx.lineTo(px + Math.cos(t + 3.7) * size * .8, py + Math.sin(t + 3.7) * size * .8);
		ctx.fill();
	}
	ctx.restore();
}

function ground(ctx, art, view, alpha) {
	const { game, state, extra, tm, x, y } = view;
	if (state) {
		oil(ctx, art, state[3], x, y, tm, alpha);
		for (const q of state[4]) fire(ctx, art, q, tm, alpha, false);
		// Under the warnings and under the bodies: it is the ground that burns.
		for (const q of state[4]) fire(ctx, art, q, tm, alpha, true);
	}
	for (const { data: [type, fx, fy, r, high], age } of view.events) if (type === 12) flare(ctx, art, age, fx, fy, r, high, tm, alpha);
	if (extra) {
		if (extra[0]) lizard(ctx, art, extra[0], tm, alpha, false);
		const blot = art.get('evo_alchemist_blot'), p = {};
		for (const id of extra[2]) if (game.enemyPos(id, p)) {
			stamp(ctx, blot, 0, p.x, p.y + 10, 30, 22, alpha);
		}
	}
	const list = decals(game), ash = art.get('evo_alchemist_ash');
	for (const q of list) {
		const age = tm - q.at;
		if (age >= 0 && age < ASH) stamp(ctx, ash, age % .5 < .12 ? 1 : 0, q.x, q.y + 6, 30, 30, (q.own ? 1 : .5) * clamp((ASH - age) / .35));
	}
	if (list.length && tm - list[0].at > 3) list.shift();
}

function front(ctx, art, view, alpha) {
	const { game, extra, tm, x, y } = view;
	if (!extra) return;
	if (extra[3]) hand(ctx, art, game, extra[3], tm, x, y, alpha, view.own);
	if (extra[4]) {
		const [x0, y0, x1, y1, from, at, n] = extra[4], u = clamp((tm - from / 100) / ((at - from) / 100)), size = 26 + 8 * n;
		if (tm * 100 < at + 3) for (let i = 3; i >= 0; i--) {
			const v = Math.max(0, u - i * .07);
			bottle(ctx, x0 + (x1 - x0) * v, y0 - 26 + (y1 - y0 + 26) * v - Math.sin(v * Math.PI) * 70, size, n, tm, alpha * (i ? .28 - i * .06 : 1), v * 11);
		}
	}
	if (extra[0]) lizard(ctx, art, extra[0], tm, alpha, true);
	const flame = art.get('evo_alchemist_flame'), p = {};
	each(extra[1], 3, (id, end, kind) => {
		if (kind > 0 || !game.enemyPos(id, p)) return;
		const a = alpha * clamp((end / 100 - tm) / .3);
		if (kind) { stamp(ctx, flame, (Math.floor(tm * 12) + id) % 4, p.x, p.y - 8, 22, 30, a); return; }
		for (const j of [-1, 0, 1]) stamp(ctx, flame, (Math.floor(tm * 12) + j + 4) % 4, p.x + j * 13, p.y - 8 - (j ? 0 : 9), 30, 42, a);
	});
}

export function draw(view) {
	const { ctx, renderer, game, state, prev, extra, t, tm, layer, events, own, x, y } = view;
	const art = renderer.sprites, bottle = art.get('evo_quick'), splash = art.get('evo_tide');
	const alpha = own ? 1 : .6, pale = own ? 1 : .5;
	for (const fx of events) meet(game, fx, own, view.row[P.pid]);
	if (layer === 'ground') {
		ground(ctx, art, view, pale);
		if (!state) return;
		for (const [wx, wy, at, r, gold] of state[2]) {
			const age = tm - at / 100;
			const size = 2.26 * r * clamp(age / .35);
			stamp(ctx, splash, gold ? 0 : 1, wx, wy, size, size, alpha * .83 * clamp((.53 - age) / .19));
		}
		return;
	}
	front(ctx, art, view, pale);
	if (state) {
		const [drop, charge] = state;
		if (drop) {
			const [nx, ny, ready, radius, end] = drop;
			const from = prev?.[0]?.[2] === ready ? prev[0] : drop;
			const dx = from[0] + (nx - from[0]) * t, dy = from[1] + (ny - from[1]) * t;
			const age = tm - ready / 100, grow = clamp(1 + age / .46);
			const size = 2.52 * radius * (.26 + .74 * grow);
			const frame = age < 0 ? 0 : Math.floor(9 * age) % 3;
			const opacity = alpha * clamp((end / 100 - tm) / .32);
			stamp(ctx, bottle, frame, dx, dy - size * .18, size, size, opacity, Math.sin(age * 7) * .14);
		}
		if (charge) stamp(ctx, bottle, charge === 2 ? 5 : 4, x + 24, y - 47, 33, 33, alpha);
	}
	for (const { data, age } of events) {
		const [type, ex, ey, a, b] = data;
		if (type >= 10) { flash(ctx, art, type, age, ex, ey, a, b, tm, pale); continue; }
		if (age >= .22) continue;
		const u = age / .22;
		if (type === 1) {
			const side = 58 - u * 32;
			stamp(ctx, bottle, 0, ex + (x + 24 - ex) * u, ey + (y - 47 - ey) * u, side, side, alpha * (1 - u));
		} else stamp(ctx, splash, 2, ex, ey, 32 + 28 * u, 32 + 28 * u, alpha * (1 - u));
	}
}

function flash(ctx, art, type, age, x, y, a, b, tm, alpha) {
	if (type === 10 && age < .3) {
		const u = age / .3, s = 70 + 70 * u;
		stamp(ctx, art.get('evo_alchemist_strike'), 0, x, y + 14 - s * .42, s, s, alpha * clamp((1 - u) * 2));
	} else if (type === 11 && age < .2) {
		const u = age / .2;
		stamp(ctx, art.get('evo_alchemist_glint'), 1, x + (a - x) * u, y + (b - y) * u - Math.sin(u * Math.PI) * 30, 30, 30, alpha, u * 6);
	} else if (type === 40 && age < .5) {
		const u = clamp(age / .16);
		ctx.save();
		ctx.globalAlpha *= alpha * clamp((.42 - age) / .3);
		ctx.fillStyle = 'rgba(96,214,160,.16)';
		ctx.strokeStyle = '#d9ffec';
		ctx.lineWidth = 4;
		ctx.beginPath();
		ctx.ellipse(x, y, a * u, a * u * .8, 0, 0, 7);
		ctx.fill();
		ctx.stroke();
		ctx.restore();
		shards(ctx, x, y, 8, age, 14, a * .8, alpha, 3);
	} else if (type === 41) {
		star(ctx, x, y - a * .4, a * 2.4 * clamp(1 - age / .14), alpha);
		shards(ctx, x, y - a * .3, a, age, 13, 58, alpha, Math.abs(x + y) % 7);
	} else if (type === 42 && age < .7) {
		// A crack on somebody too big for glass.
		ctx.save();
		ctx.globalAlpha *= alpha * clamp((.7 - age) / .3);
		ctx.strokeStyle = '#d9ffec';
		ctx.lineWidth = 2.5;
		ctx.beginPath();
		for (let i = 0; i < 5; i++) { const t = i * 1.26 + .4; ctx.moveTo(x, y - a * .3); ctx.lineTo(x + Math.cos(t) * a * .5, y - a * .3 + Math.sin(t) * a * .5); ctx.lineTo(x + Math.cos(t + .35) * a, y - a * .3 + Math.sin(t + .35) * a); }
		ctx.stroke();
		ctx.restore();
		shards(ctx, x, y - a * .3, a * .5, age, 8, 40, alpha, 2);
	}
}

export function status(id, { state, extra }) {
	if (id === 'fuel') return extra?.[0] ? 'ящерица' : state?.[4]?.length ? 'огонь' : (state?.[3]?.length || 0) > 16 ? 'наступи' : '';
	if (id === 'alchemistGlass') return extra?.[3] ? extra[3][1] ? 'бросит' : 'зреет' : '';
	return '';
}
