import { stamp as frame } from './evo-sprites.js';
import { ENEMY_TYPES } from '/shared/content.js';

// #685. Artwork is sampled on the moving collision front. Stable angles
// prevent individual scales from jumping sideways as the wave expands.
// #687. The bell on foreign legs, the bell the hero rides and the sleepy line behind him.
const TAU = Math.PI * 2, RIGHT = Math.PI / 2;
const clamp = n => Math.max(0, Math.min(1, n));
const mix = (a, b, t) => a + (b - a) * t;
const FLY = 1, LIE = 2, DUCK = 3, SLIP = 4, DOMINO = 5, TRIP = 6, SNORE = 7, YAWN = 8, BURIED = 9;
const ON = 1, ROLL = 2, STAND = 3, BACK = 4;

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
		frame(ctx, sprites.get('evo_herald_palm'), 0, bx, by, 40, 16, alpha);
		if (age >= .13 && age < .48) {
			const u = (age - .13) / .35;
			frame(ctx, sprites.get('evo_herald_dust'), Math.floor(5 * u), bx, by, 68, 28, alpha * (1 - u));
		}
		return;
	}
	const fall = 1 - clamp(age / .13);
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

// --- the bell on foreign legs ---

const HAT = 104, FALL = .13; // the bell comes down on a head that is still in sight
function hat({ ctx, renderer, prevExtra, t, tm, now, layer, own, x }, q) {
	const [mode, X, Y, since, , wings, dir] = q, sprites = renderer.sprites;
	const age = tm - since / 100;
	if (age < 0) return;
	const old = prevExtra?.[0]?.[3] === since ? prevExtra[0] : q;
	const px = mix(old[1], X, t), py = mix(old[2], Y, t), alpha = own ? 1 : .5;
	if (layer === 'ground') {
		ctx.globalAlpha *= .3 * alpha;
		ctx.fillStyle = '#151320';
		ctx.beginPath();
		ctx.ellipse(px, py + 14, 34, 11, 0, 0, TAU);
		ctx.fill();
		return;
	}
	const sheet = sprites.get('evo_herald_legs'), run = Math.floor(now * 14) % 4;
	const drop = 1 - clamp(age / FALL), squash = clamp(1 - (age - FALL) / .16) * (age > FALL ? 1 : 0);
	const step = X - old[1], face = Math.abs(step) > .6 ? Math.sign(step) : Math.sign(x - px) || 1;
	ctx.translate(px, py + 18);
	if (mode === ON && !drop) {
		const hop = wings ? 12 + 4 * Math.sin(now * 9) : 5 * Math.abs(Math.sin(now * 22));
		ctx.translate(0, -hop);
		ctx.rotate((wings ? .1 : .13) * Math.sin(now * (wings ? 6 : 22)));
		ctx.scale(face * (1 + .2 * squash), 1 - .15 * squash);
		frame(ctx, sheet, squash > .35 ? wings ? 10 : 6 : wings ? 4 + Math.floor(now * 9) % 2 : run, 0, -HAT * .5, HAT, HAT, alpha);
		return;
	}
	if (mode === STAND || mode === ON && drop > 0) {
		ctx.translate(0, -150 * drop * drop);
		ctx.rotate(.07 * Math.sin(now * 7));
		ctx.scale(1 + .25 * squash, 1 - .28 * squash);
		stamp(ctx, sprites.get('evo_herald_bell'), 0, -40, 84, 84, alpha);
		return;
	}
	// Head over heels, the wearer's paws or wings flap out of it.
	const spin = Math.cos(dir / 100) < 0 ? -1 : 1;
	ctx.translate(0, -44 - (mode === BACK ? 34 : 9 * Math.abs(Math.sin(now * 17))));
	ctx.rotate(spin * now * 15);
	if (mode === ROLL && q[4] && wings) frame(ctx, sheet, 8 + Math.floor(now * 12) % 2, 0, 0, HAT + 6, HAT + 6, alpha);
	else if (mode === ROLL && q[4]) frame(ctx, sheet, 7, 0, -9, HAT + 6, HAT + 6, alpha);
	else stamp(ctx, sprites.get('evo_herald_bell'), 0, 0, 84, 84, alpha);
}

function brood({ ctx, renderer, prevExtra, t, tm, now, layer, own, game }, list) {
	if (layer !== 'front') return;
	const old = new Map(), sheet = renderer.sprites.get('evo_herald_chick');
	for (let i = 0; i < (prevExtra?.[1]?.length ?? 0); i += 5) old.set(prevExtra[1][i], i);
	for (let i = 0; i < list.length; i += 5) {
		const [id, X, Y, mode, dir] = list.slice(i, i + 5), j = old.get(id);
		if (j == null && !(tm >= game.view.b.tm)) continue; // not before the bell they follow
		const x0 = j == null ? X : prevExtra[1][j + 1], y0 = j == null ? Y : prevExtra[1][j + 2];
		ctx.save();
		ctx.translate(mix(x0, X, t), mix(y0, Y, t) + 8);
		if (mode === ROLL) {
			ctx.translate(0, -22);
			ctx.rotate((Math.cos(dir / 100) < 0 ? -1 : 1) * now * 19);
			frame(ctx, sheet, 4, 0, 0, 56, 56, own ? 1 : .5);
		} else {
			const go = Math.hypot(X - x0, Y - y0) > 1;
			ctx.translate(0, go ? -6 * Math.abs(Math.sin(now * 18 + id)) : 0);
			ctx.scale(X < x0 - .5 ? -1 : 1, 1);
			frame(ctx, sheet, go ? Math.floor(now * 15 + id) % 4 : 1, 0, -24, 56, 56, own ? 1 : .5);
		}
		ctx.restore();
	}
}

// --- the ride ---

const SLED = { w: 116, h: 94 };
function sled(ctx, sheet, look, { fx, fy }, front, alpha, seat) {
	const side = fx < 0 ? -1 : 1;
	ctx.save();
	ctx.translate(0, seat);
	ctx.scale(side, 1);
	ctx.rotate(fy * .65 + look.shake);
	if (front) {
		// Only the wall between us and the rider. The rest is already behind him.
		ctx.beginPath();
		ctx.moveTo(-60, 8);
		ctx.quadraticCurveTo(-30, 20, -4, -2);
		ctx.lineTo(16, -34);
		ctx.lineTo(80, -40);
		ctx.lineTo(80, 60);
		ctx.lineTo(-70, 60);
		ctx.closePath();
		ctx.clip();
	}
	frame(ctx, sheet, look.frame, 0, 0, SLED.w * look.sx, SLED.h * look.sy, alpha);
	ctx.restore();
}

function ice({ ctx, renderer, tm, own }, list) {
	const rim = renderer.sprites.get('evo_herald_ice'), fill = renderer.sprites.get('evo_herald_floe'), tiles = [];
	for (let i = 0; i < list.length; i += 3) {
		const [x, y, at] = list.slice(i, i + 3), age = tm - at / 100, k = i / 3;
		if (age < 0 || age > 6) continue;
		tiles.push([x, y, age, k]);
		// The slabs are twice as wide as tall: a steep stretch needs more of them than the server sends.
		const dx = x - list[i - 3], dy = y - list[i - 2], n = Math.hypot(dx, dy) < 60 && at - list[i - 1] < 60 ? Math.ceil(Math.max(Math.abs(dy) / 15, Math.abs(dx) / 40)) : 1;
		for (let j = 1; age < 5.4 && j < n; j++) tiles.push([x - dx * j / n, y - dy * j / n, age, k + j]);
	}
	// All the edges first, then all the fills: one smooth floor instead of scales.
	for (const pass of [rim, fill]) for (const [x, y, age, k] of tiles) {
		const grow = .55 + .45 * clamp(age / .15), size = pass === fill ? .86 : 1, melt = age > 5.4;
		if (melt && pass === fill) continue;
		frame(ctx, pass, melt ? 3 : k % 3, x, y + 10, 116 * grow * size, 70 * grow * size, (own ? .85 : .45) * (melt ? clamp((6 - age) / .4) : 1));
	}
}

// --- the sleepers ---

// Head over the feet of every ordinary sheet, in its own pixels: aside, up, width of the cap.
const HEAD = { ghoul: [12, 52, 34], skel: [6, 54, 40], bat: [8, 22, 28], wisp: [8, 20, 30], brute: [18, 80, 44] };
const typeOf = (game, id) => {
	const b = game.view.b, i = b?.eIdx?.get(id);
	return i === undefined ? 'ghoul' : ENEMY_TYPES[b.e[i + 1]];
};
function cap(sprites, type, now, id, alpha) {
	const [dx, up, wide] = HEAD[type] ?? HEAD.ghoul;
	return (ctx, x, y, info) => {
		const k = info.w / (type === 'brute' ? 96 : 64), side = info.flip ? -1 : 1;
		ctx.save();
		ctx.translate(x + dx * k * side, y + info.foot - up * k);
		ctx.scale(side, 1);
		frame(ctx, sprites.get('evo_herald_cap'), Math.floor(now * 6 + id) % 3, -7 * k, -2 * k, wide * k * 1.7, wide * k * 1.7, alpha);
		ctx.restore();
	};
}

const poseOf = (game, id) => {
	const type = typeOf(game, id);
	return [type === 'skel' ? 1 : type === 'bat' || type === 'wisp' ? 2 : 0, type === 'brute' ? 1.5 : 1];
};

function snooze(ctx, sprites, x, y, now, id, alpha) {
	const u = (now * .7 + id * .37) % 1;
	frame(ctx, sprites.get('evo_herald_zzz'), 0, x + 6 + 12 * u, y - 8 - 30 * u, 11 + 13 * u, 11 + 13 * u, alpha * (1 - u), .25 * Math.sin(u * 9));
}

export function skins(view, enemy, hero) {
	const { game, renderer, extra, tm, now = performance.now() / 1000, own, row } = view, sprites = renderer.sprites, alpha = own ? 1 : .6;
	if (!extra) return;
	if (extra[0]?.[4] && tm - extra[0][3] / 100 >= FALL) enemy(extra[0][4], { hide: true, calm: true });
	for (const [i, id] of (extra[4] || []).entries()) {
		const beat = now * 9 - i * .9, head = cap(sprites, typeOf(game, id), now, id, alpha);
		enemy(id, {
			calm: true, scale: 1.22, lift: 3 * Math.abs(Math.sin(beat)), rot: .16 * Math.sin(beat),
			over(ctx, x, y, info) {
				head(ctx, x, y, info);
				if ((i + Math.floor(now / 1.4)) % 2 === 0) snooze(ctx, sprites, x, y - info.h * .6, now, id, alpha);
			},
		});
	}
	const list = extra[6] || [];
	for (let i = 0; i < list.length; i += 4) {
		const id = list[i], kind = list[i + 1], age = Math.max(0, tm - list[i + 2] / 100), a = list[i + 3] / 100;
		const side = Math.cos(a) < 0 ? -1 : 1, skin = { calm: true, scale: 1.15, frame: 0 };
		const stars = (ctx, x, y) => frame(ctx, sprites.get('evo_herald_boom'), 2, x, y - 16 + 2 * Math.sin(now * 8), 34, 34, alpha, now * 3);
		if (kind === FLY || kind === TRIP) {
			const u = clamp(age / .32);
			Object.assign(skin, { lift: (kind === FLY ? 58 : 40) * Math.sin(Math.PI * u), rot: side * TAU * (kind === FLY ? 1.25 : 1) * u, scale: 1.2 });
		} else if (kind === LIE) {
			const hit = clamp(1 - age / .14);
			Object.assign(skin, { rot: side * RIGHT, lift: -5, over: stars, scale: 1.15 + .12 * hit });
		} else if (kind === DUCK) {
			const down = clamp(age / .06);
			Object.assign(skin, { sy: 1 - .42 * down, sx: 1 + .28 * down, rot: .1 * Math.sin(now * 55) });
			if (age > .3) skin.over = stars;
		} else if (kind === SLIP) {
			Object.assign(skin, { flipY: true, rot: side * age * 17, lift: -3, over: (ctx, x, y) => frame(ctx, sprites.get('evo_herald_spray'), Math.floor(now * 12) % 2, x, y + 4, 84, 56, alpha) });
		} else if (kind === DOMINO) {
			const u = clamp(age / .2);
			Object.assign(skin, { scale: 1.22, rot: side * RIGHT * u * u, over: cap(sprites, typeOf(game, id), now, id, alpha * (1 - u)) });
		} else if (kind === SNORE) {
			const [pose, big] = poseOf(game, id);
			const puff = 1 + .07 * Math.sin(now * 5 + id);
			Object.assign(skin, { hide: true, over(ctx, x, y) {
				ctx.save();
				ctx.translate(x, y + 12);
				ctx.scale(side, 1);
				frame(ctx, sprites.get('evo_herald_sleeper'), pose, 0, -14 * big * puff, 62 * big, 40 * big * puff, alpha);
				ctx.restore();
				if (id % 2) snooze(ctx, sprites, x + side * 14, y - 12, now, id, alpha);
			} });
		}
		else if (kind === BURIED) skin.hide = true;
		else if (kind === YAWN) {
			// The last one of the line plops down and yawns.
			const [pose, big] = poseOf(game, id), plop = clamp(1 - age / .16), wide = .09 * Math.sin(Math.min(1, age / .8) * Math.PI);
			Object.assign(skin, { hide: true, over(ctx, x, y) {
				ctx.save();
				ctx.translate(x, y + 14);
				ctx.scale(side * (1 + .22 * plop - wide), 1 - .22 * plop + wide);
				frame(ctx, sprites.get('evo_herald_yawn'), pose, 0, -24 * big, 52 * big, 52 * big, alpha);
				ctx.restore();
				snooze(ctx, sprites, x + side * 12, y - 22 * big, now, id, alpha);
			} });
		}
		enemy(id, skin);
	}
	if (extra[3]) for (const p of game.view.b.p) {
		// Friends glide over the ice too.
		const pid = p[0], pos = pid !== row[0] && !p[16]?.[9] && !p[16]?.[10]?.[2] && !p[16]?.[10]?.[4] && p[16]?.[10] && game.playerPos(pid, {});
		if (!pos) continue;
		const lean = (p[10] < 0 ? -1 : 1) * .2;
		hero(pid, { moving: false, rot: lean + .06 * Math.sin(now * 9), lift: 2,
			under: (ctx, x, y) => frame(ctx, sprites.get('evo_herald_spray'), Math.floor(now * 12) % 2, x, y + 14, 76, 40, .8) });
	}
	const ride = extra[2];
	if (ride) {
		const hit = clamp(1 - (tm - ride[2] / 100) / .16), left = (row[16]?.[10]?.[1] ?? 0) / 100 - tm;
		const tired = left < .4 ? 1 : 0;
		const look = {
			frame: hit > .1 ? 1 : 2 * +(tm - ride[0] / 100 < .3), sx: 1 - .1 * hit, sy: 1 + .12 * hit,
			shake: .035 * Math.sin(now * 38) + (tired ? .13 * Math.sin(now * 30) : 0) - .12 * hit,
		};
		const sheet = sprites.get('evo_herald_sled'), bounce = 3 * Math.abs(Math.sin(now * 16)) + 7 * hit;
		hero(row[0], {
			lift: 11 + bounce, moving: false, scale: 1.05, rot: .05 * Math.sin(now * 19),
			under: (ctx, x, y, dir) => { ctx.save(); ctx.translate(x, y); sled(ctx, sheet, look, dir, false, alpha, 24); ctx.restore(); },
			over: (ctx, x, y, dir) => { ctx.save(); ctx.translate(x, y); sled(ctx, sheet, look, dir, true, alpha, 24); ctx.restore(); },
		});
	}
}

function trail({ ctx, renderer, game, row, now, own, x, y }, ride) {
	const fx = own ? game.local.fx : row[10] || 1, fy = own ? game.local.fy : row[11] || 0, a = Math.atan2(fy, fx);
	const sheet = renderer.sprites.get('evo_herald_sparks'), alpha = own ? 1 : .45;
	for (let i = 0; i < 2; i++) {
		const f = Math.floor(now * 16 + i * 2) % 4;
		frame(ctx, sheet, f, x - Math.cos(a) * (52 + i * 24), y + 14 - Math.sin(a) * (40 + i * 20), 62, 44, alpha * (1 - .3 * i), Math.cos(a) < 0 ? a + Math.PI : a);
	}
}

function heaps({ ctx, renderer, tm, now, own }, list) {
	const sheet = renderer.sprites.get('evo_herald_heap');
	for (let i = 0; i < list.length; i += 5) {
		const [x, y, level, until, grown] = list.slice(i, i + 5), left = until / 100 - tm, since = tm - grown / 100;
		if (left <= 0 || since < 0 && level === 1) continue;
		const pop = clamp(1 - since / .2), breath = .05 * Math.sin(now * 4 + x);
		const w = [92, 112, 138][level - 1], h = w * .75;
		ctx.save();
		ctx.translate(x, y + 16);
		ctx.scale(1 + .2 * pop - breath * .5, 1 - .2 * pop + breath);
		frame(ctx, sheet, level - 1, 0, -h * .46, w, h, (own ? 1 : .5) * clamp(left / .3));
		ctx.restore();
		snooze(ctx, renderer.sprites, x, y - h * .55, now, x + y, own ? 1 : .4);
	}
}

// --- short answers ---

function burst({ ctx, renderer, own, layer }, e) {
	const [kind, x, y, n = 0] = e.data, age = e.age, sprites = renderer.sprites, alpha = own ? 1 : .42;
	const pop = (life, size, at = -26) => {
		const u = age / life;
		if (u < 1) frame(ctx, sprites.get('evo_herald_boom'), u < .55 ? 0 : 1, x, y + at, size * (.6 + .5 * clamp(u * 4)), undefined, alpha * (1 - u * u), n * 1.3 + (kind === 10 ? .3 * u : 0));
	};
	const dust = (life, w) => {
		const u = age / life;
		if (u < 1) frame(ctx, sprites.get('evo_herald_dust'), Math.floor(5 * u), x, y + 8, w, w * .41, alpha * (1 - u * u));
	};
	const front = layer === 'front';
	if (kind === 10) {
		if (front) return pop(.24, 118);
		ctx.save();
		ctx.translate(x, y);
		const u = clamp(age / .24);
		if (age < .3) rim(ctx, sprites.get('evo_herald_crest'), 118 * (1 - (1 - u) ** 2), 118, alpha * (1.2 - u));
		ctx.restore();
	} else if (kind === 13) { if (front) pop(.22, 84, -16); }
	else if (kind === 11) { if (front) pop(.2, 82); }
	else if (kind === 20) { if (front) pop(.2, 92 + Math.min(40, n * 4)); }
	else if (kind === 12 || kind === 14) {
		// The bell hops off and flies up to its next head.
		if (!front) return dust(.4, 110);
		const u = age / .4;
		if (u < 1) stamp(ctx, sprites.get('evo_herald_bell'), x, y - 30 - 190 * u * u, 78, 78 * (1 + .2 * u), alpha * (1 - u * u), u * 1.6);
	} else if (kind === 21) {
		if (!front) {
			dust(.5, 210);
			ctx.save();
			ctx.translate(x, y);
			const u = clamp(age / .22);
			if (age < .3) rim(ctx, sprites.get('evo_herald_crest'), 104 * u, 104, alpha * (1.1 - u));
			ctx.restore();
			return;
		}
		// Left behind on the way, never over the rider's head.
		const u = age / .5, hop = 34 * Math.abs(Math.sin(Math.min(1, u * 1.6) * Math.PI)) * (1 - u), away = 62 + 46 * (1 - (1 - clamp(u)) ** 2), a = n / 100;
		if (u < 1) frame(ctx, sprites.get('evo_herald_sled'), 3, x - Math.cos(a) * (away + 14), y - Math.sin(a) * away + (Math.sin(a) > .4 ? -34 : 4) - hop, 100, 81, alpha * clamp(4 * (1 - u)), .5 * Math.sin(u * 14) * (1 - u));
	} else if (kind === 22 || kind === 23) { if (!front) dust(.35, kind === 22 ? 120 : 70); }
	else if (kind === 30 || kind === 31) {
		// A few feathers at the moment of landing, behind the body.
		const u = (age - .2) / .5;
		if (!front && u > 0 && u < 1) frame(ctx, sprites.get('evo_herald_puff'), Math.min(2, Math.floor(u * 3)), x, y - 16 - 18 * u, 38 + 14 * u, undefined, .9 * alpha * (1 - u * u));
	}
}

// A bell voice of the common sound bank for every answer, higher with every next body.
const VOICE = { 10: ['down', 38, 1.5, .5], 11: ['snap', 62, .35, .2], 13: ['snap', 74, .4, .2], 12: ['blink', 57, .5, .14], 14: ['blink', 81, .3, .1],
	20: ['snap', 57, .4, .26], 21: ['boom', 45, 1, .3], 22: ['blink', 76, .3, .14], 30: ['snap', 74, .3, .2], 31: ['snap', 50, .3, .16] };
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];
function sound({ game, own }, e) {
	e.heard = true;
	const s = game.sound, [kind, x, y, n = 0] = e.data, tune = VOICE[kind];
	if (!tune || !s?.ready?.()) return;
	try {
		const [key, midi, dur, vol] = tune, step = SCALE[Math.min(SCALE.length - 1, Math.max(0, n - (kind === 30 ? 0 : 1)))];
		const v = s.at(key, game, x, y, vol * (own ? 1 : .45), 0, dur);
		if (!v) return;
		s.bell(v.out, v.t, kind === 30 ? midi - step : kind === 11 || kind === 20 ? midi + step : midi, dur, .8);
		if (kind === 10 || kind === 21 || kind === 20) s.thump(v.out, v.t, 150, 50, .16, .9);
	} catch { /* a voice never breaks the frame */ }
}

export function draw(view) {
	const { ctx, renderer, state, prev, extra, prevExtra, tm, layer, own, x, y, events, game } = view;
	const sprites = renderer.sprites, ground = layer === 'ground';
	const part = fn => { ctx.save(); fn(); ctx.restore(); };
	if (extra && ground) {
		if (extra[3]) part(() => ice(view, extra[3]));
		if (extra[7]) part(() => heaps(view, extra[7]));
		if (extra[2]) part(() => trail(view, extra[2]));
	}
	if (state) {
		const current = state[0];
		const held = current && prev?.[0] && current[2] === prev[0][2] && tm < current[4] / 100 ? prev[0] : current;
		if (held) bell(ctx, sprites, held, tm, own, x, y, ground);
		for (const q of state[1]) {
			if (ground) wave(ctx, sprites, q, tm, own, !!(extra?.[0] || extra?.[2]));
			else if (q[5]) {
				for (const [hx, hy, hit] of q[5]) {
					const u = (tm - hit / 100) / .18;
					if (u >= 0 && u < 1) stamp(ctx, sprites.get('evo_herald_spark'), hx, hy - 10 - 8 * u,
						20, 20, (own ? 1 : .36) * (1 - u));
				}
			}
		}
	}
	// The bell rolls on until the clock reaches the snapshot where it hops off.
	const gone = !extra?.[0] && prevExtra?.[0]?.[0] === ROLL && !(tm >= game.view.b.tm) && [...prevExtra[0]];
	if (gone) gone[4] = 0; // the wearer is already on his own
	if (extra?.[0] || gone) part(() => hat(view, extra?.[0] || gone));
	if (extra) {
		if (extra[1]) brood(view, extra[1]);
		if (extra[5] && !ground) for (let i = 0; i < extra[5].length; i += 2) {
			const j = prevExtra?.[5]?.length > i + 1 ? prevExtra[5] : extra[5];
			frame(ctx, sprites.get('evo_herald_jingle'), 0, mix(j[i], extra[5][i], view.t), mix(j[i + 1], extra[5][i + 1], view.t) - 8 * Math.abs(Math.sin(view.now * 9 - i)), 30, 30, own ? 1 : .45);
		}
	}
	for (const e of events) {
		if (!e.heard) sound(view, e);
		if (e.data[0] === 32) {
			const boss = game.enemyPos(e.data[3], {}), u = e.age / .3;
			if (!ground && boss && u < 1) frame(ctx, sprites.get('evo_herald_jingle'), 0, mix(e.data[1], boss.x, u), mix(e.data[2], boss.y, u) - 40 * Math.sin(Math.PI * u), 34, 34, own ? 1 : .45, u * 9);
		} else part(() => burst(view, e));
	}
}

export function status(id, { extra }) {
	if (!extra) return '';
	if (id === 'heraldHat') return extra[0]?.[0] === ON || extra[0]?.[0] === STAND ? 'бодай' : '';
	if (id === 'heraldBrood') return extra[1] ? 'выводок' : '';
	if (id === 'heraldRide') return extra[2] ? 'едешь' : '';
	if (id === 'heraldRink') return extra[3] ? 'лёд' : '';
	if (id === 'heraldTail') return extra[4] ? 'встань' : '';
	if (id === 'heraldPile') return extra[7] ? 'храпят' : '';
	return '';
}
