// #762 «Сноп» and «Удавка»: a knife in the first body, a taut rope from it to the hand, coils around everybody caught.
import { ENEMIES, ENEMY_TYPES, ST } from '/shared/content.js';
import { E_STRIDE } from './game.js';
import { stamp } from './evo-sprites.js';

const FLY = 0, LINE = 1, BOUND = 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = v => Math.max(0, Math.min(1, v));

// Row of evo-ranger-rope.js on the server. It belongs to the newer snapshot, the older one is still on the screen.
export function ropeNow({ game, extra, prevExtra, tm, t }) {
	const now = extra?.[0], was = prevExtra?.[0];
	const q = now && (!was || tm * 100 >= now[1]) ? now : was || now;
	if (!q) return null;
	const other = q === now && was && was[0] === q[0] && was[3] === q[3] ? was : null;
	const e = q[3] && game.enemyPos(q[3], {});
	const n = q.length - 9;
	return { mode: q[0], age: Math.max(0, tm - q[1] / 100), left: q[2] / 100 - tm, span: (q[2] - q[1]) / 100, id: q[3], x: e?.x ?? q[4], y: e?.y ?? q[5],
		turn: mix(other?.[6] ?? q[6], q[6], t) / 100, notch: Math.max(0, q[7]), noose: q[7] >= 0, jolt: clamp(1 - (tm - q[8] / 100) / .22) * +(tm * 100 >= q[8]), ids: q.slice(9), n };
}

// The drawn rope is laid along the line piece by piece, its twist runs on through every bend.
function cord(ctx, sheet, pts, alpha, scale = .6, hot = 0) {
	if (!sheet || pts.length < 2) return;
	const { img, cw, ch } = sheet, h = ch * scale, full = ctx.globalAlpha;
	let at = 0;
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha = full * alpha;
	for (let i = 1; i < pts.length; i++) {
		const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y) / scale;
		if (len < .01) continue;
		ctx.save();
		ctx.translate(a.x, a.y);
		ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
		for (let done = 0; done < len;) {
			const go = Math.min(len - done, cw - at);
			ctx.drawImage(img, cw * +!!hot + at, 0, go, ch, done * scale - .4, -h / 2, go * scale + .8, h);
			done += go;
			at = (at + go) % cw;
		}
		ctx.restore();
	}
	ctx.globalAlpha = full;
}

const heap = q => 16 + 9.5 * Math.sqrt(q.n);

// A coil lies around the heap: its far half behind the bodies, the near half over them. Every turn leans its own way.
// «inward» 0…1: an unfinished rope winds down to the knife it is tied to.
function coilAt(q, r, a, u, inward = 0) {
	const lean = Math.sin(u * .55 + q.id) * .2, bulge = (1 + Math.sin(u * 1.7 + q.id) * .05) * (1 - .95 * inward);
	return { x: q.x + Math.cos(a) * r * bulge, y: q.y + 4 - 6 * u / (Math.PI * 2) - 18 * inward + (Math.sin(a) * .64 + Math.cos(a) * lean) * r * bulge };
}
function coils(ctx, sheet, q, turns, from, front, alpha, tight = 1, hot = 0, open = false) {
	const r = heap(q) * tight, total = Math.abs(turns) * Math.PI * 2, side = Math.sign(turns) || 1, steps = Math.ceil(total / .24);
	let run = [];
	const flush = () => { cord(ctx, sheet, run, alpha, .5, hot); run = []; };
	for (let i = 0; i <= steps; i++) {
		const u = i / Math.max(1, steps) * total, a = from - side * u, inward = open ? (i / Math.max(1, steps)) ** 2 : 0;
		if ((Math.sin(a) >= 0 || inward > .6) !== front) { flush(); continue; }
		run.push(coilAt(q, r, a, u, inward));
	}
	flush();
}

// An elite or a boss next to the sheaf stays in front of the coils: the rope never holds them.
function apart(ctx, { game }, q) {
	const e = game.view.b?.e, r = heap(q) + 60;
	if (!e) return;
	const bigs = [];
	for (let i = 0; i + E_STRIDE <= e.length; i += E_STRIDE) {
		const def = ENEMIES[ENEMY_TYPES[e[i + 1]]];
		if (!def?.boss && !(e[i + 5] & ST.elite)) continue;
		const p = game.enemyPos(e[i], {});
		if (p && Math.hypot(p.x - q.x, p.y - q.y) < r + def.r) bigs.push([p.x, p.y, def.r * (def.boss ? 1.3 : 1.9)]);
	}
	if (!bigs.length) return;
	ctx.beginPath();
	ctx.rect(q.x - 2000, q.y - 2000, 4000, 4000);
	for (const [x, y, size] of bigs) {
		ctx.moveTo(x + size, y);
		ctx.arc(x, y, size, 0, Math.PI * 2);
	}
	ctx.clip('evenodd');
}

const typeOf = (game, id) => { const b = game.view.b, i = b?.eIdx?.get(id); return i === undefined ? 1 : b.e[i + 1]; };

// Those tied keep their own colours. What tells them from the others is the rope on every one of them.
export function ropeSkins(view, enemy) {
	const q = ropeNow(view);
	if (!q || q.mode === FLY) return;
	const { tm, game, renderer, own } = view, sheet = renderer.sprites.get('evo_ranger_rope'), bound = q.mode === BOUND;
	for (const id of [q.id, ...q.ids]) {
		if (!id) continue;
		const lean = id % 2 ? 1 : -1, wide = .95 * (ENEMIES[ENEMY_TYPES[typeOf(game, id)]]?.r ?? 12);
		const strap = (ctx, x, y, dy, tilt) => cord(ctx, sheet, [{ x: x - wide, y: y + dy - tilt }, { x, y: y + dy + 2.5 }, { x: x + wide, y: y + dy + tilt }], own ? 1 : .6, .28, q.jolt > .3 && q.notch);
		enemy(id, { calm: true, vivid: 'status', rot: lean * (bound ? .1 : .05) + Math.sin(tm * (bound ? 9 : 16) + id) * .05 + q.jolt * lean * .22, sx: 1 - q.jolt * .12, lift: q.jolt * 4,
			over: (ctx, x, y) => strap(ctx, x, y, -1, 2 * lean) });
	}
}

export function drawRope(view, hear) {
	const { ctx, renderer, layer, own, x, y, tm, events } = view, q = ropeNow(view), front = layer === 'front', alpha = own ? 1 : .5;
	const rope = renderer.sprites.get('evo_ranger_rope'), knife = renderer.sprites.get('evo_ranger_tether'), bite = renderer.sprites.get('evo_ranger_bite');
	if (q) {
		const a = Math.atan2(q.y - y, q.x - x), hx = x + Math.cos(a) * 10, hy = y - 8;
		ctx.save();
		// The rope from the hand runs past an elite to the heap, it never ends at her.
		const free = () => { ctx.restore(); ctx.save(); };
		if (q.mode !== FLY && front) apart(ctx, view, q);
		if (q.mode === FLY) {
			const k = clamp(q.age / Math.max(.05, q.span)), px = mix(hx, q.x, k), py = mix(hy, q.y - 12, k);
			if (front) {
				cord(ctx, rope, [{ x: hx, y: hy }, { x: px - Math.cos(a) * 16, y: py - Math.sin(a) * 16 }], alpha);
				stamp(ctx, knife, 0, px, py, 50, 50, alpha, a);
			}
		} else if (q.mode === LINE) {
			// The rope comes off the side of the heap, as a line does from a post.
			// Straight to the knife at first: the bend grows with the heap and with the way round it.
			const bend = Math.min(1, Math.abs(q.turn) / 2.2, q.n / 5), wide = .55 + .45 * Math.min(1, q.n / 10), r = heap(q) * wide * bend, side = Math.sign(q.turn) || 1;
			const from = a + Math.PI - side * 1.2 * bend, ex = q.x + Math.cos(from) * r, ey = q.y + mix(-34, 4, bend) + Math.sin(from) * r * .64;
			if (bend >= .5) coils(ctx, rope, q, side * Math.min(2, Math.abs(q.turn) / (2 * Math.PI) + .35), from, front, alpha, wide * bend, 0, true);
			if (front) {
				free();
				const shake = Math.sin(tm * 60) * 1.2;
				cord(ctx, rope, [{ x: hx, y: hy }, { x: mix(hx, ex, .5) + shake * Math.sin(a), y: mix(hy, ey, .5) - shake * Math.cos(a) }, { x: ex, y: ey }], alpha);
				stamp(ctx, knife, 1 + +(Math.sin(tm * 14) > .7), q.x, q.y - 26, 52, 52, alpha);
			}
		} else {
			const grip = clamp(q.age / .14), slack = clamp(1 - q.left / .35), tight = 1.25 - .25 * grip - .05 * q.notch - q.jolt * .1 + slack * .3, hot = q.jolt > .3 && q.notch;
			coils(ctx, rope, q, 1.7, a + Math.PI, front, alpha, tight, hot);
			if (front) {
				free();
				if (q.noose) cord(ctx, rope, [{ x: hx, y: hy }, { x: q.x - Math.cos(a) * heap(q) * tight, y: q.y - 4 - Math.sin(a) * heap(q) * .64 }], alpha, .6, hot);
				stamp(ctx, knife, 1, q.x, q.y - 26, 52, 52, alpha);
			}
		}
		ctx.restore();
	}
	for (const fx of events) {
		const [kind, px, py, n, side] = fx.data, { age } = fx;
		if (!front) {
			if (kind === 82) hear(view, fx, ['hit', px, py, 1]);
			else if (kind === 83) hear(view, fx, ['wire', px - 9, py, px + 9, py, 0], ['snap', px, py]);
			else if (kind === 84) hear(view, fx, ['wire', px - 9, py, px + 9, py, 1], ...(n === 5 ? [['snap', px, py]] : []));
			else if (kind === 85) hear(view, fx, ['wire', px - 9, py, px + 9, py, 1], ['snap', px, py]);
			else if (kind === 86) hear(view, fx, ['blink', px, py]);
			continue;
		}
		const frame = (life, frames = 4) => Math.min(frames - 1, Math.floor(age / life * frames));
		if (kind === 82 && age < .16) stamp(ctx, bite, frame(.16), px, py - 14, 58, 36, alpha);
		if (kind === 83 && age < .26) stamp(ctx, bite, frame(.26), px, py - 10, 128, 80, alpha);
		if (kind === 84 && age < .24) stamp(ctx, bite, frame(.24), px, py - 10, 96 + 12 * n, 60 + 7 * n, alpha, n % 2 ? .3 : Math.PI - .3);
		if (kind === 85 && age < .36) for (const turn of [0, Math.PI]) stamp(ctx, bite, frame(.36), px, py - 10, 170, 106, alpha, turn);
		if (kind === 86 && age < .34) {
			// A loose loop goes up over the head and off to the side, nothing stays on the body.
			const u = age / .34, away = n / 100 + Math.PI / 2 * (side || 1), cx = px + Math.cos(away) * 46 * u, cy = py - 16 - 30 * u, r = 20 + 12 * u, loop = [];
			for (let i = 0; i <= 14; i++) loop.push({ x: cx + Math.cos(i * .42 + u * 5) * r, y: cy + Math.sin(i * .42 + u * 5) * r * .5 });
			cord(ctx, rope, loop, alpha * (1 - u * u), .5);
		}
	}
}
