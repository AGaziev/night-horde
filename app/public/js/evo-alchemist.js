import { stamp } from './evo-sprites.js';
import { blit } from './sprites.js';

const clamp = v => Math.max(0, Math.min(1, v));
const goldSheets = new WeakMap(), pinkSheets = new WeakMap();
const GOLD = [[42, 24, 23], [105, 54, 18], [151, 83, 15], [203, 121, 21],
	[248, 172, 37], [255, 213, 79], [255, 241, 150], [255, 251, 224]];
const PINK = [[21, 19, 32], [87, 28, 35], [135, 48, 85], [135, 48, 85],
	[240, 98, 146], [240, 98, 146], [255, 182, 204], [246, 242, 231]];

// Preserve the exact silhouette, feet, highlights and shadows of the original
// enemy. This palette is computed once per loaded sheet, not on every frame.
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

function pinkSheet(sheet) {
	if (sheet && !pinkSheets.has(sheet)) pinkSheets.set(sheet, { ...sheet, img: gild(sheet.img, PINK), flip: gild(sheet.flip, PINK) });
	return pinkSheets.get(sheet);
}

// Fields 4–7 in 'lob' and 5–7 in 'zk' distinguish ordinary flasks, mercury, gold and the pink one.
export function flask(ctx, sprites, l, u) {
	const pink = l.kind === 7, sheet = sprites.get(pink ? 'evo_alchemist_flask' : 'evo_quick');
	if (!sheet) return false;
	const x = l.x0 + (l.x1 - l.x0) * u;
	const y = l.y0 + (l.y1 - l.y0) * u - 53 * Math.sin(u * Math.PI);
	const size = l.kind === 4 ? 36 : pink ? 46 : 49;
	stamp(ctx, sheet, pink ? 0 : l.kind - 1, x, y, size, size, 1, (u - .5) * (pink ? 7 : 3));
	return true;
}

export function puddle(ctx, sprites, kind, id, x, y, r) {
	const size = 2.2 * r;
	stamp(ctx, sprites.get('evo_tide'), kind - 2, x, y, size, size, .42, (id % 5) * 1.26);
}

// --- What stays on the ground after an event: pancakes, ash, footprints. Drawing only, one short list per game.
const grounds = new WeakMap();
const LASTS = { cake: 1.7, ash: 1.5, step: .5, big: 1.9 };
function decals(game) {
	if (!grounds.has(game)) grounds.set(game, []);
	return grounds.get(game);
}

// Ready voices of the sound engine, only the pitch follows the streak.
function say(game, kind, x, y, n = 0) {
	const s = game.sound;
	if (!s?.at || !s.ready?.()) return;
	try {
		if (kind === 'strike') return s.fx(['dashcut', game.me], game);
		const v = s.at(kind === 'coin' ? 'gem' : 'snap', game, x, y, kind === 'boom' ? .3 : .2, 0, .3);
		if (!v) return;
		if (kind === 'crunch') {
			const f = 620 * 1.09 ** n;
			s.hiss(v.out, v.t, 'bandpass', 1500, 700, 2, .07, .9);
			s.tone(v.out, v.t + .02, 'triangle', f, f * 1.7, .13, .5);
		} else if (kind === 'coin') s.bell(v.out, v.t, 82 + n, .5, .5);
		else if (kind === 'pop') s.tone(v.out, v.t, 'sine', 420, 1500, .16, .6);
		else if (kind === 'boom') { s.thump(v.out, v.t, 90, 42, .2, .9); s.tone(v.out, v.t, 'triangle', 160, 480, .28, .4); }
		else if (kind === 'step') s.thump(v.out, v.t, 110, 55, .12, .5);
		else if (kind === 'puff') { s.hiss(v.out, v.t, 'bandpass', 2600, 500, 1.4, .28, .8); s.tone(v.out, v.t, 'sine', 700, 170, .28, .3); }
	} catch { /* A lost sound never breaks a frame. */ }
}

// An event is heard and laid on the ground once, whichever layer meets it first.
function meet(game, fx, own) {
	if (fx.met) return;
	fx.met = true;
	const [type, x, y, a, b, c] = fx.data, list = decals(game), at = fx.start;
	if (list.length > 60) list.splice(0, 20);
	if (type === 10) { say(game, 'strike', x, y); if (own) game.shake = Math.max(game.shake || 0, 3); }
	if (type === 13) list.push({ k: 'ash', x, y, at, own });
	if (type === 20) say(game, 'pop', x, y);
	if (type === 21 || type === 24) {
		list.push({ k: type === 24 ? 'big' : 'cake', x, y, at, type: a, own });
		say(game, c ? 'coin' : 'crunch', x, y, b);
		if (own) game.shake = Math.max(game.shake || 0, 2);
	}
	if (type === 30) { say(game, 'boom', x, y); if (own) game.shake = Math.max(game.shake || 0, 6); }
	if (type === 31) say(game, 'puff', x, y);
	if (type === 32) { list.push({ k: 'step', x, y, at, own }); say(game, 'step', x, y); if (own) game.shake = Math.max(game.shake || 0, 2.5); }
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

// --- The small ones and the giant
// Sheets of the big ones whose small copy may run around, by enemy type.
const BIG = ['bat', 'ghoul', 'wisp', 'skel', 'brute', 'boss', 'spitter', 'bloater', 'brood', 'ram', 'gunner', 'twin', 'twinhalf', 'sniper', 'shield', 'goldshade'];
const MINI = { 0: 2, 1: 0, 2: 4, 3: 1, 4: 3, 6: 5, 7: 6, 14: 1 }; // enemy type -> row of the strip
const mini = (type, mood, tm, seed) => 4 * (MINI[type] ?? 0) + (mood === 1 ? 2 : mood === 2 ? 3 : mood === 4 ? 0 : Math.floor(tm * (mood === 3 ? 5 : 13) + seed * .6) % 2);
const pop = u => (u < 1 ? 1 + Math.sin(u * Math.PI * 2.5) * .35 * (1 - u) : 1);
const each = (list, n, visit) => { for (let i = 0; i + n <= list.length; i += n) visit(...list.slice(i, i + n)); };

// The small ones are drawn above the ordinary crowd: in a thick pack they must not drown under grey bodies.
const raised = new WeakMap();
function raise(game, skin) {
	const list = raised.get(game) || [];
	raised.set(game, list);
	return { ...skin, hide: true, over(ctx, x, y, { foot, flip }) { if (list.length < 60) list.push({ ...skin, x, y: y + foot * skin.scale, flip }); } };
}
function minis(ctx, art, game) {
	const sheet = art.get('evo_alchemist_mini');
	for (const q of raised.get(game)?.splice(0) || []) {
		const s = q.gold ? statueSheet(sheet) : sheet, k = .5 * q.scale, mid = s.ch * k * .42;
		ctx.save();
		ctx.imageSmoothingEnabled = false;
		ctx.globalAlpha *= q.alpha;
		ctx.translate(q.x, q.y - mid);
		if (q.rot) ctx.rotate(q.rot);
		ctx.translate(0, mid);
		ctx.scale(q.sx, q.sy);
		blit(ctx, s, q.frame, 0, 0, k, q.flip);
		ctx.restore();
	}
}

function smallSkin(born, mood, type, id, tm, alpha) {
	const age = tm - born / 100;
	if (age < .16) { // the old body collapses in jelly wobbles
		const u = clamp(age / .16);
		return { calm: true, scale: 1 - .45 * u, sx: 1 + .35 * Math.sin(u * 9), sy: 1 - .3 * Math.sin(u * 9), alpha };
	}
	const k = pop((age - .16) / .45), hop = mood === 0 ? Math.abs(Math.sin(tm * 13 + id)) * 4 : mood === 1 ? Math.abs(Math.sin(tm * 22 + id)) * 7 : 0;
	return {
		calm: true, gold: mood === 4, sheet: 'evo_alchemist_mini', frame: mini(type, mood, tm, id), alpha, lift: hop,
		scale: 1.3, sx: k * (mood === 3 ? 1 + .08 * Math.sin(tm * 11) : 1), sy: (2 - k) * (mood === 3 ? 1 - .08 * Math.sin(tm * 11) : 1),
		rot: mood === 1 ? Math.sin(tm * 24 + id) * .16 : 0,
	};
}

export function skins({ renderer, game, row, extra, tm, own }, enemy, hero) {
	if (!extra) return;
	const art = renderer.sprites, alpha = own ? 1 : .7;
	const [, hot, , small, , giant, flats] = extra;
	if (art.get('evo_alchemist_mini')) each(small, 4, (id, born, mood, type) => {
		const skin = smallSkin(born, mood, type, id, tm, alpha);
		enemy(id, skin.sheet ? raise(game, skin) : skin);
	});
	const torch = art.get('evo_alchemist_torch');
	each(hot, 3, (id, end, kind) => {
		if (kind < 1) return;
		const age = 1 - (end / 100 - tm), tiny = kind > 1, leap = age < .26 ? Math.sin(clamp(age / .26) * Math.PI) * (tiny ? 16 : 26) : Math.abs(Math.sin(tm * 15 + id)) * 8;
		enemy(id, {
			calm: true, lift: leap, rot: Math.sin(tm * 19 + id) * .17, sx: age < .1 ? .8 : 1, sy: age < .1 ? 1.25 : 1,
			...(tiny ? { sheet: 'evo_alchemist_mini', frame: mini(kind - 2, 1), scale: 1.3 } : {}),
			over: (c, x, y, { flip, foot, h }) => {
				const f = (Math.floor(tm * 14) + id) % 4, size = tiny ? 26 : Math.max(44, h * 1.25);
				c.save();
				c.translate(x + (flip ? 1 : -1) * size * .16, y + foot - size * .42);
				if (flip) c.scale(-1, 1);
				stamp(c, torch, f, 0, 0, size, size, alpha);
				c.restore();
			},
		});
	});
	each(flats, 3, (id, end, kind) => {
		const left = end / 100 - tm;
		if (kind) { const u = 1 - left / .8, k = pop(clamp(u * 1.6)); enemy(id, { calm: true, sx: 1.12 * k, sy: .82 * (2 - k), alpha }); }
		else { const up = clamp(1 - left / .18); enemy(id, { calm: true, sx: 1.5 - .5 * up, sy: .28 + .72 * up, alpha }); }
	});
	if (!giant) return;
	const [from, until] = giant, left = until / 100 - tm;
	let k;
	if (from && left > 0) {
		const u = (tm - from / 100) / .32;
		k = u < 1 ? 1 + 1.05 * clamp(u) + Math.sin(clamp(u) * Math.PI * 2) * .3 : 2.05;
		if (left < .5) k = Math.floor(left * 14) % 2 ? 1.75 : 2.05;
	} else k = 1 + 1.05 * clamp(1 + left / .3) * (1 + .15 * Math.sin(left * 40)); // pf-f-f
	const beat = left > 0 ? Math.sin(tm * 17) * .035 : 0;
	hero(row[0], { scale: k, sx: 1 + beat, sy: 1 - beat, alpha: own ? 1 : .55 });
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
	const list = decals(game), cakes = art.get('evo_alchemist_mini'), ash = art.get('evo_alchemist_ash'), dust = art.get('evo_alchemist_stomp');
	for (const q of list) {
		const age = tm - q.at, life = LASTS[q.k];
		if (age < 0 || age >= life) continue;
		const a = (q.own ? 1 : .5) * clamp((life - age) / .35);
		if (q.k === 'ash') stamp(ctx, ash, age % .5 < .12 ? 1 : 0, q.x, q.y + 6, 30, 30, a);
		else if (q.k === 'step') stamp(ctx, dust, Math.min(3, Math.floor(age * 8)), q.x, q.y + 12, 128, 96, a);
		else { const u = clamp(age / .16), s = (q.k === 'big' ? 62 : 36) * (1.3 - .3 * u); stamp(ctx, cakes, 4 * (MINI[q.type] ?? 0) + 3, q.x, q.y + 8, s * (1.25 - .25 * u), s * (.6 + .4 * u), a); }
	}
	if (list.length && tm - list[0].at > 3) list.shift();
}

function front(ctx, art, view, alpha) {
	const { game, extra, prevExtra, t, tm } = view;
	if (!extra) return;
	minis(ctx, art, game);
	if (extra[0]) lizard(ctx, art, extra[0], tm, alpha, true);
	const flame = art.get('evo_alchemist_flame'), p = {};
	each(extra[1], 3, (id, end, kind) => {
		if (kind > 0 || !game.enemyPos(id, p)) return;
		const a = alpha * clamp((end / 100 - tm) / .3);
		if (kind) { stamp(ctx, flame, (Math.floor(tm * 12) + id) % 4, p.x, p.y - 8, 22, 30, a); return; }
		for (const j of [-1, 0, 1]) stamp(ctx, flame, (Math.floor(tm * 12) + j + 4) % 4, p.x + j * 13, p.y - 8 - (j ? 0 : 9), 30, 42, a);
	});
	for (const [id, kx, ky, type, mood, born] of extra[4]) {
		const old = prevExtra?.[4]?.find?.(q => q[0] === id), qx = old ? old[1] + (kx - old[1]) * t : kx, qy = old ? old[2] + (ky - old[2]) * t : ky;
		const sheet = pinkSheet(art.visual ? art.visual(BIG[type]) : art.get(BIG[type]));
		if (!sheet) continue;
		const age = tm - born / 100, size = 40 * pop(age / .5), hop = Math.abs(Math.sin(tm * (mood === 1 ? 22 : 13))) * 6 + Math.max(0, Math.sin(clamp(age / .4) * Math.PI)) * 40;
		stamp(ctx, sheet, Math.floor(tm * 10) % Math.min(4, sheet.walk || 1), qx, qy - 8 - hop, size, size * sheet.ch / sheet.cw, alpha, mood === 1 ? Math.sin(tm * 24) * .16 : 0);
	}
}

export function draw(view) {
	const { ctx, renderer, game, state, prev, extra, t, tm, layer, events, own, x, y } = view;
	const art = renderer.sprites, bottle = art.get('evo_quick'), splash = art.get('evo_tide');
	const alpha = own ? 1 : .6, pale = own ? 1 : .5;
	for (const fx of events) meet(game, fx, own);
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
		if (type >= 10) { flash(ctx, art, type, age, ex, ey, a, b, tm, pale, x, y); continue; }
		if (age >= .22) continue;
		const u = age / .22;
		if (type === 1) {
			const side = 58 - u * 32;
			stamp(ctx, bottle, 0, ex + (x + 24 - ex) * u, ey + (y - 47 - ey) * u, side, side, alpha * (1 - u));
		} else stamp(ctx, splash, 2, ex, ey, 32 + 28 * u, 32 + 28 * u, alpha * (1 - u));
	}
}

// A hoop of pink puffs. The middle is empty from the first frame, a boss and his marked blow stay in sight.
function clap(ctx, art, age, x, y, r, alpha) {
	if (age >= .4) return;
	const sheet = art.get('evo_alchemist_cloud'), u = 1 - (1 - age / .4) ** 3, out = clamp((.4 - age) / .16);
	for (let i = 0; i < 14; i++) {
		const a = i * Math.PI / 7 + .2, d = r * (.78 + .36 * u) + (i % 3) * 6, size = (76 - (i % 3) * 13) * (.45 + .55 * out) * clamp(.6 + age * 6);
		stamp(ctx, sheet, i % 4, x + Math.cos(a) * d, y + Math.sin(a) * d * .82, size, size, alpha);
	}
}

function flash(ctx, art, type, age, x, y, a, b, tm, alpha, hx, hy) {
	const strip = (key, life, w, h, dy = 0) => { if (age < life) stamp(ctx, art.get(key), Math.min(3, Math.floor(age / life * 4)), x, y + dy, w, h, alpha); };
	if (type === 10 && age < .3) {
		const u = age / .3, s = 70 + 70 * u;
		stamp(ctx, art.get('evo_alchemist_strike'), 0, x, y + 14 - s * .42, s, s, alpha * clamp((1 - u) * 2));
	} else if (type === 11 && age < .2) {
		const u = age / .2;
		stamp(ctx, art.get('evo_alchemist_glint'), 1, x + (a - x) * u, y + (b - y) * u - Math.sin(u * Math.PI) * 30, 30, 30, alpha, u * 6);
	} else if (type === 20) clap(ctx, art, age, x, y, a, alpha);
	else if (type === 22) strip('evo_alchemist_pop', .26, 60, 60, -8);
	else if (type === 21) strip('evo_alchemist_crunch', .24, 58, 58, -4);
	else if (type === 24) strip('evo_alchemist_crunch', .28, 96, 96, -6);
	else if (type === 23) strip('evo_alchemist_crunch', .34, 130, 130, -a * .5);
	else if (type === 30) strip('evo_alchemist_pop', .34, 160, 160, -20);
	else if (type === 31 && age < .45) {
		const u = age / .45;
		stamp(ctx, art.get('evo_alchemist_puff'), Math.min(3, Math.floor(u * 4)), hx - 26 - 34 * u, hy - 26, 96, 64, alpha, Math.PI + Math.sin(age * 40) * .2);
	}
}

export function status(id, { state, extra }) {
	if (id === 'fuel') return extra?.[0] ? 'ящерица' : state?.[4]?.length ? 'огонь' : (state?.[3]?.length || 0) > 16 ? 'наступи' : '';
	if (id === 'alchemistTiny') return extra?.[5]?.[0] ? 'великан' : extra?.[3]?.length || extra?.[4]?.length ? 'дави' : '';
	return '';
}
