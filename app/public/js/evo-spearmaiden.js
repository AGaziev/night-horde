import { PIKE } from '/shared/evolutions.js';
import { stamp } from './evo-sprites.js';

const RIBBON = [['#d33b4d', '#571c23'], ['#ffd54f', '#80521f'], ['#66a6cd', '#34638c'], ['#76be74', '#244e34']];
const R = 80, TURN = 3.2, LEAP = .34, LIFT = 30, WHEEL = 86;
const heard = new WeakSet();
const clamp = v => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => a + (b - a) * t;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const mixAngle = (a, b, t) => a + wrap(b - a) * t;
const frame = (tm, id, speed = 13) => Math.floor(tm * speed + id * 1.7) & 3;

function spearAngle(v) {
	const { state, prev, t } = v, to = (state ?? prev)[0] / 1000;
	return state && prev && prev[1] ? mixAngle(prev[0] / 1000, to, t) : to;
}

// The seat on the shaft. The own hero runs ahead of the snapshots, the load must not lag behind her.
function seat(v, i, a) {
	const d = 40 + 19 * i;
	return { x: v.x + Math.cos(a) * d, y: v.y + 2 + Math.sin(a) * d };
}

const same = (a, b) => a && b && a[4] === b[4];
// The new snapshot already holds the next fence or pole, or none, while the picture is still before that moment.
// Until it comes (`rise`: and until the new stakes are out) the old thing stands, or its bodies would hang on nothing.
function lasting(v, now, was, born, end, rise = 0) {
	if (!was || now && (now[born] === was[born] || v.tm >= now[born] / 100 + rise)) return now;
	return !now && (v.t >= 1 || v.events.some(({ data }) => data[0] === end && data[1] > was[born] && v.tm >= data[1] / 100)) ? 0 : was;
}
const poleAt = v => lasting(v, v.extra?.[3] || 0, v.prevExtra?.[3] || 0, 2, 32);
function fenceAt(v) {
	const p = v.prevExtra?.[2] || 0, f = lasting(v, v.extra?.[2] || 0, p, 4, 22, .06);
	if (!f) return null;
	// The last steps of a running gang: the next snapshot no longer knows this fence.
	const late = f === p && f !== v.extra?.[2] && f[6] && f[6] !== 4 ? 170 * Math.max(0, v.tm - (v.game.view.a?.tm ?? v.tm)) : 0;
	const k = same(f, p) ? v.t : 1, q = same(f, p) ? p : f;
	return { x: mix(q[0], f[0], k) - Math.cos(f[2] / 1000) * late, y: mix(q[1], f[1], k) - Math.sin(f[2] / 1000) * late, a: mixAngle(q[2] / 1000, f[2] / 1000, k), half: mix(q[3], f[3], k),
		born: f[4] / 100, end: f[5] / 100, mode: f[6], list: f.slice(7) };
}
function onFence(f, u, d = 0) {
	const nx = Math.cos(f.a), ny = Math.sin(f.a), out = d + 30 * u * u * f.half / 125;
	return { x: f.x - ny * u * f.half + nx * out, y: f.y + nx * u * f.half + ny * out };
}

export function skins(v, enemy) {
	const { game, state, prev, extra, prevExtra, t, tm, renderer } = v, tmp = {};
	const dizzy = renderer.sprites.get('evo_spearmaiden_dizzy'), shade = renderer.sprites.get('evo_spearmaiden_shade');
	const stars = (id, dy) => (ctx, x, y) => stamp(ctx, dizzy, Math.floor(tm * 7 + id) % 3, x, y + dy, 26, 17);
	if (state) {
		const a = spearAngle(v), had = prev?.[2] ?? [];
		state[2].forEach((id, i) => {
			const at = seat(v, i, a), e = had.includes(id) ? null : game.enemyPos(id, tmp);
			if (e) { at.x = mix(e.x, at.x, t); at.y = mix(e.y, at.y, t); }
			enemy(id, { at, lift: 9 + Math.abs(Math.sin(tm * 9 + i)) * 4, rot: Math.sin(tm * 12 + i * 2) * .34, frame: frame(tm, i, 16), scale: 1.3, calm: true });
		});
		const px = -Math.sin(state[0] / 1000);
		for (const code of state[3]) {
			const id = Math.abs(code), side = Math.sign(code);
			enemy(id, { rot: .5 * px * side + Math.sin(tm * 15 + id) * .22, lift: 2, frame: 0, calm: true, over: id % 3 ? null : stars(id, -26) });
		}
	}
	if (!extra && !prevExtra) return;
	const [down, bundle] = extra ?? [], pole = poleAt(v);
	if (bundle) bundle.slice(3).forEach((id, i) => enemy(id, { lift: 20 + 6 * Math.sin(tm * 14 + i), rot: tm * 15 * (i & 1 ? 1 : -1) + i, frame: frame(tm, i, 18), scale: 1.3, calm: true,
		under: (ctx, x, y) => stamp(ctx, shade, 0, x, y + 30, 26, 12, .55) }));
	for (let i = 0; down && i < down.length; i += 2) {
		const id = down[i], k = clamp(1 - (down[i + 1] / 100 - tm) / LEAP), side = id & 1 ? 1 : -1, after = tm - down[i + 1] / 100;
		if (k < 1) enemy(id, { lift: Math.sin(Math.PI * k) * 34, rot: side * Math.PI * (.5 + 2 * k), frame: frame(tm, id, 16), calm: true,
			under: (ctx, x, y) => stamp(ctx, shade, 0, x, y + 8 + Math.sin(Math.PI * k) * 34, 24, 11, .55) });
		else {
			const thud = Math.max(0, 1 - after / .14), bob = after < .3 ? Math.abs(Math.sin(after * 21)) * 6 * (1 - after / .3) : 0;
			enemy(id, { lift: bob - 9, rot: side * (Math.PI / 2 + Math.sin(tm * 7 + id) * .06), sx: 1 + .3 * thud, sy: 1 - .2 * thud,
				frame: frame(tm, id, 9), calm: true, over: stars(id, -13) });
		}
	}
	const f = fenceAt(v);
	if (f) {
		const old = prevExtra?.[2] || [], nx = Math.cos(f.a), ny = Math.sin(f.a), run = f.mode && f.mode !== 4;
		for (const id of f.list) {
			const e = game.enemyPos(id, tmp);
			if (!e) continue;
			const deep = (e.x - f.x) * nx + (e.y - f.y) * ny, depth = Math.max(0, deep), wide = Math.abs((e.y - f.y) * nx - (e.x - f.x) * ny);
			// Called over from the old fence: a somersault through the air to the new one.
			const away = clamp((Math.max(deep - 85, -deep - 12, wide - f.half - 24)) / 45);
			if (away) {
				enemy(id, { lift: 16 + 34 * away, rot: (id & 1 ? 1 : -1) * tm * 13 * Math.min(1, away * 3), frame: frame(tm, id, 19), scale: 1.25, calm: true,
					under: (ctx, x, y) => stamp(ctx, shade, 0, x, y + 24 + 34 * away, 26, 12, .55) });
				continue;
			}
			const hop = old.includes(id, 7) ? 0 : Math.sin(Math.PI * t) * 24;
			if (run) enemy(id, { lift: 6 + 16 * Math.max(0, -ny) + Math.abs(Math.sin(tm * 13 + id)) * 9, rot: -.38 * nx + Math.sin(tm * 13 + id) * .12, frame: frame(tm, id, 19), scale: 1.2, flip: nx > 0, calm: true });
			else enemy(id, { lift: Math.max(2, 20 - depth * .32) + hop, rot: Math.sin(tm * 8 + id * 1.3) * .3 + (id & 1 ? .22 : -.22), frame: frame(tm, id, 15), scale: 1.2, calm: true });
		}
	}
	if (pole) for (let i = 5; i < 13; i++) {
		const id = pole[i], e = id && game.enemyPos(id, tmp);
		if (!e) continue;
		const a = Math.atan2(pole[1] - e.y, pole[0] - e.x), haul = tm < pole[4] / 100;
		enemy(id, { lift: LIFT + (haul ? 10 : 0) + Math.sin(tm * 6 + i) * 3, rot: a + Math.PI / 2 + Math.sin(tm * 9 + i) * .12, frame: frame(tm, i, 12), scale: 1.25, calm: true,
			under: (ctx, x, y) => stamp(ctx, shade, 0, x, y + LIFT + 10, 28, 13, .6) });
	}
}

function wedge(v, alpha) {
	const { ctx, renderer, state, prev, t, layer, x, y } = v, atlas = renderer.sprites;
	const [, run, riders] = state ?? prev, a = spearAngle(v), n = riders.length;
	const was = prev && prev[1] <= run ? prev[1] : 0;
	const k = state ? (was + (run - was) * t) / 100 : run * (1 - t) / 100;
	if (k <= 0) return;
	const ux = Math.cos(a), uy = Math.sin(a);
	if (layer === 'ground' && k > .5) {
		// The wings open and stay, they pale behind a full shaft.
		const wide = clamp((k - .5) * 2);
		stamp(ctx, atlas.get('evo_spearmaiden_wing'), 0, x + ux * PIKE.reach * .5, y + uy * PIKE.reach * .5,
			(PIKE.reach + 5) * (.55 + .45 * wide), (2 * PIKE.half + 4) * wide, (n ? .5 : .94) * alpha, a);
	}
	if ((layer === 'ground') !== !!n) return;
	const tilt = a - (1 - k) * Math.sign(ux || 1) * 1.12, long = 72 + k * 41 + (n ? 46 : 0), mid = 21 + 33 * k + (n ? 20 : 0);
	stamp(ctx, atlas.get('evo_spearmaiden_rank'), 0, x + Math.cos(tilt) * mid, y - 11 * (1 - .63 * k) + Math.sin(tilt) * mid, long, n ? 66 : 54, alpha, tilt);
}

// The rope is a thread, everything else on the fence is a picture.
function rope(ctx, pts, colour, dark, width) {
	for (const [c, w] of [[dark, width + 3], [colour, width]]) {
		ctx.strokeStyle = c;
		ctx.lineWidth = w;
		ctx.beginPath();
		pts.forEach((p, i) => (i ? ctx.quadraticCurveTo(p.cx, p.cy, p.x, p.y) : ctx.moveTo(p.x, p.y)));
		ctx.stroke();
	}
}

function fence(v, alpha) {
	const { ctx, renderer, layer, tm } = v, f = fenceAt(v);
	if (!f) return;
	// Bodies above the fence look over it, bodies below hang on its face.
	if ((layer === 'ground') !== (Math.sin(f.a) > .25)) return;
	const nx = Math.cos(f.a), ny = Math.sin(f.a), run = f.mode && f.mode !== 4, age = tm - f.born, tops = [], stakes = [];
	// Across the screen the stakes stand in a row, along it they lean out like spikes, or they would merge.
	const n = Math.round(2 * f.half / (24 + 8 * Math.abs(nx))), load = Math.min(1, f.list.length / 8);
	for (let i = 0; i <= n; i++) {
		const u = i / n * 2 - 1, p = onFence(f, u), up = clamp((age - Math.abs(u) * .12) / .11);
		const pop = up < 1 ? up : 1 + .25 * Math.max(0, 1 - (age - Math.abs(u) * .12 - .11) / .12);
		const shake = run ? Math.sin(tm * 26 + i) * .07 : Math.sin(tm * 19 + i * 2) * .06 * load, hop = run ? Math.abs(Math.sin(tm * 13 + i * 1.7)) * 9 + 5 : 0;
		const h = 62 * pop, lean = shake + (run ? -.35 : .72) * nx + u * ny * -.12;
		const X = p.x + Math.sin(lean) * h / 2, Y = p.y + 5 - Math.cos(lean) * h / 2 - hop;
		stakes.push([i % 4, X, Y, h, lean, p.y]);
		// The rope runs only over the stakes that are up: from the middle to the ends.
		if (up > .3) tops.push({ x: p.x + Math.sin(lean) * 33 * pop, y: p.y + 5 - Math.cos(lean) * 33 * pop - hop });
	}
	ctx.globalAlpha *= alpha;
	tops.forEach((p, i) => { if (i) { const q = tops[i - 1]; p.cx = (p.x + q.x) / 2 + nx * load * 5; p.cy = (p.y + q.y) / 2 + 6 + load * 6; } });
	if (tops.length > 1) rope(ctx, tops, '#d33b4d', '#151320', 3);
	stakes.sort((a, b) => a[5] - b[5]);
	for (const [k, x, y, h, lean] of stakes) stamp(ctx, renderer.sprites.get('evo_spearmaiden_stake'), k, x, y, 36, h, 1, lean);
	if (run) {
		const sod = renderer.sprites.get('evo_spearmaiden_sod'), puff = renderer.sprites.get('evo_spearmaiden_puff');
		for (let i = 0; i < 5; i++) {
			const q = (tm * 3.4 + i * .37) % 1, p = onFence(f, i / 2 - 1, 30 + q * 34);
			stamp(ctx, i & 1 ? sod : puff, Math.floor(q * 3), p.x, p.y - 4, 34, 34, 1 - q * .6);
		}
	}
}

function maypole(v, alpha) {
	const { ctx, renderer, layer, game, tm, y: hy } = v, p = poleAt(v);
	if (!p) return;
	const [x, y, born, end, haul] = p, age = tm - born / 100, left = end / 100 - tm;
	// She stands before the trunk when she is below it.
	if ((layer === 'ground') !== (hy > y) || age < 0) return;
	const drop = clamp(age / .1), h = 128, sheet = renderer.sprites.get('evo_spearmaiden_pole');
	const jolt = age < .3 ? Math.sin(age * 60) * 3 * (1 - age / .3) : Math.sin(tm * 5) * 1.2;
	const top = y - WHEEL - (1 - drop) * 46;
	ctx.globalAlpha *= alpha;
	// Ribbons first, then the pole over their knots. Empty ones flutter low.
	for (let i = 0; i < 8; i++) {
		const id = p[5 + i], e = id && game.enemyPos(id, {}), a = age * TURN + i * Math.PI / 4, open = clamp((age - .05) / .16);
		let X, Y;
		if (e) { X = e.x; Y = e.y - LIFT - 8; } else {
			X = x + Math.cos(a) * 50 * open;
			Y = y - 40 + Math.sin(a) * 30 * open + Math.sin(tm * 9 + i) * 4;
		}
		const sx = x + jolt + Math.cos(a) * 26, sy = top + Math.sin(a) * 8, wave = Math.sin(tm * 11 + i * 2) * 5;
		rope(ctx, [{ x: sx, y: sy }, { x: X, y: Y, cx: (sx + X) / 2 + wave, cy: (sy + Y) / 2 + (e ? 7 : 14) }], ...RIBBON[i % 4], e ? 5 : 4);
	}
	const blink = left < .5 ? Math.sin(left * 50) * 2 : 0;
	stamp(ctx, sheet, Math.floor(tm * 10) & 3, x + jolt + blink, y - h / 2 + 12 - (1 - drop) * 46, 92, h);
}

const say = (v, ev) => v.game.sound?.fx?.(ev, v.game);
// [picture, frames, seconds, size, rise] of a burst that needs nothing else
const BURST = {
	1: ['kick', 1, .14, 30, 0], 12: ['crash', 4, .42, 118, 6], 13: ['crash', 4, .3, 60, 4], 20: ['sod', 3, .3, 60, 10], 21: ['puff', 4, .28, 34, 6], 23: ['splinter', 4, .32, 60, 4],
	24: ['sod', 3, .34, 84, 12], 27: ['splinter', 4, .3, 80, 10], 30: ['sod', 3, .34, 76, 6], 31: ['kick', 1, .2, 38, 12], 32: ['puff', 4, .4, 80, 0],
};
const SOUND = {
	11: (v) => say(v, ['dashcut', v.game.me]), 12: (v, x, y) => say(v, ['boom', x, y, 0, 0]), 20: (v) => say(v, ['ltrapped', v.game.me]), 24: (v) => say(v, ['hook', v.game.me, 0, .2]),
	22: (v, x, y) => say(v, ['boom', x, y, 1, 0]), 30: (v, x, y) => say(v, ['lopen', x, y]), 33: (v) => say(v, ['dashcut', v.game.me]), 32: (v, x, y) => say(v, ['boom', x, y, 0, 0]),
};

export function draw(v) {
	const { ctx, renderer, game, state, extra, prev, prevExtra, t, tm, layer, events, own, x, y } = v;
	const atlas = renderer.sprites, alpha = own ? 1 : .47, art = name => atlas.get('evo_spearmaiden_' + name);
	const scoped = (fn) => { ctx.save(); fn(v, alpha); ctx.restore(); };
	if (state || prev) wedge(v, alpha);
	if (extra?.[2] || prevExtra?.[2]) scoped(fence);
	if (extra?.[3] || prevExtra?.[3]) scoped(maypole);
	if (layer !== 'front') return;
	const b = extra?.[1], q = prevExtra?.[1];
	if (b) {
		const a = b[2] / 1000, X = q ? mix(q[0], b[0], t) : b[0], Y = q ? mix(q[1], b[1], t) : b[1];
		if (Math.hypot(X - x, Y - y) > 105) stamp(ctx, art('gust'), Math.floor(tm * 14) % 3, X - Math.cos(a) * 52, Y - 14 - Math.sin(a) * 52, 96, 80, .9 * alpha, a);
	}
	for (const event of events) {
		const [kind, start, px, py, code, more] = event.data, age = tm - start / 100;
		if (age < 0) continue;
		if (own && !heard.has(event)) {
			heard.add(event);
			if (age < .4) {
				SOUND[kind]?.(v, px, py);
				if (kind === 12 || kind === 22 || kind === 32) game.shake = Math.max(game.shake ?? 0, 4);
			}
		}
		const burst = BURST[kind];
		if (burst) {
			const [name, n, life, size, rise] = burst, k = age / life;
			if (k < 1) stamp(ctx, art(name), Math.min(n - 1, Math.floor(k * n)), px, py - 8 - rise * k, size, size, alpha * Math.min(1, (1 - k) * 3), n > 1 ? 0 : (k - .5) * .5);
		} else if (kind === 2 && age < .3) {
			const k = age / .3, a = more / 1000;
			stamp(ctx, art('puff'), Math.floor(k * 4), px - code * Math.sin(a) * k * 34, py + 6 + code * Math.cos(a) * k * 34, 40, 40, alpha * (1 - k * .6));
		} else if (kind === 3 && age < .46) {
			// Both walls of the lane fall outward, one body after another from the hero back.
			const a = code / 1000;
			for (let i = 0; i < 6; i++) {
				const side = i & 1 ? 1 : -1, j = (i >> 1) - 1, k = (age - (1 - j) * .05 - (i & 1) * .03) / .33;
				if (k <= 0 || k >= 1) continue;
				const out = side * (62 + j * i * 3 + 34 * k), along = j * 44 + side * 9, size = 40 - (i * 5 % 3) * 7;
				stamp(ctx, art('puff'), Math.floor(k * 4), px + Math.sin(a) * out + Math.cos(a) * along, py + 6 - Math.cos(a) * out + Math.sin(a) * along, size, size, alpha * Math.min(1, (1 - k) * 3));
			}
		} else if (kind === 26 && age < .4) {
			// Brakes under the ends of the fence, the gang itself stays in sight.
			const k = age / .4, a = code / 1000;
			for (const side of [-1, 1]) stamp(ctx, art('puff'), Math.min(3, Math.floor(k * 4)), px - Math.sin(a) * side * (112 + 14 * k) + Math.cos(a) * 30 * k,
				py + Math.cos(a) * side * (112 + 14 * k) + Math.sin(a) * 30 * k + 6, 50, 50, alpha * Math.min(1, (1 - k) * 3));
		} else if (kind === 22 && age < .42) {
			// The whole length of the fence goes to pieces.
			const k = age / .42, a = code / 1000;
			for (let j = -1; j <= 1; j++) stamp(ctx, art('splinter'), Math.min(3, Math.floor(k * 4)), px - Math.sin(a) * j * more * .7, py + Math.cos(a) * j * more * .7 - 14, 96, 96, alpha * Math.min(1, (1 - k) * 3));
		} else if (kind === 33 && age < .45) {
			// The way of the flock, between the poles.
			const k = age / .45, a = Math.atan2(more - py, code - px);
			for (let j = 0; j < 2; j++) stamp(ctx, art('gust'), Math.floor(tm * 14 + j) % 3, mix(px, code, k) - Math.cos(a) * (40 + j * 60), mix(py, more, k) - 22 - Math.sin(a) * (40 + j * 60), 96, 84, alpha * (1 - k * .5), a);
		}
	}
}

export function status(id, { state, extra }) {
	switch (id) {
		case 'ranks': return state?.[1] === 100 ? 'клин' : '';
		case 'spearmaidenSkewer': return state?.[2]?.length ? 'сверни' : '';
		case 'spearmaidenFence': return extra?.[2] ? 'стоит' : '';
		case 'spearmaidenHarness': return extra?.[2]?.[6] ? 'мчат' : '';
		case 'spearmaidenMaypole': return extra?.[3] ? 'кружит' : '';
		case 'spearmaidenTransfer': return extra?.[3]?.slice(5).some(Boolean) ? 'встань дальше' : '';
	}
	return '';
}
