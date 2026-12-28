// Living casts use the same arena coordinates, sheet anchors and clock as
// the warnings. Only a server lcontact produces a hit on a character.
import { FINALE, TICK_HZ } from '/shared/content.js';
import { TIDES, WAKE, tideRadius } from '/shared/lord-tide.js';
import { cel } from './living-weapon-art.js';
import { fissure, aftershock } from './living-smith.js';
import { SHOCK_TRAVEL, BURST_DELAY, FACE_RADIUS } from './lord-hammer.js';
import { blit } from './sprites.js';
import { castFacing, figurePose, bladeMotion, drawMotion } from './lord-motion.js';
export { bladeMotion };

const attacks = typeof Image === 'function' ? new Image() : null;
if (attacks) attacks.src = '/sprites/living-attacks.png';

function tile(ctx, index, x, y, size, angle = 0) {
	if (!attacks?.naturalWidth || size < 1) return;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(angle);
	ctx.drawImage(attacks, index * 64, 0, 64, 64, -size / 2, -size / 2, size, size);
	ctx.restore();
}

const TAU = Math.PI * 2;
const unit = n => Math.min(1, Math.max(0, n));
const mix = (a, b, t) => a + (b - a) * t;
const poses = {
	steps: 'steps4', midnight: 'midnight', chain: 'court2', mark: 'flood', trap: 'court2', pincer: 'flood',
	crosscut: 'slap', trident: 'court2', guillotine: 'slap', hammer: 'court2',
	comet: 'flood', crown: 'ebb', eclipse: 'flood', clock: 'court2',
	shears: 'slap', undertow: 'flood', fan: 'ebb', whirl: 'flood',
	ebb: 'ebb', flood: 'flood', slap: 'slap', bow: 'court2',
};

function castPose(casts) {
	const c = casts?.find(c => poses[c.kind] && c.t < c.duration
		&& (c.kind !== 'hammer' || c.ev[0] === 'warn'));
	const pose = bodyPose(c);
	if (!pose) return;
	if (c.kind === 'trap') pose.secondary = casts.findLast(v => v.kind === 'fan' && v.born === c.born);
	if (c.kind === 'whirl') pose.secondary = casts.find(v => v.kind === 'pincer' && v.born === c.born);
	return pose;
}

function bodyPose(c) {
	if (!c || !poses[c.kind]) return;
	const pose = { kind: poses[c.kind], t: c.t, offset: 0, cast: c, flip: castFacing(c) };
	if (c.kind === 'hammer') pose.hammer = c;
	const [type] = c.ev;
	if (type === 'lcone' || type === 'bline' || (type === 'warn' && !TIDES[c.kind])) {
		// Anticipate, hold, then extend the arm on release. The turn is
		// chosen from the locked aim, independent of the last walk frame.
		const release = type === 'bline' ? .56 : .22;
		pose.frame = Math.min(2, Math.floor(c.t * 4));
		if (c.t >= c.duration - release) pose.frame = 3;
	}
	return pose;
}

// A combo's short rest belongs to the preceding gesture. Keep the two
// hands and the hammer in place through a repeat, even after its FX expire.
export const GESTURE_BLEND = .16;
export function lordGesture(game) {
	let next = castPose(game?.lordCasts);
	const held = game?.lordRecovery;
	if (next && held && held.born === next.cast.born &&
		((held.kind === 'whirl' && next.cast.kind === 'pincer') || (held.kind === 'trap' && next.cast.kind === 'fan'))) {
		next = { ...bodyPose(held), secondary: next.cast };
	}
	if (!next && held?.kind === 'whirl') {
		const closing = game.lordCasts.find(c => c.kind === 'pincer' && c.born === held.born);
		if (closing) next = { ...bodyPose(held), secondary: closing };
	}
	if (game?.ruleset === 'living' && !next && game.guard) {
		const { tick, ax, bx } = game.guard;
		const cast = { kind: 'guards', t: tick / TICK_HZ, duration: FINALE.atk.guards.warn };
		next = { kind: 'court2', t: cast.t, offset: 0, flip: bx < ax, cast };
	}
	const heart = game?.lordHeart;
	if (heart) {
		const t = Math.max(0, Math.min(heart.life, (game.teleTm ?? heart.born) - heart.born));
		next = { kind: 'open2', t, offset: 0, life: heart.life, heart: true };
	}
	next ??= game?.lordPoses?.at(-1);
	if (game?.ruleset === 'living' && next && !next.cast) {
		const cast = { kind: next.kind, t: next.t + next.offset, duration: next.life + next.offset };
		next = { ...next, cast };
	}
	const prev = bodyPose(held);
	if (prev && held.paired) {
		prev.secondary = { kind: 'fan', t: held.t, duration: FINALE.atk.fan.warn + FINALE.atk.fan.again };
	}
	if (!prev) return next;
	if (!next) return prev;
	if (next.hammer && prev.hammer) next.carry = true;
	if (next.t < GESTURE_BLEND && (prev.cast.kind !== next.cast?.kind || prev.flip !== next.flip)) {
		return { ...next, prev };
	}
	return next;
}

function sprite(ctx, sheet, frame, x, y, scale, angle = 0) {
	if (!sheet) return;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(angle);
	blit(ctx, sheet, frame % sheet.frames, 0, 0, scale, false);
	ctx.restore();
}

function rim(ctx, x, y, r, color, width, fraction = 1) {
	ctx.beginPath();
	ctx.arc(x, y, r, -Math.PI / 2, TAU * fraction - Math.PI / 2);
	ctx.lineWidth = width;
	ctx.strokeStyle = color;
	ctx.stroke();
}

// Sample the wrist at release. A projectile already in flight must not
// follow the arm as the Lord recovers.
function wrist(c, release, off = false) {
	const flip = castFacing(c);
	const pose = figurePose({ ...c, t: Math.min(c.t, release) }, flip);
	const p = off ? pose.fore : pose.grip;
	return { x: c.x + (flip ? -p.x : p.x), y: c.y + p.y };
}

function chain(ctx, sp, game, c) {
	const { t, duration, ev, ends } = c;
	const { x, y } = wrist(c, .98);
	const [a, b] = ends ?? [game.playerPos(ev[1], {}), game.playerPos(ev[2], {})];
	if (!a || !b) return;
	const far = Math.hypot(a.x - b.x, a.y - b.y) > ev[4];
	const accent = far ? '#ff8264' : '#81e9df';
	const link = sp.get('lord_chain'), hook = sp.get('duo_hook');
	const flight = unit((t - .34) / .64), tension = unit((t - .98) / (duration - .98));
	const wind = unit(t / .34), spin = 2.8 * Math.PI * unit(t / .74);
	const pull = 1 - (1 - tension) ** 3;
	// Two loose ends share one moving bend. After the hooks catch, pull
	// that bend off the Lord's hand into the line between the live heroes.
	const cx = mix(x, (a.x + b.x) / 2, pull);
	const cy = mix(y, (a.y + b.y) / 2 + (far ? 0 : 13), pull);
	for (const [p, side] of [[a, -1], [b, 1]]) {
		rim(ctx, p.x, p.y, 24, '#231424', 5);
		rim(ctx, p.x, p.y, 24, accent, 3, unit(t / duration));
		const dx = mix(x + side * Math.cos(spin) * 46 * wind, p.x, flight) - cx;
		const dy = mix(y + side * Math.sin(spin) * 46 * wind, p.y, flight) - cy;
		const angle = Math.atan2(dy, dx), d = Math.hypot(dx, dy);
		const curl = 34 * wind * (1 - flight) + 22 * flight * (1 - pull);
		const n = Math.max(5, Math.ceil((d + curl * 3) / 16));
		let px = cx, py = cy;
		ctx.beginPath();
		ctx.moveTo(cx, cy);
		const links = [];
		for (let i = 1; i <= n; i++) {
			const u = i / n, sag = Math.sin(Math.PI * u) * curl;
			const theta = spin + side * TAU * u;
			const nx = cx + dx * u + Math.cos(theta) * sag;
			const ny = cy + dy * u + Math.sin(theta) * sag;
			ctx.lineTo(nx, ny);
			links.push([(px + nx) / 2, (py + ny) / 2, Math.atan2(ny - py, nx - px)]);
			px = nx;
			py = ny;
		}
		ctx.strokeStyle = accent;
		ctx.lineWidth = 3;
		ctx.stroke();
		for (const [lx, ly, turn] of links) sprite(ctx, link, t >= duration ? 2 : +far, lx, ly, .85, turn);
		sprite(ctx, hook, 0, px - 12 * flight * Math.cos(angle), py - 12 * flight * Math.sin(angle), 1.18, angle + (1 - flight) * TAU);
		if (t >= .98 && t < 1.18) sprite(ctx, sp.get('duo_iceshards'), Math.floor((t - .98) * 20), p.x, p.y, .95);
	}
}

// A dark body and a band of ice blades finish at the leading edge. The
// underlying warning shrinks away behind the wake, leaving clear ground.
function crest(ctx, sp, x, y, r, inward, age) {
	if (r <= 0) return;
	const width = inward ? Math.min(WAKE, TIDES.flood.start - r) : Math.min(WAKE, r);
	const mid = r + (inward ? 1 : -1) * width / 2;
	rim(ctx, x, y, mid, '#201735', Math.max(2, width));
	rim(ctx, x, y, mid, '#535195', Math.max(1, width * .65));
	const blade = sp.get('duo_iceblade');
	if (blade && width > 1) {
		const n = Math.max(6, Math.ceil(TAU * mid / 29));
		for (let i = 0; i < n; i++) {
			const a = TAU * i / n + age * .1;
			sprite(ctx, blade, i + Math.floor(age * 7), x + mid * Math.cos(a), y + mid * Math.sin(a),
				Math.min(1.35, width / 10), a + (inward ? -1 : 1) * Math.PI / 2);
		}
	}
	rim(ctx, x, y, r, '#b8f5ff', 2);
}

function tide(ctx, sp, c) {
	const { x, y, t, kind } = c, inward = kind === 'flood';
	const { start, end } = TIDES[kind], warn = FINALE.atk[kind].warn;
	const k = unit(t / warn), r = tideRadius(kind, t);
	const outer = Math.max(end, r), inner = Math.min(end, r);
	ctx.beginPath();
	ctx.arc(x, y, outer, 0, TAU);
	ctx.moveTo(x + inner, y);
	ctx.arc(x, y, inner, 0, TAU, true);
	ctx.fillStyle = 'rgba(230,70,90,.16)';
	ctx.fill('evenodd');
	ctx.setLineDash([9, 6]);
	rim(ctx, x, y, end, '#ff978c', 2);
	if (inward) rim(ctx, x, y, start, '#ff978c', 2);
	ctx.setLineDash([]);
	if (t < warn) {
		rim(ctx, x, y, end, '#ffdb91', 3, k);
		// The Lord sends the summoning sparks up to the distant rim.
		const dist = inward ? mix(32, start, unit(k * 1.65)) : 42 + 13 * k;
		for (let i = 0; i < 16; i++) {
			const a = TAU * i / 16;
			sprite(ctx, sp.get('bolt'), Math.floor(t * 7), x + Math.cos(a) * dist,
				y + Math.sin(a) * dist - 24 * (1 - k), inward ? 1.2 : .85, a + (inward && k > .61 ? Math.PI : 0));
		}
	} else crest(ctx, sp, x, y, r, inward, t);
}

function slash(ctx, sp, c, hand) {
	const [, x, y] = c.ev;
	const { angle, half, aim, reach, length, swing } = bladeMotion(c);
	const left = c.duration - c.t;
	ctx.translate(x, y);
	if (c.kind === 'double') {
		const ghost = sp.get('lord_court2');
		ctx.globalAlpha *= .7;
		if (!drawMotion(ctx, { cast: c, flip: castFacing(c) }, 0, 0) && ghost) blit(ctx, ghost, Math.min(3, Math.floor(Math.max(0, .8 - left) * 5)), 0, 34, .5, Math.cos(aim) < 0);
	}
	// The afterimage occupies exactly the sector struck, not a second hit.
	if (swing > 0) {
		const end = c.kind === 'clock' ? aim + half * swing : angle;
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.arc(0, 0, reach, aim - half, end);
		ctx.closePath();
		ctx.fillStyle = 'rgba(152,175,255,.32)';
		ctx.fill();
		ctx.beginPath();
		ctx.arc(0, 0, reach - 5, aim - half, end);
		ctx.strokeStyle = '#d8dfff';
		ctx.lineWidth = 7;
		ctx.stroke();
	}
	if (!hand) return;
	ctx.rotate(angle);
	// The clock passes through safe gaps. Only its three marked stops flare.
	if (c.kind === 'clock') {
		const last = c.duration > 1.2 ? Math.abs(left - .3) : Infinity;
		ctx.globalAlpha *= .52 + .48 * unit(1 - Math.min(Math.abs(left), last) / .12);
	}
	// A rigid sword stays in hand. Individual frost shards carry its
	// cutting edge out to the full sector without elongating the weapon.
	for (let d = 88; d < length; d += 28) {
		cel(ctx, 3, d, 0, 54, 0, .76 * unit((length - d) / 18));
	}
	if (length > 86) tile(ctx, 8, length - 18, 0, 48);
}

// Rotate into the actual lane. A hairline crack is the fuse. The whole
// marked width opens on the server beat, including both flat ends.
function fracture(ctx, sp, c, source) {
	const [, x, y, u, v, w] = c.ev;
	const angle = Math.atan2(v - y, u - x), len = Math.hypot(u - x, v - y);
	const origin = unit(((c.x - x) * Math.cos(angle) + (c.y - y) * Math.sin(angle)) / (len || 1)) * len;
	const across = (c.y - y) * Math.cos(angle) - (c.x - x) * Math.sin(angle);
	const left = c.duration - c.t, hammer = c.kind === 'hammer';
	const progress = unit(1 - left / (hammer ? SHOCK_TRAVEL : .57));
	const heat = unit(1 - left / .09);
	ctx.translate(x, y);
	ctx.rotate(angle);
	if (hammer) {
		const age = SHOCK_TRAVEL - left;
		if (age < 0) return;
		const strike = Math.min(FACE_RADIUS, len);
		if (age < .31) aftershock(ctx, strike, 0, Math.min(w * .5, len / 2), age / .31);
		// Split the stone in both directions from the hammer face.
		const tip = mix(strike, len, progress);
		fissure(ctx, strike * (1 - unit(age / .09)), 0, tip, 0, 15, .45);
		tile(ctx, 14, tip, 0, 48);
	} else {
		const lead = unit(1 - (left - .57) / .23);
		const p = wrist(source, c.duration - .80);
		const along = (p.x - c.x) * Math.cos(angle) + (p.y - c.y) * Math.sin(angle);
		const offset = across + (p.y - c.y) * Math.cos(angle) - (p.x - c.x) * Math.sin(angle);
		if (lead > 0 && lead < 1) {
			for (const target of c.kind === 'guillotine' ? [0, len] : [origin]) {
				cel(ctx, 8, mix(origin + along, target, lead), offset * (1 - lead), 56,
					Math.atan2(-offset, target - origin - along));
			}
		}
	}
	if (!progress) return;
	const jaws = c.kind === 'guillotine';
	const a = jaws ? origin * progress : origin * (1 - progress);
	const b = jaws ? mix(len, origin, progress) : mix(origin, len, progress);
	if (jaws) {
		fissure(ctx, 0, 0, a, 0, 15, .55);
		fissure(ctx, len, 0, b, 0, 15, .55);
		tile(ctx, 0, a, 0, w * 1.4);
		tile(ctx, 0, b, 0, w * 1.4, Math.PI);
	} else if (!hammer) {
		fissure(ctx, a, 0, b, 0, 15, .45);
		if (origin > 2) tile(ctx, 14, a, 0, 52, Math.PI);
		tile(ctx, 14, b, 0, 52);
	}
	if (!heat) return;
	const strip = sp.get('duo_dashcut');
	if (!strip) return;
	ctx.globalAlpha *= heat;
	const size = strip.cw * w / strip.ch;
	for (let i = 0; i < len; i += size) {
		const extent = Math.min(size, len - i);
		ctx.drawImage(strip.img, 0, 0, strip.cw * extent / size, strip.ch, i, -w / 2, extent, w);
	}
}

function seed(ctx, c, x, y, arrival, source = c) {
	if (c.t >= arrival) return;
	const release = c.kind === 'mark' ? .31 : .42;
	const u = unit((c.t - release) / (arrival - release));
	const p = wrist(source, release);
	cel(ctx, 8, mix(p.x, x, u), mix(p.y, y, u), 58, Math.atan2(y - p.y, x - p.x));
}

function darkness(ctx, sp, c, source) {
	const [type, x, y, a, b] = c.ev;
	const ring = type === 'lring', inner = ring ? a : 0, outer = ring ? b : a;
	const left = c.duration - c.t;
	const rise = unit(1 - left / .55);
	const pool = sp.get('lord_dark'), frame = Math.floor(c.t * 6);
	if (!ring) seed(ctx, c, x, y, c.duration - .55, source);
	if (!rise && c.kind === 'undertow') {
		// Send individual blades out from the caster before the lock turns.
		const k = unit(1 - (left - .55) / .75);
		if (!k) return;
		for (let i = 0; i < 6; i++) {
			const a = i * TAU / 6 + k;
			sprite(ctx, sp.get('sickle'), 0, x + Math.cos(a) * k * outer, y + Math.sin(a) * k * outer,
				Math.sin(Math.PI * k) * 1.55, a + k * TAU);
		}
	}
	if (!rise) return;
	ctx.translate(x, y);
	ctx.beginPath();
	ctx.arc(0, 0, outer, 0, TAU);
	if (inner) {
		ctx.moveTo(inner, 0);
		ctx.arc(0, 0, inner, 0, TAU, true);
	}
	ctx.clip('evenodd');
	if (c.kind === 'pincer') {
		// Opposed fronts close across the target and become the lasting pool.
		for (const side of [-1, 1]) {
			ctx.save();
			const gap = outer * (1 - rise);
			ctx.beginPath();
			ctx.rect(side * gap, -outer, side * outer, 2 * outer);
			ctx.clip();
			sprite(ctx, pool, frame, side * gap, 0, outer / 200);
			ctx.restore();
			tile(ctx, 0, side * (gap + outer * .27), 0, 1.45 * outer, side > 0 ? Math.PI : 0);
		}
	} else if (c.kind === 'crown') {
		sprite(ctx, pool, frame, 0, 0, rise * outer / 200);
		for (let i = -1; i <= 1; i++) {
			const h = outer * (i ? 1.25 : 2) * rise ** 2;
			tile(ctx, 9, i * outer * .48, .42 * outer - h * .22, h, i * .38);
		}
	} else if (c.kind === 'undertow') {
		// Two separate locks. Draw only inside each band, leaving the
		// alley between the two safe even as the blades twist inward.
		const r = mix(outer, (inner + outer) / 2, rise);
		rim(ctx, 0, 0, r, '#302049', (outer - inner) * rise);
		const n = Math.ceil(TAU * (inner + outer) / 90);
		for (let i = 0; i < n; i++) {
			const turn = TAU * i / n - .55 * rise;
			sprite(ctx, sp.get('sickle'), 0, r * Math.cos(turn), r * Math.sin(turn), 1.9 * rise, turn - rise);
		}
	} else {
		ctx.globalAlpha *= .35 + .65 * rise;
		sprite(ctx, pool, frame, 0, 0, outer / 200, c.t * .35);
		cel(ctx, 7, 0, 0, outer * 2.24, -rise, rise);
	}
}

function lob(ctx, sp, c, k, source) {
	const [, x, y, radius] = c.ev;
	const release = c.kind === 'trap' ? .4 : .32;
	const p = wrist(source, release);
	const u = unit((c.t - release) / (c.duration - release));
	const px = mix(p.x, x, u), py = mix(p.y, y, u) - Math.sin(Math.PI * u) * (c.kind === 'trap' ? 100 : 46);
	if (c.kind === 'trap') {
		sprite(ctx, sp.get('lord_trap'), Math.min(3, Math.floor(u ** 3 * 3.5)), px, py, (.18 + .82 * u) * radius / 70, TAU * u);
	} else {
		sprite(ctx, sp.get('ember_flame_hot'), Math.floor(c.t * 8), px, py + 12, .48 + .5 * u);
		if (k > .83) rim(ctx, px, py, radius * u ** 7, '#ffbd71', 4);
	}
}

// A remote eclipse can surround the Lord himself. Keep floor effects
// below him and below the warning outlines, including in overlapping combos.
export function drawLordGround(ctx, sp, game) {
	for (const c of game.lordCasts) {
		const hammer = c.kind === 'hammer' && c.ev[0] === 'bline';
		if (!hammer && !['crown', 'eclipse', 'pincer', 'undertow'].includes(c.kind)) continue;
		ctx.save();
		ctx.globalAlpha *= unit((c.life - c.t) / .2);
		if (hammer) fracture(ctx, sp, c);
		else {
			const source = game.lordCasts.find(v => v.born === c.born && (v.kind === c.kind || v.kind === 'whirl'));
			darkness(ctx, sp, c, source);
		}
		ctx.restore();
	}
}

export function drawLordCasts(ctx, sp, game) {
	const casts = game.lordCasts ?? [];
	const hand = casts.find(c => c.kind === 'clock' && c.t < c.duration)
		?? casts.find(c => c.kind === 'clock');
	for (const c of casts) {
		ctx.save();
		const { kind, x, y, t, ev, duration } = c;
		const k = unit(t / duration);
		ctx.globalAlpha *= unit((c.life - t) / .2);
		if (kind === 'contact') {
			sprite(ctx, sp.get('duo_iceshards'), Math.floor(t / c.life * 4), x, y, 1.2);
			rim(ctx, x, y, 10 + t * 80, '#ffe3b0', 3);
		} else if (kind === 'chain') chain(ctx, sp, game, c);
		else if (TIDES[kind]) tide(ctx, sp, c);
		else if (kind === 'mark') {
			const p = game.playerPos(ev[1], {});
			if (p) {
				seed(ctx, c, p.x, p.y, .62);
				if (t >= .62) cel(ctx, 7, p.x, p.y, 60 + (ev[2] * 2.2 - 60) * k ** 12, -t, unit(t * 2));
			}
		} else if (kind === 'slap' || ev[0] === 'lcone') {
			// Give the previous weapon time to leave the hands before drawing steel.
			if (game.lordRecovery?.kind === 'hammer') {
				ctx.globalAlpha *= unit((t - GESTURE_BLEND) / .04);
			}
			slash(ctx, sp, c, kind !== 'clock' || c === hand);
		} else if (ev[0] === 'bline' && kind !== 'steps' && kind !== 'hammer') {
			fracture(ctx, sp, c, casts.find(v => v.kind === kind && v.born === c.born));
		} else if (kind === 'trap' || kind === 'comet') {
			lob(ctx, sp, c, k, casts.find(v => v.kind === kind && v.born === c.born));
		} else if (kind === 'hammer' && ev[0] === 'warn') {
			const p = unit(1 - (duration - t) / BURST_DELAY);
			if (p) aftershock(ctx, ev[1], ev[2], ev[3] * p, p);
		} else if (ev[0] === 'mid') {
			for (let i = 0; i < 8; i++) {
				const a = i * TAU / 8 + k;
				sprite(ctx, sp.get('sickle'), Math.floor(t * 6), x + Math.cos(a) * k * 65, y - 45 + Math.sin(a) * k * 24, k * 1.3);
			}
		}
		ctx.restore();
	}
}
