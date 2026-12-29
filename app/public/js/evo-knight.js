// #685, #687. The native sword and bash, then the knight's things: a gate of shields, a red cape
// and a springboard. Bodies thrown about by them are posed in skins().
import { ENEMY_TYPES } from '/shared/content.js';
import { wavePose, cutDuration, openPhase } from '/shared/knight-wave.js';
import { KNIGHT_CUT } from '/shared/weapon-paths.js';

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
	const end = data[8] ? 2.1 : 1.24;
	if (f < 0 || f > end) return;
	const hand = bits & 2;
	let px = hand ? x : ox, py = hand ? y : oy;
	if (hand && data[8] && f >= .5 && f < 1 && !(bits & 1)) {
		// Камера может вести предсказанную руку чуть впереди сетевого времени.
		const release = view.events?.find(({data:w}) => w[0] === 3 && w[8] === axis &&
			w[9] === sign && w[1] === start+10)?.data;
		if (release) {
			const blend = (1-f)*2;
			px += (release[2]-px)*blend;
			py += (release[3]-py)*blend;
		}
	}
	const steel = data[8] && renderer.sprites.get('path_knight_blade');
	const blade = steel || renderer.sprites.get('evo_knight_sword');
	const half = bits & 1 ? 1.04 : 1.38;
	const dir = u => axis / 100 + sign * half * (2 * u * u * (3 - 2 * u) - 1);
	const angle = dir(Math.min(1, f));
	const opacity = alpha * (bits & 8 ? 1 : .65) * Math.min(1, (end - f) / (end - 1));
	// The afterimages follow the path already swept, never the uncut arc.
	for (const offset of [.16, .08, 0]) {
		if (f < offset) continue;
		const phase = steel ? Math.min(2, Math.max(0, Math.ceil((f - 1) / .55), Math.round(offset / .08))) : 0;
		paint(ctx, blade, px, py, dir(Math.min(1, f - offset)), reach / (steel ? 150 : 266),
			opacity * (offset ? .2 : 1), phase);
	}
	if (bits & 4) {
		paint(ctx, renderer.sprites.get('evo_knight_spark'), px + Math.cos(angle) * reach,
			py + Math.sin(angle) * reach, angle, .59, opacity);
	}
}

function wave({ ctx, renderer, tm, events }, data, alpha) {
	const [, start, x, y, axis, reach, width] = data;
	const travel = data[7];
	if (data.length >= 10) {
		const age = tm - start/100;
		if (age < 0 || age > cutDuration + .12) return;
		const phase = Math.min(1, age / cutDuration);
		// В общей складке соседние крылья не утраивают яркость кромки.
		if (phase <= openPhase && axis !== data[8] && events?.some(({data:w}) =>
			w[0] === 3 && w[1] === start && w[4] === data[8] && w[8] === data[8] && w[9] === data[9])) return;
		const pose = wavePose(data, phase);
		const art = renderer.sprites.get('path_knight_crest');
		const settle = Math.max(0, (age - cutDuration) / .12);
		// В листе след уже тает от хвоста. Сохраняем его толщину у светлой кромки.
		const depth = 1 - (art ? .2 : .75) * settle;
		const frame = settle === 0 ? 0 : settle < .5 ? 1 : 2;
		const opacity = art ? Math.min(1, (1 - settle) * 4) : 1;
		ctx.save();
		ctx.translate(pose.x,pose.y);
		ctx.transform(pose.c * depth, pose.s * depth, pose.tx, pose.ty, 0, 0);
		paint(ctx, art || renderer.sprites.get('blade_steel'), 0, 0,
			0, art ? 1 : 64/100, alpha * opacity, art ? frame : 1);
		ctx.restore();
		return;
	}
	const f = (tm - start / 100) / (travel ? KNIGHT_CUT.duration : .18);
	const settle = travel ? .16 / KNIGHT_CUT.duration : 0;
	if (f < 0 || f > 1 + settle) return;
	const angle = axis / 100, d = reach + (travel || 155) * Math.min(f, 1);
	const slice = travel && renderer.sprites.get('path_knight_crest');
	if (slice) {
		paint(ctx, slice, x + Math.cos(angle) * d, y + Math.sin(angle) * d, angle, width * 2 / slice.ch,
			alpha, Math.min(2, Math.max(0, Math.ceil(2 * (f - 1) / settle))));
		return;
	}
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
	const out = [0, 0, 0, extra?.[3] ?? []];
	for (let i = 0; i < 3; i++) {
		const q = extra?.[i], old = k.things[i];
		if (q && tm >= q[i === 1 ? 1 : 0] / 100) {
			// A new gate goes up while the word about the fall of the last one is still on the way.
			if (!i && old && old.q[0] !== q[0] && tm - old.at < .3) k.last = old;
			k.things[i] = { q, at: tm };
			out[i] = q;
		} else if (old && tm - old.at < .3 && !(i === 0 && events?.some(fx => fx.data[0] === 10))) out[i] = old.q;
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

// ---- the cape

function drawCape(view, alpha) {
	const { extra, tm, layer, x, y, ctx } = view, q = extra[1], age = tm - q[1] / 100;
	if (layer === 'ground' || age < 0) return;
	const cape = art(view, 'cape'), wave = Math.sin(tm * 9);
	if (q[0] === 2 && q[7]) {
		// Over the boss's face: he shakes his head and drags it along.
		const at = view.game.enemyPos(q[7], {}) ?? { x: q[2], y: q[3] }, u = clamp(age / .16), land = clamp((age - .16) / .12);
		put(view, cape, u < 1 ? 4 : 5, x + (at.x - x) * u, y + (at.y - 26 - y) * u - 40 * Math.sin(Math.PI * u), .5 + .4 * u, alpha,
			{ rot: u < 1 ? age * 22 : Math.sin(tm * 31) * .16, sx: 1.25 - .25 * land + wave * .05, sy: .7 + .3 * spring(land) - wave * .04 });
	} else if (q[0] === 2) {
		const flap = tm - q[4] / 100, hit = q[5] && flap >= 0 && flap < .17, grow = spring(clamp(age / .13)), size = q[6] ? 1 : .62;
		shade(ctx, q[2], q[3] + 16, 40 * size, .3 * alpha);
		put(view, cape, hit ? q[5] : wave > .55 ? 3 : 0, q[2], q[3] - 14 * size - (1 - grow) * 14, .92 * size, alpha,
			{ sx: grow * (hit ? 1.12 : 1 + wave * .03), sy: grow * (hit ? .93 : 1 - wave * .03), rot: wave * .05 });
	} else if (q[0] === 3) {
		const u = clamp(age / .3), size = q[6] ? 1 : .7;
		if (u < 1) {
			put(view, cape, u < .45 ? 4 : 5, q[4] + (q[2] - q[4]) * u, q[5] + (q[3] - q[5]) * u - 46 * Math.sin(Math.PI * u ** .7), (1 + u * .25) * size, alpha, { rot: u < .45 ? age * 14 : 0 });
			return;
		}
		const land = clamp((age - .3) / .14), beat = Math.floor(tm * 7) % 4;
		put(view, art(view, 'tent'), [0, 1, 2, 1][beat], q[2], q[3] + 26 * size, size, alpha, { sx: 1.18 - .18 * land + Math.sin(tm * 17) * .012, sy: .55 + .45 * spring(land) + Math.sin(tm * 21) * .03 });
	} else if (q[0] === 4) {
		if (age > .3) return;
		const u = clamp(age / .3), e = u * u;
		put(view, cape, 4, q[2] + (x - q[2]) * e, q[3] + (y - q[3]) * e - 50 * Math.sin(Math.PI * u), 1 - u * .45, alpha, { rot: age * 24 });
	} else if (q[0] === 5 && age < .6) {
		put(view, cape, 5, q[2] + Math.sin(age * 11) * 7, q[3] - 14 + age * 40, .92, alpha * clamp((.6 - age) / .2), { sy: 1 - age, sx: 1 + age * .3 });
	}
}

// ---- the springboard and the tower

function boardFrame(tm, boing) {
	const u = tm - boing / 100;
	return !boing || u < 0 || u > .34 ? 0 : u < .06 ? 1 : u < .2 ? 2 : 3;
}

const LIFT = 36, HEAD = 28;

function drawBoard(view, alpha) {
	const { extra, tm, layer, x, y, ctx } = view, q = extra[2], age = tm - q[0] / 100;
	if (age < 0) return;
	const sheet = art(view, 'board'), back = q[8] ? (tm - q[8] / 100) / ((q[9] || 45) / 100) : -1;
	if (back >= 0) {
		if (layer === 'front' && back < 1) {
			let e = back * back, fx = q[1], fy = q[2], lift = 70;
			if (q[11] !== undefined) {
				// Into the boss's forehead first, then to the hand.
				const near = back < .42;
				e = near ? back / .42 : (back - .42) / .58;
				if (near) { put(view, art(view, 'fly'), 0, fx + (q[10] - fx) * e, fy + (q[11] - fy) * e - 40 * Math.sin(Math.PI * e), .95, alpha, { rot: back * 16 }); return; }
				[fx, fy] = [q[10], q[11]];
			} else if (q[9] > 50) lift = 200; // up together with the last jumper
			put(view, art(view, 'fly'), 0, fx + (x - fx) * e, fy + (y - fy) * e - lift * Math.sin(Math.PI * (lift > 100 ? back ** .75 : back)), .9 - back * .5, alpha, { rot: back * 11 });
		}
		return;
	}
	if (layer === 'ground') {
		const drop = clamp(age / .1), left = q[3] / 100 - tm;
		const f = boardFrame(tm, q[4]);
		shade(ctx, q[1], q[2] + 12, 50, .35 * alpha);
		put(view, sheet, f === 3 ? 0 : f, q[1], q[2] + 6 - (1 - drop) * 30, .86, alpha, { sy: f === 1 ? .88 : f === 2 ? 1.1 : 1, sx: f === 1 ? 1.07 : 1, rot: left < .5 && !q[5] ? Math.sin(tm * 60) * .05 : 0 });
		return;
	}
	puff(view, q[1], q[2] + 6, age - .08, 1.7, alpha);
	if (q[5]) drawTower(view, q, alpha);
}

// Five grown ghouls one on another's shoulders. The higher, the wider it sways and the further it leans to the knight.
function drawTower(view, q, alpha) {
	const { extra, game, tm, x, renderer } = view, bodies = extra[3], tower = [];
	for (let i = 0; i < bodies.length; i += 5) if (bodies[i + 1] === 6) tower.push([bodies[i + 3], bodies[i], bodies[i + 2] / 100]);
	tower.sort((a, b) => a[0] - b[0]);
	const fall = q[6] ? tm - q[6] / 100 : -1, a = q[7] / 100;
	const lean = fall < 0 ? 0 : fall < .22 ? -.1 * Math.sin(fall / .22 * Math.PI) : clamp((fall - .22) / .36) ** 2 * Math.PI / 2;
	const side = fall >= 0 ? Math.sign(Math.cos(a)) || 1 : Math.sign(x - q[1]) || 1;
	const wave = Math.sin(tm * 5.5) * (fall < 0 ? 1 : .3);
	for (const [i, id, at] of tower) {
		const [sheet, frame] = (poses[foe(game, id)] ?? poses.ghoul)[1];
		const u = clamp((tm - at) / .16), h = (LIFT + i * HEAD) * Math.cos(Math.max(0, lean));
		const live = game.enemyPos(id, {}) ?? { x: q[1], y: q[2] };
		const sway = fall < .22 ? (wave * .2 + side * .09) * i * (i + 2) + (fall >= 0 ? -side * fall * 22 * i / 4 : 0) : 0;
		const px = (u < 1 || fall >= 0 ? live.x : q[1]) + sway, py = fall >= .2 ? live.y : u < 1 ? live.y : q[2];
		put(view, art(view, sheet), frame, px, py - h * u - (u < 1 ? 26 * Math.sin(Math.PI * u) : 0) + 10, .5 * 1.12, alpha,
			{ flip: side < 0, rot: lean > 0 ? side * lean * Math.abs(Math.cos(a)) + (Math.abs(Math.cos(a)) < .4 && lean > .8 ? lean * .5 : 0) : wave * .05 * i, sy: u < 1 ? 1.1 : 1 + Math.sin(tm * 11 + i) * .03 });
	}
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
			return { ...pose(who, high ? 1 : 0), lift, rot: odd * u * Math.PI * (sky ? 6 : high ? 2 : 1.4), calm: true, alpha, scale: high ? 1 + (sky ? .8 : .25) * Math.sin(Math.PI * u) : 1,
				under(ctx, x, top, i) { shade(ctx, x, top + lift + i.foot, Math.max(5, 13 - lift * .05), .32 * alpha); } };
		}
		const t = now - air, rise = clamp((t - lie + .2) / .2);
		return { ...pose(who, 0), rot: (poses[who] ? 0 : odd * 1.45) + Math.sin(tm * 38 + id) * .09 * rise, calm: true, alpha,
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
	if (kind === 6) return { hide: true, calm: true };
	if (kind === 7) return now > .28 ? { hide: true, calm: true } : { ...pose(who, 0), calm: true, alpha };
	if (kind === 8) {
		const u = ((now + 9) % .3) / .3, air = u < .75;
		if (now < 0) return { hide: true, calm: true };
		// Sits up for a moment and is a ghoul again.
		if (now > a / 100 - .32) return { sheet: 'evo_knight_hare', frame: 4, calm: true, alpha, scale: 1.15 };
		return { sheet: 'evo_knight_hare', frame: air ? 1 + Math.floor(u / .75 * 2) : u < .88 ? 3 : 0, lift: air ? 17 * Math.sin(Math.PI * u / .75) : 0, calm: true, alpha, scale: 1.15,
			under(ctx, x, y, i) { if (air) shade(ctx, x, y + 17 * Math.sin(Math.PI * u / .75) + i.foot, 10, .25 * alpha); } };
	}
	// Hurries to the springboard (a = 1, #705) out of the fight or to the gate and still bites: that one keeps its colours.
	if (kind === 9) return { rot: 0, lift: Math.abs(Math.sin(tm * 17 + id)) * 6, sx: 1.06, alpha: a ? alpha : 1, calm: !!a };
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
	// Heels in the ground as the gate slams, a shoulder into the leaves, a cape on the back.
	const gate = extra[0], cape = extra[1], brace = gate ? tm - gate[0] / 100 : 9, kick = gate?.[5] ? tm - gate[5] / 100 : 9;
	const look = {};
	if (brace >= 0 && brace < .18) { look.sy = .84 + brace * .9; look.sx = 1.14 - brace * .8; }
	if (kick >= 0 && kick < .16) { look.rot = .32 * Math.sin(kick / .16 * Math.PI) * (row[10] < 0 ? -1 : 1); look.sx = 1.12; }
	const ready = cape && cape[0] === 1 && tm - cape[1] / 100;
	if (ready !== 0 && ready !== false && ready >= 0) {
		const grow = spring(clamp(ready / .3));
		look.under = (ctx, x, y, { fx, moving }) => {
			const f = fx < 0 ? -1 : 1, frame = moving ? Math.floor(tm * 11) % 3 : 3;
			put({ ctx }, art(view, 'back'), frame, x - f * (moving ? 1 : 8), y - 9, .74 * grow, view.own ? 1 : .6, { flip: f < 0, rot: moving ? f * Math.sin(tm * 13) * .05 : 0 });
		};
	}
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
	32: s => ['thud', .13, .2, v => s.thump(v.out, v.t, 170, 70, .1, .8)],
	13: s => ['clink', .1, .1, v => s.tone(v.out, v.t, 'triangle', 1900, 1200, .07, .6)],
	20: s => ['bonk', .2, .2, v => { s.tone(v.out, v.t, 'triangle', 640, 300, .09, .9); s.tone(v.out, v.t, 'square', 1250, 900, .03, .2); }],
	21: s => ['whisk', .2, .5, v => { s.hiss(v.out, v.t, 'bandpass', 600, 3400, 1.4, .22, .8); [76, 81, 88].forEach((n, i) => s.bell(v.out, v.t + .1 + i * .05, n, .4, .3)); }],
	22: s => ['pop', .09, .14, v => s.tone(v.out, v.t, 'sine', 500, 1100, .08, .7)],
	31: s => ['timber', .32, .6, v => { s.thump(v.out, v.t, 140, 45, .3, 1); s.hiss(v.out, v.t, 'lowpass', 1300, 200, .8, .3, .6); }],
	34: s => ['smash', .3, .5, v => { s.thump(v.out, v.t, 150, 45, .26, 1); s.hiss(v.out, v.t, 'lowpass', 1300, 220, .8, .25, .6); }],
	33: s => ['clang', .16, .3, v => s.tone(v.out, v.t, 'triangle', 900, 700, .2, .6)],
};

function noise(view, kind, x, y) {
	const make = view.game.sound && noises[kind]?.(view.game.sound);
	if (make) voice(view, make[0], x, y, make[1] * (view.own ? 1 : .5), make[2], (s, v) => make[3](v));
}

// Things that live in the row speak and shake when they are first seen.
const marks = new Map();
function beats(view) {
	const { extra, game, own, row, tm } = view, pid = row[0];
	const [gate, cape, board] = extra ?? [];
	const now = { gate: gate ? gate[0] : 0, kick: gate ? gate[5] : 0, cape: cape && cape[0] === 2 ? cape[1] : 0, boing: board ? board[4] : 0 };
	const was = marks.get(pid) ?? now;
	marks.set(pid, now);
	const fresh = k => now[k] && now[k] !== was[k] && Math.abs(tm - now[k] / 100) < .4;
	const shake = n => { if (own) game.shake = Math.max(game.shake ?? 0, n); };
	if (fresh('gate')) { noise(view, 9, gate[1], gate[2]); shake(5); }
	if (fresh('kick')) { noise(view, 14, gate[1], gate[2]); shake(7); }
	if (fresh('cape')) voice(view, 'cape', cape[2], cape[3], .2, .3, (s, v) => s.hiss(v.out, v.t, 'bandpass', 500, 1900, 1.2, .2, .8));
	if (fresh('boing')) voice(view, 'boing', board[1], board[2], .2, .3, (s, v) => { s.tone(v.out, v.t, 'triangle', 190, 560, .16, .8); s.tone(v.out, v.t + .03, 'sine', 380, 900, .14, .3); });
}

function happening(view, data, age, alpha) {
	const [kind, x, y] = data, { ctx } = view;
	if (age < 0) return;
	switch (kind) {
		case 10: foldGate(view, data, age, alpha); break;
		case 11: star(view, x, y, age, 1.3, alpha); break;
		case 12: puff(view, x, y, age, .8, alpha); break;
		case 13: star(view, x, y + 12, age, .45, alpha); break;
		case 20: star(view, x, y, age, .95, alpha); break;
		case 21: if (age < .42) put(view, art(view, 'poof'), age / .14, x, y - 10, 1.25 + age * .5, alpha); break;
		case 22: if (age < .3) put(view, art(view, 'poof'), age / .1, x, y - 6, .42, alpha); break;
		case 23: for (let i = 0; i < 3 && age < .8; i++) {
			const u = clamp((age - i * .08) / .4), out = u >= 1 ? age - .4 - i * .08 : 0, d = view.renderer.sprites.get('evo_knight_hare');
			const tx = data[3] + (i - 1) * 26, ty = data[4];
			put(view, d, u < 1 ? 1 + Math.floor(u * 2) : 2, x + (tx - x) * u + (i - 1) * out * 150, y + (ty - y) * u - 40 * Math.sin(Math.PI * u) + out * 60, .62, alpha * clamp((.8 - age) / .15), { flip: tx < x });
		} break;
		case 31: {
			const a = data[3] / 100;
			for (let i = 1; i <= data[4] + 1; i++) puff(view, x + Math.cos(a) * i * 38, y + Math.sin(a) * i * 38, age - i * .015, 1.4, alpha);
			star(view, x + Math.cos(a) * data[4] * 38, y + Math.sin(a) * data[4] * 38, age, 1.35, alpha);
			break;
		}
		case 32: puff(view, x, y, age, 1.15, alpha); break;
		case 33: star(view, x, y, age, .95, alpha); break;
		case 34: for (let i = 0; i < 6; i++) puff(view, x + Math.cos(i * 1.05) * 46, y + Math.sin(i * 1.05) * 30, age - .02, 1.5, alpha); star(view, x, y, age, 1.4, alpha); break;
	}
}

export function draw(view) {
	const extra = steady(view);
	view = { ...view, extra };
	const { layer, events, own, state, game } = view, alpha = own ? 1 : .5;
	if (extra[4]) drawGate({ ...view, extra: [extra[4], 0, 0, []] }, alpha);
	if (extra[0]) drawGate(view, alpha);
	if (extra[2]) drawBoard(view, alpha);
	if (extra[1]) drawCape(view, alpha);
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
			if (Array.isArray(data[3])) {
				if (age < .20) for (const [, x, y, angle, at] of data[3]) {
					if (at !== undefined) {
						const elapsed = view.tm-at;
						if (elapsed < 0 || elapsed > .14) continue;
						const sheet = view.renderer.sprites.get('path_knight_crest');
						if (sheet) {
							paint(view.ctx, sheet, x, y, angle / 100, 1, a, elapsed < .065 ? 3 : 4);
							continue;
						}
					}
					paint(view.ctx, view.renderer.sprites.get('evo_knight_spark'), x, y, 0, .35, a);
				}
			} else if (age < .17) paint(view.ctx, view.renderer.sprites.get('evo_knight_spark'), data[1], data[2], age * 2, .35 + age, a * (1 - age / .17));
		} else {
			happening(view, data, age, alpha);
			if (age >= 0 && !heard.has(fx)) {
				heard.add(fx);
				noise(view, data[0], data[1], data[2]);
				const jolt = { 10: 4, 31: 7, 34: 6 }[data[0]];
				if (own && jolt) game.shake = Math.max(game.shake ?? 0, jolt);
			}
		}
	}
}

export function status(id, { extra }) {
	const [gate, cape, board] = extra ?? [];
	if (id === 'outpost') return gate ? 'держат' : '';
	if (id === 'knightOle') return cape?.[0] === 1 ? 'на плечах' : cape ? 'в деле' : '';
	if (id === 'knightSpringboard') return board && !board[8] ? board[5] ? 'башня' : 'на земле' : '';
	return '';
}
