// #687. The living broom, the living hat and the toad. Everything lasting is read from the row,
// events only add dust, straw and sound, so a lost one never breaks the picture.
import { ENEMY_TYPES } from '/shared/content.js';
import { P } from './game.js';
import { dress } from './squad-clarity.js';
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
	const [broom, hat, toad, bodies] = extra, [wasBroom, wasHat, wasToad, wasBodies] = prevExtra;
	const turn = wasHat?.[0] >= 2 && hat?.[0] !== wasHat[0] && hat?.[0] >= 3, out = wasToad && toad?.[2] !== wasToad[2];
	// Посадка имеет собственное серверное время. Угон и спешивание приходят со своим событием.
	const changed = broom?.[0] !== wasBroom?.[0] || (broom?.[0] >= 3 && broom[4] !== wasBroom?.[4]);
	const holdBroom = changed && (broom?.[0] !== 2 || tm < broom[2] / 100);
	const shown = holdBroom ? wasBroom : broom;
	if (turn || out) return [shown, turn ? wasHat : hat, wasToad, wasBodies];
	return holdBroom ? [shown, hat, toad, bodies] : extra;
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
		const rides = broom[0] === 4, flip = rides ? Math.cos(broom[3] / 100) < 0 : v.row[P.fx] < 0;
		const left = broom[3] / 100 - tm, runs = !rides && left > .24;
		const lift = rides ? thiefLift(v) : runs ? Math.abs(Math.sin(tm * 18)) * 8 : arc(clamp(1 - left / .24)) * 32;
		const rider = thiefArt(v, broom);
		if (rider?.id === GHOUL_RIDER && (rides || left < .12)) enemy(broom[4], {
			calm: true, hide: true, lift,
			over: rides ? null : (ctx, x, y) => paintMount(ctx, x, y + HANDLE, flip, -.1, null, rider),
		});
		else if (broom[5] && rider && !runs) enemy(broom[4], {
			calm: true, hide: true, lift,
			over: (ctx, x, y) => put(ctx, rider, Math.floor(tm * 13) % rider.frames, x, y + HANDLE + 3, .72, flip, dim),
		});
		else enemy(broom[4], { calm: true, lift, flip, rot: runs ? 0 : (flip ? -.16 : .16), frame: Math.floor(tm * 18) });
	}
	wear(v, broom, hat, hero);
}

// The witch herself: astride, bareheaded or in the big hat with eyes.
function wear(v, broom, hat, hero) {
	const { renderer, game, row, tm, events, own } = v, pid = row[P.pid], sprites = renderer.sprites;
	const meta = game.meta(pid), bare = !!hat?.[0];
	if (broom?.[0] === 2) {
		const art = sprites.tinted(bare && sprites.get('evo_witch_ride_bare') ? 'evo_witch_ride_bare' : 'evo_witch_ride', meta.color);
		const broomArt = sprites.get('evo_witch_broom');
		const outlined = own && renderer.apart;
		const rim = outlined && art ? sprites.get(art.id + '_rim') : null;
		// Пока атлас догружается, обычная поза своей Ведьмы сохраняет обводку.
		if (!art || !broomArt || (outlined && !rim)) return;
		const up = clamp((tm - broom[2] / 100) / .18);
		const lift = mix(SEAT_LIFT, rideHeight(tm), up);
		const shadowLift = up * (30 + Math.sin(tm * 10) * 2);
		const previous = v.prevExtra?.[0];
		const origin = previous?.[0] === 1 ? previous : null;
		const from = up < 1 ? events.findLast(e => e.data[0] === 10)?.data ?? origin : null;
		const dx = from ? (from[1] - v.x) * (1 - up) : 0, dy = from ? (from[2] - v.y) * (1 - up) : 0;
		const prevRow = game.view.a?.pMap.get(pid) ?? row;
		const fx = own ? game.local.fx : mix(prevRow[P.fx], row[P.fx], v.t);
		const fy = own ? game.local.fy : mix(prevRow[P.fy], row[P.fy], v.t);
		const tilt = mix(-.1, fy * .24, up);
		const drawRider = (ctx, x, y) => paintMount(ctx, x, y, fx < -.05, tilt, broomArt, art,
			meta.hat && (() => renderer.drawHat(ctx, art, 0, 0, 0, .5, false, meta, tm, pid)),
			sprites.get('evo_witch_leaves'), rim);
		hero(pid, {
			hide: true, lift, nameBelow: true,
			under: own ? drawRider : null,
			broom(ctx, x, y, layer) {
				if (layer === 'ground') broomShade(ctx, x + dx, y + dy, shadowLift);
				else if (!own) drawRider(ctx, x, y - lift);
			},
			over: own ? (ctx, x, y) => {
				// Стрелка рядом с полосой жизни; вверх и вниз она тоже указывает по движению.
				marker(ctx, x + (fx < -.05 ? -32 : 32), y + lift + 24, fx, fy, meta.color, 5);
			} : null,
		});
		return;
	}
	const hop = events.find(({ data, age }) => data[0] === 11 && age < .26);
	const airborne = hop ? arc(.5 + hop.age / .52) : 0;
	const lift = hop ? airborne * rideHeight(hop.start) : 0;
	if (!hat) {
		const art = hop && sprites.tinted('witch', meta.color);
		if (art) hero(pid, {
			hide: true, lift, nameBelow: true,
			under: (ctx, x, y) => shade(ctx, x, y + lift + FOOT, 14 - airborne * 2.4),
			over: (ctx, x, y, { fx, fy }) => {
				paintMount(ctx, x, y + FOOT, fx < -.05, .15 * airborne, null, own && renderer.apart ? dress(art, null, 'own') : art,
					meta.hat && (() => renderer.drawHat(ctx, art, 0, 0, 0, .5, false, meta, tm, pid)));
				if (own) marker(ctx, x, y + lift, fx, fy, meta.color);
			},
		});
		return;
	}
	if (bare) {
		const art = sprites.tinted('evo_witch_bare', meta.color);
		if (art) hero(pid, {
			hide: true, lift, nameBelow: !!hop,
			over: (ctx, x, y, { fx, fy, moving }) => renderer.drawHeroSprite(ctx, art, x, y, meta.color, fx, fy, tm, own, moving, pid, meta, true),
		});
		return;
	}
	const art = sprites.get('evo_witch_hat'), ready = hat[1] / 100, back = clamp((tm - ready + .8) / .18);
	hero(pid, {
		lift, name: 20, nameBelow: !!hop, sign: false,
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

function marker(ctx, x, y, fx, fy, color, tip = 34) {
	const l = Math.hypot(fx, fy) || 1, ux = fx / l, uy = fy / l;
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.moveTo(x + ux * tip, y + uy * tip);
	ctx.lineTo(x + ux * (tip - 9) - uy * 7, y + uy * (tip - 9) + ux * 7);
	ctx.lineTo(x + ux * (tip - 9) + uy * 7, y + uy * (tip - 9) - ux * 7);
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
	const [broom, hat, toad] = present(v) ?? [];
	if (broom?.[0] === 2) v.renderer.heroSkins.get(row[P.pid])?.broom?.(ctx, v.x, v.y, v.layer);
	ctx.globalAlpha *= own ? 1 : .55;
	if (broom && broom[0] !== 2) drawBroom(v, broom, prevExtra?.[0]);
	if (toad) drawToad(v, toad);
	if (hat) drawHat(v, hat);
	bursts(v, broom);
}

const rideHeight = tm => 44 + Math.sin(tm * 10) * 2;
// Середина рукояти — общая опора метлы и рук в пикселях каждой ленты.
const HANDLE = 8, SEAT_LIFT = 4, GHOUL_RIDER = 'evo_witch_ghoul_rider';

function drawAtAnchor(ctx, art) {
	if (art) ctx.drawImage(art.img, 0, 0, art.cw, art.ch, -art.ax * .5, -art.ay * .5, art.cw * .5, art.ch * .5);
}

function paintMount(ctx, x, y, flip, tilt, broom, rider, sign, leaves, rim) {
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.translate(x, y);
	ctx.scale(flip ? -1 : 1, 1);
	ctx.rotate(tilt);
	if (leaves && broom) {
		ctx.save();
		ctx.translate(-broom.ax * .5 + 1, 2);
		drawAtAnchor(ctx, leaves);
		ctx.restore();
	}
	drawAtAnchor(ctx, rim);
	drawAtAnchor(ctx, broom);
	if (sign) sign();
	drawAtAnchor(ctx, rider);
	ctx.restore();
}

function broomShade(ctx, x, y, lift) {
	const k = clamp(lift / 60);
	shade(ctx, x, y + FOOT, 32 - k * 12, .38 - k * .17);
}

function thiefArt({ game, renderer }, q) {
	if (q[5]) return renderer.sprites.get(q[5] === 1 ? 'evo_witch_bat_rider' : 'evo_witch_wisp_rider');
	const b = game.view.b, i = b.eIdx.get(q[4]);
	return i !== undefined && ENEMY_TYPES[b.e[i + 1]] === 'ghoul' ? renderer.sprites.get(GHOUL_RIDER) : null;
}

function thiefLift({ events, tm }) {
	const start = events.findLast(e => e.data[0] === 13);
	return clamp(start ? (tm - start.start) / .18 : 1) * (24 + Math.sin(tm * 16) * 2);
}

const bank = q => Math.sin(q[3] / 100) * .24;

function drawBroom(v, q, before) {
	const ground = v.layer === 'ground';
	const { ctx, renderer, tm, game } = v, sprites = renderer.sprites;
	const facingLeft = v.row[P.fx] < -.05;
	if (q[0] === 1) {
		const [, x, y, land, fx, fy] = q, left = land / 100 - tm;
		const k = clamp(1 - left / .4), px = mix(fx ?? x, x, k), py = mix(fy ?? y, y, k);
		const beat = tm * 1.25 % 1, hop = beat > .62 && beat < .86 ? arc((beat - .62) / .24) : 0;
		const lift = left > 0 ? (fx === undefined ? (1 - k * k) * 190 : arc(k) * 60) : hop * 8;
		if (ground) broomShade(ctx, px, py, lift);
		const layer = left > 0 ? 'front' : 'ground';
		if (v.layer !== layer) return;
		// Между соседними снимками древко подходит к рукам. В момент посадки опора
		// уже в точке героя, даже когда он подобрал метлу краем радиуса.
		const next = v.extra?.[0];
		const start = game.view.a.tm, seat = next?.[0] === 2 ? next[2] / 100 : 0;
		const reach = seat > start ? clamp((tm - start) / (seat - start)) : 0;
		paintMount(ctx, mix(px, v.x, reach), mix(py + HANDLE - lift, v.y - SEAT_LIFT, reach), facingLeft,
			-.1 + ((1 - k) * TAU - hop * .1) * (1 - reach), sprites.get('evo_witch_broom'));
		return;
	}
	if (q[0] === 3) {
		if (!ground) return;
		const drop = v.events.findLast(e => e.data[0] === 11), off = drop ? slip(drop, v) : still;
		const k = drop ? clamp(1 - (tm - drop.start) / .23) : 0;
		const x = q[1] + off.x * k, y = q[2] + off.y * k, lift = 30 * k;
		broomShade(ctx, x, y, lift);
		paintMount(ctx, x, y + mix(HANDLE, drop ? -rideHeight(drop.start) : HANDLE, k), facingLeft, -.1, sprites.get('evo_witch_broom'));
		return;
	}
	if (q[0] !== 4) return;
	const rider = at(game, q[4]), was = before?.[0] === 4 ? before : q;
	const x = rider?.x ?? mix(was[1], q[1], v.t), y = rider?.y ?? mix(was[2], q[2], v.t);
	const a = q[3] / 100, flip = Math.cos(a) < 0, lift = thiefLift(v);
	const art = rider && thiefArt(v, q);
	const ghoul = art?.id === GHOUL_RIDER ? art : null;
	if (ground) broomShade(ctx, x, y, lift);
	// Упырь и древко проходят вместе поверх тел. Остальные всадники сохраняют свой слой.
	if (v.layer === (ghoul ? 'front' : 'ground')) {
		paintMount(ctx, x, y + HANDLE - lift, flip, bank(q), sprites.get('evo_witch_broom'), ghoul, null, sprites.get('evo_witch_leaves'));
	}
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

function bursts(v, broom) {
	const { ctx, renderer, events, layer } = v;
	const sprites = renderer.sprites, dust = sprites.get('evo_witch_dust'), straw = sprites.get('evo_witch_straw');
	const cloud = (x, y, age, size) => { if (age < .5) put(ctx, dust, Math.min(3, Math.floor(age / .11)), x, y + 34 * size, size * (.75 + age * .9), false, 1 - Math.max(0, age - .3) * 4); };
	// Одно облако последнего движения и несколько щепок достаточно даже при ударе всей толпы.
	const lastDust = events.findLast(({ data: [kind] }) => kind >= 10 && kind <= 14 && kind !== 12);
	const loose = layer === 'front' && events.findLast(e => e.data[0] === 14 || e.data[0] === 11 && !e.data[3]);
	let splinters = renderer.lite ? 1 : 4;
	for (const e of events) {
		const { data, age } = e, [kind, , , a] = data, off = slip(e, v), x = data[1] + off.x, y = data[2] + off.y;
		if (layer === 'ground') {
			if (kind >= 10 && kind <= 14 && e !== lastDust) continue;
			if (kind === 10) cloud(x, y + FOOT, age, .48);
			else if (kind === 13 && (!renderer.lite || broom?.[0] !== 4)) cloud(x, y + FOOT, age, .52);
			else if (kind === 14) {
				cloud(x, y + FOOT, age, .75);
				const lift = age > .7 ? ((age - .7) * 34) ** 2 * 4 : 0;
				if (age < .95) paintMount(ctx, x, y - 28 - lift, false, 1.48 + Math.sin(age * 45) * .19 * Math.max(0, 1 - age * 2.2), sprites.get('evo_witch_broom'));
			} else if (kind === 21) cloud(x, y, age, 1.8);
			else if (kind === 22) { cloud(x, y, age, 1); }
			continue;
		}
		if (kind === 11 && e === lastDust && age < .48) {
			const k = age / .48, spread = Math.min(1, k * 5);
			const settle = clamp((k - .6) / .4);
			put(ctx, sprites.get('evo_witch_landing'), 0, x, y + FOOT + 5, .68,
				v.row[P.fx] < 0, 1 - settle * settle, 0, .65 + spread * .4, (.6 + spread * .4) * (1 - .72 * settle));
		}
		if (kind === 11 && e === loose && !a && age < .6) {
			paintMount(ctx, x, y - rideHeight(e.start) - age * age * 1100, v.row[P.fx] < 0, -age * 17, sprites.get('evo_witch_broom'));
		} else if (kind === 12 && age < .34 && splinters > 0) {
			splinters--;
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
