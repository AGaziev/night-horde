import { stamp } from './evo-sprites.js';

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

// #687. Rows of evo-ranger.js on the server: focus time, knives, bodies, fallen, pile, rope, sheaf, wrapped boss.
const KNIVES = 1, BODIES = 2, FALLEN = 3, PILE = 4, ROPE = 5, SHEAF = 6, WRAP = 7;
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

// The rope is pulled tight when the clock reaches the snapshot of the new bundle. Until then all is as it was.
const present = ({ extra, prevExtra, tm, game }) => (extra?.[SHEAF] && !(tm >= game.view.b.tm) && prevExtra?.[SHEAF]?.[0] !== extra[SHEAF][0] ? prevExtra : extra);

function sheafNow(view) {
	const { prevExtra, tm, t } = view;
	const q = present(view)?.[SHEAF] || prevExtra?.[SHEAF]; // the last one stays until the lace breaks
	if (!q) return null;
	const was = prevExtra?.[SHEAF]?.[0] === q[0] ? prevExtra[SHEAF] : null, s = live(q, was, 4, tm);
	const age = Math.max(0, tm - s[4] / 100), mode = tm * 100 < s[4] ? 1 : s[3], n = q.length - 6;
	const lift = mode === 2 ? 30 * Math.sin(Math.PI * clamp(age / .3)) : mode === 1 ? 4 * clamp(1 - age / .1) : 0;
	return { x: mix(was?.[1] ?? q[1], q[1], t), y: mix(was?.[2] ?? q[2], q[2], t), ids: q.slice(6), mode, age, lift, n, born: q[0] / 100,
		jolt: clamp(1 - (tm - q[5] / 100) / .22) * +(tm * 100 >= q[5]), vx: was ? q[1] - was[1] : 0, vy: was ? q[2] - was[2] : 0, wide: 40 * Math.min(1, Math.sqrt(n / 9)) };
}

function bare(game, id, tm, worn) {
	const type = typeOf(game, id), look = LOOKS[type] ?? LOOKS[1];
	const skin = { sheet: look.big ? 'evo_ranger_brute' : 'evo_ranger_bodies', frame: look.body + Math.floor(tm * (worn ? 7 : 11) + id) % 2, lift: look.air ?? 0, calm: true, scale: 1 };
	return { skin, look, type };
}

export function skins(view, enemy) {
	const { game, renderer, tm } = view, extra = present(view) || view.prevExtra;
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
	const q = sheafNow(view);
	if (q) for (const id of q.ids) {
		const skin = dress(id), lean = id % 2 ? 1 : -1, over = skin.over;
		skin.calm = true;
		if (skin.frame === undefined) skin.frame = Math.floor(tm * (q.mode === 2 ? 14 : 7) + id) % 4;
		skin.lift += q.lift + (q.mode === 4 ? 5 * Math.abs(Math.sin(tm * 15 + id)) : 0) + q.jolt * 7;
		skin.rot = q.mode === 0 ? lean * Math.sin(q.age * 22) * .5
			: q.mode === 3 ? lean * 1.35 * Math.min(1, q.age * 9) + Math.sin(tm * 21 + id) * .16
			: q.mode >= 4 ? lean * .75 + Math.sin(tm * 17 + id) * .22 : lean * .16 + Math.sin(tm * (q.mode === 2 ? 25 : 11) + id) * .1;
		skin.rot += q.jolt * lean * .35;
		const land = q.mode === 1 ? clamp(1 - q.age / .13) : 0;
		skin.sx = 1 + land * .28;
		skin.sy = 1 - land * .3 + (q.mode === 2 ? .14 : 0);
		skin.over = over;
		enemy(id, skin);
		done.add(id);
	}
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

// The rope is the only thing drawn by strokes: an outline, the flax and its twist.
function cord(ctx, pts, alpha, wide = 1, bright = false) {
	if (pts.length < 2) return;
	ctx.beginPath();
	ctx.moveTo(pts[0].x, pts[0].y);
	for (let i = 1; i < pts.length - 1; i++) ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
	ctx.lineTo(pts.at(-1).x, pts.at(-1).y);
	ctx.lineCap = ctx.lineJoin = 'round';
	const full = ctx.globalAlpha;
	for (const [color, w, dash] of [['#151320', 6, []], [bright ? '#f5d68a' : '#c99643', 3.6, []], [bright ? '#f6f2e7' : '#f5d68a', 1.8, [4, 5]]]) {
		ctx.globalAlpha = full * alpha;
		ctx.strokeStyle = color;
		ctx.lineWidth = w * wide;
		ctx.setLineDash(dash);
		ctx.stroke();
	}
	ctx.setLineDash([]);
	ctx.globalAlpha = full;
}

function trail(view, m, q) {
	const { ctx, renderer, tm, x, y, own } = view, rope = present(view)?.[ROPE];
	const last = m.path.at(-1);
	if (last && (Math.hypot(last.x - x, last.y - y) > 150 || tm < last.at)) m.path.length = 0;
	if (!last || Math.hypot(last.x - x, last.y - y) >= 9) m.path.push({ x, y: y + 9, at: tm });
	while (m.path.length && tm - m.path[0].at > 9) m.path.shift();
	if (!rope) return;
	const from = Math.max(rope[0], rope[2]) / 100, pts = m.path.filter(p => p.at >= from), alpha = (own ? .8 : .36) * (q && !rope[1] ? .45 : 1);
	// Beside a finished bundle the new rope is faint and starts after the last point near it: this bundle is on no line.
	if (q) pts.splice(0, pts.findLastIndex(p => Math.hypot(p.x - q.x, p.y - q.y) < 110) + 1);
	if (pts.length < 2) return;
	const all = [...pts, { x, y: y + 9 }];
	const cut = Math.min(all.length - 2, Math.floor(all.length * .22));
	const peg = renderer.sprites.get('evo_ranger_peg');
	if (!(q?.mode >= 4)) { // behind a load on the line a second rope would only confuse, its knot is enough
		cord(ctx, all.slice(0, cut + 1), alpha * .45);
		cord(ctx, all.slice(cut), alpha);
		stamp(ctx, peg, 0, all[0].x, all[0].y - 10, 34, 34, alpha);
	}
	if (!rope[1]) return;
	let near = null, best = 150;
	for (let i = 0; i < pts.length - 25; i++) {
		const d = Math.hypot(pts[i].x - x, pts[i].y - y);
		if (d < best) { best = d; near = i; }
	}
	if (near === null) return;
	cord(ctx, pts.slice(Math.max(0, near - 7), near + 8), own ? 1 : .5, 1.5 + .25 * Math.sin(tm * 22), true);
	stamp(ctx, peg, 1, pts[near].x, pts[near].y, 34, 34, own ? 1 : .5, Math.sin(tm * 14) * .2);
}

function tighten(view, m, fx) {
	const { ctx, own, tm } = view, [, cx, cy, from] = fx.data;
	if (!fx.loop) fx.loop = m.path.filter(p => p.at >= from / 100 - .05 && p.at <= fx.start + .05);
	const k = clamp(fx.age / .27), u = k * k;
	if (k >= 1 || fx.loop.length < 3) return;
	const pts = [...fx.loop, fx.loop[0]].map(p => {
		const a = Math.atan2(p.y - cy, p.x - cx);
		return { x: mix(p.x, cx + Math.cos(a) * 44, u) + Math.sin(tm * 90 + p.x) * 2, y: mix(p.y, cy + Math.sin(a) * 20, u) };
	});
	cord(ctx, pts, own ? 1 : .5, 1.7, true);
}

// Who is tied: the heads of the bundle stick out over the rope and scream.
function faces(view, q, w, alpha) {
	const { ctx, game, renderer, extra, tm } = view, sheet = renderer.sprites.get('evo_ranger_heads'), bare = new Set();
	const looks = extra?.[BODIES] || [], worn = new Map();
	for (let i = 0; i < looks.length; i += 2) looks[i + 1] < 10 ? bare.add(looks[i]) : worn.set(looks[i], looks[i + 1] - 10);
	const ids = q.ids.filter(id => !bare.has(id)).slice(0, 8), back = ids.length > 4 ? Math.floor(ids.length * .45) : 0;
	const lie = q.mode === 3 ? clamp(q.age * 9) : 0;
	ids.forEach((id, k) => {
		const rear = k < back, n = rear ? back : ids.length - back, i = rear ? k : k - back, u = n > 1 ? i / (n - 1) - .5 : 0;
		const type = worn.get(id) ?? typeOf(game, id), size = (type === 4 ? 42 : 34) * (1 + q.jolt * .18);
		const shake = Math.sin(tm * (q.mode === 2 ? 27 : 15) + id * 2), fall = lie * (30 + 14 * Math.abs(u));
		stamp(ctx, sheet, headFrame(type, q.jolt > 0 || q.mode === 2 || q.mode >= 4 || Math.sin(tm * 9 + id) > .2),
			q.x + u * w * (rear ? .52 : ids.length > 3 ? .74 : .5) * (1 + lie * .7), q.y - q.lift - w * .21 - (rear ? 21 : 0) - Math.abs(shake) * 3 + Math.abs(u) * 8 + fall * (rear ? 1.1 : .7),
			size, size, alpha, shake * .14 + u * .5 + lie * u * 2.4);
	});
}

function sheaf(view, q, layer, m) {
	const { ctx, renderer, own, x, y, tm } = view, sp = renderer.sprites, band = sp.get('evo_ranger_band'), alpha = own ? 1 : .5;
	const few = q.n <= 3, w = (few ? 32 + 12 * q.n : q.wide * 2 + 50) * (1 + .12 * q.jolt), h = w * .6, lie = q.mode === 3;
	const grip = q.mode === 0 ? clamp(q.age / .26) : 1, scale = 1 + 1.2 * (1 - grip);
	const tilt = q.mode >= 4 ? Math.sin(tm * 15) * .1 : lie ? .1 : 0;
	if (layer === 'ground') {
		if (grip > .6 && !few) stamp(ctx, band, 3, q.x, q.y - 14 - q.lift, w * scale, h * scale, alpha, tilt);
		return;
	}
	if (q.mode === 4) {
		const hx = x + Math.sign(q.x - x) * 9, hy = y - 4, taut = clamp((Math.hypot(q.x - x, q.y - y) - 90) / 35);
		const pts = Array.from({ length: 9 }, (_, i) => {
			const u = i / 8;
			return { x: mix(hx, q.x, u), y: mix(hy, q.y - 12, u) + Math.sin(Math.PI * u) * (26 * (1 - taut) + Math.sin(tm * 50) * 2 * taut) };
		});
		cord(ctx, pts, alpha, 1.25, true);
	}
	if (grip <= .6) return;
	faces(view, q, w, alpha);
	if (few) stamp(ctx, sp.get('evo_ranger_wrap'), 0, q.x, q.y + 7 - q.lift, w * scale, h * scale, alpha, tilt); // a basket for two would look empty
	else stamp(ctx, band, lie ? 2 : q.mode === 2 ? 1 : 0, q.x, q.y - 2 - q.lift, w * scale, h * scale, alpha, tilt);
}

function tracks(view, q, m) {
	const { ctx, renderer, own, tm } = view, sheet = renderer.sprites.get('evo_ranger_dust');
	if (q?.mode >= 4 && Math.hypot(q.vx, q.vy) > 7 && tm - (m.dust.at(-1)?.at ?? -1) > .055) m.dust.push({ x: q.x, y: q.y + 12, at: tm, s: (.8 + Math.random() * .5) * (q.n <= 3 ? .6 : 1) });
	m.dust = m.dust.filter(d => tm - d.at < .45 && tm >= d.at);
	for (const d of m.dust) stamp(ctx, sheet, Math.min(2, Math.floor((tm - d.at) / .15)), d.x, d.y - (tm - d.at) * 20, 70 * d.s, 47 * d.s, (own ? .9 : .4) * (1 - (tm - d.at)));
}

const pops = { 11: 58, 13: 40, 15: 34 };
function moment(view, fx, layer, m) {
	const { ctx, renderer, own, x, y, extra } = view, { data, age } = fx, [kind, px, py] = data, alpha = own ? 1 : .5, sp = renderer.sprites;
	const pop = sp.get('evo_ranger_pop'), heads = sp.get('evo_ranger_heads'), dust = sp.get('evo_ranger_dust'), snap = sp.get('evo_ranger_snap'), pid = view.row[0];
	if (layer === 'ground') {
		if (kind === 20) {
			hear(view, fx, ['wire', px - 9, py, px + 9, py, 0], ['arc', pid, 0, 0, 0, 0, 0, 0]);
			tighten(view, m, fx);
		}
		if ((kind === 21 || kind === 22) && age < .36) stamp(ctx, dust, Math.min(2, Math.floor(age / .12)), px, py + 14, (data[3] ? 150 : 112) * (.8 + age), (data[3] ? 92 : 68) * (.8 + age), alpha);
		if (kind === 21) hear(view, fx, ['boom', px, py, 0]);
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
	} else if (kind === 22 && age < .42) {
		hear(view, fx, ['wire', px - 9, py, px + 9, py, 1], ['boom', px, py, 0]);
		stamp(ctx, snap, Math.min(2, Math.floor(age / .14)), px, py - 12, 150 * (.8 + age), 112 * (.8 + age), alpha);
	} else if ((kind === 23 || kind === 24) && age < .2) {
		hear(view, fx, kind === 24 ? ['boom', px, py, 0] : ['hit', px, py, 1]);
		const size = (kind === 24 ? 70 : 46) * (.7 + age * 2.5);
		stamp(ctx, pop, 0, px, py - 6, size, size, alpha * (1 - age / .24), age * 4);
	}
}

export function status(id, { extra, tm }) {
	const q = extra?.[SHEAF];
	if (id === 'rangerHeads' && extra?.[KNIVES]) return extra[KNIVES][0] === 1 ? 'за спинами' : 'летят';
	if (id === 'rangerSheaf' && q) return 'связаны';
	return '';
}

export function draw(view) {
	const { ctx, renderer, game, layer, state, extra, events, own } = view, m = recall(view), q = sheafNow(view);
	if (layer === 'ground') {
		if (extra || events.length) trail(view, m, q);
		tracks(view, q, m);
	}
	if (extra?.[PILE]) pile(view, layer);
	if (q) sheaf(view, q, layer, m);
	for (const fx of events) if (fx.data[0] >= 10) moment(view, fx, layer, m);
	if (layer !== 'front') return;
	if (extra?.[KNIVES]) knives(view);
	const boss = extra?.[WRAP] && game.enemyPos(extra[WRAP][0], {});
	if (boss) stamp(ctx, renderer.sprites.get('evo_ranger_wrap'), 0, boss.x, boss.y + 26, 92, 54, own ? 1 : .5);
	focus(view);
}
