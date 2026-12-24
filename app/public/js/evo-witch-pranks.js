// #687. The living broom, the living hat and the toad. Everything lasting is read from the row,
// events only add dust, straw and sound, so a lost one never breaks the picture.
import { P } from './game.js';
import { stamp } from './evo-sprites.js';

const TAU = Math.PI * 2, HEAD = 47, FOOT = 13;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const arc = k => 4 * k * (1 - k); // 0 → 1 → 0
const mix = (a, b, k) => a + (b - a) * k;

function shade(ctx, x, y, r, a = .38) {
	ctx.fillStyle = `rgba(0,0,0,${a})`;
	ctx.beginPath();
	ctx.ellipse(x, y, r, r * .36, 0, 0, TAU);
	ctx.fill();
}

// `foot` keeps the lower edge in place while the picture is squashed.
function put(ctx, art, frame, x, foot, scale, flip = false, alpha = 1, rot = 0, sx = 1, sy = 1) {
	if (!art || alpha <= 0) return;
	const w = art.cw * scale * sx, h = art.ch * scale * sy;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= Math.min(1, alpha);
	ctx.translate(x, foot);
	if (rot) { ctx.translate(0, -h * .5); ctx.rotate(rot); ctx.translate(0, h * .5); }
	ctx.drawImage(flip ? art.flip : art.img, frame * art.cw, 0, art.cw, art.ch, -w / 2, -h, w, h);
	ctx.restore();
}

const at = (game, id) => (id ? game.enemyPos(id, {}) : null);

// A flash is played when the clock reaches its snapshot, but the rows of that snapshot are here a moment earlier.
// Until then the hat, the toad and everybody they hold stay as they were, or they would blink out before the flash.
function present({ extra, prevExtra, tm, game }) {
	if (!extra || !prevExtra || tm >= game.view.b.tm) return extra; // a late packet must not hold the past
	const [broom, hat, toad, bodies] = extra, [, wasHat, wasToad, wasBodies] = prevExtra;
	const turn = wasHat?.[0] >= 2 && hat?.[0] !== wasHat[0] && hat?.[0] >= 3, out = wasToad && toad?.[2] !== wasToad[2];
	return turn || out ? [broom, turn ? wasHat : hat, wasToad, wasBodies] : extra;
}

// ---------------------------------------------------------------- bodies

export function skins(v, enemy, hero) {
	const { tm, renderer: { sprites }, own } = v, extra = present(v);
	if (!extra) return;
	const [broom, hat, , bodies] = extra;
	const stars = sprites.get('evo_witch_stars'), dim = own ? 1 : .6, few = !bodies || bodies.length <= 24;
	for (let i = 0; bodies && i < bodies.length; i += 4) {
		const id = bodies[i], from = bodies[i + 1] / 100, land = bodies[i + 2] / 100, mode = bodies[i + 3];
		const k = clamp((tm - from) / (land - from)), side = id % 2 ? 1 : -1;
		if (mode === 0) {
			const rest = tm - land, bounce = rest > 0 && rest < .2 ? arc(rest / .2) * 7 : 0;
			enemy(id, {
				calm: true, lift: arc(k) * 46 + bounce,
				// Head over heels in the air, then flat on the back with the legs kicking.
				rot: rest < 0 ? side * k * (TAU + 1.5) : side * (1.5 + .16 * Math.sin(tm * 17 + id)),
				sx: rest > 0 && rest < .1 ? .8 : 1, sy: rest > 0 && rest < .1 ? 1.25 : 1,
				under: (ctx, x, y, { foot }) => shade(ctx, x, y + arc(k) * 46 + bounce + foot, 13 - 5 * arc(k)),
				over: rest > .05 && (few || i % 12 === 0) ? (ctx, x, y) => put(ctx, stars, Math.floor(tm * 9 + id) % 3, x, y - 8, .62, false, dim) : null,
			});
		} else if (mode === 1) {
			enemy(id, k < 1 ? { calm: true, lift: arc(k) * 40, rot: side * k * 2.2, scale: 1.08 } : { hide: true, calm: true });
		} else {
			enemy(id, k < 1 ? { calm: true, lift: 8 + arc(k) * 10, rot: side * .5, sx: 1.45 - .5 * k, sy: .72, scale: 1.05 - .4 * k } : { hide: true, calm: true });
		}
	}
	if (hat?.[0] === 2) {
		// The victim flails blindly, the pack hops after him.
		const hit = hat[4] / 100;
		if (tm > hit) enemy(hat[1], { calm: true, lift: Math.abs(Math.sin(tm * 15)) * 9, rot: Math.sin(tm * 19) * .2, frame: Math.floor(tm * 16) });
		for (let i = 5; i < hat.length; i++) enemy(hat[i], { calm: true, lift: Math.abs(Math.sin(tm * 11 + hat[i])) * 11, rot: Math.sin(tm * 11 + hat[i]) * .12, frame: Math.floor(tm * 14 + hat[i]) });
	}
	if (broom?.[0] >= 3 && broom[4]) {
		// Back to front, holding on for dear life.
		const rides = broom[0] === 4, dir = rides ? Math.cos(broom[3] / 100) : 1;
		const left = broom[3] / 100 - tm, runs = !rides && left > .24; // the far one runs up to it first
		const lift = rides ? 25 + Math.sin(tm * 23) * 3 : runs ? Math.abs(Math.sin(tm * 18)) * 8 : 25 * clamp(1 - left / .24) + arc(clamp(1 - left / .24)) * 26;
		const face = broom[5] && sprites.get(broom[5] === 1 ? 'evo_witch_bat_rider' : 'evo_witch_wisp_rider');
		if (face && !runs) enemy(broom[4], {
			calm: true, hide: true, lift,
			// Flies to the right in the picture: the face stays in front, only the wind changes its side.
			over: (ctx, x, y) => put(ctx, face, Math.floor(tm * 13) % face.frames, x, y + 22, 1, dir < 0, dim, Math.sin(tm * 31) * .1),
		});
		else enemy(broom[4], { calm: true, lift, flip: dir > 0, rot: runs ? 0 : (dir > 0 ? .35 : -.35) + Math.sin(tm * 31) * .13, scale: runs ? 1.1 : 1.3, frame: Math.floor(tm * 18) });
	}
	wear(v, broom, hat, hero);
}

// The witch herself: astride, bareheaded or in the big hat with eyes.
function wear(v, broom, hat, hero) {
	const { renderer, game, row, tm, events, own } = v, pid = row[P.pid], sprites = renderer.sprites;
	const meta = game.meta(pid), bare = !!hat?.[0];
	if (broom?.[0] === 2 && tm < broom[1] / 100 + .06) {
		const art = sprites.tinted(bare && sprites.get('evo_witch_ride_bare') ? 'evo_witch_ride_bare' : 'evo_witch_ride', meta.color);
		if (!art) return;
		const up = clamp((tm - broom[2] / 100) / .16), left = broom[1] / 100 - tm;
		const lift = 30 * up + Math.sin(tm * 10) * 2.5;
		hero(pid, {
			hide: true, lift, name: 50,
			under: (ctx, x, y) => shade(ctx, x, y + lift + FOOT, 26, .42),
			over: (ctx, x, y, { fx, fy }) => {
				const flip = fx < -.05, tilt = clamp(fy * .42, -.42, .42) * (flip ? -1 : 1);
				const frame = left < .18 ? 3 : up < 1 ? 3 : Math.floor(tm * 10) % 3;
				const turn = tilt - (1 - up) * .35 * (flip ? -1 : 1);
				if (meta.hat) {
					ctx.save();
					ctx.translate(x, y + 30 - art.ch * .5);
					ctx.rotate(turn);
					renderer.drawHat(ctx, art, frame, 0, art.ch * .5, 1, flip, meta, tm, pid);
					ctx.restore();
				}
				put(ctx, art, frame, x, y + 30, 1, flip, 1, turn, 1, 1);
				if (own) marker(ctx, x, y + lift, fx, fy, meta.color);
			},
		});
		return;
	}
	if (!hat) return;
	const hop = events.find(({ data, age }) => data[0] === 11 && age < .26);
	const lift = hop ? arc(.5 + hop.age / .52) * 30 : 0;
	if (bare) {
		const art = sprites.tinted('evo_witch_bare', meta.color);
		if (art) hero(pid, {
			hide: true, lift,
			over: (ctx, x, y, { fx, fy, moving }) => renderer.drawHeroSprite(ctx, art, x, y, meta.color, fx, fy, tm, own, moving, pid, meta, true),
		});
		return;
	}
	const art = sprites.get('evo_witch_hat'), ready = hat[1] / 100, back = clamp((tm - ready + .8) / .18);
	hero(pid, {
		lift, name: 20, sign: false,
		over: (ctx, x, y, { fx, moving }) => {
			const flip = fx < -.05, step = moving ? Math.sin(tm * 14) : Math.sin(tm * 2.4) * .4;
			const blink = tm % 2.7 < .13 || tm < ready - .1; // the open eyes say it is ready again
			put(ctx, art, blink ? 1 : 0, x + (flip ? 1 : -1), y + FOOT - 25 - Math.abs(step) * 2, .62, flip, 1, step * .06, 1 + (1 - back) * .3, 1 - (1 - back) * .25);
			if (meta.hat) renderer.drawHat(ctx, TIP, 0, x, y + FOOT - 25, .62, flip, meta, tm, pid);
		},
	});
}

// The player's own sign floats over the tip of the big hat.
const TIP = { ax: 48, ay: 95, hatHalo: [[36, 4]] };

function marker(ctx, x, y, fx, fy, color) {
	const l = Math.hypot(fx, fy) || 1, ux = fx / l, uy = fy / l;
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.moveTo(x + ux * 34, y + uy * 34);
	ctx.lineTo(x + ux * 25 - uy * 7, y + uy * 25 + ux * 7);
	ctx.lineTo(x + ux * 25 + uy * 7, y + uy * 25 - ux * 7);
	ctx.fill();
}

// ---------------------------------------------------------------- things

// The server learns of the landing a moment later than the player lets go. The own dust and the
// dropped broom start under her feet on the screen, not where the server saw her last.
const slips = new WeakMap(), still = { x: 0, y: 0 };
function slip(e, v) {
	if (!v.own || e.data[0] !== 11) return still;
	let q = slips.get(e);
	if (!q) {
		const dx = v.x - e.data[1], dy = v.y - e.data[2], k = Math.min(1, 100 / (Math.hypot(dx, dy) || 1));
		slips.set(e, q = e.age < .3 ? { x: dx * k, y: dy * k } : still);
	}
	return q;
}

const heard = new WeakSet();
// Ready recipes of the common sound, once for each event.
const VOICE = {
	10: (x, y, pid) => ['dashcut', pid], 11: (x, y) => ['boom', x, y, 0, 0], 13: (x, y) => ['lob', 0, x, y, x, y],
	14: (x, y) => ['boom', x, y, 0, 0], 21: (x, y) => ['boom', x, y, 0, 3], 22: (x, y) => ['boom', x, y, 0, 1],
};

export function pranks(v) {
	const { ctx, row, prevExtra, events, own, game } = v;
	for (const e of events) {
		const cry = VOICE[e.data[0]];
		if (!cry || heard.has(e)) continue;
		heard.add(e);
		if (e.age < .3) game.sound?.fx(cry(e.data[1], e.data[2], row[P.pid]), game);
	}
	ctx.globalAlpha *= own ? 1 : .55;
	const [broom, hat, toad] = present(v) ?? [];
	if (broom) drawBroom(v, broom, prevExtra?.[0]);
	if (toad) drawToad(v, toad);
	if (hat) drawHat(v, hat);
	bursts(v);
}

function drawBroom(v, q, before) {
	const { ctx, renderer, layer, tm, t, game } = v, sprites = renderer.sprites;
	const idle = sprites.get('evo_witch_broom'), fly = sprites.get('evo_witch_broom_fly');
	if (q[0] === 1) {
		if (layer !== 'ground') return;
		const [, x, y, land, fx, fy] = q, left = land / 100 - tm;
		if (left > 0) {
			const k = clamp(1 - left / .4);
			if (fx === undefined) put(ctx, idle, 1, x, y + 22 - (1 - k * k) * 190, 1, false, 1, (1 - k) * 7);
			else {
				const px = mix(fx, x, k), py = mix(fy, y, k);
				shade(ctx, px, py + 16, 26, .3);
				put(ctx, idle, 3, px, py + 22 - arc(k) * 60, 1, x < fx, 1, k * TAU * (x < fx ? -1 : 1));
			}
			return;
		}
		// Wags like a dog that is called for a walk: two quick wags, a hop, a rest.
		const beat = tm * 1.25 % 1, hop = beat > .62 && beat < .86 ? arc((beat - .62) / .24) : 0, age = -left;
		const frame = hop ? 3 : [0, 1, 2, 1][Math.floor(beat / .62 * 8) % 4] ?? 0;
		const flat = age < .12 ? 1 - age / .12 : 0;
		shade(ctx, x, y + 17, 42 - hop * 8, .34);
		put(ctx, idle, frame, x, y + 24 - hop * 13, 1, false, 1, hop * -.12, 1 + flat * .2, 1 - flat * .35);
		return;
	}
	if (q[0] === 3) {
		if (layer !== 'ground') return;
		const drop = v.events.findLast(e => e.data[0] === 11), off = drop ? slip(drop, v) : still, k = drop ? clamp(1 - drop.age / .3) : 0;
		const x = q[1] + off.x * k, y = q[2] + off.y * k;
		shade(ctx, x, y + 16, 30, .34);
		put(ctx, fly, Math.floor(tm * 12) % 2, x + Math.sin(tm * 40) * 1.5, y + 10 + Math.sin(tm * 9) * 3, 1, false);
		return;
	}
	if (q[0] !== 4 || layer !== 'ground') return;
	const rider = at(game, q[4]), was = before?.[0] === 4 ? before : q;
	const x = rider?.x ?? mix(was[1], q[1], t), y = rider?.y ?? mix(was[2], q[2], t), a = q[3] / 100, flip = Math.cos(a) < 0;
	shade(ctx, x, y + 16, 34, .4);
	const dust = sprites.get('evo_witch_dust');
	for (let i = 1; i < 4; i++) put(ctx, dust, Math.min(3, i), x - Math.cos(a) * i * 30, y - Math.sin(a) * i * 30 + 26, .5 + i * .08, flip, .8 - i * .2);
	put(ctx, fly, Math.floor(tm * 20) % 2, x, y + 14 + Math.sin(tm * 23) * 3, 1.1, flip, 1, clamp(Math.sin(a) * .6, -.6, .6) * (flip ? -1 : 1));
}

function drawHat(v, q) {
	const { ctx, renderer, layer, tm, game, x, y } = v;
	if (layer !== 'front') return;
	const hat = renderer.sprites.get('evo_witch_hat'), brawl = renderer.sprites.get('evo_witch_brawl');
	if (q[0] === 2 || q[0] === 5) {
		// A victim that has just died leaves the hat where it takes off from.
		const last = v.extra?.[1], foe = at(game, q[1]) ?? (last?.[0] === 4 ? { x: last[1], y: last[2] } : null), land = q[4] / 100;
		if (!foe) return;
		const big = q[0] === 5, k = clamp(1 - (land - tm) / .16), age = tm - land;
		const def = big ? 30 : 0;
		if (k < 1) {
			put(ctx, hat, 2, mix(q[2], foe.x, k), mix(q[3] - HEAD + 34, foe.y + 4 - def, k) - arc(k) * 34, .8, false, 1, k * TAU);
			return;
		}
		const flat = age < .16 ? Math.sin(age / .16 * Math.PI) : 0;
		if (big) {
			const chew = Math.sin(age * 14);
			put(ctx, hat, chew > -.1 ? 3 : 0, foe.x + Math.sin(age * 40) * 2, foe.y - 6 - Math.max(0, chew) * 6, 1.05, false, 1, chew * .13, 1 + flat * .3, 1 - flat * .3);
			return;
		}
		// Down to the nose: only the legs stick out from under the brim.
		const hop = Math.abs(Math.sin(tm * 15)) * 9;
		put(ctx, hat, age < .16 ? 1 : age % .9 < .55 ? 2 : 0, foe.x, foe.y - 1 - hop, .84, Math.sin(tm * 3) < 0, 1, Math.sin(tm * 19) * .16, 1 + flat * .35, 1 - flat * .4);
		return;
	}
	if (q[0] === 3) {
		const left = q[3] / 100 - tm, k = clamp(1 - left / .56), beat = tm * 26;
		if (left > .6) { // everybody leaps onto the hat, it sinks under the heap
			const sink = clamp((.8 - left) / .2);
			put(ctx, hat, 1, q[1], q[2] - 1, .84, false, 1, Math.sin(tm * 40) * .12, 1 + sink * .25, 1 - sink * .3);
			return;
		}
		const s = .9 + .35 * Math.min(1, k * 4) + Math.sin(beat) * .05;
		shade(ctx, q[1], q[2] + 24, 62, .4);
		put(ctx, brawl, Math.floor(tm * 11) % 4, q[1] + Math.sin(beat * 1.3) * 4, q[2] + 40 - Math.abs(Math.sin(tm * 12)) * 7, s, Math.floor(tm * 5.5) % 2 > 0, 1, Math.sin(tm * 9) * .09, 1, left < .1 ? 1.2 : 1);
		return;
	}
	if (q[0] === 4) {
		const left = q[3] / 100 - tm;
		if (left > .5 || left <= 0) return; // still over the toad
		const k = 1 - left / .5, e = k * k * (3 - 2 * k);
		put(ctx, hat, 2, mix(q[1], x, e), mix(q[2] + 10, y - HEAD + 34, e) - arc(k) * 90, mix(.95, .62, e), false, 1, k * TAU * 2);
	}
}

// Whoever stands before the toad must stay visible: then she goes under the crowd.
// The bodies are those of the previous frame, the renderer has not collected this one yet.
const beneath = new Map();
function crowded({ ecount, ex, ey }, x, y) {
	for (let type = 0; type < ecount.length; type++) for (let i = 0; i < ecount[type]; i++) {
		const dy = ey[type][i] - y;
		if (dy > 8 && dy < 62 && Math.abs(ex[type][i] - x) < 48) return true;
	}
	return false;
}

function drawToad(v, q) {
	const { ctx, renderer, layer, tm, game, x: hx } = v, art = renderer.sprites.get('evo_witch_toad');
	const [x, y, from, ate, lick, prey, end] = q, age = tm - from / 100, since = tm - lick / 100;
	const foe = since < .3 ? at(game, prey) : null, flip = foe ? foe.x < x : hx < x;
	// Decided once a frame, in the first layer: by the second one the bodies have moved.
	const pid = v.row[P.pid];
	if (layer === 'ground') beneath.set(pid, crowded(renderer, x, y));
	const under = beneath.get(pid);
	if (layer === 'ground') {
		shade(ctx, x, y + 18, 34 + ate * 3, .4);
		if (!under) return;
	}
	let frame, sx = 1, sy = 1;
	if (age < .36) frame = 12 + Math.min(2, Math.floor(age / .12));
	else if (end) {
		const k = clamp(1 - (end / 100 - tm) / .4);
		frame = k < .7 ? 5 : 10;
		sx = 1 + Math.sin(k * 26) * .06; sy = 1 + k * .15;
	} else if (since < .3) frame = 6;
	else if (since < .46) { frame = 7; sx = 1.12; sy = .9; }
	else {
		const calm = tm % 1.1 < .55 ? 0 : 1;
		frame = (ate > 3 ? 4 : ate > 1 ? 2 : 0) + calm;
		sy = 1 + Math.sin(tm * 5) * .025;
	}
	if (under === (layer === 'ground')) put(ctx, art, frame, x, y + 22, 1 + Math.min(5, ate) * .05, flip, 1, 0, sx, sy);
	if (layer === 'ground') return;
	if (since >= .3 || !prey) return;
	// Out in one snap, back with the prey stuck to the tip.
	const side = flip ? -1 : 1, mx = x + side * 26, my = y - 14;
	const out = clamp(since / .07), tip = foe ?? { x: mx, y: my };
	const tx = mix(mx, tip.x, out), ty = mix(my, tip.y - 6, out);
	// Pieces laid end to end along the curve, each a little over the next so that no gap shows in a bend.
	const cx = (mx + tx) / 2, cy = (my + ty) / 2 - Math.abs(14 * Math.sin(since * 40));
	const far = Math.hypot(tx - mx, ty - my), n = Math.max(1, Math.ceil(far / 18)), tongue = renderer.sprites.get('evo_witch_tongue');
	const curve = u => ({ x: mix(mix(mx, cx, u), mix(cx, tx, u), u), y: mix(mix(my, cy, u), mix(cy, ty, u), u) });
	for (let i = 0; far > 4 && i < n; i++) {
		const p = curve(i / n), q = curve((i + 1) / n);
		stamp(ctx, tongue, i % 3, (p.x + q.x) / 2, (p.y + q.y) / 2, Math.hypot(q.x - p.x, q.y - p.y) + 5, 14, 1, Math.atan2(q.y - p.y, q.x - p.x));
	}
	stamp(ctx, renderer.sprites.get('evo_witch_lick'), 0, tx, ty, 26, 26);
}

function bursts(v) {
	const { ctx, renderer, events, layer } = v;
	const sprites = renderer.sprites, dust = sprites.get('evo_witch_dust'), straw = sprites.get('evo_witch_straw');
	const cloud = (x, y, age, size) => { if (age < .5) put(ctx, dust, Math.min(3, Math.floor(age / .11)), x, y + 34 * size, size * (.75 + age * .9), false, 1 - Math.max(0, age - .3) * 4); };
	for (const e of events) {
		const { data, age } = e, [kind, , , a] = data, off = slip(e, v), x = data[1] + off.x, y = data[2] + off.y;
		if (layer === 'ground') {
			if (kind === 10) cloud(x, y, age, .9);
			else if (kind === 11) cloud(x, y, age, 1.45);
			else if (kind === 13) cloud(x, y, age, 1);
			else if (kind === 14) {
				cloud(x, y, age, 1.7);
				const stuck = sprites.get('evo_witch_broom_stuck');
				if (age < .95) put(ctx, stuck, 0, x, y + 16 - (age > .7 ? ((age - .7) * 34) ** 2 * 4 : 0), 1, false, 1, Math.sin(age * 45) * .3 * Math.max(0, 1 - age * 2.2));
			} else if (kind === 21) cloud(x, y, age, 1.8);
			else if (kind === 22) { cloud(x, y, age, 1); }
			continue;
		}
		if (kind === 11 && !a && age < .6) {
			const fly = sprites.get('evo_witch_broom_fly');
			put(ctx, fly, Math.floor(age * 16) % 2, x, y + 10 - age * age * 1100 - age * 60, 1, false, 1 - age * .6, -age * 17);
		} else if (kind === 12 && age < .34) {
			const k = age / .34;
			stamp(ctx, straw, 0, x + Math.cos(a / 100) * k * 26, y - 8 - arc(k) * 24, 44, 44, 1 - k * k, k * 3);
		} else if (kind === 22) {
			const toad = sprites.get('evo_witch_toad'), spit = sprites.get('evo_witch_spit');
			if (age < .16) put(ctx, toad, 10, x, y + 22, 1.2, false);
			else if (age < .32) put(ctx, toad, 11, x, y + 22, 1.05, false, 1, 0, 1.12, .9);
			else if (age < .8) { const k = (age - .32) / .48; put(ctx, toad, 9, x + k * 60, y + 22 - k * 420, 1, false, 1 - k * .5, -.35); }
			if (age < .35) put(ctx, spit, 0, x + 18, y - 26 - age * 60, 1.2 + age, false, 1 - age * 2.2);
		}
	}
}

export function status(id, { extra }) {
	if (!extra) return '';
	const [broom, hat, toad] = extra;
	if (id === 'witchBroom') return broom?.[0] === 1 ? 'ждёт' : broom?.[0] === 2 ? 'летит' : '';
	if (id === 'witchThief') return broom?.[0] >= 3 ? 'угнали!' : '';
	if (id === 'witchHat') return !hat ? '' : hat[0] === 0 ? 'на голове' : hat[0] === 4 ? 'летит домой' : hat[0] === 5 ? 'кусает' : 'на враге';
	if (id === 'witchToad') return toad ? `съела ${toad[3]}` : '';
	return '';
}
