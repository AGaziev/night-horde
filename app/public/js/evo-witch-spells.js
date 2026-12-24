// #752. The flight, the witch's circle and the toad. Everything lasting is read from the row,
// events only add a swing, dust and sound, so a lost one never breaks the picture.
import { P } from './game.js';
import { stamp } from './evo-sprites.js';

const TAU = Math.PI * 2, FOOT = 13, RIDE = .8, STEP = 24;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const arc = k => 4 * k * (1 - k); // 0 → 1 → 0
const mix = (a, b, k) => a + (b - a) * k;
const FLIGHT = 0, CIRCLE = 1, TOAD = 2;
const SIZE = [1, 1.35, 1.8, 2.1];

function shade(ctx, x, y, r, a = .38) {
	ctx.fillStyle = `rgba(0,0,0,${a})`;
	ctx.beginPath();
	ctx.ellipse(x, y, r, r * .42, 0, 0, TAU);
	ctx.fill();
}

// `foot` keeps the lower edge in place while the picture is squashed.
function put(ctx, art, frame, x, foot, scale, flip = false, alpha = 1, rot = 0, sx = 1, sy = 1) {
	if (!art || alpha <= 0) return;
	const w = art.cw * scale * sx, h = art.ch * scale * sy;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= Math.min(1, alpha);
	ctx.translate(x, foot);
	if (rot) { ctx.translate(0, -h * .5); ctx.rotate(rot); ctx.translate(0, h * .5); }
	ctx.drawImage(flip ? art.flip : art.img, frame * art.cw, 0, art.cw, art.ch, -w / 2, -h, w, h);
	ctx.restore();
}

// What the picture remembers between frames: the walked path and the flown one.
const memory = new WeakMap();
function recall(v) {
	let byGame = memory.get(v.game);
	if (!byGame) memory.set(v.game, byGame = new Map());
	const pid = v.row[P.pid];
	let m = byGame.get(pid);
	if (!m) byGame.set(pid, m = { path: [], air: [] });
	const { x, y, tm } = v, last = m.path.at(-1);
	if (last && (Math.hypot(last.x - x, last.y - y) > 160 || tm < last.at)) m.path.length = m.air.length = 0;
	const d = last ? Math.hypot(last.x - x, last.y - y) : Infinity;
	if (d >= STEP) m.path.push({ x, y, at: tm, n: (last?.n ?? 0) + 1 });
	while (m.path.length && tm - m.path[0].at > 12) m.path.shift();
	const q = v.extra?.[FLIGHT];
	if (q && tm < q[1] / 100) m.air.push({ x, y, at: tm });
	while (m.air.length && tm - m.air[0].at > .34) m.air.shift();
	return m;
}

// ---------------------------------------------------------------- bodies

export function skins(v, enemy, hero) {
	const { renderer, game, row, tm, extra, events, own } = v, q = extra?.[FLIGHT];
	for (const { data, age } of events) {
		if (data[0] !== 52 || !data[4] || age > .28) continue;
		const k = age / .28, side = Math.cos(data[3] / 100) < 0 ? -1 : 1;
		enemy(data[4], { calm: true, lift: arc(k) * 15, rot: side * arc(k) * .45 });
	}
	if (!q || tm > q[1] / 100 + .05) return;
	const pid = row[P.pid], meta = game.meta(pid), art = renderer.sprites.tinted('evo_witch_ride', meta.color);
	if (!art) return;
	const up = clamp((tm - q[0] / 100) / .1), left = q[1] / 100 - tm, lift = 20 * up * clamp(left / .1 + .35) + Math.sin(tm * 12) * 1.5;
	hero(pid, {
		hide: true, lift, name: 34,
		under: (ctx, x, y) => shade(ctx, x, y + lift + FOOT, 21, .42),
		over: (ctx, x, y, { fx, fy }) => {
			const flip = fx < -.05, tilt = clamp(fy * .6, -.6, .6) * (flip ? -1 : 1);
			const frame = left < .12 || up < 1 ? 3 : Math.floor(tm * 12) % 3, foot = y + 26;
			if (meta.hat) {
				ctx.save();
				ctx.translate(x, foot - art.ch * RIDE * .5);
				ctx.rotate(tilt);
				renderer.drawHat(ctx, art, frame, 0, art.ch * RIDE * .5, RIDE, flip, meta, tm, pid);
				ctx.restore();
			}
			put(ctx, art, frame, x, foot, RIDE, flip, 1, tilt);
			if (own) marker(ctx, x, y + lift, fx, fy, meta.color);
		},
	});
}

function marker(ctx, x, y, fx, fy, color) {
	const l = Math.hypot(fx, fy) || 1, ux = fx / l, uy = fy / l;
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.moveTo(x + ux * 34, y + uy * 34);
	ctx.lineTo(x + ux * 25 - uy * 7, y + uy * 25 + ux * 7);
	ctx.lineTo(x + ux * 25 + uy * 7, y + uy * 25 - ux * 7);
	ctx.fill();
}

// ---------------------------------------------------------------- things

const heard = new WeakSet();
// Ready recipes of the common sound, once for each event.
const VOICE = {
	50: (x, y, pid) => ['dashcut', pid], 53: (x, y) => ['lob', 0, x, y, x, y],
	54: (x, y, size) => ['boom', x, y, 0, size > 1 ? 3 : 1],
};

export function spells(v) {
	const { ctx, row, extra, events, own, game, layer } = v;
	for (const e of events) {
		const cry = VOICE[e.data[0]];
		if (!cry || heard.has(e)) continue;
		heard.add(e);
		if (e.age < .3) game.sound?.fx(cry(e.data[1], e.data[2], e.data[0] === 54 ? e.data[3] : row[P.pid]), game);
	}
	ctx.globalAlpha *= own ? 1 : .55;
	const m = recall(v);
	if (layer === 'ground') {
		if (extra?.[CIRCLE]) trail(v, m, extra[CIRCLE]);
		closed(v, m);
	}
	if (extra?.[TOAD]) drawToad(v, extra[TOAD]);
	wake(v, m);
	bursts(v);
}

const spark = (ctx, p, lit, alpha, tm) => {
	const s = lit ? 7 : 4;
	ctx.globalAlpha = alpha;
	ctx.fillStyle = lit ? '#c8f56a' : '#7fae4e';
	ctx.fillRect(Math.round(p.x - s / 2), Math.round(p.y + FOOT - s / 2 - (lit ? Math.abs(Math.sin(tm * 9 + p.n)) * 3 : 0)), s, s);
};

// Pale while she only runs. When the circle is nearly closed, the place to reach lights up,
// and the toad that would come out now shows through the ground in the middle.
function trail({ ctx, renderer, tm, x, y, own }, m, q) {
	const full = ctx.globalAlpha, pts = m.path.filter(p => p.at >= q[0] / 100), n = pts.length;
	const near = q.length > 1 ? { x: q[4], y: q[5] } : null;
	let first = -1;
	if (near) for (let i = 0, best = 60; i < n; i++) { const d = Math.hypot(pts[i].x - near.x, pts[i].y - near.y); if (d < best) { best = d; first = i; } }
	pts.forEach((p, i) => {
		const lit = first >= 0 && i >= first, fade = lit ? 1 : Math.min(1, (i + 1) / 8);
		spark(ctx, p, lit, full * fade * (lit ? 1 : .55), tm);
	});
	if (near) {
		const size = q[3], toad = renderer.sprites.get('evo_witch_toad'), d = Math.hypot(near.x - x, near.y - y);
		for (let i = 1; i * 16 < d; i++) spark(ctx, { x: mix(x, near.x, i * 16 / d), y: mix(y, near.y, i * 16 / d), n: i }, false, full * (.4 + .4 * Math.sin(tm * 14 - i)), tm);
		ctx.globalAlpha = full;
		shade(ctx, q[1], q[2] + 14, 40 * SIZE[size], .4);
		put(ctx, toad, 8, q[1], q[2] + 22, SIZE[size], false, (own ? .5 : .3) + .12 * Math.sin(tm * 10));
	}
	ctx.globalAlpha = full;
}

// The closed circle flashes and runs into its middle.
function closed({ ctx, events, tm }, m) {
	const full = ctx.globalAlpha;
	for (const e of events) {
		if (e.data[0] !== 53 || e.age > .5) continue;
		e.loop ??= m.path.filter(p => p.at >= e.data[4] / 100 - .1 && p.at <= e.start + .1);
		const k = clamp(e.age / .42), u = k * k;
		for (const p of e.loop) spark(ctx, { x: mix(p.x, e.data[1], u), y: mix(p.y, e.data[2], u), n: p.n }, true, full * (1 - u * .6), tm);
	}
	ctx.globalAlpha = full;
}

function drawToad({ ctx, renderer, layer, tm }, q) {
	const art = renderer.sprites.get('evo_witch_toad'), [size, fx, fy, tx, ty, start, land] = q, s = SIZE[size];
	const from = start / 100, to = land / 100, k = clamp((tm - from) / (to - from)), since = tm - to;
	const x = mix(fx, tx, k), y = mix(fy, ty, k), flip = tx < fx, born = fx === tx && fy === ty && since < 0;
	if (layer === 'ground') {
		if (since < 0) shade(ctx, tx, ty + 14, 44 * s * (.5 + .5 * k), .3 + .25 * k);
		else {
			// On the ground she stays under the warnings and under whoever stands before her.
			const flat = since < .12, sit = since > .2;
			shade(ctx, tx, ty + 14, 38 * s, .42);
			put(ctx, art, flat ? 11 : sit ? 0 : 8, tx, ty + 22, s, flip, 1, 0, flat ? 1.12 : 1, flat ? .85 : 1);
		}
		return;
	}
	if (since < 0) {
		const lift = arc(k) * (born ? 90 : 74) * Math.sqrt(s);
		if (born && k < .12) return;
		put(ctx, art, k < .8 ? 9 : 8, x, y + 22 - lift, s, flip);
	}
}

// The brighter, the more she has swept in this flight.
function wake({ ctx, extra, layer, tm }, m) {
	if (layer !== 'ground' || !m.air.length) return;
	const full = ctx.globalAlpha, n = extra?.[FLIGHT]?.[2] ?? 0, w = 5 + Math.min(12, n) * .8;
	for (const p of m.air) {
		const k = 1 - (tm - p.at) / .34;
		ctx.globalAlpha = full * k * .7;
		ctx.fillStyle = n > 5 ? '#ffd76a' : '#ce93d8';
		ctx.fillRect(Math.round(p.x - w * k / 2), Math.round(p.y - 4 - w * k / 2), w * k, w * k);
	}
	ctx.globalAlpha = full;
}

function bursts({ ctx, renderer, events, layer }) {
	const dust = renderer.sprites.get('evo_witch_dust'), straw = renderer.sprites.get('evo_witch_straw');
	for (const { data, age } of events) {
		const [kind, x, y, a] = data;
		if (layer === 'ground') {
			const size = kind === 50 || kind === 51 ? .8 : kind === 54 ? .9 + SIZE[a] : kind === 53 || kind === 55 ? .7 + SIZE[a] * .6 : 0;
			if (size && age < .46) put(ctx, dust, Math.min(3, Math.floor(age / .11)), x, y + 30 * size, size * (.75 + age * .9), false, 1 - Math.max(0, age - .24) * 4);
		} else if (kind === 52 && age < .3) {
			const k = age / .3;
			stamp(ctx, straw, 0, x + Math.cos(a / 100) * k * 22, y - 8 - arc(k) * 16, 36, 36, 1 - k * k, k * 2);
		}
	}
}

export function status(id, { extra }) {
	if (!extra) return '';
	const [flight, circle, toad] = extra;
	if (id === 'witchFlight') return flight ? 'летит' : '';
	if (id === 'witchVirage') return flight?.[2] ? `сбито ${flight[2]}` : '';
	if (id === 'witchCircle') return toad ? `прыжков ${toad[7]}` : circle?.length > 1 ? 'замыкай!' : '';
	if (id === 'witchTsar') return toad?.[0] === 3 ? 'Царь-жаба' : toad && circle?.length > 1 ? 'замыкай!' : '';
	return '';
}
