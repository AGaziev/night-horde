// #685, #687. The native sword and bash, then the knight's things: a gate of shields, the answer of
// the blade and the ram. Bodies thrown about by them are posed in skins().
import { ENEMY_TYPES } from '/shared/content.js';

function paint(ctx, sheet, x, y, angle, scale, alpha, frame = 0) {
	if (!sheet || alpha <= 0) return;
	const { img, cw, ch, ax, ay } = sheet;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(angle);
	ctx.scale(scale, scale);
	ctx.globalAlpha *= alpha;
	ctx.drawImage(img, frame * cw, 0, cw, ch, -ax, -ay, cw, ch);
	ctx.restore();
}

function cut(view, data, alpha) {
	const { ctx, renderer, tm, x, y } = view;
	const [, start, axis, reach, sign, bits, ox, oy] = data;
	const f = (tm - start / 100) / .2;
	if (f < 0 || f > 1.24) return;
	const hand = bits & 2, px = hand ? x : ox, py = hand ? y : oy;
	// One sword at a time: neither beside the ram nor beside a heavy blow.
	if (hand && (view.extra?.[2] || view.events?.some(({ data: d }) => d[0] > 40 && tm > d[1] / 100 - (d[0] === 42 ? .2 : 0) && tm < d[1] / 100 + .28))) return;
	const glow = hand ? view.extra?.[1]?.[0] ?? 0 : 0;
	const blade = renderer.sprites.get(glow ? 'evo_knight_blade' : 'evo_knight_sword');
	const half = bits & 1 ? 1.04 : 1.38;
	const dir = u => axis / 100 + sign * half * (2 * u * u * (3 - 2 * u) - 1);
	const angle = dir(Math.min(1, f));
	const opacity = alpha * (bits & 8 ? 1 : .65) * Math.min(1, (1.24 - f) / .24);
	// The afterimages follow the path already swept, never the uncut arc.
	for (const offset of [.16, .08, 0]) {
		if (f < offset) continue;
		paint(ctx, blade, px, py, dir(Math.min(1, f - offset)), reach / 266 * (1 + .09 * glow), opacity * (offset ? .2 + .12 * glow : 1), glow ? glow - 1 : 0);
	}
	if (bits & 4) {
		paint(ctx, renderer.sprites.get('evo_knight_spark'), px + Math.cos(angle) * reach,
			py + Math.sin(angle) * reach, angle, .59, opacity);
	}
}

function wave({ ctx, renderer, tm }, data, alpha) {
	const [, start, x, y, axis, reach, width] = data;
	const f = (tm - start / 100) / .18;
	if (f < 0 || f > 1) return;
	const angle = axis / 100, d = reach + 155 * f;
	paint(ctx, renderer.sprites.get('blade_steel'), x + Math.cos(angle) * d, y + Math.sin(angle) * d,
		angle, width / 100, alpha, 1);
}

// The native bash after a real stance.
function bash({ ctx, renderer, x, y, state, tm, row }, alpha) {
	const [flags, start, ox, oy, axis] = state, plate = renderer.sprites.get('evo_knight_shield');
	if (flags & 1) paint(ctx, plate, x + (row[10] < 0 ? -22 : 22), y - 3, 0, .39, alpha);
	if (flags & 2) paint(ctx, renderer.sprites.get('evo_knight_spark'), x, y - 30, tm * 2, .4, alpha);
	const u = (tm - start / 100) / .28;
	if (start == null || u < 0 || u >= 1) return;
	const a = axis / 100, dx = Math.cos(a), dy = Math.sin(a), px = ox + dx * 188 * u, py = oy + dy * 188 * u;
	// Expanding shoulders ride the front of the push.
	for (const side of [-1, 1]) {
		const d = side * (19 + u * 35);
		paint(ctx, plate, px - dy * d, py + dx * d, a + Math.PI / 2, .45, alpha * .76);
	}
	paint(ctx, plate, px, py, a + Math.PI / 2, .69, alpha);
}

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
// Lands a little past the mark and comes back.
const spring = u => (u >= 1 ? 1 : 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2);
const art = (view, name) => view.renderer.sprites.get('evo_knight_' + name);

function put({ ctx }, sheet, frame, x, y, size, alpha, { rot = 0, sx = 1, sy = 1, flip = false } = {}) {
	if (!sheet || alpha <= 0) return;
	const w = sheet.cw * size, h = sheet.ch * size;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= clamp(alpha);
	ctx.translate(x, y);
	if (rot) ctx.rotate(rot);
	ctx.scale(flip ? -sx : sx, sy);
	ctx.drawImage(sheet.img, clamp(Math.floor(frame), 0, sheet.frames - 1) * sheet.cw, 0, sheet.cw, sheet.ch, -sheet.ax * size, -sheet.ay * size, w, h);
	ctx.restore();
}

function shade(ctx, x, y, w, alpha) {
	ctx.save();
	ctx.globalAlpha *= alpha;
	ctx.fillStyle = '#151320';
	ctx.beginPath();
	ctx.ellipse(x, y, w, w * .4, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

// The newest row runs ahead of the picture. Until its state begins, a thing keeps the look it had,
// otherwise the gate or the cape would blink at every change.
const kept = new Map();
function steady(view) {
	const { extra, tm, row, events } = view, pid = row[0];
	let k = kept.get(pid);
	if (!k || tm < k.tm - .5) kept.set(pid, k = { things: [] });
	k.tm = tm;
	const out = [0, extra?.[1] ?? 0, 0, extra?.[3] ?? []];
	for (const i of [0, 2]) {
		const q = extra?.[i], old = k.things[i];
		// The heap is already falling: the shield behind it is over.
		const gone = i ? events?.some(({ data }) => data[0] === 42 && data[1] / 100 - .16 <= tm && old && data[1] > old.q[0]) : events?.some(fx => fx.data[0] === 10);
		if (q && tm >= q[0] / 100) {
			// A new gate goes up while the word about the fall of the last one is still on the way.
			if (!i && old && old.q[0] !== q[0] && tm - old.at < .3) k.last = old;
			k.things[i] = { q, at: tm };
			out[i] = q;
		} else if (old && tm - old.at < .3 && !gone) out[i] = old.q;
	}
	if (k.last && tm - k.last.at < .25 && !events?.some(fx => fx.data[0] === 10)) out[4] = k.last.q;
	else k.last = null;
	return out;
}

// ---- the gate

const HALF = 120, PANEL = 30;

// The angle of the leaves around their posts: 0 is shut.
function swing(tm, [, , , , , kick]) {
	const u = kick ? tm - kick / 100 : -1;
	if (u < 0 || u > .75) return 0;
	if (u < .1) return 1.95 * (1 - (1 - u / .1) ** 2);
	if (u < .36) return 1.6 + .35 * Math.cos((u - .1) * 24) * Math.exp(-(u - .1) * 7);
	if (u < .45) return 1.6 * (1 - ((u - .36) / .09) ** 2);
	return -.32 * Math.exp(-(u - .45) * 11) * Math.cos((u - .45) * 34);
}

// Eight tall shields on two hinges. Every one shows the side it is turned to.
function panels(tm, gate, load) {
	const [at, x, y, angle, , kick, dir] = gate, a = angle / 100, nx = Math.cos(a), ny = Math.sin(a), age = tm - at / 100;
	const open = swing(tm, gate), out = [];
	const shake = Math.min(2.6, load * .22) * (Math.abs(open) > .05 ? 0 : 1);
	for (const side of [-1, 1]) for (let i = -1; i < 4; i++) {
		// i = -1 is the post itself, the others go from the hinge to the middle.
		const r = i < 0 ? 0 : 14 + i * PANEL, u = side * (HALF - r * Math.cos(open));
		const bow = 13 * Math.max(0, (Math.abs(u) - 50) / 70) ** 2 * clamp(1 - Math.abs(open) * 2);
		const s = r * Math.sin(open) * dir + bow + (i < 0 ? 0 : shake * Math.sin(tm * 47 + i * 2.1 + side));
		const lx = side * ny * Math.cos(open) + dir * nx * Math.sin(open), ly = -side * nx * Math.cos(open) + dir * ny * Math.sin(open);
		const up = spring(clamp((age - (3 - i) * .018) / .13));
		out.push({ x: x + nx * s - ny * u, y: y + ny * s + nx * u, post: i < 0, turn: Math.atan2(ly, lx), up });
	}
	return out.sort((p, q) => p.y - q.y);
}

// The crowd stands above the gate on the screen or beside it.
const high = gate => Math.sin(gate[3] / 100) < .3;

// Heads and paws over the edge. The second row looks out between the first ones.
const hang = { ghoul: [0, 4], skel: [4, 4], bat: [8, 2], wisp: [10, 2] };
function peep(view, id, now, layer, alpha) {
	const { game, extra, tm } = view, face = hang[foe(game, id)], at = game.enemyPos(id, {}), gate = extra[0];
	if (!face || !at) return;
	const a = gate[3] / 100, up = spring(clamp(now / .18)), beat = Math.floor(tm * 4.5 + id * 1.7);
	const u = (at.y - gate[2]) * Math.cos(a) - (at.x - gate[1]) * Math.sin(a) + (layer === 1 ? 11 : 0);
	put(view, art(view, 'hang'), face[0] + beat % face[1], gate[1] - Math.sin(a) * u + Math.cos(a) * (7 + layer * 9), gate[2] + Math.cos(a) * u - 29 - layer * 12 + (1 - up) * 18 + Math.sin(tm * 15 + id) * 1.5, .74, alpha,
		{ flip: !!(id & 1), rot: Math.sin(tm * 9 + id * 2) * .06 });
}

function drawGate(view, alpha) {
	const { layer, extra, tm } = view, gate = extra[0], bodies = extra[3] ?? [], age = tm - gate[0] / 100;
	if (age < 0) return;
	// The crowd in front of the gate is over it, the crowd behind hangs over the edge of the shields.
	if (high(gate) === (layer === 'ground')) return;
	let load = 0;
	for (let i = 0; i < bodies.length; i += 5) load += +(bodies[i + 1] === 4);
	const sheet = art(view, 'gate'), right = Math.cos(gate[3] / 100) >= 0;
	for (const p of panels(tm, gate, load)) {
		if (p.post) { put(view, sheet, 3, p.x, p.y + 6, .5, alpha, { sy: p.up }); continue; }
		const c = Math.cos(p.turn), s = Math.sin(p.turn), side = Math.abs(s);
		put(view, sheet, side < .4 ? 0 : 1, p.x, p.y + 6, .5, alpha, { sy: p.up, flip: side > .93 ? !right : c * s > 0 });
	}
	if (layer === 'front') for (let i = 0; i < bodies.length; i += 5) if (bodies[i + 1] === 4 && bodies[i + 4] > 0) peep(view, bodies[i], tm - bodies[i + 2] / 100, bodies[i + 3], alpha);
	if (age < .42) {
		const f = age / .14, soil = art(view, 'sod');
		for (const k of [-80, 0, 80]) put(view, soil, f, gate[1] - Math.sin(gate[3] / 100) * k, gate[2] + Math.cos(gate[3] / 100) * k + 8, .8, alpha * (f > 2 ? 3 - f : 1));
	}
}

// Every shield turns over its lower edge and slaps flat onto the grass.
const SLAP = .26;
function foldGate(view, [, x, y, angle, dir = 1, hasty], age, alpha) {
	// Under a gate that is already going up the old one is down at once, a pale shadow on the grass.
	if (hasty) { age += .12; alpha *= .5; }
	const a = angle / 100, nx = Math.cos(a), ny = Math.sin(a), sheet = art(view, 'gate'), { ctx } = view;
	const flat = view.layer === 'ground';
	if (flat !== age >= SLAP) return;
	if (age < .09) {
		for (const p of panels(view.tm, [view.tm * 100 - 100, x, y, angle, 0, 0, 0], 12)) {
			if (p.post) put(view, sheet, 3, p.x, p.y + 6, .5, alpha);
			else put(view, sheet, Math.abs(Math.sin(p.turn)) < .4 ? 0 : 1, p.x, p.y + 6, .5, alpha, { flip: Math.abs(Math.sin(p.turn)) > .93 ? nx < 0 : Math.cos(p.turn) * Math.sin(p.turn) > 0 });
		}
		return;
	}
	const u = clamp((age - .06) / (SLAP - .06)), th = u * u * Math.PI / 2 - (age > SLAP ? .16 * Math.abs(Math.sin((age - SLAP) * 24)) * Math.exp(-(age - SLAP) * 14) : 0);
	const fade = alpha * clamp((.95 - age) / .25), s = Math.sin(th), c = Math.cos(th);
	let wx = -ny, wy = nx;
	if (Math.abs(nx) > .5 ? wx * ny * dir - wy * nx * dir > 0 : wx < 0) { wx = -wx; wy = -wy; }
	const ax = 1 - s + wx * s, ay = wy * s, l = Math.hypot(ax, ay) || 1, ux = nx * dir * s * .82, uy = -c + ny * dir * s * .82;
	for (const end of [-1, 1]) put(view, sheet, 3, x - ny * HALF * end, y + nx * HALF * end + 6, .5, fade * clamp(1 - u * .4), { sy: 1 - .75 * u });
	for (let i = 0; i < 8; i++) {
		const k = (i - 3.5) * PANEL;
		ctx.save();
		ctx.imageSmoothingEnabled = false;
		ctx.globalAlpha *= clamp(fade);
		ctx.translate(x - ny * k, y + nx * k + 6);
		ctx.transform(ax / l, ay / l, -ux, -uy, 0, 0);
		if (sheet) ctx.drawImage(sheet.img, 0, 0, sheet.cw, sheet.ch, -sheet.ax * .5, -sheet.ay * .5, sheet.cw * .5, sheet.ch * .5);
		ctx.restore();
	}
	if (flat) for (let i = -2; i <= 2; i++) puff(view, x + nx * dir * 46 - ny * i * 52, y + ny * dir * 46 + nx * i * 52, age - SLAP - Math.abs(i) * .015, 1.35, alpha);
}

function puff(view, x, y, age, size, alpha) {
	const f = age / .11;
	if (age >= 0 && f < 3) put(view, art(view, 'dust'), f, x, y + 8, .5 * size, alpha * (f > 2 ? 3 - f : 1));
}

function star(view, x, y, age, size, alpha) {
	if (age >= 0 && age < .2) put(view, art(view, 'bonk'), age < .07 ? 0 : 1, x, y - 12, size * (.55 + age), alpha * (age > .13 ? (.2 - age) / .07 : 1), { rot: (x * 7 + y) % 1 });
}

// ---- the shield in the hand, the answer of the blade (#761)

const facing = ({ row }) => Math.atan2(row[11] || 0, row[10] || 1);

function drawGuard(view, alpha) {
	const { extra, tm, layer, x, y } = view, q = extra[1];
	if (!q || extra[2]) return;
	const a = facing(view), dy = Math.sin(a), dx = Math.cos(a), hit = q[1] ? tm - q[1] / 100 : 9;
	if ((layer === 'ground') !== (dy < -.3)) return;
	const kick = hit >= 0 && hit < .18 ? 1 - hit / .18 : 0, flat = Math.abs(dx) > .8;
	put(view, art(view, 'guard'), kick ? 1 : flat ? 2 : 0, x + dx * (30 - 9 * kick), y + dy * 24 - 4, .62 + .12 * kick, alpha, { flip: dx < 0 });
}

// The picture of a sweep begins straight up and goes clockwise.
function arc(ctx, sheet, frame, x, y, from, sign, scale, alpha) {
	if (!sheet || alpha <= 0) return;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= clamp(alpha);
	ctx.translate(x, y);
	ctx.rotate(from + sign * Math.PI / 2);
	ctx.scale(scale, scale * sign);
	ctx.drawImage(sheet.img, frame * sheet.cw, 0, sheet.cw, sheet.ch, -sheet.ax, -sheet.ay, sheet.cw, sheet.ch);
	ctx.restore();
}

function answerBlow(view, [, start, axis, reach, sign, half, stage], alpha) {
	const { ctx, tm, x, y } = view, t = tm - start / 100, f = clamp(t / .26);
	if (t < 0 || t > .44) return;
	const ease = f * f * (3 - 2 * f), h = half / 100, from = axis / 100 - sign * h;
	const frame = t < .09 ? 0 : t < .16 ? 1 : t < .3 ? 2 : t < .37 ? 3 : 4, fade = alpha * [.6, .8, 1][stage - 1];
	arc(ctx, art(view, 'sweep'), frame, x, y, from, sign, reach / 148, fade);
	// A full turn closes with a second crescent.
	if (h > 3 && t > .14) arc(ctx, art(view, 'sweep'), frame, x, y, from + sign * 2.1, sign, reach / 148, fade);
	if (t < .3) paint(ctx, art(view, 'blade'), x, y, from + sign * 2 * h * ease, reach / 266, alpha, stage - 1);
}

function cleave(view, [, start, axis, reach, sign], alpha) {
	const { ctx, tm, x, y } = view, t = tm - start / 100, a = axis / 100, h = 1.35;
	if (t < -.16 || t > .5) return;
	const f = clamp(t / .22), ease = f * f * (3 - 2 * f);
	// The sword goes far behind the shoulder first.
	if (t < .26) paint(ctx, art(view, 'sword'), x, y - 4, t < 0 ? a - sign * (h + .35 * (1 + t / .16)) : a + sign * h * (2 * ease - 1), reach / 266, alpha);
	if (t < .05) return;
	const sheet = art(view, 'cleave'), frame = t < .1 ? 0 : t < .26 ? 1 : t < .36 ? 2 : 3;
	if (sheet) arc(ctx, sheet, frame, x, y, a - sign * Math.PI / 2, sign, reach / 120, .72 * alpha * clamp((.5 - t) / .1));
}

// ---- the big shield that pushes the heap

const FRONT = 58; // the first row of the heap

function drawRam(view, alpha) {
	const { extra, tm, layer, x, y, ctx } = view, q = extra[2];
	if (!q) return;
	const a = q[2] / 100, nx = Math.cos(a), ny = Math.sin(a), age = tm - q[0] / 100;
	if (layer === 'ground') {
		const sheet = art(view, 'plow'), flip = nx < 0;
		ctx.save();
		ctx.imageSmoothingEnabled = false;
		ctx.globalAlpha *= alpha;
		ctx.translate(x + nx * (FRONT + 46), y + ny * (FRONT + 40) + 8);
		ctx.rotate(a);
		ctx.scale(1.15, flip ? -1.9 : 1.9);
		if (sheet) ctx.drawImage(sheet.img, Math.floor(tm * 14) % 4 * sheet.cw, 0, sheet.cw, sheet.ch, -sheet.ax, -sheet.ay, sheet.cw, sheet.ch);
		ctx.restore();
	}
	if ((layer === 'ground') !== (ny < -.3)) return;
	const grow = spring(clamp(age / .1)), side = Math.abs(nx) > .5;
	put(view, art(view, 'wall'), side ? 1 : ny < 0 ? 2 : 0, x + nx * 34, y + ny * 26 + 30, (side ? .82 : .9) * grow, alpha, { flip: nx < 0, rot: nx * .16 + Math.sin(tm * 40) * .02 });
}

// ---- bodies

// Every kind: flat on the belly, arms wide, two steps of a bull's run.
const poses = {
	ghoul: [['folk', 0], ['folk', 1], ['folk', 2], ['folk', 3]],
	skel: [['folk', 4], ['folk', 5], ['folk', 6], ['folk', 7]],
	bat: [['low', 0], ['air', 1], ['low', 1], ['low', 1]],
	wisp: [['low', 2], ['air', 2], ['air', 0], ['air', 0]],
};
const pose = (kind, n) => poses[kind] && { sheet: 'evo_knight_' + poses[kind][n][0], frame: poses[kind][n][1] };
function foe(game, id) {
	const b = game.view.b, i = b?.eIdx?.get(id);
	return i === undefined ? '' : ENEMY_TYPES[b.e[i + 1]];
}

function body(view, id, kind, at, a, b) {
	const { game, tm, own } = view, now = tm - at / 100, who = foe(game, id), alpha = own ? 1 : .75;
	const odd = id & 1 ? 1 : -1;
	if (!kind) return null; // a big one lured by the cape walks to it and still bites (#701): nothing about it looks led
	if (kind <= 3) {
		const air = a / 100, lie = b / 100, u = clamp(now / Math.max(air, .01)), high = kind > 1, sky = kind === 3;
		if (now < air) {
			const lift = 4 * u * (1 - u) * (sky ? 210 : high ? 92 : 26);
			return { ...pose(who, high ? 1 : 0), lift, rot: odd * u * Math.PI * (sky ? 6 : high ? 2 : 1.4), calm: true, vivid: true, alpha, scale: high ? 1 + (sky ? .8 : .25) * Math.sin(Math.PI * u) : 1,
				under(ctx, x, top, i) { shade(ctx, x, top + lift + i.foot, Math.max(5, 13 - lift * .05), .32 * alpha); } };
		}
		const t = now - air, rise = clamp((t - lie + .2) / .2);
		return { ...pose(who, 0), rot: (poses[who] ? 0 : odd * 1.45) + Math.sin(tm * 38 + id) * .09 * rise, calm: true, vivid: true, alpha,
			lift: t < .16 ? (high ? 9 : 5) * Math.sin(t / .16 * Math.PI) : 0, sy: t < .09 ? .7 : 1, sx: t < .09 ? 1.2 : 1,
			over: lie > .9 && id % 3 === 0 && t > .16 ? (ctx, x, y) => put({ ctx }, art(view, 'bonk'), 2 + Math.floor(tm * 6) % 2, x, y - 10, .4, alpha * .95) : undefined };
	}
	if (kind === 4) {
		const gate = view.extra[0];
		if (gate && high(gate) && b > 0 && hang[who]) return { hide: true, calm: true };
		const turn = gate ? gate[3] / 100 : 0, to = -b * Math.cos(turn), w = Math.sin(tm * 31 + id * 2.3);
		return { lift: a * 13 * clamp(now / .2) + (w > .7 ? 2 : 0), rot: Math.sign(to) * Math.abs(to) * .3 + w * .06, sx: .9, sy: 1.04 + w * .05, flip: Math.abs(to) > .2 ? to < 0 : !!(id & 1), calm: true, alpha };
	}
	if (kind === 5) {
		const run = now > .1;
		return { ...pose(who, 2 + Math.floor(tm * 13 + id) % 2), sy: run ? 1 : .72, sx: run ? 1.14 : 1.12, calm: true, alpha, scale: 1.08,
			lift: run ? Math.abs(Math.sin(tm * 26 + id)) * 4 : 0, under: run ? (ctx, x, y, i) => put({ ctx }, art(view, 'dust'), 1 + (Math.floor(tm * 12 + id) & 1), x + (i.flip ? 17 : -17), y + 13, .26, alpha * .75) : undefined };
	}
	if (kind === 10) {
		const q = view.extra[2] || view.lastRam;
		if (!q) return { calm: true, alpha };
		// The own knight runs ahead of the snapshots, the heap must not lag behind his shield.
		const n = q[2] / 100, line = Math.floor(a / 7), u = (a % 7 - 3) * 18 + (line & 1 ? 9 : 0), d = FRONT + line * 18 - Math.abs(u) * .12;
		const to = { x: view.x + Math.cos(n) * d - Math.sin(n) * u, y: view.y + Math.sin(n) * d + Math.cos(n) * u }, k = clamp(now / .1), e = k < 1 && game.enemyPos(id, {});
		if (e) { to.x = e.x + (to.x - e.x) * k; to.y = e.y + (to.y - e.y) * k; }
		return { at: to, rot: -Math.cos(n) * .3 + Math.sin(tm * 21 + id) * .1, lift: Math.abs(Math.sin(tm * 19 + id)) * 3, flip: Math.cos(n) > 0, calm: true, vivid: true, scale: 1.1, alpha };
	}
	return null;
}

export function skins(view, enemy, hero) {
	const { tm, row, prevExtra } = view;
	if (!view.extra) return;
	const extra = steady(view), bodies = extra[3], before = prevExtra?.[3] ?? [];
	view = { ...view, extra };
	for (let i = 0; i < bodies.length; i += 5) {
		let q = bodies, k = i;
		if (bodies[i + 2] / 100 > tm) {
			// Not yet: the previous pose, if there was one.
			for (q = before, k = 0; k < before.length && before[k] !== bodies[i]; k += 5);
			if (k >= before.length) continue;
		}
		const skin = body(view, q[k], q[k + 1], q[k + 2], q[k + 3], q[k + 4]);
		if (skin) enemy(bodies[i], skin);
	}
	// Heels in the ground as the gate slams, a shoulder into the leaves.
	const gate = extra[0], ram = extra[2], brace = gate ? tm - gate[0] / 100 : 9, kick = gate?.[5] ? tm - gate[5] / 100 : 9;
	const look = {};
	if (brace >= 0 && brace < .18) { look.sy = .84 + brace * .9; look.sx = 1.14 - brace * .8; }
	if (kick >= 0 && kick < .16) { look.rot = .32 * Math.sin(kick / .16 * Math.PI) * (row[10] < 0 ? -1 : 1); look.sx = 1.12; }
	// Bent behind the shield.
	if (ram) { look.rot = .24 * (Math.cos(ram[2] / 100) < 0 ? -1 : 1) * Math.abs(Math.cos(ram[2] / 100)); look.sy = .9; }
	if (Object.keys(look).length) hero(row[0], look);
}

// ---- sounds of the existing synthesizer, once per event

function voice({ game, tm }, key, x, y, volume, length, play) {
	const s = game.sound, v = s?.at?.('knight-' + key, game, x, y, volume, 0, length);
	if (v) play(s, v);
}
const heard = new WeakSet();
const noises = {
	9: s => ['gate', .3, .4, v => { s.thump(v.out, v.t, 150, 55, .22, .9); s.tone(v.out, v.t + .02, 'square', 520, 180, .09, .16); s.hiss(v.out, v.t, 'lowpass', 1500, 250, .8, .2, .5); }],
	10: s => ['fold', .26, .6, v => { s.tone(v.out, v.t, 'triangle', 330, 150, .2, .3); s.thump(v.out, v.t + .24, 160, 50, .2, 1); s.hiss(v.out, v.t + .24, 'lowpass', 1400, 220, .8, .25, .6); }],
	14: s => ['kick', .34, .6, v => { s.thump(v.out, v.t, 190, 60, .2, 1); s.hiss(v.out, v.t, 'bandpass', 900, 2600, 1.2, .16, .6); s.thump(v.out, v.t + .4, 230, 80, .13, .8); }],
	12: s => ['thud', .11, .2, v => s.thump(v.out, v.t, 170, 70, .1, .8)],
	13: s => ['clink', .1, .1, v => s.tone(v.out, v.t, 'triangle', 1900, 1200, .07, .6)],
	40: (s, data) => ['clang' + data[3], .3, .4, v => { s.tone(v.out, v.t, 'triangle', 700 + 260 * data[3], 520 + 230 * data[3], .22, .9); s.tone(v.out, v.t, 'square', 1500 + 300 * data[3], 1200, .05, .22); }],
	41: (s, data) => ['answer', .4, .6, v => { s.hiss(v.out, v.t, 'bandpass', 700, 3200, 1.1, .24, .9); s.thump(v.out, v.t + .08, 150 + 20 * data[6], 50, .2, 1); }],
	42: s => ['cleave', .42, .7, v => { s.hiss(v.out, v.t + .1, 'bandpass', 500, 2200, 1.1, .2, .8); s.thump(v.out, v.t + .26, 130, 42, .26, 1.1); }],
};

function noise(view, kind, x, y, data) {
	const make = view.game.sound && noises[kind]?.(view.game.sound, data);
	if (make) voice(view, make[0], x, y, make[1] * (view.own ? 1 : .5), make[2], (s, v) => make[3](v));
}

// Things that live in the row speak and shake when they are first seen.
const marks = new Map();
function beats(view) {
	const { extra, game, own, row, tm } = view, pid = row[0];
	const [gate, , ram] = extra ?? [];
	const now = { gate: gate ? gate[0] : 0, kick: gate ? gate[5] : 0, ram: ram ? ram[0] : 0 };
	const was = marks.get(pid) ?? now;
	marks.set(pid, now);
	const fresh = k => now[k] && now[k] !== was[k] && Math.abs(tm - now[k] / 100) < .4;
	const shake = n => { if (own) game.shake = Math.max(game.shake ?? 0, n); };
	if (fresh('gate')) { noise(view, 9, gate[1], gate[2]); shake(5); }
	if (fresh('kick')) { noise(view, 14, gate[1], gate[2]); shake(7); }
	if (fresh('ram')) { noise(view, 14, view.x, view.y); shake(6); }
}

function happening(view, data, age, alpha) {
	const [kind, x, y] = data, { ctx } = view;
	if (age < 0) return;
	switch (kind) {
		case 10: foldGate(view, data, age, alpha); break;
		case 11: star(view, x, y, age, 1.3, alpha); break;
		case 12: puff(view, x, y, age, .8, alpha); break;
		case 13: star(view, x, y + 12, age, .45, alpha); break;
		case 40: if (age < .24) paint(ctx, art(view, 'clang'), x, y - 4, facing(view) + .6, .95 + data[3] * .25, alpha, Math.floor(age / .08)); break;
		case 41: answerBlow(view, data, alpha); break;
		case 42: cleave(view, data, alpha); break;
	}
}

export function draw(view) {
	const extra = steady(view);
	view = { ...view, extra };
	const { layer, events, own, state, game } = view, alpha = own ? 1 : .5;
	if (extra[4]) drawGate({ ...view, extra: [extra[4], 0, 0, []] }, alpha);
	if (extra[0]) drawGate(view, alpha);
	drawRam(view, alpha);
	drawGuard(view, alpha);
	if (layer !== 'front') {
		for (const { data, age } of events ?? []) if (data[0] === 10) foldGate(view, data, age, alpha);
		return;
	}
	beats(view);
	if (state) bash(view, own ? 1 : .43);
	for (const fx of events ?? []) {
		const { data, age } = fx, a = own ? 1 : .43;
		if (data[0] === 1) cut(view, data, a);
		else if (data[0] === 3) wave(view, data, a);
		else if (data[0] === 2) {
			if (age < .17) paint(view.ctx, view.renderer.sprites.get('evo_knight_spark'), data[1], data[2], age * 2, .35 + age, a * (1 - age / .17));
		} else {
			happening(view, data, age, alpha);
			if (age >= 0 && !heard.has(fx)) {
				heard.add(fx);
				noise(view, data[0], data[0] > 40 ? view.x : data[1], data[0] > 40 ? view.y : data[2], data);
				const jolt = { 10: 4, 41: 3 + data[6], 42: 7 }[data[0]];
				if (own && jolt) game.shake = Math.max(game.shake ?? 0, jolt);
			}
		}
	}
}

export function status(id, { extra }) {
	const [gate, answer, ram] = extra ?? [];
	if (id === 'outpost') return gate ? 'держат' : '';
	if (id === 'knightAnswer') return answer?.[0] ? ['', 'тёплый', 'светлый', 'белый'][answer[0]] : '';
	if (id === 'knightRam') return ram ? 'толкает' : '';
	return '';
}
