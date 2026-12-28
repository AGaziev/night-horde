import { DASH, HERO_VERBS } from '/shared/content.js';
import { RAM_TURF_LIFE } from './game.js';
import { PIKE } from '/shared/evolutions.js';
import { stamp } from './evo-sprites.js';

// #687, #760. One spear in three moves: lowered with bodies on it, planted in a row, dragged and swung.
// Enemies are only struck, carried and laid down: a body on the shaft or on the ground never moves by itself.
const { PI, sin, cos, abs, min, max, floor, hypot, atan2, sign } = Math;
const SEAT = 40, STEP = 19, LEAP = .26, ARC = 100 * PI / 180, SWING = .16;
const heard = new WeakSet(), furrows = new Map();
const clamp = v => max(0, min(1, v));
const mix = (a, b, t) => a + (b - a) * t;
const wrap = a => atan2(sin(a), cos(a));
const mixAngle = (a, b, t) => a + wrap(b - a) * t;

function axis({ state, prev, t }) {
	const to = (state ?? prev)[0] / 1000;
	return state && prev && (prev[1] || prev[4]) ? mixAngle(prev[0] / 1000, to, t) : to;
}

// The seat on the shaft. The own hero runs ahead of the snapshots, the load must not lag behind her.
function seat(v, i, a) {
	const d = SEAT + STEP * i;
	return { x: v.x + cos(a) * d, y: v.y + 2 + sin(a) * d };
}

export function skins(v, enemy) {
	const { game, state, prev, extra, t, tm, renderer } = v, shade = renderer.sprites.get('evo_spearmaiden_shade'), tmp = {};
	if (state) {
		const a = axis(v), had = prev?.[2] ?? [];
		state[2].forEach((id, i) => {
			if (!id) return;
			const at = seat(v, i, a), e = had.includes(id) ? null : game.enemyPos(id, tmp);
			if (e) { at.x = mix(e.x, at.x, t); at.y = mix(e.y, at.y, t); }
			enemy(id, { at, lift: 7, rot: -.5 * sign(cos(a) || 1), frame: 0, calm: true, vivid: true });
		});
		const lean = -sin(state[0] / 1000);
		for (const code of state[3]) enemy(abs(code), { rot: .4 * lean * sign(code), frame: 0, calm: true });
	}
	const down = extra?.[0] || [];
	for (let i = 0; i < down.length; i += 2) {
		const id = down[i], k = clamp(1 - (down[i + 1] / 100 - tm) / LEAP), up = sin(PI * k) * 16, side = id & 1 ? 1 : -1;
		enemy(id, { lift: up - 9 * k, rot: side * PI / 2 * k, frame: 0, calm: true,
			under: k < 1 ? (ctx, x, y) => stamp(ctx, shade, 0, x, y + 10 + up, 24, 10, .5) : null });
	}
}

// The end, as much of the shaft as needed, the head. The picture is never stretched.
function spear(ctx, sheet, x, y, a, len, alpha = 1, k = 1.1) {
	if (!sheet || len <= 0 || alpha <= 0) return;
	const { img, cw, ch } = sheet, tail = 24, head = 56, shaft = cw - tail - head, h = ch * k;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= alpha;
	ctx.translate(x, y);
	ctx.rotate(a);
	if (cos(a) < 0) ctx.scale(1, -1);
	const end = len - head * k;
	let at = 0;
	if (end > tail * k) { ctx.drawImage(img, 0, 0, tail, ch, 0, -h / 2, tail * k, h); at = tail * k; }
	while (at < end - .01) {
		const w = min(shaft * k, end - at);
		ctx.drawImage(img, tail, 0, w / k, ch, at, -h / 2, w, h);
		at += w;
	}
	ctx.drawImage(img, cw - head, 0, head, ch, end, -h / 2, head * k, h);
	ctx.restore();
}

// Древко идёт от хвата к концу пробитой линии. При возврате наконечник
// отходит к плечу, сохраняя свой размер и цвет.
const RAM_POSE = .24;
export function ramPose(game, pid) {
	const ram = game.spearRams?.get(pid);
	const age = ram && game.view.tm - ram.start;
	return ram && age >= 0 && age < RAM_POSE ? ram : null;
}

export function drawRamSpear(ctx, renderer, game, ram, x, y, own) {
	const age = game.view.tm - ram.start;
	const reach = HERO_VERBS.spearmaiden.reach, { ux, uy } = ram;
	const travel = clamp(((x - ram.x) * ux + (y - ram.y) * uy) / reach) * reach;
	const k = clamp(age / .055), recover = clamp((age - DASH.duration) / (RAM_POSE - DASH.duration));
	const ahead = mix(58, max(58, reach - travel), (1 - (1 - k) ** 2) * (1 - recover ** 2));
	const back = 26;
	const pike = renderer.sprites.get('ram_pike') ?? renderer.sprites.get('evo_spearmaiden_pike');
	spear(ctx, pike, ram.x + ux * (travel - back), ram.y + uy * (travel - back),
		atan2(uy, ux), back + ahead, own ? 1 : .65);
}

export function drawRamTurf(ctx, renderer, game) {
	if (!game.spearRams?.size) return;
	const turf = renderer.sprites.get('ram_turf');
	for (const [pid, ram] of game.spearRams) {
		const age = game.view.tm - ram.start;
		if (age <= 0 || age >= RAM_TURF_LIFE) continue;
		const p = game.playerPos(pid, renderer.tmp);
		if (!p) continue;
		// После рывка отпечаток остаётся на земле, даже если герой свернул.
		const along = clamp(((p.x - ram.x) * ram.ux + (p.y - ram.y) * ram.uy) / DASH.distance) * DASH.distance;
		if (ram.track == null || age <= DASH.duration || along > ram.track && age < DASH.duration + .04) ram.track = along;
		const width = min(100, ram.track);
		const mid = ram.track - width / 2;
		stamp(ctx, turf, 0, ram.x + ram.ux * mid, ram.y + 12 + ram.uy * mid, width, 12,
			clamp((RAM_TURF_LIFE - age) / .15) * (pid === game.me ? 1 : .65), atan2(ram.uy, ram.ux));
	}
}

// With both moves the point stays ahead and the other end draws the furrow.
const butt = k => 44 + 22 * k;
const dragging = s => !!s && s[4] > 0 && !s[2].some(Boolean) && !s[3].length;
const ready = (s, tm) => !!s && s[4] < 0 && -s[4] / 100 > tm && !s[2].some(Boolean);

function lowered(v, alpha) {
	const { ctx, renderer, state, prev, t, tm, layer, x, y } = v, atlas = renderer.sprites;
	// A loaded spear stays until the stop has torn it out or let the bodies slide.
	const held = !(state?.[1] > 0) && !!prev?.[2].some(Boolean), s = held ? prev : state ?? prev;
	if (dragging(s) && !s[1] || ready(s, tm)) return;
	const [, run, riders] = s, a = held ? prev[0] / 1000 : axis(v), n = riders.filter(Boolean).length, was = prev && prev[1] <= run ? prev[1] : 0;
	const k = held ? run / 100 : state ? (was + (run - was) * t) / 100 : run * (1 - t) / 100, reach = s[5] ? PIKE.long : PIKE.reach;
	if (k <= 0) return;
	const ux = cos(a), uy = sin(a);
	if (layer === 'ground' && k > .5) {
		// The wings open and stay, they pale behind a full shaft.
		const wide = clamp((k - .5) * 2);
		stamp(ctx, atlas.get('evo_spearmaiden_wing'), 0, x + ux * reach * .5, y + uy * reach * .5,
			(reach + 5) * (.55 + .45 * wide), (2 * PIKE.half + 4) * wide, (n ? .4 : .85) * alpha, a);
	}
	// Over the bodies: the shaft goes through them, not under them.
	if (layer === 'ground') return;
	const tilt = a - (1 - k) * sign(ux || 1) * 1.12, last = riders.findLastIndex(Boolean), back = dragging(s) ? butt(s[4] / 100) - 6 : 26;
	const len = back + max((reach + 14) * (.4 + .6 * k), SEAT + STEP * last + 30);
	spear(ctx, atlas.get('evo_spearmaiden_pike'), x - cos(tilt) * back, y - 11 * (1 - .63 * k) - sin(tilt) * back, tilt, len, alpha);
}

// The point ploughs the ground behind her. The furrow stays where it was cut.
function drag(v, alpha) {
	const { ctx, renderer, state, prev, tm, layer, x, y, game, row } = v, atlas = renderer.sprites, on = dragging(state), pid = row[0];
	let f = furrows.get(pid);
	if (!f || f.game !== game || f.tm > tm + .5) furrows.set(pid, f = { game, list: [], tm });
	f.tm = tm;
	const a = axis(v), k = on ? state[4] / 100 : 0, ahead = on && (state[1] || prev?.[1]) > 0, long = ahead ? butt(k) : 84 + 56 * k, tx = x - cos(a) * long, ty = y + 12 - sin(a) * long;
	if (layer === 'ground') {
		const last = f.list.at(-1);
		// While the spear flies over to the other side after a turn, the point does not plough.
		const mx = tx - (f.x ?? tx), my = ty - (f.y ?? ty), along = mx * cos(a) + my * sin(a) > .8 * hypot(mx, my);
		f.x = tx;
		f.y = ty;
		if (on && along && (!last || hypot(tx - last.x, ty - last.y) > 14)) f.list.push({ x: tx, y: ty, a, tm, k, i: (last?.i ?? 0) + 1 });
		while (f.list.length && (tm - f.list[0].tm > 1.1 || f.list.length > 40)) f.list.shift();
		for (const p of f.list) stamp(ctx, atlas.get('evo_spearmaiden_furrow'), p.i % 3, p.x, p.y, 20, 12 + 6 * p.k, alpha * min(.9, (1.1 - tm + p.tm) * 1.6), p.a);
		return;
	}
	if (!on) return;
	if (!ahead) {
		const hx = x + cos(a) * 14, hy = y - 4 + sin(a) * 14;
		spear(ctx, atlas.get('evo_spearmaiden_pike'), hx, hy, atan2(ty - hy, tx - hx), hypot(tx - hx, ty - hy), alpha);
	}
	const size = 34 + 36 * k, stage = k < .34 ? 0 : k < .72 ? 2 : 4;
	stamp(ctx, atlas.get('evo_spearmaiden_spark'), stage + (floor(tm * 14) & 1), tx - cos(a) * size * .4, ty - 4 - sin(a) * size * .4 - size * .12, size * 1.2, size, alpha);
}

// Between two swings of the development the spear is held out to the side, hot and ready.
function poised(v, alpha) {
	const { ctx, renderer, state, tm, layer, events, x, y } = v;
	if (layer !== 'front' || !ready(state, tm)) return;
	const last = events.findLast(e => e.data[0] === 68);
	if (last && tm - last.data[1] / 100 < SWING + .06) return;
	const side = sign(last?.data[5] || 1), a = last ? last.data[4] / 1000 + side * ARC : state[0] / 1000;
	spear(ctx, renderer.sprites.get('evo_spearmaiden_pike'), x - cos(a) * 18, y - 6 - sin(a) * 18, a, 118, alpha);
	stamp(ctx, renderer.sprites.get('evo_spearmaiden_spark'), 2 + (floor(tm * 14) & 1), x + cos(a) * 92, y - 10 + sin(a) * 92, 30, 25, alpha);
}

function read(f) {
	const out = [];
	if (f) for (let i = 2, x = f[0], y = f[1]; i < f.length; i += 3) { x += f[i]; y += f[i + 1]; out.push({ x, y, a: f[i + 2] * PI / 8, key: x + ' ' + y }); }
	return out;
}
function fence(v, alpha) {
	const { ctx, renderer, layer, extra, prevExtra, t } = v, now = read(extra?.[1]), was = read(prevExtra?.[1]);
	const old = new Set(was.map(p => p.key)), live = new Set(now.map(p => p.key)), sheet = renderer.sprites.get('evo_spearmaiden_stake');
	const all = now.map(p => ({ ...p, up: old.has(p.key) ? 1 : t })).concat(was.filter(p => !live.has(p.key)).map(p => ({ ...p, up: 1 - t })));
	all.sort((a, b) => a.y - b.y);
	for (const p of all) {
		const nx = cos(p.a), ny = sin(p.a);
		// A row that looks down the screen stands behind its enemies, the others stand before them.
		if ((layer === 'ground') !== (ny > .25) || p.up <= 0) continue;
		const h = 60 * p.up, frame = abs(nx) > .3 ? 0 : ny > 0 ? 1 : 2;
		ctx.save();
		ctx.translate(p.x, p.y + 6 - h / 2);
		if (nx < 0) ctx.scale(-1, 1);
		stamp(ctx, sheet, frame, 0, 0, 52, h, alpha);
		ctx.restore();
	}
}

function swing(v, data, alpha) {
	const { ctx, renderer, layer, tm, x, y } = v, [, start, , , code, reach, second] = data, age = tm - start / 100, side = sign(reach), r = abs(reach);
	if (age < 0 || age > SWING + .28) return;
	const a = code / 1000, k = min(1, age / SWING), edge = a + side * ARC * (2 * k - 1), gone = clamp((age - SWING - .08) / .2);
	if (layer === 'ground') {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(a);
		if (side < 0) ctx.scale(1, -1);
		stamp(ctx, renderer.sprites.get('evo_spearmaiden_sweep'), age > SWING + .12 ? 3 : min(2, floor(k * 3)), r * .53, 0, r * 1.06, r * 2.12, alpha * (1 - gone) * (second ? .8 : 1));
		ctx.restore();
	} else if (age < SWING + .04) spear(ctx, renderer.sprites.get('evo_spearmaiden_pike'), x - cos(edge) * 16, y - 4 - sin(edge) * 16, edge, r + 12, alpha, 1.2);
}

const say = (v, ev) => v.game.sound?.fx?.(ev, v.game);
// [picture, frames, seconds, size, rise] of a burst that needs nothing else
const BURST = {
	60: ['hit', 3, .16, 34, 0], 62: ['hit', 3, .16, 30, 0], 64: ['sod', 3, .3, 60, 10], 65: ['hit', 3, .16, 30, 4], 66: ['splinter', 4, .34, 84, 6],
	67: ['sod', 3, .28, 44, 6], 69: ['hit', 3, .18, 46, 4],
};
const SOUND = {
	63: (v, x, y) => say(v, ['boom', x, y, 0, 0]), 64: v => say(v, ['ltrapped', v.game.me]), 66: (v, x, y) => say(v, ['boom', x, y, 1, 0]), 68: v => say(v, ['dashcut', v.game.me]),
};

export function draw(v) {
	const { ctx, renderer, game, state, prev, extra, prevExtra, tm, layer, events, own, x, y } = v, alpha = own ? 1 : .47;
	const art = name => renderer.sprites.get('evo_spearmaiden_' + name);
	if ((state || prev) && !ramPose(game, v.row[0])) {
		lowered(v, alpha);
		drag(v, alpha);
		poised(v, alpha);
	}
	if (extra?.[1] || prevExtra?.[1]) fence(v, alpha);
	for (const event of events) {
		const [kind, start, px, py, code, more] = event.data, age = tm - start / 100;
		if (age < 0) continue;
		if (kind === 68) swing(v, event.data, alpha);
		if (layer !== 'front') continue;
		if (own && !heard.has(event)) {
			heard.add(event);
			if (age < .4) {
				SOUND[kind]?.(v, px, py);
				if (kind === 63 || kind === 68) game.shake = max(game.shake ?? 0, kind === 63 ? 2 + more * .4 : 3);
			}
		}
		const burst = BURST[kind];
		if (burst) {
			const [name, n, life, size, rise] = burst, k = age / life;
			if (k < 1) stamp(ctx, art(name), min(n - 1, floor(k * n)), px, py - 8 - rise * k, size, size, alpha * min(1, (1 - k) * 3), name === 'hit' ? atan2(py - y, px - x) : 0);
		} else if (kind === 61 && age < .3) {
			const k = age / .3, a = more / 1000;
			stamp(ctx, art('puff'), floor(k * 4), px - code * sin(a) * k * 34, py + 6 + code * cos(a) * k * 34, 40, 40, alpha * (1 - k * .6));
		} else if (kind === 63 && age < .3) {
			// Torn out of the whole row: the spear flies back past her, blood and dust stay where the bodies were.
			const k = age / .3, a = code / 1000, pull = 70 * (1 - (1 - min(1, k * 2)) ** 2), n = more;
			if (k < .7) spear(ctx, art('pike'), x - cos(a) * (26 + pull), y - 4 - sin(a) * (26 + pull), a, SEAT + STEP * n + 50, alpha * min(1, (.7 - k) * 5));
			for (let i = 0; i < n; i++) stamp(ctx, art('hit'), min(2, floor(k * 3)), px + cos(a) * (SEAT + STEP * i), py - 8 + sin(a) * (SEAT + STEP * i), 34 + n, 34 + n, alpha * min(1, (1 - k) * 2), a + PI);
		}
	}
}

export function status(id, { state, extra }) {
	const n = state?.[2]?.filter(Boolean).length ?? 0;
	switch (id) {
		case 'ranks': return n ? n + ' на копье' : state?.[1] === 100 ? 'вперёд' : '';
		case 'spearmaidenFull': return n > 1 ? 'встань' : '';
		case 'spearmaidenFence': return extra?.[1] ? 'стоит' : '';
		case 'spearmaidenHedge': return '';
		case 'spearmaidenSweep': return state?.[4] > 0 ? (state[4] > 99 ? 'развернись!' : 'искрит') : '';
		case 'spearmaidenSecond': return state?.[4] < 0 ? 'сверни ещё' : '';
	}
	return '';
}
