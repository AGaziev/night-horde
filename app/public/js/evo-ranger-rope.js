// #762 «Сноп» and «Удавка»: a knife in the first body, a taut rope from it to the hand, coils around everybody caught.
import { stamp } from './evo-sprites.js';

const FLY = 0, LINE = 1, BOUND = 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = v => Math.max(0, Math.min(1, v));

// Row of evo-ranger-rope.js on the server. It belongs to the newer snapshot, the older one is still on the screen.
function ropeNow({ game, extra, prevExtra, tm, t }) {
	const now = extra?.[6], was = prevExtra?.[6];
	const q = now && (!was || tm * 100 >= now[1]) ? now : was || now;
	if (!q) return null;
	const other = q === now && was && was[0] === q[0] && was[3] === q[3] ? was : null;
	const e = q[3] && game.enemyPos(q[3], {});
	const n = q.length - 9;
	return { mode: q[0], age: Math.max(0, tm - q[1] / 100), left: q[2] / 100 - tm, span: (q[2] - q[1]) / 100, id: q[3], x: e?.x ?? q[4], y: e?.y ?? q[5],
		turn: mix(other?.[6] ?? q[6], q[6], t) / 100, notch: Math.max(0, q[7]), noose: q[7] >= 0, jolt: clamp(1 - (tm - q[8] / 100) / .22) * +(tm * 100 >= q[8]), ids: q.slice(9), n };
}

// The only thing drawn by strokes: a dark edge, the flax and its twist.
function cord(ctx, pts, alpha, wide = 1, hot = 0) {
	if (pts.length < 2) return;
	ctx.beginPath();
	ctx.moveTo(pts[0].x, pts[0].y);
	for (const p of pts) ctx.lineTo(p.x, p.y);
	ctx.lineCap = 'butt';
	ctx.lineJoin = 'round';
	const full = ctx.globalAlpha;
	ctx.globalAlpha = full * alpha;
	for (const [color, w, dash] of [['#151320', 9, []], [hot ? '#e2574c' : '#d9a441', 5.5, []], ['#fff0c0', 2.5, [5, 5]]]) {
		ctx.strokeStyle = color;
		ctx.lineWidth = w * wide;
		ctx.setLineDash(dash);
		ctx.stroke();
	}
	ctx.setLineDash([]);
	ctx.globalAlpha = full;
}

const heap = q => 16 + 9.5 * Math.sqrt(q.n);

// A coil lies around the heap: its far half behind the bodies, the near half over them. Every turn leans its own way.
// «inward» 0…1: an unfinished rope winds down to the knife it is tied to.
function coilAt(q, r, a, u, inward = 0) {
	const lean = Math.sin(u * .55 + q.id) * .2, bulge = (1 + Math.sin(u * 1.7 + q.id) * .05) * (1 - .95 * inward);
	return { x: q.x + Math.cos(a) * r * bulge, y: q.y + 4 - 6 * u / (Math.PI * 2) - 18 * inward + (Math.sin(a) * .64 + Math.cos(a) * lean) * r * bulge };
}

function coils(ctx, q, turns, from, front, alpha, tight = 1, hot = 0, open = false) {
	const r = heap(q) * tight, total = Math.abs(turns) * Math.PI * 2, side = Math.sign(turns) || 1, steps = Math.ceil(total / .22);
	let run = [];
	const flush = () => { cord(ctx, run, alpha, .8, hot); run = []; };
	for (let i = 0; i <= steps; i++) {
		const u = i / Math.max(1, steps) * total, a = from - side * u, inward = open ? (i / Math.max(1, steps)) ** 2 : 0;
		if ((Math.sin(a) >= 0 || inward > .6) !== front) { flush(); continue; }
		run.push(coilAt(q, r, a, u, inward));
	}
	flush();
}

export function ropeSkins(view, enemy) {
	const q = ropeNow(view);
	if (!q || q.mode === FLY) return;
	const { tm } = view;
	for (const id of [q.id, ...q.ids]) {
		if (!id) continue;
		const lean = id % 2 ? 1 : -1, bound = q.mode === BOUND;
		enemy(id, { calm: true, rot: lean * (bound ? .1 : .05) + Math.sin(tm * (bound ? 9 : 16) + id) * .05 + q.jolt * lean * .22, sx: 1 - q.jolt * .12, lift: q.jolt * 4 });
	}
}

export function drawRope(view) {
	const { ctx, renderer, layer, own, x, y, tm, events } = view, q = ropeNow(view), front = layer === 'front', alpha = own ? 1 : .5;
	const knife = renderer.sprites.get('evo_ranger_knife'), pop = renderer.sprites.get('evo_ranger_pop'), snap = renderer.sprites.get('evo_ranger_snap');
	if (q) {
		const a = Math.atan2(q.y - y, q.x - x), hx = x + Math.cos(a) * 10, hy = y - 8;
		if (q.mode === FLY) {
			const k = clamp(q.age / Math.max(.05, q.span)), px = mix(hx, q.x, k), py = mix(hy, q.y - 12, k);
			if (front) {
				cord(ctx, [{ x: hx, y: hy }, { x: px, y: py }], alpha);
				stamp(ctx, knife, 0, px, py, 50, 50, alpha, a);
			}
		} else if (q.mode === LINE) {
			// The rope comes off the side of the heap, as a line does from a post.
			// Straight to the knife at first: the bend grows with the heap and with the way round it.
			const bend = Math.min(1, Math.abs(q.turn) / 2.2, q.n / 5), wide = .55 + .45 * Math.min(1, q.n / 10), r = heap(q) * wide * bend, side = Math.sign(q.turn) || 1;
			const from = a + Math.PI - side * 1.2 * bend, ex = q.x + Math.cos(from) * r, ey = q.y + mix(-14, 4, bend) + Math.sin(from) * r * .64;
			if (bend >= .5) coils(ctx, q, side * Math.min(2, Math.abs(q.turn) / (2 * Math.PI) + .35), from, front, alpha, wide * bend, 0, true);
			if (front) {
				const shake = Math.sin(tm * 60) * 1.2;
				cord(ctx, [{ x: hx, y: hy }, { x: mix(hx, ex, .5) + shake * Math.sin(a), y: mix(hy, ey, .5) - shake * Math.cos(a) }, { x: ex, y: ey }], alpha);
				stamp(ctx, knife, 1, q.x, q.y - 30, 52, 52, alpha);
			}
		} else {
			const grip = clamp(q.age / .14), slack = clamp(1 - q.left / .35), tight = 1.25 - .25 * grip - .05 * q.notch - q.jolt * .1 + slack * .3;
			coils(ctx, q, 2.6, a + Math.PI, front, alpha, tight, q.jolt > .3 && q.notch);
			if (front) {
				if (q.noose) cord(ctx, [{ x: hx, y: hy }, { x: q.x - Math.cos(a) * heap(q) * tight, y: q.y - 4 - Math.sin(a) * heap(q) * .64 }], alpha, 1, q.jolt > .3 && q.notch);
				stamp(ctx, knife, 1, q.x, q.y - 30, 52, 52, alpha);
			}
		}
	}
	if (!front) return;
	for (const { data, age } of events) {
		const [kind, px, py] = data;
		if (kind === 20 && age < .18) stamp(ctx, pop, 0, px, py - 14, 60 * (.7 + age * 3), undefined, alpha * (1 - age / .2));
		if ((kind === 21 || kind === 22) && age < .24) stamp(ctx, pop, 0, px, py - 12, (kind === 21 ? 110 : 90) * (.7 + age * 2), undefined, alpha * (1 - age / .26), age * 3);
		if (kind === 23 && age < .42) stamp(ctx, snap, Math.min(2, Math.floor(age / .14)), px, py - 12, 150 * (.8 + age), 112 * (.8 + age), alpha);
		if (kind === 24 && age < .2) stamp(ctx, pop, 0, px, py - 6, 70 * (.7 + age * 2.5), undefined, alpha * (1 - age / .24));
	}
}
