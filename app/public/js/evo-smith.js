import { ENEMY_TYPES } from '/shared/content.js';
import { stamp } from './evo-sprites.js';

// #685, #687, #750. Rows are fixed geometry with times: every picture is replayed on the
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
// Where the second hammer is on its last half of the circle: the first has already left.
const second = q => q.length > 15 && [...q.slice(0, 6), ...q.slice(15)];
const left = q => q?.length > 9 ? q[9] / 1000 : Infinity;

function spinning(view, q, dirs, a, r, fast, size) {
	const { ctx, renderer, layer, x, y, tm } = view, art = renderer.sprites, side = q[2], age = tm - q[0] / 100;
	for (const arm of dirs) {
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
}

function flying({ ctx, renderer, layer, x, y, tm }, o, size) {
	if (layer !== 'front') return;
	const art = renderer.sprites, [at, x0, y0, x1, y1, ms] = o, t2 = at / 1000, k = (tm - t2) / (ms / 1000), dir = atan2(y1 - y0, x1 - x0);
	const b = clamp((tm - t2 - ms / 1000) / BACK), u = b * (.58 + .42 * b);
	if (b >= 1) return;
	const hx = x0 + (x1 - x0) * min(1, k) + (x - x1) * u, hy = y0 + (y1 - y0) * min(1, k) + (y - y1) * u;
	chain(ctx, art.get('evo_smith_link'), x, y - 6, hx - x, hy - y + 6, true, .7);
	if (k < 1) for (let i = 3; i > 0; i--) stamp(ctx, art.get('evo_smith_flame'), 0, hx - cos(dir) * i * 26, hy - sin(dir) * i * 26, 60, 40 - i * 7, .95 - i * .2, dir);
	sprite(ctx, art.get('evo_smith_hammer'), 1, hx, hy, k < 1 ? dir + PI / 2 + k * TAU : atan2(hy - y, hx - x) + PI / 2, size);
}

function whirl(view, q) {
	const { ctx, tm, own } = view;
	if (!q || tm < q[0] / 100) return;
	const size = (.84 + .16 * clamp((tm - q[0] / 100) / 1.5)) * min(1.25, q[5] / 100);
	ctx.save();
	ctx.globalAlpha *= own ? 1 : .42;
	if (tm < left(q)) {
		const { a, r, fast } = swing(q, tm), n = 1 + !!(q[4] & 2) + !!(q[4] & 4);
		spinning(view, q, Array.from({ length: n }, (_, i) => i * TAU / n), a, r, fast, size);
	} else {
		flying(view, q.slice(9, 15), size);
		const twin = second(q);
		if (twin && tm < left(twin)) {
			const { a, r, fast } = swing(twin, tm);
			spinning(view, twin, [0], a, r, fast, size);
		} else if (twin) flying(view, twin.slice(9, 15), size);
	}
	ctx.restore();
}

// --- «Сплеча» ---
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

// --- «Наковальня» ---
// The same numbers as heat() of server/evo-smith-anvil.js.
const HOLDS = 4, FLASH = .3;
const LAND = .16;
function anvil(view, q) {
	const { ctx, renderer, layer, tm, own } = view, sheet = renderer.sprites.get('evo_smith_anvil');
	const born = q ? tm - q[0] / 100 : -1;
	if (born < 0 || !sheet) return;
	const [, x, y, rang, heat] = q;
	const since = rang ? tm - rang / 100 : Infinity;
	const hot = max(0, heat - max(0, Math.ceil(since - HOLDS)));
	const drop = clamp(born / LAND), landed = born - LAND;
	const settle = landed >= 0 && landed < .14 ? sin(PI * landed / .14) * (1 - landed / .14) : 0;
	const recoil = since >= 0 && since < FLASH ? sin(since * 64) * (1 - since / FLASH) ** 2 : 0;
	ctx.save();
	ctx.globalAlpha *= own ? 1 : .5;
	if (layer === 'ground') {
		ctx.fillStyle = 'rgba(16,18,30,.5)';
		ctx.beginPath();
		ctx.ellipse(x, y + 11, 17 + 9 * drop, 4 + 4 * drop, 0, 0, TAU);
		ctx.fill();
	} else {
		ctx.imageSmoothingEnabled = false;
		ctx.translate(x + 2 * recoil, y + 14 - (1 - drop * drop) * 62);
		ctx.scale(.5 * (1 + .12 * settle + .05 * recoil), .5 * (1 - .22 * settle - .1 * recoil));
		const frame = min(sheet.frames - 1, hot);
		ctx.drawImage(sheet.img, frame * sheet.cw, 0, sheet.cw, sheet.ch, -sheet.ax, -sheet.ay, sheet.cw, sheet.ch);
	}
	ctx.restore();
}

const TRAVEL = .22, FLINCH = .085;
const ringSheets = ['evo_smith_ring', 'evo_smith_ring_copper', 'evo_smith_ring_orange', 'evo_smith_ring_gold', 'evo_smith_ring_hot'];
const ringLife = heat => .38 + .045 * heat;

// Справа от полного рисунка упакованы его уменьшенные копии.
// Берём ближайшую к плотности героев (два пикселя рисунка на единицу мира).
function ringStamp(ctx, sheet, phase, r, alpha) {
	if (!sheet || alpha <= 0) return;
	const big = sheet.ch;
	const level = max(0, min(Math.log2(big), round(Math.log2(big / (4 * r)))));
	const side = big >> level;
	const sx = phase * sheet.cw + (level ? big : 0);
	const sy = level ? big - 2 * side : 0;
	ctx.save();
	ctx.globalAlpha *= alpha;
	ctx.drawImage(sheet.img, sx, sy, side, side, -r, -r, 2*r, 2*r);
	ctx.restore();
}

function resonance({ renderer, ctx }, x, y, radius, heat, age) {
	const r = radius * min(1, age / TRAVEL);
	if (!r) return;
	const life = ringLife(heat);
	const decay = clamp((age - TRAVEL) / (life - TRAVEL));
	// Во всех трёх толщинах внешний край совпадает. Хвост и блики сходятся к нему.
	const crest = decay < .48 ? (renderer.lite ? 1 : 0) : 2;
	const next = decay < .48 ? 2 : 3;
	const blend = decay < .48 ? decay / .48 : clamp((decay - .48) / .41);
	// Последний полупрозрачный кадр должен пережить округление альфы у напарника.
	const fade = max(1 / 64, (1 - decay) ** .83);
	const art = renderer.sprites;
	const sheet = art.get(ringSheets[heat]) ?? art.get(ringSheets[0]) ?? art.get(ringSheets[4]);
	ctx.translate(x, y);
	ctx.imageSmoothingEnabled = false;
	ringStamp(ctx, sheet, crest, r, (1 - blend) * fade);
	ringStamp(ctx, sheet, next, r, blend * fade);
	if (!renderer.lite && decay > 0) {
		const size = 2 * r * (1.045 + .12 * decay);
		stamp(ctx, art.get('evo_smith_scale'), 0, 0, 0, size, size, .68 * sin(PI * decay));
	}
}

// Контакт измеряется от того же края тела, что и серверный удар.
// Дрожит только рисунок тела. Координаты врага и его предупреждений прежние.
export function smithRecoil(events, x, y, body) {
	let pulse = 0;
	for (const { data: [, cx, cy, radius], age } of events) {
		const distance = max(0, hypot(x - cx, y - cy) - body * .5);
		if (distance > radius) continue;
		const since = age - TRAVEL * distance / radius;
		if (since >= 0 && since < FLINCH) pulse = max(pulse, 1 - since / FLINCH);
	}
	return pulse;
}

// --- Bodies ---
const LIES = { ghoul: 0, skel: 1 };

function folk(view, visit) {
	const { game, tm, t, extra, prevExtra } = view, seen = new Map();
	for (const [i, list] of [prevExtra?.[3], extra?.[3]].entries()) {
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
	const { tm, own, extra } = view, base = { calm: true, alpha: own ? 1 : .8 };
	folk(view, (id, type, code, dir, u) => {
		const side = cos(dir) < 0 ? -1 : 1, wave = sin(tm * 14 + id);
		if (code === 1) { // head over heels
			const k = min(1, u / .28);
			enemy(id, { ...base, lift: sin(k * PI) * 34, rot: side * k * TAU * .92, scale: 1.12 });
		} else if (code === 2) {
			const hop = u < .2 ? sin(u / .2 * PI) * 7 : 0;
			enemy(id, LIES[type] !== undefined ? { ...base, sheet: 'evo_smith_down', frame: LIES[type], lift: hop, rot: wave * .09, scale: 1.12 }
				: { ...base, flipY: true, lift: hop, sy: .8, rot: wave * .12 });
		}
	});
	const q = extra?.[1], w = circle(view), pid = view.row[0];
	if (q && tm > q[0] / 100 && tm < q[1] / 100 + .1) {
		const k = (tm - q[0] / 100) / ((q[1] - q[0]) / 100);
		hero(pid, k < 1 ? { sy: 1 + .14 * sin(min(1, k * 1.4) * PI / 2), sx: .94, lift: 5 * sin(min(1, k) * PI) } : { sy: .82, sx: 1.12 });
	} else if (w && tm > w[0] / 100 && !(tm > left(w))) hero(pid, { rot: -cos(swing(w, tm).a) * .14, sy: 1.02, lift: 1 });
}

// --- Short events ---
const lifetimes = { 1: .19, 3: .25, 4: .25, 10: .95, 20: .6, 30: .5, 31: 1.2, 32: .35 };
const quake = (game, x, y, n) => { if (hypot(x - game.local.x, y - game.local.y) < 320) game.shake = max(game.shake, n); };

// The first sight of an event also sounds it, with the voices the game already has.
function sound({ game, row, own }, e) {
	if (e.heard) return;
	e.heard = true;
	const [kind, x, y, , n] = e.data, say = (...ev) => game.sound?.fx(ev, game), vol = own ? 0 : 1;
	if (kind === 10) say('dashcut', row[0]);
	else if (kind === 20) { say('boom', x, y, 60, 1 - vol); if (own) quake(game, x, y, 7); }
	else if (kind === 30) { say('anvil', x, y, n); if (own) quake(game, x, y, 6 + n); }
	else if (kind === 31) say('boom', x, y, 40, 2);
	else if (kind === 32) say('snap', x, y);
}

// The split runs from the blow as fast as on the server, stands open for a moment and closes.
const RUN = 1100, TILE = 70;
function splitting({ ctx, layer }, art, x, y, x2, y2, age, life) {
	const dx = x2 - x, dy = y2 - y, len = hypot(dx, dy) || 1, dir = atan2(dy, dx), n = max(2, round(len / TILE)), step = len / n;
	for (let i = 0; i < n; i++) {
		const d = (i + .5) * step, t = age - d / RUN;
		if (t < 0) break;
		const px = x + dx * d / len, py = y + dy * d / len;
		if (layer === 'ground') stamp(ctx, art.get('evo_smith_crack'), i === 0 ? 0 : i === n - 1 ? 3 : 1 + i % 2, px, py, step + 4, 34, clamp((life - age) / .4), dir);
		else if (t < .4) stamp(ctx, art.get('evo_smith_rocks'), min(2, floor(t / .4 * 3)), px, py - 14, 70, 50, 1);
	}
}

function event(view, e) {
	const { ctx, renderer, layer, own, x: hx, y: hy } = view, art = renderer.sprites, { data, age } = e;
	const [kind, x, y, radius, y2] = data, life = kind === 30 ? ringLife(y2) : lifetimes[kind];
	if (!life || age < 0 || age >= life) return;
	const u = age / lifetimes[kind], front = layer === 'front';
	const only = kind === 1 ? 'front' : kind === 20 || kind === 30 || kind === 31 ? '' : 'ground';
	if (only && only !== layer) return;
	sound(view, e);
	ctx.save();
	ctx.globalAlpha *= (own ? 1 : .4) * (kind === 30 && !front ? 1 : min(1, (1 - u) * 2));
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
		case 30: {
			const heat = y2;
			if (!front) {
				if (!renderer.lite && age < .2) {
					stamp(ctx, art.get('evo_smith_dust'), 0, x, y + 10, 46 + age * 230, 17 + age * 70, .45 * (1 - age / .2));
				}
				if (age > 0 && age < TRAVEL + FLINCH) renderer.smithWaves?.push(e);
				resonance(view, x, y, radius, heat, age);
			} else if (age < (renderer.lite ? .12 : .27)) {
				const k = min(2, floor(age / .075)), w = 68 + heat * 6, h = w * 80 / 124;
				stamp(ctx, art.get('evo_smith_sparks'), k, x, y - 22 - h / 2, w, h, 1 - .35 * u);
			}
			break;
		}
		case 31: splitting(view, art, x, y, radius, y2, age, life); break;
		case 32: {
			const landing = age - LAND;
			if (landing < 0) break;
			if (own && !renderer.lite && !e.landed) {
				e.landed = true;
				quake(view.game, x, y, 3);
			}
			const k = landing / (life - LAND);
			if (!renderer.lite) stamp(ctx, art.get('evo_smith_dust'), 0, x, y + 12, 44 + k * 62, 16 + k * 20, .8 * (1 - k));
			burst(x, y + 14, 58 + k * 22, k);
			break;
		}
	}
	ctx.restore();
}

export function draw(view) {
	const { ctx, layer, state, prev, extra, prevExtra, t, tm, events } = view;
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
	const iron = pick(2), before = prevExtra?.[2];
	// Следующий снимок может показать жар от удара, до которого ещё не дошли часы отрисовки.
	anvil(view, t < 1 && before && before[0] === iron?.[0] && iron[3] / 100 > tm ? before : iron);
	if (layer === 'front') {
		if (state) for (const q of state) if (!idle(q)) hammer(view, q, state.length > 3);
		if (prev && t < 1) for (const q of prev) {
			if (!idle(q) && !state?.some(o => o[0] === q[0] && o[3] === q[3] && o[4] === q[4])) hammer(view, q, false);
		}
	}
	for (const e of events ?? []) event(view, e);
}

export function status(id, { extra }) {
	const q = extra?.[0], iron = extra?.[2];
	switch (id) {
		case 'whirl': return q ? q.length > 9 ? 'в гущу' : 'крутится' : '';
		case 'smithTwin': return q ? 'оба в деле' : '';
		case 'smithBlow': return extra?.[1] ? 'удар' : '';
		case 'smithAnvil': return iron ? 'стоит' : '';
		case 'smithHeat': return iron?.[4] ? 'горяча' : '';
	}
	return '';
}
