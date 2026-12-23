import { ENEMY_TYPES } from '/shared/content.js';
import { stamp } from './evo-sprites.js';

// #685, #687. Rows are fixed geometry with times: every picture is replayed on the
// presentation clock, the grip follows the rendered player.
const TAU = Math.PI * 2, { sin, cos, abs, min, max, hypot, atan2, floor, round, PI } = Math;
const clamp = v => max(0, min(1, v));

function sprite(ctx, sheet, frame, x, y, angle, scale, squash = 1) {
	if (!sheet) return;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.translate(x, y);
	ctx.rotate(angle);
	const { img, cw, ch, ax, ay } = sheet;
	ctx.scale(scale, scale * squash);
	ctx.drawImage(img, frame * cw, 0, cw, ch, -ax, -ay, cw, ch);
	ctx.restore();
}

function chain(ctx, sheet, x, y, dx, dy, taut, scale) {
	const len = hypot(dx, dy);
	if (!sheet || len < 20) return;
	const n = Math.ceil(len / (22 * scale));
	const sag = taut ? 0 : min(24, len * .14);
	for (let i = 1; i < n; i++) {
		const f = i / n;
		const bow = 4 * f * (1 - f) * sag;
		const a = atan2(dy + 4 * sag * (1 - 2*f), dx) + (i % 2 ? .18 : -.18);
		sprite(ctx, sheet, taut ? 1 : 0, x + dx * f, y + dy * f + bow, a, scale);
	}
}

// The ordinary throw.
function hammer({ ctx, renderer, x, y, own, tm }, q, dense) {
	const [born, ox, oy, ex, ey, flags, size] = q;
	const age = tm - born / 100;
	if (age < 0) return;
	const main = flags & 16, side = flags & 2;
	const sx = flags & 1 ? x : ox, sy = flags & 1 ? y : oy;
	const dx = ex - ox, dy = ey - oy;
	const out = max(.22, hypot(dx, dy) / 811);
	const turn = age - out - .23;
	if (turn > .34) return;
	const dir = atan2(dy, dx);
	const u = min(1, age / out);
	const back = max(0, turn / .34);
	const k = back * (.58 + .42 * back);
	const hx = ox + dx * u + (sx - ex) * k;
	const hy = oy + dy * u + (sy - ey) * k;
	const lean = atan2(hy - sy, hx - sx);
	const art = renderer.sprites;
	const strong = main && !side;
	ctx.save();
	ctx.globalAlpha *= (main ? side ? .72 : 1 : dense ? .36 : .6) * (own ? 1 : .42);
	chain(ctx, art.get('evo_smith_link'), sx, sy, hx - sx, hy - sy, turn >= 0, strong ? .68 : .5);
	// The anchor is the striking face, not the midpoint of the handle.
	const a = (turn >= 0 ? lean : dir) + PI / 2 + (u - 1) * TAU;
	const hot = turn >= 0 || (flags & 8);
	sprite(ctx, art.get('evo_smith_hammer'), hot ? 1 : 0, hx, hy, a, (strong ? .72 : .5) * size / 100);
	ctx.restore();
}

// --- «Раскрутка» ---
// The same formulas as reach() and heading() of server/evo-smith-whirl.js.
const TURN = .9, GROW = 1.5, FULL = 172, RIPE = 126, SNAP = .12, BACK = .34, W = TAU / TURN;
function swing(q, tm) {
	const t0 = q[0] / 100, r0 = q[3], side = q[2];
	const t = max(0, tm - t0), grown = RIPE + (FULL - RIPE) * clamp((t - SNAP) / GROW);
	const r = r0 + (grown - r0) * min(1, t / SNAP);
	const t1 = q.length > 6 ? q[6] / 1000 : Infinity;
	const a = tm > t1 ? q[7] / 1000 + q[8] / 1000 * (tm - t1) : q[1] / 1000 + side * W * t;
	return { a, r, fast: tm > t1 ? abs(q[8] / 1000) / W : 1 };
}
// The newest row may have begun, or changed its pace, after the moment on the screen.
function circle({ extra, prevExtra, t, tm }) {
	const a = extra?.[0] || null, b = t < 1 ? prevExtra?.[0] || null : null;
	return a && (!b || a[0] / 100 <= tm && !(a.length > 6 && a[6] / 1000 > tm)) ? a : b;
}
function whirl(view, q) {
	const { ctx, renderer, layer, x, y, tm, own } = view, art = renderer.sprites;
	if (!q || tm < q[0] / 100) return;
	const t2 = q.length > 9 ? q[9] / 1000 : Infinity, size = (.84 + .16 * clamp((tm - q[0] / 100) / 1.5)) * min(1.25, q[5] / 100);
	ctx.save();
	ctx.globalAlpha *= own ? 1 : .42;
	if (tm < t2) {
		const { a, r, fast } = swing(q, tm), side = q[2], age = tm - q[0] / 100;
		for (const arm of q[4] & 2 ? [0, PI] : [0]) {
			const dir = a + arm, hx = x + cos(dir) * r, hy = y + sin(dir) * r;
			if (layer === 'ground') {
				// Turf torn up along the last third of the circle.
				for (let i = 1; i < 5; i++) {
					const b = dir - side * i * .42;
					if (age * W * fast < i * .42) break;
					stamp(ctx, art.get('evo_smith_dust'), 0, x + cos(b) * r, y + sin(b) * r + 12, 46 - i * 7, 34 - i * 5, .55 - i * .1, 0);
				}
				continue;
			}
			// A burning tail, a chain of tongues laid along the arc.
			const tail = min(5, floor(age * W / .24));
			for (let i = tail; i > 0; i--) {
				const b = dir - side * (.12 + i * .235 * fast), s = 1 - i * .13;
				ctx.save();
				ctx.translate(x + cos(b) * r, y + sin(b) * r);
				ctx.rotate(b + side * PI / 2);
				ctx.scale(1, side);
				stamp(ctx, art.get('evo_smith_flame'), 0, 0, 0, 62 * fast ** .4, 36 * s, .95 - i * .15);
				ctx.restore();
			}
			chain(ctx, art.get('evo_smith_link'), x, y - 6, hx - x, hy - y + 6, true, .7);
			sprite(ctx, art.get('evo_smith_hammer'), 1, hx, hy, dir + PI / 2 + side * .5, size);
		}
	} else if (layer === 'front') {
		const [x0, y0, x1, y1, ms] = q.slice(10), k = (tm - t2) / (ms / 1000), dir = atan2(y1 - y0, x1 - x0);
		const b = clamp((tm - t2 - ms / 1000) / BACK), u = b * (.58 + .42 * b);
		if (b < 1) {
			const hx = x0 + (x1 - x0) * min(1, k) + (x - x1) * u, hy = y0 + (y1 - y0) * min(1, k) + (y - y1) * u;
			chain(ctx, art.get('evo_smith_link'), x, y - 6, hx - x, hy - y + 6, true, .7);
			if (k < 1) for (let i = 3; i > 0; i--) stamp(ctx, art.get('evo_smith_flame'), 0, hx - cos(dir) * i * 26, hy - sin(dir) * i * 26, 60, 40 - i * 7, .95 - i * .2, dir);
			sprite(ctx, art.get('evo_smith_hammer'), 1, hx, hy, k < 1 ? dir + PI / 2 + k * TAU : atan2(hy - y, hx - x) + PI / 2, size);
		}
	}
	ctx.restore();
}

// --- «По уши» ---
function slam({ ctx, renderer, layer, x, y, tm, own }, q) {
	if (!q || layer !== 'front') return;
	const [t0, hit, cx, cy, fx, fy] = q, k = (tm - t0 / 100) / ((hit - t0) / 100);
	if (k < 0 || k > 1.1) return;
	const up = clamp(k / .5), down = clamp((k - .5) / .5) ** 2;
	const tx = x + fx * (1 - up), ty = y + fy * (1 - up) - 84 * sin(up * PI / 2);
	ctx.save();
	ctx.globalAlpha *= own ? 1 : .42;
	sprite(ctx, renderer.sprites.get('evo_smith_hammer'), 1, tx + (cx - tx) * down, ty + (cy - ty) * down - sin(down * PI) * 26, PI * (1 + (1 - up) * .8) * (cx < x ? -1 : 1), .8 + .55 * up);
	ctx.restore();
}

// --- «Гармошка» ---
// How much of a hero stands behind the anvil: 0 to 1, over a soft edge.
function hides({ game }, x, foot, w, h) {
	let most = 0;
	for (const [pid] of game.view.b.p) {
		const p = game.playerPos(pid, {});
		if (p) most = max(most, clamp(min(w / 2 + 16 - abs(p.x - x), foot - p.y + 40, p.y + 8 - foot + h) / 18));
	}
	return most;
}
function anvil(view, q, now) {
	const { ctx, renderer, layer, tm, own } = view;
	if (!q) return;
	const [hop, land, fx, fy, tx, ty, n, flags] = q, s = tm - hop / 100;
	if (s < 0) return;
	const wait = flags & 2, done = flags & 1, long = (land - hop) / 100;
	let k = clamp(s / long), lift = 0, sx = 1, sy = 1, px = fx, py = fy, alpha = 1;
	if (!n) { px = tx; py = ty; lift = 330 * (1 - clamp((k - .42) / .58) ** 1.6); alpha = clamp((k - .4) * 8); sy = 1.18; sx = .9; }
	else if (done) { k = clamp((k - .3) / .7); lift = k * k * 420; alpha = 1 - clamp(k * 1.6 - .5); sy = 1 + k * .3; }
	else if (!wait) {
		const go = clamp((s - .12) / (long - .12));
		px = fx + (tx - fx) * go;
		py = fy + (ty - fy) * go;
		lift = min(150, 74 + hypot(tx - fx, ty - fy) * .28) * sin(PI * go);
		sy = 1 + .16 * abs(cos(PI * go)) * (go > 0 ? 1 : 0);
		sx = 2 - sy;
	}
	if (n && s < .14) { const p = 1 - s / .14; sy = 1 - .4 * p; sx = 1 + .28 * p; lift = 0; }
	ctx.save();
	ctx.globalAlpha *= own ? 1 : .45;
	if (layer === 'ground') {
		const near = !n ? k : 1 - lift / 480;
		ctx.fillStyle = 'rgba(24,28,66,.55)';
		ctx.beginPath();
		ctx.ellipse(px, py + 8, max(4, 56 * near), max(2, 24 * near), 0, 0, TAU);
		ctx.fill();
	} else {
		const sheet = renderer.sprites.get('evo_smith_anvil');
		if (sheet && alpha > 0) {
			ctx.globalAlpha *= alpha * (1 - .6 * hides(view, px, py + 14 - lift, sheet.cw * sx, sheet.ch * sy));
			ctx.translate(px + (wait ? sin(now * 40) * 1.2 : 0), py + 14 - lift);
			ctx.rotate(n && !done && !wait ? sin(s / long * PI) * .22 * Math.sign(tx - fx || 1) : 0);
			ctx.scale(sx, sy);
			ctx.imageSmoothingEnabled = false;
			ctx.drawImage(sheet.img, (n && s < .3 ? 1 : 0) * sheet.cw, 0, sheet.cw, sheet.ch, -sheet.cw / 2, -sheet.ch, sheet.cw, sheet.ch);
		}
	}
	ctx.restore();
}

// --- Bodies ---
const KIND = { ghoul: 0, skel: 1, bat: 2, wisp: 3 };
const LIES = { ghoul: 14, skel: 15 }, FACE = { ghoul: 12, skel: 13 }, SITS = { ghoul: 6, skel: 7 }, PULLS = { ghoul: 4, skel: 5 };
const spring = u => 1 + .5 * Math.exp(-u * 9) * sin(u * 34);

function folk(view, visit) {
	const { game, tm, t, extra, prevExtra } = view, seen = new Map();
	for (const [i, list] of [prevExtra?.[4], extra?.[4]].entries()) {
		if (!list || !i && t >= 1) continue;
		for (let j = 0; j < list.length; j += 2) {
			const at = list[j + 1] % 1e6 / 100;
			if (i && at > tm + .02 && seen.has(list[j])) continue;
			seen.set(list[j], [floor(list[j + 1] / 1e6), at]);
		}
	}
	const b = game.view.b;
	for (const [id, [head, at]] of seen) {
		const k = b.eIdx.get(id);
		if (k !== undefined) visit(id, ENEMY_TYPES[b.e[k + 1]], head >> 4, (head & 15) / 16 * TAU, max(0, tm - at));
	}
}

export function skins(view, enemy, hero) {
	const { renderer, tm, own, extra } = view, art = renderer.sprites;
	const base = { calm: true, alpha: own ? 1 : .8 };
	folk(view, (id, type, code, dir, u) => {
		const kind = KIND[type] ?? 4, side = cos(dir) < 0 ? -1 : 1, tiny = kind === 2 || kind === 3;
		const wave = sin(tm * 14 + id);
		const sing = (k, size) => (ctx, x, y) => stamp(ctx, art.get('evo_smith_note'), id % 2, x + sin(k * 5 + id) * 9, y - 26 - k * 30, size, size, (own ? 1 : .5) * min(1, (1 - k) * 2.5));
		let skin;
		switch (code) {
			case 1: { // head over heels
				const k = min(1, u / .28);
				skin = { lift: sin(k * PI) * 34, rot: side * k * TAU * .92, scale: 1.12 };
				break;
			}
			case 2: {
				const hop = u < .2 ? sin(u / .2 * PI) * 7 : 0;
				skin = LIES[type] ? { sheet: 'evo_smith_top', frame: LIES[type], lift: hop, rot: wave * .09, scale: 1.12 }
					: { flipY: true, lift: hop, sy: .8, rot: wave * .12 };
				break;
			}
			case 3: {
				const k = min(1, u / .2);
				skin = FACE[type] ? k < .6 ? { rot: side * k * 1.6, lift: sin(k * PI) * 14 } : { sheet: 'evo_smith_top', frame: FACE[type], scale: 1.12, sy: spring(max(0, u - .12)) }
					: { rot: side * k * 1.9, sy: .85, lift: sin(k * PI) * 10 };
				break;
			}
			case 4:
				skin = SITS[type] ? { sheet: 'evo_smith_dance', frame: SITS[type], sy: spring(u), rot: wave * .04, scale: 1.3 } : { sy: .7 * spring(u), sx: 1.15 };
				break;
			case 5: {
				const row = kind < 2 ? [kind * 4, 4] : [kind === 2 ? 8 : 10, 2], n = round(dir / TAU * 16), fat = 1 + .16 * n, wide = (u < .8 ? 150 : 122) * fat;
				const crack = n ? Math.exp(-u * 5) : 0; // the lash throws it up
				skin = { sheet: kind < 4 ? 'evo_smith_top' : undefined, flipY: kind > 3, frame: row[0] + floor(tm * 18) % row[1], flip: false,
					scale: 2.3 * fat, lift: 9 + 4 * sin(tm * 9) + (n && u < .36 ? sin(u / .36 * PI) * 38 : 0), rot: sin(tm * 6) * .13, sy: 1 + crack * .35 * cos(u * 30),
					under: (ctx, x, y, { foot }) => stamp(ctx, art.get('evo_smith_wind'), floor(tm * 15) % 3, x, y + foot + 6, wide, wide * .53, own ? .95 : .5) };
				break;
			}
			case 6: {
				const blink = (tm * 1.3 + id * .37) % 1 < .16, pulled = dir > 1;
				const drop = u < .16 ? 1.5 - u / .16 * .7 : 1 + .2 * Math.exp(-(u - .16) * 9) * cos((u - .16) * 40);
				skin = kind < 4 ? { sheet: 'evo_smith_nail', frame: kind + (blink ? 4 : 0), scale: 1.42, flip: false,
					sy: pulled ? 1.12 + .2 * sin(tm * 12.6) : drop, rot: pulled ? sin(tm * 25) * .05 : u < 1.2 ? sin(u * 30) * .08 * (1.2 - u) : 0 } : { sy: .5 };
				break;
			}
			case 7: {
				const heave = sin(tm * 12.6), to = cos(dir + PI) < 0;
				skin = PULLS[type] ? { sheet: 'evo_smith_dance', frame: PULLS[type], flip: to, rot: (to ? 1 : -1) * (.05 + .13 * heave), scale: 1.35 }
					: { flip: to, rot: (to ? 1 : -1) * .3 * heave, sx: 1.2, sy: .9 };
				break;
			}
			case 8: {
				const k = min(1, u / .5);
				skin = { lift: sin(k * PI) * 92, rot: side * k * TAU * 1.9, scale: 1.8 };
				break;
			}
			case 9: {
				const k = u < .1 ? .35 : spring(u - .1), open = sin(tm * 11 + id) > 0;
				skin = kind < 4 ? { sheet: 'evo_smith_accordion', frame: kind * 4 + (u > .45 && open ? 1 : 0), scale: 1.42, sy: k * (1 + .08 * sin(tm * 22 + id)), sx: u < .1 ? 1.4 : 1 } : { sy: .5 * k, sx: 1.3 };
				break;
			}
			case 10: {
				const step = tm * 7 + id * .3, note = (tm * 1.1 + id * .37) % 1;
				skin = { sheet: kind < 4 ? 'evo_smith_accordion' : undefined, frame: kind * 4 + 2 + floor(step) % 2, scale: 1.42, lift: abs(sin(step * PI)) * 6, sy: 1 + .12 * sin(step * TAU), over: sing(note, 24) };
				break;
			}
			case 11: {
				const beat = tm * 3.6 + id * .13, hop = abs(sin(beat * PI)), a = floor(beat) % 2;
				skin = kind < 2 ? { sheet: 'evo_smith_dance', frame: kind * 2 + a, lift: hop * 7, sy: .92 + .14 * hop, scale: 1.5, flip: false }
					: tiny ? { lift: 8 + hop * 8, rot: sin(beat * PI) * .7, flip: !!a } : { lift: hop * 5, rot: (a ? 1 : -1) * .1 };
				skin.over = sing((tm * .9 + id * .37) % 1, 18);
				break;
			}
		}
		if (skin) enemy(id, { ...base, ...skin });
	});
	const q = extra?.[1], w = circle(view), pid = view.row[0];
	if (q && tm > q[0] / 100 && tm < q[1] / 100 + .1) {
		const k = (tm - q[0] / 100) / ((q[1] - q[0]) / 100);
		hero(pid, k < 1 ? { sy: 1 + .14 * sin(min(1, k * 1.4) * PI / 2), sx: .94, lift: 5 * sin(min(1, k) * PI) } : { sy: .82, sx: 1.12 });
	} else if (w && tm > w[0] / 100 && !(w.length > 9 && tm > w[9] / 1000)) hero(pid, { rot: -cos(swing(w, tm).a) * .14, sy: 1.02, lift: 1 });
}

// --- Short events ---
const lifetimes = { 1: .19, 3: .25, 4: .25, 10: .95, 11: .2, 20: .6, 21: .4, 22: .4, 23: .3, 30: .5, 31: .4, 40: .6, 41: .45, 42: .35 };
const quake = (game, x, y, n) => { if (hypot(x - game.local.x, y - game.local.y) < 320) game.shake = max(game.shake, n); };

// The first sight of an event also sounds it, with the voices the game already has.
function sound({ game, row, own }, e) {
	if (e.heard) return;
	e.heard = true;
	const [kind, x, y] = e.data, say = (...ev) => game.sound?.fx(ev, game), vol = own ? 0 : 1;
	if (kind === 10) say('dashcut', row[0]);
	else if (kind === 11) say('wire', x, y, x, y, 1);
	else if (kind === 20) { say('boom', x, y, 60, 1 - vol); if (own) quake(game, x, y, 7); }
	else if (kind === 30) say('boom', x, y, 40, 1);
	else if (kind === 31 || kind === 23) say('snap', x, y);
	else if (kind === 40) { say('boom', x, y, 60, 2); say('icesh', x, y); if (own) quake(game, x, y, 6); }
	else if (kind === 41) say('react', 3, x, y);
	else if (kind === 42 || kind === 22) say('shard', x, y);
}

function event(view, e) {
	const { ctx, renderer, layer, own, x: hx, y: hy } = view, art = renderer.sprites, { data, age } = e;
	const [kind, x, y, radius, y2] = data, life = lifetimes[kind];
	if (!life || age < 0 || age >= life) return;
	const u = age / life, front = layer === 'front';
	const only = kind === 1 || kind === 11 || kind >= 22 && kind !== 40 ? 'front' : kind === 20 || kind === 40 || kind === 21 ? '' : 'ground';
	if (only && only !== layer) return;
	sound(view, e);
	ctx.save();
	ctx.globalAlpha *= (own ? 1 : .4) * min(1, (1 - u) * 2);
	const burst = (px, py, w, k) => stamp(ctx, art.get('evo_smith_clods'), min(2, floor(k * 3)), px, py - w * .1, w, w);
	switch (kind) {
		case 1: sprite(ctx, art.get('evo_smith_hit'), 0, x, y, .5 * u, .57); break;
		case 4:
			ctx.globalAlpha *= .7;
			sprite(ctx, art.get('evo_smith_tremor'), 1, x, y, 0, radius / 92);
			break;
		case 3: sprite(ctx, art.get('evo_smith_hit'), 0, x, y, 0, radius / 31); break;
		case 10: { // the furrow behind the thrown hammer
			const dx = radius - x, dy = y2 - y, len = hypot(dx, dy) || 1;
			for (let d = 24; d < len; d += 40) {
				const k = (age - d / 900) / .5;
				if (k > 0 && k < 1) burst(x + dx * d / len, y + dy * d / len, 58 + 18 * (d / len), k);
			}
			break;
		}
		case 11: { // the chain cracks over the top like a whip
			const k = min(1, u * 2.4), n = 16, dx = x - hx, dy = y - hy;
			const link = art.get('evo_smith_link');
			for (let i = 1; i <= n; i++) {
				const f = i / n * k, bow = sin(f * PI * 2) * 34 * (1 - k * .7);
				const l = hypot(dx, dy) || 1;
				sprite(ctx, link, 1, hx + dx * f - dy / l * bow, hy + dy * f + dx / l * bow, atan2(dy, dx) + (i % 2 ? .3 : -.3), .8);
			}
			if (k >= 1) sprite(ctx, art.get('evo_smith_hit'), 0, x, y - 14, u * 2, 1.1);
			break;
		}
		case 20:
			if (!front) {
				sprite(ctx, art.get('evo_smith_tremor'), u < .5 ? 0 : 1, x, y + 6, 0, radius / 78 * (.7 + .3 * min(1, u * 5)), .72);
				if (age > .1) burst(x, y, radius * 2.5, .34 + u * .66);
			} else {
				if (age < .1) burst(x, y - 8, radius * 1.7, 0);
				// Stuck for a blink, then back to the hand, unless it is already swinging again (events wait for a snapshot).
				if (age < .3 && view.hammerAt < view.tm - age - .12) {
					const b = clamp((age - .12) / .18);
					sprite(ctx, art.get('evo_smith_hammer'), 1, x + (hx - x) * b, y + 6 + (hy - y) * b, PI * (1 - b * .5) * (x < hx ? -1 : 1), 1.35 - .6 * b);
				}
			}
			break;
		case 21: burst(x, y, 70, u); break;
		case 22: burst(x, y, 62, u); break;
		case 23: burst(x, y + 6, 40, u); break;
		case 30: burst(x, y, 104, u); break;
		case 31: burst(x, y + 6, 110, u); break;
		case 40:
			if (!front) burst(x, y + 6, radius * 2.7 * (.7 + .3 * min(1, u * 3)), .34 + u * .66);
			else if (age < .1) burst(x, y + 12, radius * 1.9, 0);
			break;
		case 41: stamp(ctx, art.get('evo_smith_note'), 2, x, y - 22 - 16 * u, 66 + 18 * u, 66 + 18 * u); break;
		case 42: stamp(ctx, art.get('evo_smith_note'), 0, x + (radius - x) * u, y - 24 + (y2 - y) * u - sin(u * PI) * 30, 34, 34); break;
	}
	ctx.restore();
}

export function draw(view) {
	const { ctx, renderer, game, layer, state, prev, extra, prevExtra, t, tm, now, events, own } = view;
	const art = renderer.sprites;
	// The newest row may have begun after the moment on the screen.
	const pick = i => {
		const a = extra?.[i] || null, b = t < 1 ? prevExtra?.[i] || null : null;
		return a && (!b || a[0] / 100 <= tm) ? a : b;
	};
	const ring = circle(view), blow = pick(1);
	// There is one hammer: while two snapshots overlap, only its newest deed is drawn.
	const from = [ring?.[0] ?? 0, blow?.[0] ?? 0];
	for (const q of [...state ?? [], ...prev ?? []]) if (q[5] & 16 && !(q[5] & 2) && q[0] / 100 <= tm) from.push(q[0]);
	const last = max(...from), moves = ring || blow;
	if (ring?.[0] === last) whirl(view, ring);
	if (blow?.[0] === last) slam(view, blow);
	const idle = q => moves && q[5] & 16 && !(q[5] & 2) && q[0] < last;
	view.hammerAt = last / 100;
	anvil(view, pick(2), now);
	const spark = pick(3), boss = spark && game.enemyPos(spark[0], {});
	if (boss && layer === 'front') {
		const a = tm * 3.1, x = boss.x + cos(a) * 58, y = boss.y + sin(a) * 34;
		stamp(ctx, art.get('evo_smith_wind'), floor(tm * 15) % 3, x, y + 24, 84, 44, own ? .9 : .4);
		stamp(ctx, art.get('evo_smith_spark'), 0, x, y, 72 * (sin(tm * 22) > 0 ? 1 : .84), 72, own ? 1 : .45, sin(tm * 9) * .2);
	}
	if (layer === 'front') {
		if (state) for (const q of state) if (!idle(q)) hammer(view, q, state.length > 3);
		if (prev && t < 1) for (const q of prev) {
			if (!idle(q) && !state?.some(o => o[0] === q[0] && o[3] === q[3] && o[4] === q[4])) hammer(view, q, false);
		}
	}
	for (const e of events ?? []) event(view, e);
}

export function status(id, { extra }) {
	const n = code => { let k = 0; const l = extra?.[4] || []; for (let i = 1; i < l.length; i += 2) k += floor(l[i] / 16e6) === code; return k; };
	switch (id) {
		case 'whirl': return extra?.[0] ? extra[0].length > 9 ? 'в гущу' : 'крутится' : '';
		case 'smithTop': return n(5) || extra?.[3] ? 'вертится' : '';
		case 'smithNails': return n(6) ? 'вбиты' : '';
		case 'smithTurnip': return n(7) ? 'тянут' : '';
		case 'smithAccordion': return extra?.[2] ? 'скачет' : n(9) ? 'пищат' : '';
		case 'smithDance': return n(10) ? 'играют' : '';
	}
	return '';
}
