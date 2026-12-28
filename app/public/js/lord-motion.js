// Articulated Lord in arena units. Poses are sampled from the server beat,
// including during replay and reconnect. Only the hands drive carried art.
import { FINALE } from '/shared/content.js';
import { motionEnd } from '/shared/lord-motion.js';
import { shift, drawFigure } from './lord-hammer.js';
import { blit, walkFrame } from './sprites.js';
import { sword } from './living-weapon-art.js';

const unit = n => Math.min(1, Math.max(0, n));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => unit(t) ** 2 * (3 - 2 * unit(t));
const TAU = Math.PI * 2;
const point = (x, y) => ({ x, y });
const between = (p, q, k) => point(mix(p.x, q.x, k), mix(p.y, q.y, k));

// The clock has three server deadlines but just one hand. Work backwards
// from the next sector so joining midway needs no history of earlier hits.
export function bladeMotion(c) {
	const { kind, t, duration, ev } = c;
	const left = duration - t;
	const spin = kind === 'slap', clock = kind === 'clock';
	const half = spin ? Math.PI : ev[4] * Math.PI / 360;
	const aim = spin ? 0 : ev[3];
	const swing = unit(1 - left / (spin ? .36 : clock ? .09 : .23));
	const angle = clock ? aim - Math.PI / 5 * unit(left / .3)
		: aim - half + 2 * half * swing ** 2;
	const reach = spin ? ev[3] : ev[5];
	const draw = clock ? unit((t - .4) / .7) : unit(t / .6) * unit(1 - (left - .15) / .32);
	return { angle, half, aim, reach, length: mix(70, reach, draw), swing };
}

export function castFacing(c) {
	const [type, x, , u] = c.ev;
	if (type === 'lcone') {
		// All three stops belong to a single turn, even across vertical.
		const turn = c.kind === 'clock' ? Math.round((c.duration - 1.2) / .3) * Math.PI / 5 : 0;
		return Math.cos(u - turn) < 0;
	}
	if (type === 'bline') {
		if (c.kind === 'trident' || c.kind === 'crosscut') return u < x;
		if (c.kind === 'guillotine') return c.ev[4] < c.ev[2];
		return (x + u) / 2 < c.x;
	}
	if (type === 'ltrap' || type === 'warn' && ['hammer', 'pincer', 'eclipse', 'comet'].includes(c.kind)) return x < c.x;
	return false;
}

// Hands can only reach two fixed bones away from their shoulder.
function reach(from, target) {
	return between(from, target, Math.min(1, 30.95 / (Math.hypot(target.x - from.x, target.y - from.y) || 1)));
}

export function figurePose(c, flip = false, secondary) {
	const { kind, t, duration } = c;
	const rise = (start, width) => ease((t - start) / width);
	const beat = (at, wind, decay) => rise(at - wind, wind) * (1 - rise(at, decay));
	const breath = Math.sin(t * 4);
	let lean = .06, nod = .02, x = 0, y = 1, cloth = 0, angle = -.66, offAngle;
	let grip = point(13, -8), fore = shift(grip, angle, 13);
	const hand = (a, b, k) => { grip = between(grip, point(a, b), k); };
	const other = (a, b, k) => { fore = between(fore, point(a, b), k); };
	const side = flip ? -1 : 1;
	const aim = (a, r) => point(side * r * Math.cos(a), r * Math.sin(a));
	const endTime = motionEnd(c, c.ev);
	const settle = rise(secondary?.kind === 'fan' ? secondary.duration : endTime, .29);
	let steel = 0, twin = false;
	switch (kind) {
		case 'bow': case 'double': case 'clock': case 'shears': case 'slap': {
			const motion = bladeMotion(c);
			const clock = kind === 'clock';
			const end = clock ? 1.8 : duration;
			const ready = beat(end - (clock ? .9 : .28), .53, clock ? .87 : .22);
			const weight = beat(end, clock ? .8 : .2, .28);
			const swing = rise(end - .31, .3);
			const turn = motion.angle;
			twin = kind === 'shears';
			steel = rise(kind === 'double' ? .48 : .16, .19) * (1 - rise(end, .2));
			angle = flip ? Math.PI - turn : turn;
			offAngle = angle + Math.PI;
			x = -5 * ready + 5 * weight;
			y += 4 * ready + 8 * weight;
			lean += (kind === 'bow' ? .78 : .4) * weight - .34 * ready;
			nod += .64 * weight - .22 * ready;
			cloth = .56 * beat(end + .08, .3, .27) - .24 * ready;
			grip = between(grip, aim(turn, 20 + 4 * swing), steel);
			if (twin) fore = between(fore, aim(turn + Math.PI, 20 + 4 * swing), steel);
			else other(-19 * weight + 8, -27 + 22 * weight, steel);
			break;
		}
		case 'steps': {
			const load = beat(duration - .22, .76, .2);
			const sprint = rise(duration - .22, .22);
			lean += .8 * sprint - .31 * load;
			nod += .41 * sprint;
			x = -7 * load + 3 * sprint;
			y += 8 * load + 4 * sprint;
			cloth = .9 * sprint - .2 * load;
			hand(-26, 3, load + sprint);
			other(36, -7, sprint);
			break;
		}
		case 'guards': case 'pincer': case 'eclipse': {
			const close = beat(duration, .26, .3);
			const spread = rise(0, .48) * (1 - close);
			x += 4 * close;
			lean += .65 * close - .18 * spread;
			nod += .4 * close;
			cloth = .46 * close;
			hand(-34, -22, spread);
			other(36, -23, spread);
			hand(19, -10, close);
			other(24, -12, close);
			if (kind === 'eclipse') {
				const twist = rise(.3, .74);
				grip.y += 22 * twist;
				fore.y -= 17 * twist;
			}
			break;
		}
		case 'ebb': case 'flood': case 'undertow': {
			const inward = kind !== 'ebb';
			const warn = kind === 'undertow' ? 1.4 : FINALE.atk[kind].warn;
			const load = rise(0, warn - .34);
			const launch = rise(warn - .34, .34);
			const wake = beat(warn + .06, .3, .36);
			const wide = inward ? load - launch : launch;
			const pull = inward ? launch : load - launch;
			const twist = kind === 'undertow' ? beat(1.4, .25, .26) - beat(1.8, .25, .27) : 0;
			y += 7 * pull - 3 * wide;
			lean += .5 * pull - .25 * wide;
			nod += .33 * pull - .31 * wide;
			cloth = .63 * wake;
			hand(-34, -30, wide);
			other(34, -30, wide);
			hand(9, -5 - twist * 27, pull);
			other(17, -8 + twist * 19, pull);
			break;
		}
		case 'chain': case 'trap': case 'comet': {
			const chain = kind === 'chain';
			const at = chain ? .34 : kind === 'comet' ? .32 : .4;
			const load = beat(at - .13, at - .13, .13);
			const pitch = beat(at + .05, .18, chain ? .96 : .46);
			const tug = chain ? rise(.98, .58) : 0;
			const spin = TAU * rise(0, at);
			x = -6 * load + 6 * pitch - 5 * tug;
			y += 5 * pitch;
			lean += -.44 * load + .61 * pitch - .26 * tug;
			nod += -.23 * load + .36 * pitch;
			cloth = .72 * beat(at + .14, .22, .31);
			hand(-22, -35, load);
			hand(30, -25, pitch);
			other(3, -9, pitch);
			if (chain) {
				grip.x += 13 * Math.sin(spin);
				grip.y -= 10 * Math.cos(spin);
				hand(-14, -5, tug);
				other(8, -21, tug);
			}
			break;
		}
		case 'crosscut': case 'trident': case 'guillotine': case 'crown': case 'mark': {
			const lift = rise(0, .41);
			const blow = kind === 'guillotine' ? beat(.63, .18, .12) + beat(.93, .18, .12) + beat(1.23, .18, .33)
				: kind === 'mark' ? beat(.4, .27, .38) + beat(duration, .27, .29)
				: beat(.63, .22, .46);
			const crown = kind === 'crown';
			const split = kind === 'crosscut';
			y += crown ? 8 * lift - 13 * blow : 10 * blow;
			x = 5 * blow;
			lean += crown ? .54 * lift - .96 * blow : -.28 * lift + .93 * blow;
			nod += .67 * lean;
			cloth = .57 * blow;
			hand(split ? 14 : -14, crown ? 8 : -42, lift);
			other(split ? -7 : 20, crown ? 8 : -39, lift);
			hand(split ? -26 : 20, crown ? -45 : 11, blow);
			other(34, crown ? -39 : 8, blow);
			break;
		}
		case 'fan': case 'whirl': case 'midnight': {
			const lift = rise(0, .75);
			const pulse = kind === 'fan' ? beat(1.2, .24, .2) + beat(1.65, .24, .22)
				: kind === 'midnight' ? beat(duration, .32, .24) : 0;
			const theta = kind === 'whirl' ? c.ev[3] + (t - duration) * c.ev[5] : -.72;
			const radius = 23 + pulse * 11;
			lean -= .33 * lift - .75 * pulse;
			nod -= .48 * lift - .69 * pulse;
			y += -4 * lift + 9 * pulse;
			cloth = -.32 * lift + .76 * pulse;
			if (kind === 'whirl') {
				hand(-radius * Math.cos(theta), -14 - radius * Math.sin(theta), lift);
				other(radius * Math.cos(theta), -14 + radius * Math.sin(theta), lift);
			} else {
				hand(-22 - pulse * 10, -42 + pulse * 37, lift);
				other(24 + pulse * 10, -42 + pulse * 37, lift);
			}
			break;
		}
		case 'open2': case 'crash': case 'idle': {
			const down = kind === 'crash' ? beat(.26, .26, duration) : 0;
			const open = kind === 'open2' ? beat(duration / 2, duration / 2, duration / 2) : 0;
			lean += .74 * down - .45 * open;
			nod += .85 * down - .32 * open;
			y += 12 * down - 3 * open;
			hand(-9 - 18 * open, 6 + breath * 1.5, 1);
			other(21 + 10 * open, 4 + breath, 1);
			break;
		}
	}
	// The volley shares the trap throw, the pincer shares the spiral.
	if (secondary) {
		const k = 1 - rise(secondary.duration - .04, .23);
		fore = between(fore, figurePose(secondary, flip).fore, k);
	}
	const rest = kind === 'idle' ? 0 : settle;
	const hip = point(x * (1 - rest), mix(y, 1, rest) + breath * 1.3);
	lean = mix(lean, .06, rest);
	nod = mix(nod, .02, rest);
	const front = shift(hip, lean, -7, -15), back = shift(hip, lean, 9, -15);
	const neck = shift(hip, lean, 1, -21);
	return { hip, lean, neck, nod, front, back, angle, offAngle, flip, steel, twin,
		grip: reach(front, between(grip, point(13, -8), rest)),
		fore: reach(back, between(fore, point(23, -16), rest)),
		cape: .02 + cloth * (1 - rest) + .09 * breath, hem: .16 * lean + .08 * Math.sin(t * 4 - .7) };
}

export function drawMotion(ctx, pose, x, y, heart) {
	const p = figurePose(pose.cast, pose.flip, pose.secondary);
	return drawFigure(ctx, p, x, y, () => {
		if (p.steel) {
			ctx.save();
			ctx.globalAlpha *= p.steel;
			sword(ctx, p.grip.x, p.grip.y, p.angle, 76, .3);
			if (p.twin) sword(ctx, p.fore.x, p.fore.y, p.offAngle, 76, .3);
			ctx.restore();
		}
		if (heart) {
			const center = shift(p.hip, p.lean, 3, -9);
			blit(ctx, heart, walkFrame(heart, pose.t, 0), center.x, center.y, 1, false);
		}
	});
}
