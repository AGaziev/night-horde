import { stamp } from './evo-sprites.js';
import { drawRope, ropeSkins } from './evo-ranger-rope.js';

const half = Math.PI / 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = v => Math.max(0, Math.min(1, v));
const back = (t, k = 6) => Math.exp(-k * t) * Math.cos(t * 30);

// «Прицел» and «Навылет» look exactly as they did in v97.
function focus({ ctx, renderer, game, state, events, own }) {
	const art = renderer.sprites.get('evo_focus');
	if (!art) return;
	if (state && own) {
		const enemy = game.enemyPos(state[0], {});
		if (enemy) {
			const side = Math.min(136, Math.max(52, 2.8 * state[1] + 22));
			stamp(ctx, art, state[2] ? 2 : 1, enemy.x, enemy.y, side, side, .86);
		}
	}
	for (const { data, age } of events) {
		if (data[0] === 1) {
			const shot = game.shots.get(data[1]);
			if (shot?.show) stamp(ctx, art, data[2] ? 4 : 3, shot.x, shot.y, 48, 48,
				own ? 1 : .6, Math.atan2(shot.vy, shot.vx));
		} else if (data[0] === 2 && age < .18) {
			const side = (data[3] === 2 ? 52 : 36) * (1 - 2 * age);
			stamp(ctx, art, 5, data[1], data[2], side, side, (own ? 1 : .5) * (1 - age / .18));
		}
	}
}

// #687. Rows of evo-ranger.js on the server: focus time, knives, bodies, fallen, pile, free, sheaf (evo-ranger-rope.js).
const KNIVES = 1, BODIES = 2, FALLEN = 3, PILE = 4;
// Enemy type -> its place in the strips of heads and headless bodies, and where the neck is (world px from the feet).
const LOOKS = {
	0: { head: 0, body: 0, neck: [3, 20], air: 7 }, 1: { head: 2, body: 2, neck: [5, 24] }, 3: { head: 4, body: 4, neck: [3, 22] },
	2: { head: 6, body: 6, neck: [3, 16], air: 7 }, 6: { head: 8, body: 8, neck: [10, 14] }, 7: { head: 10, body: 10, neck: [5, 24] },
	4: { head: 12, body: 0, neck: [7, 38], big: true },
};
const headFrame = (type, open) => (LOOKS[type]?.head ?? 2) + +open;

// What the picture remembers between frames: the path of the rope, the moment a body fell, dust behind the load.
const memory = new WeakMap();
function recall({ game, row }) {
	let all = memory.get(game);
	if (!all) memory.set(game, all = new Map());
	let m = all.get(row[0]);
	if (!m) all.set(row[0], m = { path: [], fell: new Map(), dust: [], loop: null });
	return m;
}

const typeOf = (game, id) => { const b = game.view.b, i = b.eIdx.get(id); return i === undefined ? 1 : b.e[i + 1]; };

// The row belongs to the newer snapshot. Until its moment comes the older one is still on the screen.
const live = (now, was, at, tm) => (was && tm * 100 < now[at] ? was : now);

function bare(game, id, tm, worn) {
	const type = typeOf(game, id), look = LOOKS[type] ?? LOOKS[1];
	const skin = { sheet: look.big ? 'evo_ranger_brute' : 'evo_ranger_bodies', frame: look.body + Math.floor(tm * (worn ? 7 : 11) + id) % 2, lift: look.air ?? 0, calm: true, scale: 1 };
	return { skin, look, type };
}

export function skins(view, enemy) {
	const { game, renderer, tm } = view, extra = view.extra || view.prevExtra;
	ropeSkins(view, enemy);
	if (!extra) return;
	const m = recall(view), heads = renderer.sprites.get('evo_ranger_heads'), stars = renderer.sprites.get('evo_ranger_pop');
	const own = new Map(), done = new Set();
	const list = extra[BODIES] || [];
	for (let i = 0; i < list.length; i += 2) own.set(list[i], list[i + 1]);
	const dress = id => {
		if (!own.has(id)) return { lift: 0, calm: true };
		const look = own.get(id), { skin, look: L } = bare(game, id, tm, look >= 10);
		if (look >= 10) {
			skin.over = (ctx, x, y, { foot, flip }) => stamp(ctx, heads, headFrame(look - 10, Math.sin(tm * 5 + id) > .5),
				x + (flip ? -1 : 1) * L.neck[0], y + foot - L.neck[1] - 9 + Math.sin(tm * 14 + id), 31, 31);
			skin.calm = false;
		}
		return skin;
	};
	const fallen = extra[FALLEN] || [], ids = new Set();
	for (let i = 0; i < fallen.length; i += 2) {
		const id = fallen[i];
		ids.add(id);
		if (done.has(id)) continue;
		if (!m.fell.has(id)) m.fell.set(id, tm);
		const age = tm - m.fell.get(id), side = id % 2 ? 1 : -1, skin = dress(id), fly = clamp(age / .28), spin = fallen[i + 1];
		skin.calm = true;
		skin.frame ??= Math.floor(tm * 9 + id) % 4;
		skin.lift += Math.sin(Math.PI * fly) * (spin ? 34 : 12) - 5 * fly;
		skin.rot = side * (fly < 1 ? fly * (spin ? 1.5 + 2 * Math.PI : 1.5) : 1.5 + Math.sin(tm * 18 + id) * .09);
		const flat = clamp(1 - (age - .28) / .12) * +(fly === 1);
		skin.sx = 1 - flat * .3;
		skin.sy = 1 + flat * .25;
		if (fly === 1) skin.over = (ctx, x, y) => stamp(ctx, stars, 1, x, y - 17 + Math.sin(tm * 9 + id) * 2, 20, 20, .95, Math.sin(tm * 6 + id) * .4);
		enemy(id, skin);
		done.add(id);
	}
	for (const id of m.fell.keys()) if (!ids.has(id)) m.fell.delete(id);
	for (const [id, look] of own) {
		if (done.has(id)) continue;
		const skin = dress(id);
		if (look < 10) {
			skin.scale = 1.3;
			skin.lift += look === 1 ? Math.abs(Math.sin(tm * 22 + id)) * 3 : Math.abs(Math.sin(tm * 13 + id)) * 7;
			skin.rot = look === 1 ? .5 * Math.sin(tm * 19 + id) : .2 * Math.sin(tm * 13 + id);
		}
		enemy(id, skin);
	}
}

function hear({ game }, fx, ...events) {
	if (fx.heard) return;
	fx.heard = true;
	for (const e of events) game.sound?.fx(e, game);
}

function knives(view) {
	const { ctx, renderer, extra, prevExtra, tm, t, x, y, own } = view, q = extra[KNIVES];
	const sheet = renderer.sprites.get('evo_ranger_knife'), heads = renderer.sprites.get('evo_ranger_heads'), dust = renderer.sprites.get('evo_ranger_dust');
	const alpha = own ? 1 : .5, was = prevExtra?.[KNIVES];
	const first = q[0] === 1 ? q : was?.[0] === 1 && tm * 100 < q[1] ? was : null;
	if (first) {
		const [, at, x0, y0, mx, my, na, lean] = first, nx = Math.cos(na / 100), ny = Math.sin(na / 100);
		const order = ny > 0 ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0];
		for (const i of order) {
			const age = tm - at / 100 - Math.abs(i - 2) * .025, u = clamp(age / .3), off = (i - 2) * 44;
			const gx = mx + nx * off, gy = my + ny * off, px = mix(x0, gx, u), py = mix(y0, gy, u);
			if (u < 1) {
				const full = ctx.globalAlpha;
				ctx.globalAlpha = full * .3 * alpha;
				ctx.fillStyle = '#151320';
				ctx.fillRect(px - 12, py - 2, 24, 5);
				ctx.globalAlpha = full;
				stamp(ctx, sheet, 0, px, py - 8 - 95 * Math.sin(Math.PI * u), 58, 58, alpha, Math.atan2(gy - y0, gx - x0) + (gx < x0 ? -1 : 1) * u * (Math.PI * 4));
				continue;
			}
			const rest = age - .3, tilt = Math.sign(x - gx || 1) * (lean / 100) * .55 + back(rest) * .5 + (lean > 40 ? Math.sin(tm * 55 + i) * .07 : 0);
			if (rest < .28) stamp(ctx, dust, Math.min(2, Math.floor(rest / .095)), gx, gy + 4, 56, 38, alpha);
			stamp(ctx, sheet, 1, gx + Math.sin(tilt) * 14, gy - 16, 58, 58, alpha, tilt);
		}
		return;
	}
	for (let i = 0; i < 5; i++) {
		const k = 2 + i * 3;
		if (q[k + 2] < 0) continue;
		let ax = q[k], ay = q[k + 1];
		if (was?.[0] === 2) { ax = was[k]; ay = was[k + 1]; }
		else if (was?.[0] === 1) { ax = was[4] + Math.cos(was[6] / 100) * (i - 2) * 44; ay = was[5] + Math.sin(was[6] / 100) * (i - 2) * 44; }
		const px = mix(ax, q[k], t), py = mix(ay, q[k + 1], t) - 10, a = Math.atan2(y - py, x - px);
		stamp(ctx, sheet, 0, px, py, 62, 62, alpha, a);
		let code = q[k + 2], n = 0;
		const row = [];
		while (code) { row.push(code % 16 - 1); code = Math.floor(code / 16); }
		for (const type of row) {
			const back = 16 - n * 17;
			stamp(ctx, heads, headFrame(type, Math.sin(tm * 24 + i * 2 + n) > 0), px + Math.cos(a) * back, py + Math.sin(a) * back - 2, 31, 31, alpha, Math.sin(tm * 20 + n + i) * .25);
			n++;
		}
	}
}

function pile(view, layer) {
	const { ctx, renderer, extra, prevExtra, tm, t, own } = view, p = extra[PILE], was = prevExtra?.[PILE] || p;
	const sheet = renderer.sprites.get('evo_ranger_pile'), age = tm - p[0] / 100, roll = age < .5;
	if (roll !== (layer === 'front')) return;
	const x = mix(was[1], p[1], t), y = mix(was[2], p[2], t), side = Math.cos(p[4] / 100) < 0 ? -1 : 1, size = .66 + .045 * Math.min(8, p[3]);
	if (roll) stamp(ctx, sheet, 2, x, y - 16 - 14 * Math.abs(Math.sin(age * 14)), 92 * size, 66 * size, own ? 1 : .5, side * age * 13);
	else stamp(ctx, sheet, Math.floor(tm * 7) % 2, x, y - 12, 96 * size, 69 * size, own ? 1 : .5, Math.sin(tm * 17) * .05);
}

const pops = { 11: 58, 13: 40, 15: 34 };
function moment(view, fx, layer, m) {
	const { ctx, renderer, own, x, y, extra } = view, { data, age } = fx, [kind, px, py] = data, alpha = own ? 1 : .5, sp = renderer.sprites;
	const pop = sp.get('evo_ranger_pop'), heads = sp.get('evo_ranger_heads'), dust = sp.get('evo_ranger_dust'), pid = view.row[0];
	if (layer === 'ground') {
		if (kind === 20) hear(view, fx, ['hit', px, py, 1]);
		if (kind === 21) hear(view, fx, ['wire', px - 9, py, px + 9, py, 1], ['boom', px, py, 0]);
		if (kind === 22) hear(view, fx, ['wire', px - 9, py, px + 9, py, 1], ['snap', px, py]);
		if ((kind === 21 || kind === 23) && age < .36) stamp(ctx, dust, Math.min(2, Math.floor(age / .12)), px, py + 14, 130 * (.8 + age), 80 * (.8 + age), alpha);
		return;
	}
	if (kind === 10) {
		hear(view, fx, ['snap', px, py], ['icesh', px, py]);
		if (age < .12) stamp(ctx, pop, 0, px, py - 14, 44, 44, alpha);
		if (age < .3) stamp(ctx, heads, headFrame(data[3], true), px + (x - px) * age * .5, py - 18 - 46 * Math.sin(Math.PI * Math.min(1, age / .34)), 32, 32, alpha, age * 16);
	} else if (pops[kind] && age < .2) {
		hear(view, fx, kind === 11 ? ['icesh', px, py] : ['snap', px, py]);
		const size = pops[kind] * (.7 + age * 3);
		stamp(ctx, pop, 0, px, py - (kind === 13 ? 16 : 4), size, size, alpha * (1 - age / .24));
	} else if (kind === 14) hear(view, fx, ['arc', pid, 0, 0, 0, 0, 0, 0]);
	else if (kind === 12) {
		hear(view, fx, ['hook', pid, 0, .01]);
		if (age < .16) stamp(ctx, pop, 0, x, y - 14, 62, 62, alpha * (1 - age / .2));
		if (!extra?.[PILE] && age < .5) for (let i = 4; i < data.length; i++) {
			const a = -half + (i - 4 - (data.length - 5) / 2) * .5, r = 170 * age;
			stamp(ctx, heads, headFrame(data[i], Math.sin(age * 40 + i) > 0), x + Math.cos(a) * r, y - 26 + Math.sin(a) * r + 150 * age * age, 42 * (1 - age), 42 * (1 - age), alpha, a * age * 6);
		}
	}
}

export function status(id, view) {
	const { extra } = view, q = extra?.[6];
	if (id === 'rangerHeads' && extra?.[KNIVES]) return extra[KNIVES][0] === 1 ? 'за спинами' : 'летят';
	if (id === 'rangerSheaf' && q) return q[0] === 2 ? 'связаны' : 'на верёвке';
	return '';
}

export function draw(view) {
	const { layer, extra, events } = view, m = recall(view);
	if (extra?.[PILE]) pile(view, layer);
	drawRope(view);
	for (const fx of events) if (fx.data[0] >= 10) moment(view, fx, layer, m);
	if (layer !== 'front') return;
	if (extra?.[KNIVES]) knives(view);
	focus(view);
}
