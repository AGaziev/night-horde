import { stamp as frame } from './evo-sprites.js';
import { ENEMIES, ENEMY_TYPES, ST } from '/shared/content.js';

// #685. Artwork is sampled on the moving collision front. Stable angles
// prevent individual scales from jumping sideways as the wave expands.
// #759. The arc of sound between the two bells, the heavy stroke of the hand bell and the street cut by a dash.
const BIG = new Set(ENEMY_TYPES.flatMap((type, i) => ENEMIES[type].boss ? [i] : []));
const TAU = Math.PI * 2, RIGHT = Math.PI / 2;
const TOLL = 5, TOLL_SPEED = 640, NEAR = 110, PAST = 70, BEHIND = 26;
const clamp = n => Math.max(0, Math.min(1, n));
const mix = (a, b, t) => a + (b - a) * t;

function stamp(ctx, sheet, x, y, w, h, opacity, rotation = 0) {
	if (!sheet || opacity <= 0) return;
	ctx.save();
	ctx.translate(x, y);
	if (rotation) ctx.rotate(rotation);
	ctx.globalAlpha *= opacity;
	ctx.drawImage(sheet.img, -w / 2, -h / 2, w, h);
	ctx.restore();
}

function rim(ctx, sheet, r, limit, alpha) {
	if (!sheet || r < 5 || alpha <= 0) return;
	const n = Math.max(6, Math.ceil(limit * TAU / 33)), length = r * TAU / n * 1.21, width = 11;
	ctx.save();
	ctx.globalAlpha *= alpha * clamp(r / 18);
	ctx.rotate(-Math.PI + Math.PI / n);
	for (let i = 0; i < n; i++) {
		ctx.save();
		ctx.translate(r, 0);
		ctx.rotate(RIGHT);
		ctx.drawImage(sheet.img, -length / 2, -width / 2, length, width);
		ctx.restore();
		ctx.rotate(TAU / n);
	}
	ctx.restore();
}

function wave(ctx, sprites, data, tm, own, quiet) {
	const [x, y, start, radius, kind] = data;
	if (kind >= TOLL) return;
	const elapsed = tm - start / 100, speed = kind === 4 ? 370 : 465, travel = radius / speed;
	if (elapsed < 0 || elapsed > travel + 0.07) return;
	const r = Math.min(radius, elapsed * speed);
	ctx.save();
	ctx.translate(x, y);
	rim(ctx, sprites.get(kind === 4 ? 'evo_herald_back' : 'evo_herald_crest'), r, radius,
		(own ? 1 : 0.38) * clamp(1 - (elapsed - travel) / 0.07) * (kind === 0 ? 0.39 : quiet ? .5 : 0.72));
	ctx.restore();
}

function bell(ctx, sprites, data, tm, own, x, y, ground) {
	const [bx, by, born, beat, strike, , plain] = data;
	const age = tm - born / 100, since = tm - strike / 100;
	if (age < 0) return;
	const alpha = (own ? 1 : .47) * (beat === 3 ? clamp((.65 - since) / .18) : 1);
	const d = Math.hypot(x - bx, y - by);
	if (ground) {
		if (!plain) frame(ctx, sprites.get('evo_herald_palm'), 0, bx, by, 40, 16, alpha);
		if (age >= .13 && age < .48) {
			const u = (age - .13) / .35;
			frame(ctx, sprites.get('evo_herald_dust'), Math.floor(5 * u), bx, by, 68, 28, alpha * (1 - u));
		}
		return;
	}
	const fall = 1 - clamp(age / .13);
	if (plain) {
		// The big one stands on the grass for as long as he walks around with the small one. Two frames of its swing show the ring.
		const swing = since > 0 && since < 1.1 ? Math.sin(12 * since) * Math.exp(-2.2 * since) : 0;
		frame(ctx, sprites.get('evo_herald_tower'), swing > .12 ? 2 : swing < -.12 ? 1 : 0, bx, by - 42 - 60 * fall * fall, 104, 104, alpha * (d < 40 ? .5 : 1));
		return;
	}
	const lift = 50 + 34 * clamp((90 - d) / 55) + 32 * fall * fall;
	const clearance = Math.hypot(x - bx, y - 18 - (by - lift));
	const visible = alpha * (.31 + .69 * clamp((clearance - 16) / 32));
	const swing = (beat === 2 ? -1 : 1) * .28 * Math.sin(13 * since) * Math.exp(-5 * Math.abs(since));
	stamp(ctx, sprites.get('evo_herald_bell'), bx, by - lift, 60, 60, visible, swing);
	if (own && beat < 3 && !plain) {
		for (let i = 0; i < 3; i++) {
			stamp(ctx, sprites.get('evo_herald_spark'), bx + (i - 1) * 14, by - lift - 33, 15, 15,
				alpha * (i < 3 - beat + (since < 0 ? 1 : 0) ? 1 : .2));
		}
	}
}

// --- between the two bells ---

// Верёвка провисает у ног и выпрямляется, когда герой отходит на дальность первого звона.
function bellRope({ ctx, renderer, x, y, row, tm, own, extra }, bell) {
	const [bx, by, born] = bell, d = Math.hypot(x - bx, y - by), call = extra?.[0];
	const release = call ? (call[0] === 0 ? clamp(1 - (tm - call[1] / 100) / .18) : 0) : 1;
	const alpha = release * clamp((tm - born / 100 - .13) / .2) * clamp((d - 24) / 25)
		* clamp((180 - d) / 35) * (own ? .85 : .4);
	if (!alpha) return;
	const sheet = renderer.sprites.get('thread');
	const dx = x + (row[10] < 0 ? -20 : 20) - bx, dy = y - 4 - (by - 27);
	const slack = 20 * clamp((NEAR - d) / (NEAR - 40));
	let px = bx, py = by - 27;
	for (let i = 1; i <= 4; i++) {
		const u = i / 4, tx = bx + dx * u, ty = by - 27 + dy * u + 4 * slack * u * (1 - u);
		frame(ctx, sheet, 0, (tx + px) / 2, (ty + py) / 2, Math.hypot(tx - px, ty - py) + .5, 8,
			alpha, Math.atan2(ty - py, tx - px));
		px = tx;
		py = ty;
	}
}

// The front of the present arc, the same way the server counts it.
function front({ extra, state, tm, x, y }) {
	const q = extra?.[0], big = state?.[0];
	if (!q || !big) return null;
	const [leg, start, time, half] = q, u = (tm - start / 100) / (time / 100), back = leg % 2;
	if (u < 0 || u > 1.12) return null;
	const a = back ? { x, y } : { x: big[0], y: big[1] }, b = back ? { x: big[0], y: big[1] } : { x, y };
	const d = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), nx = (b.x - a.x) / d, ny = (b.y - a.y) / d;
	const from = back ? -PAST : -BEHIND, s = from + (d + PAST + BEHIND) * Math.min(1, u);
	return { x: a.x + nx * s, y: a.y + ny * s, a: Math.atan2(ny, nx), u, gone: s - Math.max(from, 0), half, trip: leg >> 1, back, fade: clamp((1.12 - u) / .12) };
}

function arc({ ctx, own, renderer }, f) {
	const alpha = (own ? 1 : .55) * f.fade, h = f.half * 2.2 * (1 + .1 * f.trip), sheet = renderer.sprites.get('evo_herald_arc');
	ctx.save();
	ctx.translate(f.x, f.y - 8);
	ctx.rotate(f.a);
	// Its echoes stretch back to the bell it has left: that is how one sees who rang.
	for (let k = 3; k >= 0; k--) if (!k || f.gone > 40 * k) {
		const size = h * (1 - .12 * k);
		frame(ctx, sheet, +!!f.back, -8 - 40 * k, 0, size * .44, size, alpha * [1, .42, .24, .12][k]);
	}
	ctx.restore();
}

// --- the heavy stroke ---

// One thick rim, not a ripple: nothing else of the bell is drawn as loud as this.
function swell({ ctx, renderer, tm, own }, [x, y, start, radius, kind]) {
	const age = tm - start / 100, long = radius / TOLL_SPEED;
	if (age < 0 || age > long + .16) return;
	const r = Math.min(radius, age * TOLL_SPEED), n = Math.max(10, Math.round(r * TAU / 36)), w = r * TAU / n * 1.12;
	const alpha = (own ? 1 : .5) * clamp(1 - (age - long) / .16), sheet = renderer.sprites.get('evo_herald_swell'), thick = 30 + 5 * (kind - TOLL);
	if (r < 14) return;
	ctx.save();
	ctx.translate(x, y);
	for (let i = 0; i < n; i++) {
		ctx.save();
		ctx.rotate(i * TAU / n);
		ctx.translate(r - thick * .4, 0);
		ctx.rotate(RIGHT);
		frame(ctx, sheet, 0, 0, 0, w, thick, alpha);
		ctx.restore();
	}
	ctx.restore();
}

// --- the street ---

const wallAt = ([, , , , , , was, target, beat], tm) => Math.min(target, was + 260 * Math.max(0, tm - beat / 100));
function street(view, q) {
	const { ctx, renderer, tm, own, layer, x: hx, y: hy } = view, [x, y, a, start, until, long, , , beat, rung] = q;
	const age = tm - start / 100, left = until / 100 - tm;
	if (age < 0 || left <= 0) return;
	const wide = wallAt(q, tm), far = Math.min(long, 46 + age * 1500), alpha = (own ? 1 : .7) * clamp(left / .5);
	const nx = Math.cos(a / 1000), ny = Math.sin(a / 1000), at = (u, w) => [x + nx * u - ny * w, y + ny * u + nx * w];
	if (layer === 'ground') {
		// The grass between the walls is trodden down.
		const sheet = renderer.sprites.get('evo_herald_lane');
		// Every tuft keeps its place on the grass while the walls move apart.
		for (let i = 0; i < 48; i++) {
			const u = 24 + (i * 157 + i * i * 31) % 380, w = ((i * 83 + i * i * 17) % 331 - 165);
			if (u < far && Math.abs(w) < wide - 14) frame(ctx, sheet, i % 3, ...at(u, w), 66, 34, .5 * alpha);
		}
		return;
	}
	// The ring of the dash rushes ahead of the ringer and leaves the walls behind it: they are his.
	if (age < .5) for (let k = 2; k >= 0; k--) {
		const u = 70 + age * 820 - 46 * k, size = 190 - 24 * k;
		if (u < 46) continue;
		ctx.save();
		ctx.translate(...at(u, 0));
		ctx.rotate(a / 1000);
		frame(ctx, renderer.sprites.get('evo_herald_arc'), 1, 0, 0, size * .44, size, alpha * [1, .6, .35][k] * clamp((.5 - age) / .12));
		ctx.restore();
	}
	// Another one slams the way behind him.
	if (age < .3) {
		ctx.save();
		ctx.translate(...at(-age * 330, 0));
		ctx.rotate(a / 1000 + Math.PI);
		frame(ctx, renderer.sprites.get('evo_herald_arc'), 1, 0, 0, 62, 150, alpha * clamp((.3 - age) / .12));
		ctx.restore();
	}
	// The walls are the same sound as the heavy stroke, only it stands: a bright rim, and quiet echoes that leave it outwards.
	const sheet = renderer.sprites.get('evo_herald_swell');
	const wall = (from, to, out) => {
		const dx = to[0] - from[0], dy = to[1] - from[1], d = Math.hypot(dx, dy), n = Math.max(1, Math.round(d / 32)), w = d / n + 1;
		for (let i = 0; i < n; i++) {
			const px = from[0] + dx * (i + .5) / n, py = from[1] + dy * (i + .5) / n;
			// Every stroke runs along the walls away from the ringer.
			const since = rung ? tm - beat / 100 - Math.hypot(px - hx, py - hy) / 900 : 9, hit = since > 0 ? clamp(1 - since / .4) : 0;
			ctx.save();
			ctx.translate(px, py);
			ctx.rotate(out);
			ctx.rotate(RIGHT);
			for (let k = 0; k < 2; k++) {
				const go = (view.now * .8 + k / 2) % 1;
				frame(ctx, sheet, 0, 0, -4 - 30 * go, w, 12, alpha * .34 * Math.sin(Math.PI * go));
			}
			frame(ctx, sheet, 0, 0, 0, w, 20 + 14 * hit, alpha * (.62 + .38 * hit));
			ctx.restore();
		}
	};
	const face = a / 1000;
	for (const side of [-1, 1]) wall(at(0, side * wide), at(far, side * wide), face + side * RIGHT);
	wall(at(-4, -wide), at(-4, wide), face + Math.PI);
}

// --- the bell in his hand ---

function handBell(view, hero) {
	const { renderer, extra, events, tm, now, own, row } = view, swing = extra?.[1] ?? 0, q = extra?.[2];
	const stroke = events.find(e => e.data[0] === 52 && e.age < .42), answer = events.find(e => e.data[0] === 51 && e.age < .3);
	const raised = q && tm - q[3] / 100 < .45;
	const wide = [.1, .45, .85, 1.35][swing], beat = [2, 6, 7.5, 9][swing], size = stroke ? 92 : raised ? 64 : answer ? 58 : [30, 38, 48, 60][swing];
	hero(row[0], { over(ctx, x, y, dir) {
		const side = (dir?.fx ?? 1) < 0 ? -1 : 1, sheet = renderer.sprites.get('evo_herald_hand');
		let rot = wide * Math.sin(now * beat), dx = 20 * side, dy = -4;
		if (stroke) { rot = side * 1.5 * (1 - stroke.age / .42); dx = 27 * side; dy = 2; }
		else if (raised) { rot = .7 * Math.sin(now * 30); dx = 9 * side; dy = -48; }
		else if (answer) rot = 1.1 * Math.sin(answer.age * 34) * (1 - answer.age / .3);
		ctx.save();
		ctx.translate(x + dx, y + dy);
		ctx.rotate(rot);
		frame(ctx, sheet, stroke || answer ? 1 : 0, 0, size * .4, size, size, own ? 1 : .7);
		ctx.restore();
	} });
}

export function skins(view, enemy, hero) {
	const { game, extra, state } = view;
	if (extra || state?.[0]?.[6]) handBell(view, hero);
	if (!extra) return;
	// Everybody the arc has just passed flinches: that is how one sees whom it struck.
	const f = front(view);
	if (f) {
		const nx = Math.cos(f.a), ny = Math.sin(f.a), b = game.view.b, step = b.e.length / (b.eIdx?.size || 1);
		for (let i = 0; i < b.e.length; i += step) {
			// Whoever is about to strike keeps his own look and his warning, and the big ones do not flinch at all.
			if (b.e[i + 5] & (ST.elite | ST.guard | ST.windup) || BIG.has(b.e[i + 1])) continue;
			const p = game.enemyPos(b.e[i], {});
			if (!p) continue;
			const dx = p.x - f.x, dy = p.y - f.y, along = dx * nx + dy * ny, side = Math.abs(dy * nx - dx * ny);
			if (along > 6 || along < -80 || side > f.half + 10) continue;
			const k = Math.sin(Math.PI * clamp(-along / 80));
			enemy(b.e[i], { sx: 1 + .22 * k, sy: 1 - .22 * k, lift: 5 * k });
		}
	}
}

// The two bells are told apart by ear as well: the big one is low, the one in his hand is high.
const VOICE = { 50: ['down', 41, 1.4, .34], 51: ['snap', 65, .5, .2], 52: ['boom', 53, 1.2, .3], 53: ['blink', 60, .5, .16], 54: ['down', 48, .9, .3], 55: ['snap', 55, .6, .22] };
function sound({ game, own }, e) {
	e.heard = true;
	const s = game.sound, [kind, x, y, n = 0] = e.data, tune = VOICE[kind];
	if (!tune || !s?.ready?.()) return;
	try {
		const [key, midi, dur, vol] = tune, v = s.at(key, game, x, y, vol * (own ? 1 : .45), 0, dur);
		if (!v) return;
		// The heavier the stroke, the lower it goes; the arc and the street climb with every ring.
		s.bell(v.out, v.t, kind === 52 ? midi - 5 * n : kind === 54 ? midi : midi + 2 * n, dur, .8);
		if (kind === 52 || kind === 54) s.thump(v.out, v.t, 150, 45, .2, .9);
	} catch { /* a voice never breaks the frame */ }
}

export function draw(view) {
	const { ctx, renderer, state, prev, extra, tm, layer, own, x, y, events } = view;
	const sprites = renderer.sprites, ground = layer === 'ground';
	const part = fn => { ctx.save(); fn(); ctx.restore(); };
	if (state) {
		const current = state[0];
		const held = current && prev?.[0] && current[2] === prev[0][2] && tm < current[4] / 100 ? prev[0] : current;
		if (ground && held?.[6]) bellRope(view, held);
		if (held) bell(ctx, sprites, held, tm, own, x, y, ground);
		for (const q of state[1]) {
			if (q[4] >= TOLL) { if (!ground) part(() => swell(view, q)); }
			else if (ground) wave(ctx, sprites, q, tm, own, !!extra);
			else if (q[5]) {
				for (const [hx, hy, hit] of q[5]) {
					const u = (tm - hit / 100) / .18;
					if (u >= 0 && u < 1) stamp(ctx, sprites.get('evo_herald_spark'), hx, hy - 10 - 8 * u,
						20, 20, (own ? 1 : .36) * (1 - u));
				}
			}
		}
	}
	if (extra?.[2]) part(() => street(view, extra[2]));
	if (!ground) {
		const f = front(view);
		if (f) part(() => arc(view, f));
	}
	// A shot knocked down by the sound bursts into a spark where it was.
	if (!ground) for (const e of events ?? []) if (e.data[0] === 56 && e.age < .3) {
		const u = e.age / .3, size = 22 + 22 * u;
		stamp(ctx, sprites.get('evo_herald_spark'), e.data[1], e.data[2], size, size, (own ? 1 : .5) * (1 - u));
	}
	for (const e of events ?? []) if (!e.heard && VOICE[e.data[0]]) sound(view, e);
}

export function status(id, { extra, state }) {
	if (id === 'heraldCall' || id === 'heraldPeal') return extra?.[0] ? 'звенит' : '';
	if (!extra) return '';
	if (id === 'heraldAlarm') return extra[1] === 3 ? 'полный замах' : extra[1] ? 'встань' : '';
	if (id === 'heraldStreet') return extra[2] ? 'держит' : '';
	return '';
}
