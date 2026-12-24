// #752. The flight, the witch's circle and the toad. Everything lasting is read from the row,
// events only add a swing, dust and sound, so a lost one never breaks the picture.
import { P } from './game.js';
import { stamp } from './evo-sprites.js';

const TAU = Math.PI * 2, FOOT = 13, STEP = 24;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const arc = k => 4 * k * (1 - k); // 0 → 1 → 0
const mix = (a, b, k) => a + (b - a) * k;
const FLIGHT = 0, CIRCLE = 1, TOAD = 2, SWEPT = 3;
const SIZE = [1, 1.4, 1.9, 2.3]; // the toad against the smallest one
const TOADS = ['s', 'm', 'l', 'xl'].map(x => 'evo_witch_toad_' + x);
const SIT = 0, THROAT = 1, CROUCH = 2, UP = 3, FALL = 4, SPLAT = 5;

function shade(ctx, x, y, r, a = .38) {
	ctx.fillStyle = `rgba(0,0,0,${a})`;
	ctx.beginPath();
	ctx.ellipse(x, y, r, r * .42, 0, 0, TAU);
	ctx.fill();
}

function put(ctx, art, frame, x, foot, flip = false, alpha = 1, rot = 0, scale = 1) {
	if (!art || alpha <= 0) return;
	const w = art.cw * scale, h = art.ch * scale;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= Math.min(1, alpha);
	ctx.translate(x, foot);
	if (rot) { ctx.translate(0, -h * .5); ctx.rotate(rot); ctx.translate(0, h * .5); }
	ctx.drawImage(flip ? art.flip : art.img, frame * art.cw, 0, art.cw, art.ch, -w / 2, -h, w, h);
	ctx.restore();
}

// The flight now, or null. The own one goes by the clock of the controls: the broom appears with the dash itself,
// not a snapshot later. A partner's waits for its own moment.
function flying({ game, extra, own, tm }) {
	const ride = own && game.flight?.epoch === game.moveEpoch && game.flight?.ride;
	const q = extra?.[FLIGHT] || (ride ? [ride[1] - 45, ride[1], 0] : null), now = own && game.teleNow ? game.teleNow() : tm;
	return q && now < q[1] / 100 && (own || now >= q[0] / 100) ? { age: Math.max(0, now - q[0] / 100), left: q[1] / 100 - now, n: q[2] } : null;
}

// What the picture remembers between frames: the walked path and the flown one.
const memory = new WeakMap();
function recall(v) {
	let byGame = memory.get(v.game);
	if (!byGame) memory.set(v.game, byGame = new Map());
	const pid = v.row[P.pid];
	let m = byGame.get(pid);
	if (!m) byGame.set(pid, m = { path: [], air: [], face: 0, faceAt: 0, bank: 0, swept: 0 });
	const { x, y, tm } = v, last = m.path.at(-1);
	if (last && (Math.hypot(last.x - x, last.y - y) > 160 || tm < last.at)) m.path.length = m.air.length = 0;
	const d = last ? Math.hypot(last.x - x, last.y - y) : Infinity;
	if (d >= STEP) m.path.push({ x, y, at: tm, n: (last?.n ?? 0) + 1 });
	while (m.path.length && tm - m.path[0].at > 12) m.path.shift();
	const q = flying(v);
	if (q) { m.swept = q.n; if (tm !== m.air.at(-1)?.at) m.air.push({ x, y, at: tm }); }
	while (m.air.length && tm - m.air[0].at > .34) m.air.shift();
	return m;
}

// ---------------------------------------------------------------- bodies

// Who is off his feet: only the server's word, never the flash of a blow. The next snapshot already lacks
// a body that gets up before it, so the previous one tells the rest, unless it was let go early.
function swept({ extra, prevExtra, game, tm }, visit) {
	const now = extra?.[SWEPT] || [], before = prevExtra?.[SWEPT] || [], seen = new Set(), next = game.view?.b?.tm ?? tm;
	for (const [list, last] of [[now, false], [before, true]]) for (let i = 0; i < list.length; i += 4) {
		const [id, from, until, side] = [list[i], list[i + 1] / 100, list[i + 2] / 100, list[i + 3]];
		if (seen.has(id) || last && until > next + .01) continue;
		seen.add(id);
		if (tm >= from - .005 && tm < until) visit(id, tm - from, side);
	}
}

export function skins(v, enemy, hero) {
	const { renderer, game, row, tm, own } = v, q = flying(v);
	swept(v, (id, age, side) => {
		const u = arc(clamp(age / .28));
		enemy(id, { calm: true, lift: u * 15, rot: side * u * .45 });
	});
	if (!q) return;
	const pid = row[P.pid], meta = game.meta(pid), art = renderer.sprites.tinted('evo_witch_fly', meta.color), m = recall(v);
	if (!art) return;
	const { left } = q, up = clamp(q.age / .1), lift = 20 * up * clamp(left / .1 + .35) + Math.sin(tm * 12) * 1.5;
	hero(pid, {
		hide: true, lift, name: 34,
		under: (ctx, x, y) => shade(ctx, x, y + lift + FOOT, 21, .42),
		over: (ctx, x, y, { fx, fy }) => {
			const flip = fx < -.05, bank = banking(m, fx, fy, tm), limit = bank ? .25 : .6;
			const tilt = clamp(fy * .6, -limit, limit) * (flip ? -1 : 1);
			const frame = left < .1 || up < 1 ? 3 : bank ? 4 : Math.floor(tm * 12) % 3, foot = y + 26;
			if (meta.hat) {
				ctx.save();
				ctx.translate(x, foot - art.ch * .5);
				ctx.rotate(tilt);
				renderer.drawHat(ctx, art, frame, 0, art.ch * .5, 1, flip, meta, tm, pid);
				ctx.restore();
			}
			put(ctx, art, frame, x, foot, flip, 1, tilt);
			if (own) marker(ctx, x, y + lift, fx, fy, meta.color);
		},
	});
}

// A sharp turn shows for a moment longer than it lasts, or the picture would flicker.
function banking(m, fx, fy, tm) {
	const face = Math.atan2(fy, fx), dt = tm - m.faceAt;
	if (dt > .004 || dt < 0) {
		if (dt < .2 && Math.abs(Math.sin((face - m.face) / 2)) * 2 / dt > 4) m.bank = tm + .12;
		m.face = face;
		m.faceAt = tm;
	}
	return tm < m.bank && m.bank - tm < .2;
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
	} else if (own && extra?.[CIRCLE]?.length > 1) {
		// The place to reach stands out over the crowd.
		cap(ctx, v.renderer.sprites.get('evo_witch_ring'), { x: extra[CIRCLE][4], y: extra[CIRCLE][5], n: 0 }, true, 1, v.tm, 2);
	}
	if (extra?.[TOAD]) drawToad(v, extra[TOAD]);
	wake(v, m);
	bursts(v);
}

// One mushroom of the circle: pale, or lit and hopping.
const cap = (ctx, art, p, lit, alpha, tm, scale = 1) => put(ctx, art, p.n % 3 + (lit ? 3 : 0), p.x,
	p.y + FOOT + 5 - (lit ? Math.abs(Math.sin(tm * 9 + p.n)) * 4 * scale : 0), false, alpha, 0, scale);

// Pale while she only runs. When the circle is nearly closed, the place to reach lights up,
// and the toad that would come out now shows through the ground in the middle.
function trail({ ctx, renderer, tm, x, y, own }, m, q) {
	const art = renderer.sprites.get('evo_witch_ring'), pts = m.path.filter(p => p.at >= q[0] / 100), n = pts.length;
	const near = q.length > 1 ? { x: q[4], y: q[5] } : null;
	let first = -1;
	if (near) for (let i = 0, best = 60; i < n; i++) { const d = Math.hypot(pts[i].x - near.x, pts[i].y - near.y); if (d < best) { best = d; first = i; } }
	pts.forEach((p, i) => {
		const lit = first >= 0 && i >= first, fade = lit ? 1 : Math.min(1, (i + 1) / 8);
		cap(ctx, art, p, lit, fade * (lit ? 1 : .8), tm);
	});
	if (near) {
		const size = q[3], d = Math.hypot(near.x - x, near.y - y);
		for (let i = 1; i * STEP < d; i++) cap(ctx, art, { x: mix(x, near.x, i * STEP / d), y: mix(y, near.y, i * STEP / d), n: i }, false, .4 + .4 * Math.sin(tm * 14 - i), tm);
		shade(ctx, q[1], q[2] + 14, 36 * SIZE[size], .4);
		put(ctx, renderer.sprites.get(TOADS[size]), Math.sin(tm * 10) > 0 ? THROAT : SIT, q[1], stand(q[2], size), false, (own ? .5 : .3) + .12 * Math.sin(tm * 10));
	}
}

// The closed circle flashes and runs into its middle.
function closed({ ctx, renderer, events, tm }, m) {
	const art = renderer.sprites.get('evo_witch_ring');
	for (const e of events) {
		if (e.data[0] !== 53 || e.age > .5) continue;
		e.loop ??= m.path.filter(p => p.at >= e.data[4] / 100 - .1 && p.at <= e.start + .1);
		const k = clamp(e.age / .42), u = k * k;
		for (const p of e.loop) cap(ctx, art, { x: mix(p.x, e.data[1], u), y: mix(p.y, e.data[2], u), n: p.n }, true, 1 - u * .6, tm);
	}
}

const stand = (y, size) => y + 14 + 9 * SIZE[size]; // where her feet are

function drawToad({ ctx, renderer, layer, tm }, q) {
	const [size, fx, fy, tx, ty, start, land] = q, art = renderer.sprites.get(TOADS[size]), s = SIZE[size];
	const from = start / 100, to = land / 100, k = clamp((tm - from) / (to - from)), since = tm - to;
	const x = mix(fx, tx, k), y = mix(fy, ty, k), flip = tx < fx, born = fx === tx && fy === ty && since < 0;
	if (layer === 'ground') {
		if (since < 0) shade(ctx, tx, ty + 14, 42 * s * (.5 + .5 * k), .3 + .25 * k);
		else {
			// On the ground she stays under the warnings and under whoever stands before her.
			shade(ctx, tx, ty + 14, 38 * s, .42);
			put(ctx, art, since < .14 ? SPLAT : since < .24 ? SIT : CROUCH, tx, stand(ty, size), flip);
		}
	} else if (since < 0 && !(born && k < .12)) {
		put(ctx, art, k < .5 ? UP : FALL, x, stand(y, size) - arc(k) * (born ? 90 : 74) * Math.sqrt(s), flip);
	}
}

// Behind the broom. It turns to gold when many are swept in one flight.
function wake({ ctx, renderer, layer, tm }, m) {
	if (layer !== 'ground') return;
	const art = renderer.sprites.get('evo_witch_wake'), gold = m.swept > 5;
	for (let i = m.air.length - 1, last = null; i > 0; i--) {
		const p = m.air[i], back = m.air[i - 1];
		if (last && Math.hypot(p.x - last.x, p.y - last.y) < 34) continue;
		const k = 1 - (tm - p.at) / .34, rot = Math.atan2(p.y - back.y, p.x - back.x);
		stamp(ctx, art, (Math.floor(tm * 14) + i) % 3 + (gold ? 3 : 0), p.x - Math.cos(rot) * 40, p.y - 6 - Math.sin(rot) * 40, 48, 32, k, rot);
		last = p;
	}
}

function bursts({ ctx, renderer, events, layer }) {
	const dust = renderer.sprites.get('evo_witch_dust'), straw = renderer.sprites.get('evo_witch_straw');
	for (const { data, age } of events) {
		const [kind, x, y, a] = data;
		if (layer === 'ground') {
			const size = kind === 50 || kind === 51 ? .8 : kind === 54 ? .7 + SIZE[a] * .5 : kind === 53 || kind === 55 ? .6 + SIZE[a] * .4 : 0;
			if (size && age < .46) put(ctx, dust, Math.min(3, Math.floor(age / .11)), x, y + 30 * size, false, 1 - Math.max(0, age - .24) * 4, 0, size * (.75 + age * .9));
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
	if (id === 'witchCircle') return toad?.[7] ? `прыжков ${toad[7]}` : circle?.length > 1 ? 'замыкай!' : '';
	if (id === 'witchTsar') return toad?.[0] === 3 ? 'Царь-жаба' : toad && circle?.length > 1 ? 'замыкай!' : '';
	return '';
}
