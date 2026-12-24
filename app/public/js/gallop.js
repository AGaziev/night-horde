// #730. «Шпора»: after a dash the hero rides a war horse and mows the crowd with a great sword.
// p[16][10] = [.., until, .., .., 1 or -1, from]: the hand with the sword, right or left of the heading, and the start.
// p[16][12] = id, from, until, side for every thrown body: while it looks harmless the server keeps it harmless.
// Both are states, a screen that has just come back draws the same.
// forgefx 60 is the start, 61 the thrown bodies, 62 a swing, 63 the places of the cuts.
import { stamp } from './evo-sprites.js';
import { GALLOP } from '/shared/arsenal.js';

// World pixels. SEAT lifts the hero, so the horse hides his legs. SADDLE: how much higher the saddle is in each frame.
const HORSE = [120, 93], BLADE = [130, 29], GRIP = 16, SEAT = 43, CHEST = 13, SADDLE = [1, 4, -1, -1, 1, 0];
// He is in the saddle at once, under the smoke. At the end the horse bolts from under him.
const RISE = .2, MOUNT = .07, LEAVE = .36, BOLT = 460, OFF = .24, TOSS = .17, HOP = .24, GET = .24, PUFF = .55;
// The sword in radians from the heading: carried, before a cut and after it. The same arc as on the server.
const CARRY = 1.2, FROM = -.3, TO = 2.5, CUT = GALLOP.wind + .13;
const clamp = v => Math.max(0, Math.min(1, v)), ease = k => k * k * (3 - 2 * k), mix = (a, b, k) => a + (b - a) * k;
const near = a => Math.atan2(Math.sin(a), Math.cos(a));

const frameOf = q => (q.pace ?? 200) < 40 ? 3 : Math.floor(q.run / 26) % 6;
const riding = (row, tm) => { const q = row[16]?.[10]; return q?.[4] && tm < q[1] / 100 && tm >= (q[5] ?? 0) / 100 ? q : null; };

// One rider's horse: when it came and went, where it looks, the hand with the sword.
function horse({ renderer, game, row, tm, x, y, own }) {
	const all = renderer.gallops ??= new Map(), pid = row[0], ride = riding(row, tm);
	let q = all.get(pid);
	if (q && !(tm >= q.tm && tm - q.tm < .4)) { // a new run starts its own clock; after a fall the horse is gone
		all.delete(pid);
		q = null;
	}
	const fx = own ? game.local.fx : row[10], fy = own ? game.local.fy : row[11], aim = Math.atan2(fy || 0, fx || 0);
	if (ride && (!q || q.gone)) all.set(pid, q = { born: ride[5] / 100 || tm, tm, a: aim, flip: fx < 0, side: Math.sign(ride[4]), was: 0, turned: -9, x, y, run: 0, puffs: [], n: 0 });
	if (!q) return null;
	const dt = tm - q.tm, moved = Math.hypot(x - q.x, y - q.y);
	q.tm = tm;
	if (ride) {
		q.a += near(aim - q.a) * (1 - Math.exp(-16 * dt));
		if (Math.abs(fx) > .15) q.flip = fx < 0;
		if (Math.sign(ride[4]) !== q.side) {
			q.side = Math.sign(ride[4]);
			q.turned = tm;
		}
		if (dt > 0 && moved < 90) {
			q.pace = mix(q.pace ?? 200, moved / dt, 1 - Math.exp(-14 * dt));
			q.run += moved;
		}
		q.x = x;
		q.y = y;
	} else if (!q.gone) q.gone = tm;
	if (q.gone && tm - q.gone > LEAVE && !q.puffs.length) {
		all.delete(pid);
		return null;
	}
	return q;
}

// How the sword points now, from the heading towards its side. 0 is straight ahead.
function pose(q, events, tm) {
	const k = clamp((tm - q.turned) / TOSS);
	if (k < 1) return { rel: mix(-CARRY, CARRY, ease(k)) * q.side, up: 16 * Math.sin(Math.PI * k), cut: -1 };
	let age = 9;
	for (const { data, age: a } of events) if (data[0] === 62 && a < age) age = a;
	let rel = CARRY;
	if (age < GALLOP.wind * .7) rel = mix(CARRY, FROM, ease(age / (GALLOP.wind * .7)));
	else if (age < CUT) rel = mix(FROM, TO, ease((age - GALLOP.wind * .7) / (CUT - GALLOP.wind * .7)));
	else if (age < GALLOP.swing) rel = mix(TO, CARRY, ease((age - CUT) / (GALLOP.swing - CUT)));
	return { rel: rel * q.side, up: 0, cut: age };
}

function sword(ctx, sheet, x, y, a, alpha) {
	if (!sheet) return;
	ctx.save();
	ctx.globalAlpha *= alpha;
	ctx.imageSmoothingEnabled = false;
	ctx.translate(x, y);
	ctx.rotate(a);
	if (Math.cos(a) < 0) ctx.scale(1, -1); // the light stays above
	ctx.drawImage(sheet.img, 0, 0, sheet.cw, sheet.ch, -GRIP, -BLADE[1] / 2, ...BLADE);
	ctx.restore();
}

function steed(ctx, renderer, q, x, y, tm, big, alpha) {
	const come = clamp((tm - q.born) / RISE), away = q.gone ? clamp((tm - q.gone) / LEAVE) : 0;
	const smoke = come < 1 || q.gone, sheet = renderer.sprites.get(smoke ? 'evo_common_horse_rise' : 'evo_common_horse');
	if (!sheet || away >= 1) return;
	const frame = smoke ? Math.max(0, Math.min(3, Math.floor(4 * (q.gone ? 1 - away : come))))
		: frameOf(q);
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= alpha * (1 - away * away);
	ctx.translate(x, y);
	ctx.scale(big, big);
	ctx.rotate(Math.sin(q.a) * .13 * (q.flip ? -1 : 1)); // uphill and downhill
	if (q.flip) ctx.scale(-1, 1);
	ctx.drawImage(sheet.img, frame * sheet.cw, 0, sheet.cw, sheet.ch, -HORSE[0] / 2, -HORSE[1] + 3, ...HORSE);
	ctx.restore();
}

export function gallopSkins(view, now, skins, heroSkins) {
	const { renderer, game, row, events, tm } = view, pid = row[0], q = horse(view);
	if (q) {
		// A move of the hero may already dress, tilt or grow him (a cape, a big hat, a swing, a giant).
		// He keeps that look and sits in the saddle with it, a giant on a giant horse.
		const look = heroSkins.get(pid) ?? {}, big = look.scale ?? 1;
		const come = ease(clamp((tm - q.born) / MOUNT)), left = q.gone ? 1 - ease(clamp((tm - q.gone) / OFF)) : 1;
		const beat = SADDLE[tm - q.born < RISE || q.gone ? 1 : frameOf(q)], seat = (SEAT + beat) * come * left * big;
		const blade = renderer.sprites.get('evo_common_blade'), p = pose(q, events, tm), a = q.a + p.rel, far = Math.sin(a) < -.25;
		const arm = (ctx, x, top) => { if (left > .02) sword(ctx, blade, x + Math.cos(a) * 8, top - CHEST * big + 12 - p.up + Math.sin(a) * 6, a, come * left); };
		const stay = q.gone ? { x: q.x + Math.cos(q.a) * BOLT * (tm - q.gone), y: q.y + Math.sin(q.a) * BOLT * (tm - q.gone) } : null;
		const still = info => q.gone ? info : { ...info, moving: false }; // his own legs rest
		if (left > 0 || !q.gone) heroSkins.set(pid, {
			...look, lift: (look.lift ?? 0) + seat, name: seat + (look.name ?? 53 * Math.max(0, big - 1)),
			moving: q.gone ? look.moving : false, rot: (look.rot ?? 0) + (q.gone ? 0 : (q.flip ? -1 : 1) * (.05 + .015 * beat)),
			under(ctx, x, top, info) {
				if (far) arm(ctx, x, top);
				look.under?.(ctx, x, top, still(info));
			},
			over(ctx, x, top, info) {
				look.over?.(ctx, x, top, still(info));
				steed(ctx, renderer, q, stay?.x ?? x, stay ? stay.y + 19 : top + seat + (look.lift ?? 0) + 19, tm, big, look.alpha ?? 1);
				if (!far) arm(ctx, x, top);
			},
		});
	}
	// The health on the screen comes from the newest snapshot, the scene is drawn a little behind it. So the newest one
	// decides who is still safe, and he gets up ahead of the scene: with the first damage he is already on his feet.
	const last = game.latest?.() ?? game.view.b, down = last.pMap?.get(pid)?.[16]?.[12] ?? (last === game.view.b ? row[16]?.[12] : null);
	const seen = renderer.lead, dt = seen ? tm - seen.tm : 0;
	const lead = Math.min(.3, Math.max(0, last.tm - tm, dt >= 0 && dt < .4 ? (seen?.by ?? 0) - .2 * dt : 0));
	renderer.lead = { tm, by: lead };
	for (let i = 0; i + 3 < (down?.length ?? 0); i += 4) {
		const [id, from, until, side] = down.slice(i, i + 4), age = tm - from / 100, left = until / 100 - tm - lead;
		if (age < 0 || left + lead <= 0 || skins.has(id)) continue;
		// Thrown over the shoulder, falls and is on his feet by the very end.
		const air = clamp(age / HOP), up = ease(clamp(1 - left / GET)), lift = 34 * Math.sin(Math.PI * air);
		skins.set(id, { lift, rot: side * 1.5 * Math.min(air, 1 - up), calm: true });
	}
}

export function drawGallop({ ctx, renderer, game, row, events, tm, x, y, own, layer }) {
	const q = renderer.gallops?.get(row[0]), sp = renderer.sprites, side = own ? 1 : .55;
	if (layer !== 'ground') {
		const slash = sp.get('evo_common_slash'), cut = sp.get('evo_common_cut');
		for (const { data, age } of events) {
			if (data[0] === 62 && q && slash) {
				const t = (age - GALLOP.wind * .7) / .26;
				if (t < 0 || t >= 1) continue;
				ctx.save();
				ctx.imageSmoothingEnabled = false;
				ctx.globalAlpha *= side * (t < .5 ? .95 : 1.9 * (1 - t));
				ctx.translate(x, y - 8);
				ctx.rotate(q.a + data[1] * 1.15);
				if (data[1] < 0) ctx.scale(1, -1);
				const r = GALLOP.reach * 1.12;
				ctx.drawImage(slash.img, Math.min(3, Math.floor(t * 4)) * slash.cw, 0, slash.cw, slash.ch, -r, -r, 2 * r, 2 * r);
				ctx.restore();
			} else if (data[0] === 63 && age < .24) {
				for (let i = 1; i < data.length; i += 2) stamp(ctx, cut, Math.min(2, Math.floor(age / .08)), data[i], data[i + 1] - 10, 40, 40, side, (data[i] % 3) * .5);
			}
		}
		return;
	}
	if (!q) return;
	const dust = sp.get('evo_ranger_dust'), sod = sp.get('evo_knight_sod'), step = game.visual?.effects === 'lite' ? 60 : 30;
	if (!q.gone && q.run - (q.dug ?? -step) > step) {
		// Hooves throw clods and dust behind.
		q.dug = q.run;
		const hoof = q.n++ % 2 ? 9 : -9;
		q.puffs.push({ x: x - Math.cos(q.a) * 26 - Math.sin(q.a) * hoof, y: y + 16 - Math.sin(q.a) * 14 + Math.cos(q.a) * hoof * .4, at: tm, big: .9 + .35 * ((q.n * .618) % 1) });
	}
	q.puffs = q.puffs.filter(p => tm - p.at < PUFF);
	for (const p of q.puffs) {
		const k = (tm - p.at) / PUFF, size = p.big * (.8 + .35 * k);
		stamp(ctx, dust, Math.min(2, Math.floor(k * 3)), p.x, p.y - 12 * k, 72 * size, 49 * size, .8 * side * (1 - k * k));
		if (k < .7) stamp(ctx, sod, Math.min(2, Math.floor(k * 4)), p.x, p.y - 8 - 12 * k, 56, 42, side * (1 - k));
	}
}
