// #685, #761. The native sword and bash, then the knight's things: a wall of shields, the answer of
// the blade and the ram. Bodies thrown about by them are posed in skins().
import { ENEMY_TYPES } from '/shared/content.js';
import { heat, FLY as STREAK } from './evo-knight-heat.js';
import { dress } from './squad-clarity.js';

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
	// Обычный взмах не расходует накопленное щитом. Накал виден в стойке и на ответе.
	const blade = renderer.sprites.get('evo_knight_sword');
	const half = bits & 1 ? 1.04 : 1.38;
	const dir = u => axis / 100 + sign * half * (2 * u * u * (3 - 2 * u) - 1);
	const angle = dir(Math.min(1, f));
	const opacity = alpha * (bits & 8 ? 1 : .65) * Math.min(1, (1.24 - f) / .24);
	// The afterimages follow the path already swept, never the uncut arc.
	for (const offset of [.16, .08, 0]) {
		if (f < offset) continue;
		paint(ctx, blade, px, py, dir(Math.min(1, f - offset)), reach / 266, opacity * (offset ? .2 : 1));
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

// The newest row runs ahead of the picture. Until its state begins, a thing keeps the look it had. A wall that
// has left the row still stands until its flight, or the word about its fall, comes to the picture.
const kept = new Map();
const wallGone = (q, tm) => q[5] && tm > q[5] / 100 + LANDED;
function steady(view) {
	const { extra, tm, row, events } = view, pid = row[0];
	let k = kept.get(pid);
	if (!k || tm < k.tm - .5) kept.set(pid, k = { walls: new Map(), ram: null });
	k.tm = tm;
	const list = extra?.[0] || [];
	for (let i = 0; i + 7 <= list.length; i += 7) k.walls.set(list[i] + ':' + list[i + 1] + ':' + list[i + 2], { q: list.slice(i, i + 7), at: tm });
	const walls = [];
	for (const [key, w] of k.walls) {
		const { q } = w, down = tm > w.at && !q[5] && (tm - w.at > .3 || events?.some(({ data, age }) => data[0] === 10 && data[1] === q[1] && data[2] === q[2] && age >= 0));
		if (down || wallGone(q, tm) || tm - w.at > 1.5) k.walls.delete(key);
		else if (tm >= q[0] / 100) walls.push(q);
	}
	let ram = extra?.[2] || 0;
	if (ram && tm >= ram[0] / 100) k.ram = { q: ram, at: tm };
	else {
		// The heap is already falling: the shield behind it is over.
		const old = k.ram, gone = old && events?.some(({ data }) => data[0] === 42 && data[1] / 100 - .16 <= tm && data[1] > old.q[0]);
		ram = old && tm - old.at < .3 && !gone ? old.q : 0;
	}
	return [walls, extra?.[1] || 0, ram, extra?.[3] || [], extra?.[4] || []];
}

// ---- the wall

const SPACE = 56, TALL = .64, FLAT = .74, FLY = .28, FAR = 190, LANDED = .8;
// The crowd stands above the wall on the screen or beside it.
const high = a => Math.sin(a) < .3;

function drawWall(view, [at, x, y, angle, until, flyAt, flyAngle], alpha) {
	const { layer, tm } = view, a = angle / 100, nx = Math.cos(a), ny = Math.sin(a), age = tm - at / 100, out = flyAt ? tm - flyAt / 100 : -1;
	const places = [-1, 0, 1].map(k => ({ k, x: x - ny * k * SPACE, y: y + nx * k * SPACE })).sort((p, q) => p.y - q.y);
	if (out < .05) {
		if (high(a) === (layer === 'ground')) return;
		const side = Math.abs(nx) > .6, late = tm > until / 100 - .7 || out >= 0;
		for (const p of places) put(view, art(view, 'wall'), late ? 3 : side ? 1 : ny > 0 ? 0 : 2, p.x + (late ? Math.sin(tm * 40 + p.k) * 1.2 : 0), p.y + 12, TALL, alpha,
			{ sy: spring(clamp((age - Math.abs(p.k) * .03) / .13)), flip: nx < 0 });
		if (age < .42) {
			const f = age / .14;
			for (const p of places) put(view, art(view, 'sod'), f, p.x, p.y + 14, .72, alpha * (f > 2 ? 3 - f : 1));
		}
		return;
	}
	// Torn off the ground, flat over the heads, then down on the grass.
	const b = flyAngle / 100, dx = Math.cos(b), dy = Math.sin(b), u = clamp(out / FLY), far = FAR * u, lift = 26 * Math.sin(Math.PI * Math.min(1, u * .9 + .1));
	if ((layer === 'ground') !== (u >= 1)) return;
	for (const k of [-1, 0, 1]) {
		const px = x - dy * k * SPACE + dx * far, py = y + dx * k * SPACE + dy * far;
		if (u < 1) shade(view.ctx, px, py + 6, 30, .3 * alpha);
		put(view, art(view, 'flying'), u < 1 ? Math.floor(out * 22 + k) & 1 : 0, px, py - (u < 1 ? lift : 0), FLAT, alpha * clamp((LANDED - out) / .25), { rot: b + (u < 1 ? 0 : k * .22) });
	}
	if (u >= 1) for (const k of [-1, 0, 1]) puff(view, x - dy * k * SPACE + dx * (far + 16), y + dx * k * SPACE + dy * (far + 16), out - FLY - Math.abs(k) * .02, 1.2, alpha);
}

// Nobody has used it: the shields sink where they stood.
function dropped(view, [, x, y, angle], age, alpha) {
	if (age > .35) return;
	const a = angle / 100;
	for (const k of [-1, 0, 1]) put(view, art(view, 'wall'), 3, x - Math.sin(a) * k * SPACE, y + Math.cos(a) * k * SPACE + 12, TALL, alpha * (1 - age / .35), { sy: 1 - age * 1.6, rot: k * age, flip: Math.cos(a) < 0 });
}

function puff(view, x, y, age, size, alpha) {
	const f = age / .11;
	if (age >= 0 && f < 3) put(view, art(view, 'dust'), f, x, y + 8, .5 * size, alpha * (f > 2 ? 3 - f : 1));
}

function clang(view, x, y, age, angle, size, alpha) {
	if (age >= 0 && age < .24) paint(view.ctx, art(view, 'clang'), x, y, angle, size, alpha, Math.floor(age / .08));
}

// ---- the shield in the hand, the answer of the blade (#761)

// Щит смотрит туда, откуда принимает удары. В снимке направление дано в 1/16 оборота.
const facing = ({ extra }) => (extra[1]?.[2] ?? 0) * Math.PI / 8;

// The row knows the blade at once, the picture waits for the streak. Both layers of one frame share the answer.
const heats = new Map();
function warmed(view, q) {
	const { tm, row, events } = view, pid = row[0];
	if (!q) return heats.delete(pid), q;
	let k = heats.get(pid);
	if (k?.tm !== tm) {
		let hit = q[1] && q[1] / 100 <= tm ? q[1] / 100 : 0;
		for (const { data, start } of events ?? []) if (data[0] === 40 && start <= tm) hit = Math.max(hit, start);
		// Снимок уже списал накал, но на экране Страж ещё не повернул.
		const pending = !q[0] && events?.find(({ data }) => data[0] === 41 && data[1] / 100 > tm);
		const stage = pending ? k?.shown ?? 0 : q[0];
		const direction = pending ? k?.direction ?? q[2] : q[2];
		heats.set(pid, k = heat(k, { stage, hit, full: q[3] / 100, tm }));
		k.direction = direction;
	}
	view.heat = k;
	return [k.shown, q[1], k.direction, k.shown === 3 ? Math.floor(k.white * 100) : 0, q[4]];
}

const plate = view => { const a = facing(view); return { x: view.x + Math.cos(a) * 30, y: view.y + Math.sin(a) * 24 - 4 }; };

// It stands firmly between him and them: a blow makes it white and a little bigger, never throws it about.
function drawGuard(view, alpha) {
	const { extra, layer, heat: k } = view;
	if (!extra[1] || extra[2]) return;
	const a = facing(view), dy = Math.sin(a), dx = Math.cos(a), p = plate(view), sheet = art(view, 'guard');
	if ((layer === 'ground') !== (dy < -.3)) return;
	// На развороте Страж подбирает щит, открывая плечо для взмаха.
	const swing = view.events?.findLast(({ data }) => data[0] === 41 && data[1] / 100 <= view.tm);
	const age = swing ? view.tm - swing.data[1] / 100 : Infinity;
	if (age < .3 && k.last <= swing.data[1] / 100) {
		const tuck = Math.sin(Math.PI * age / .3);
		p.x -= dx * 13 * tuck;
		p.y += (10 - dy * 8) * tuck;
	}
	const frame = Math.abs(dx) > .8 ? 2 : 0, size = .62 * (1 + .22 * k.light);
	put(view, sheet, frame, p.x, p.y, size, alpha, { flip: dx < 0 });
	if (k.light && sheet) put(view, dress(sheet, 'lit'), frame, p.x, p.y, size, alpha * k.light, { flip: dx < 0 });
}

// Where the raised sword begins and how far its point is.
const SWORD = .94, GRIP = 12, TIP = 128;
function raised(view) {
	const { extra, x, y } = view, stage = extra[1]?.[0] ?? 0, side = Math.cos(facing(view)) < 0 ? 1 : -1, size = SWORD * [.8, 1, 1.18][Math.max(0, stage - 1)];
	const a = -Math.PI / 2 + side * (.55 + .22 * stage), px = x + side * 14, py = y + 2;
	return { stage, size, a, x: px, y: py, tip: { x: px + Math.cos(a) * (TIP - GRIP) * size, y: py + Math.sin(a) * (TIP - GRIP) * size } };
}

const FULL_AT = 3;
const busy = ({ events, tm, extra }) => extra[2] || events?.some(({ data: d }) => {
	const t = tm - d[1] / 100;
	return d[0] === 1 && d[5] & 2 && t > 0 && t < .24 || d[0] === 41 && t >= 0 && t < .34 || d[0] === 42 && t > -.18 && t < .3;
});

// Between two cuts the hot blade stays in sight: this is what tells him when to turn.
function drawRaised(view, alpha) {
	const { extra, tm, layer, own } = view, q = extra[1];
	if (!q || !q[0] || layer !== 'front') return;
	const s = raised(view), since = q[3] ? tm - q[3] / 100 : -1;
	if (!busy(view)) {
		const gleam = s.stage === FULL_AT && (since < .3 || (tm % 1.1) < .13), beat = s.stage === FULL_AT ? 1 + .05 * Math.sin(tm * 11) : 1;
		// Ответ начинается с той рукояти и под тем углом, которые зритель только что видел.
		const k = view.heat;
		k.grip = { dx: s.x - view.x, dy: s.y - view.y, angle: s.a, size: s.size * beat };
		k.raisedAt = tm;
		put(view, art(view, 'held'), gleam ? 3 : s.stage - 1, s.x, s.y, k.grip.size, alpha, { rot: s.a });
	}
	if (since >= 0 && since < .4) put(view, art(view, 'glint'), since / .08, s.tip.x, s.tip.y, own ? 1.15 : .8, alpha);
}

// A blow on the shield goes into the blade: one streak, and the blade is lighter when it has arrived.
function drawStreak(view, alpha) {
	const { ctx, extra, heat: k } = view;
	if (!extra[1] || extra[2]) return;
	const from = plate(view), age = k.tm - k.sent;
	clang(view, from.x + Math.cos(facing(view)) * 8, from.y, age, facing(view), .9, alpha);
	if (!k.flying) return;
	const s = raised(view), to = { x: (s.x + s.tip.x) / 2, y: (s.y + s.tip.y) / 2 };
	const at = u => ({ x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u - 22 * Math.sin(Math.PI * u) });
	for (const lag of [.3, .15, 0]) {
		const u = clamp(age / STREAK - lag), p = at(u), n = at(u + .05);
		if (u > 0 || !lag) paint(ctx, art(view, 'ember'), p.x, p.y, Math.atan2(n.y - p.y, n.x - p.x), 1.9 - lag * 2, alpha * (1 - lag * 2), 1);
	}
}

// The shots on their way back to those who have sent them.
function thrown(view, alpha) {
	const { extra, tm, ctx } = view, list = extra[4];
	for (let i = 0; i + 6 <= list.length; i += 6) {
		const [at, x, y, tx, ty, end] = list.slice(i, i + 6), u = (tm * 100 - at) / Math.max(1, end - at);
		if (u >= 0 && u <= 1) paint(ctx, art(view, 'back'), x + (tx - x) * u, y + (ty - y) * u, Math.atan2(ty - y, tx - x), 1.5, alpha, Math.floor(tm * 20) % 3);
	}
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

const grips = new WeakMap(); // у каждого взмаха своя исходная поза
function answerBlow(view, data, alpha) {
	const [, start, axis, reach, sign, half, stage] = data, { ctx, tm, x, y, heat } = view;
	const t = tm - start / 100;
	if (t < 0 || t > .44) return;
	const h = half / 100, from = axis / 100 - sign * h;
	const frame = t < .09 ? 0 : t < .16 ? 1 : t < .3 ? 2 : t < .37 ? 3 : 4;
	const fade = alpha * [.6, .8, 1][stage - 1];
	if (t >= .065) arc(ctx, art(view, 'sweep'), frame, x, y, from, sign, reach / 148, fade);
	if (h > 3 && t > .14) arc(ctx, art(view, 'sweep'), frame, x, y, from + sign * 2.1, sign, reach / 148, fade);
	if (t >= .3) return;
	if (!grips.has(data)) {
		const gap = start / 100 - heat?.raisedAt;
		let grip = gap >= 0 && gap < .35 ? heat.grip : null;
		// При быстром развороте полоса ещё в пути. Начинаем движение меча у места удара в щит.
		if (!grip) {
			const hit = view.events?.findLast(fx => fx.data[0] === 40 && fx.start <= start / 100 && start / 100 - fx.start <= STREAK);
			if (hit) {
				const a = Math.atan2(hit.data[2] - y, hit.data[1] - x);
				grip = { dx: Math.cos(a) * 24, dy: Math.sin(a) * 20 - 4, angle: a - sign * Math.PI / 2, size: SWORD };
			}
		}
		grips.set(data, grip);
	}
	const grip = grips.get(data), f = clamp(t / .26);
	const swing = from + sign * 2 * h * f * f * (3 - 2 * f);
	// Рукоять отходит от плеча, клинок входит в дугу удара.
	const u = clamp(t / .065), align = grip ? Math.atan2(Math.sin(grip.angle - from), Math.cos(grip.angle - from)) : 0;
	const size = reach / (TIP - GRIP);
	put(view, art(view, 'held'), stage - 1, x + (grip?.dx ?? 0) * (1 - u), y + (grip?.dy ?? 0) * (1 - u),
		size + ((grip?.size ?? size) - size) * (1 - u), alpha, { rot: swing + align * (1 - u) });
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
		ctx.globalAlpha *= alpha * .8;
		ctx.translate(x + nx * (FRONT + 46), y + ny * (FRONT + 40) + 8);
		ctx.rotate(a);
		ctx.scale(1.2, flip ? -1.7 : 1.7);
		if (sheet) ctx.drawImage(sheet.img, Math.floor(tm * 14) % 4 * sheet.cw, 0, sheet.cw, sheet.ch, -sheet.ax, -sheet.ay, sheet.cw, sheet.ch);
		ctx.restore();
	}
	if ((layer === 'ground') !== (ny < -.3)) return;
	const grow = spring(clamp(age / .1)), side = Math.abs(nx) > .5;
	put(view, art(view, 'ram'), side ? 1 : ny < 0 ? 2 : 0, x + nx * 34, y + ny * 26 + 32, .86 * grow, alpha, { flip: nx < 0, rot: nx * .16 + Math.sin(tm * 40) * .02 });
}

// ---- bodies

// Flat on the belly. Whoever has no such picture is laid on the side.
const poses = { ghoul: ['folk', 0], skel: ['folk', 4], bat: ['low', 0], wisp: ['low', 2] };
const pose = kind => poses[kind] && { sheet: 'evo_knight_' + poses[kind][0], frame: poses[kind][1] };
function foe(game, id) {
	const b = game.view.b, i = b?.eIdx?.get(id);
	return i === undefined ? '' : ENEMY_TYPES[b.e[i + 1]];
}

function body(view, id, kind, at, a, b) {
	const { game, tm, own } = view, now = tm - at / 100, who = foe(game, id), alpha = own ? 1 : .75;
	const odd = id & 1 ? 1 : -1;
	if (kind === 1) {
		const air = a / 100, lie = b / 100, u = clamp(now / Math.max(air, .01));
		if (now < air) {
			const lift = 104 * u * (1 - u);
			// Goes over once, away from the knight, and only then lies flat.
			const to = game.enemyPos(id, {}), away = !to || Math.abs(to.x - view.x) < 12 ? odd : Math.sign(to.x - view.x);
			return { lift, rot: away * u * 1.45, calm: true, vivid: true, alpha,
				under(ctx, x, top, i) { shade(ctx, x, top + lift + i.foot, Math.max(5, 13 - lift * .05), .32 * alpha); } };
		}
		const t = now - air, rise = clamp((t - lie + .2) / .2);
		return { ...pose(who), rot: (poses[who] ? 0 : odd * 1.45) + Math.sin(tm * 38 + id) * .09 * rise, calm: true, vivid: true, alpha,
			lift: t < .16 ? 5 * Math.sin(t / .16 * Math.PI) : 0, sy: t < .09 ? .7 : 1, sx: t < .09 ? 1.2 : 1 };
	}
	if (kind === 2) {
		const q = view.extra[2];
		if (!q) return { calm: true, vivid: true, alpha };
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
	// Heels in the ground as the shields come down, a shoulder into them.
	const look = {}, ram = extra[2];
	for (const q of extra[0]) {
		const up = tm - q[0] / 100, off = q[5] ? tm - q[5] / 100 : -1;
		if (up < .18) { look.sy = .84 + up * .9; look.sx = 1.14 - up * .8; }
		if (off >= 0 && off < .16) { look.rot = .28 * Math.sin(off / .16 * Math.PI) * (row[10] < 0 ? -1 : 1); look.sx = 1.12; }
	}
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
	9: s => ['wall', .3, .4, v => { s.thump(v.out, v.t, 150, 55, .22, .9); s.tone(v.out, v.t + .02, 'square', 520, 180, .09, .16); s.hiss(v.out, v.t, 'lowpass', 1500, 250, .8, .2, .5); }],
	10: s => ['drop', .16, .4, v => { s.tone(v.out, v.t, 'triangle', 330, 150, .2, .3); s.thump(v.out, v.t + .1, 160, 50, .2, .7); }],
	12: s => ['thud', .11, .2, v => s.thump(v.out, v.t, 170, 70, .1, .8)],
	13: s => ['clink', .1, .1, v => s.tone(v.out, v.t, 'triangle', 1900, 1200, .07, .6)],
	14: s => ['kick', .34, .6, v => { s.thump(v.out, v.t, 190, 60, .2, 1); s.hiss(v.out, v.t, 'bandpass', 900, 2600, 1.2, .16, .6); s.thump(v.out, v.t + .28, 230, 80, .13, .8); }],
	15: s => ['white', .34, .6, v => { s.tone(v.out, v.t, 'triangle', 1500, 2700, .2, .6); s.tone(v.out, v.t + .07, 'triangle', 2250, 3300, .3, .5); }],
	16: s => ['plate', .3, .4, v => { s.thump(v.out, v.t, 210, 80, .16, .9); s.tone(v.out, v.t, 'triangle', 430, 330, .16, .6); }],
	17: (s, stage) => ['blade' + stage, .3, .4, v => { s.tone(v.out, v.t, 'triangle', 760 + 300 * stage, 820 + 330 * stage, .2, .8); s.tone(v.out, v.t, 'square', 1500 + 300 * stage, 1300, .05, .2); }],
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
	const { extra, game, own, row, tm } = view, pid = row[0], [walls, answer, ram] = extra;
	const was = marks.get(pid) ?? new Set(), now = new Set();
	marks.set(pid, now);
	const fresh = (key, at) => { if (!at) return false; now.add(key + at); return !was.has(key + at) && tm >= at / 100 && tm - at / 100 < .4; };
	const shake = n => { if (own) game.shake = Math.max(game.shake ?? 0, n); };
	for (const q of walls) {
		if (fresh('wall' + q[1] + ':', q[0])) { noise(view, 9, q[1], q[2]); shake(4); }
		if (q[5] && tm < q[5] / 100) continue;
		if (fresh('fly' + q[1] + ':', q[5])) { noise(view, 14, q[1], q[2]); shake(6); }
	}
	if (answer && tm >= answer[3] / 100 && fresh('white', answer[3])) noise(view, 15, view.x, view.y);
	for (const what of view.heat?.rang.splice(0) ?? []) noise(view, what === 'plate' ? 16 : 17, view.x, view.y, view.heat.shown);
	if (ram && fresh('ram', ram[0])) { noise(view, 14, view.x, view.y); shake(6); }
}

function happening(view, data, age, alpha) {
	const [kind, x, y] = data, { ctx } = view;
	if (age < 0) return;
	switch (kind) {
		case 10: dropped(view, data, age, alpha); break;
		case 11: clang(view, x, y - 8, age, -.6, 1.15, alpha); break;
		case 12: puff(view, x, y, age, .8, alpha); break;
		case 13: clang(view, x, y - 14, age, -.6, .7, alpha); break;
		case 41: answerBlow(view, data, alpha); break;
		case 42: cleave(view, data, alpha); break;
	}
}

export function draw(view) {
	const extra = steady(view);
	view = { ...view, extra };
	view.extra = [extra[0], warmed(view, extra[1]), ...extra.slice(2)];
	const { layer, events, own, state, game } = view, alpha = own ? 1 : .5;
	for (const q of view.extra[0]) drawWall(view, q, alpha);
	drawRam(view, alpha);
	drawGuard(view, alpha);
	drawRaised(view, alpha);
	if (layer !== 'front') return;
	thrown(view, alpha);
	drawStreak(view, alpha);
	beats(view);
	if (state) bash(view, own ? 1 : .43);
	for (const fx of events ?? []) {
		const { data, age } = fx, a = own ? 1 : .43;
		if (data[0] === 41 && view.tm < data[1] / 100) continue;
		if (data[0] === 1) cut(view, data, a);
		else if (data[0] === 3) wave(view, data, a);
		else if (data[0] === 2) {
			if (age < .17) paint(view.ctx, view.renderer.sprites.get('evo_knight_spark'), data[1], data[2], age * 2, .35 + age, a * (1 - age / .17));
		} else {
			happening(view, data, age, alpha);
			if (age >= 0 && !heard.has(fx)) {
				heard.add(fx);
				noise(view, data[0], data[0] > 40 ? view.x : data[1], data[0] > 40 ? view.y : data[2], data);
				const jolt = { 10: data[4] ? 5 : 0, 41: 3 + data[6], 42: 7 }[data[0]];
				if (own && jolt) game.shake = Math.max(game.shake ?? 0, jolt);
			}
		}
	}
}

export function status(id, { extra }) {
	const [walls, answer, ram] = extra ?? [];
	if (id === 'outpost') return walls?.length ? walls.length > 7 ? 'щитов ' + walls.length / 7 * 3 : 'стоит' : '';
	if (id === 'knightAnswer') return answer?.[0] ? ['', 'тёплый', 'светлый', 'белый'][answer[0]] : '';
	if (id === 'knightRam') return ram ? 'толкает' : '';
	return '';
}
