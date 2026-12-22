// Living casts use the same arena coordinates, sheet anchors and clock as
// the warnings. Only a server lcontact produces a hit on a character.
import { FINALE } from '/shared/content.js';
import { TIDES, WAKE, tideRadius } from '/shared/lord-tide.js';
import { blit } from './sprites.js';

const TAU = Math.PI * 2;
const unit = n => Math.min(1, Math.max(0, n));
const mix = (a, b, t) => a + (b - a) * t;
const poses = {
	chain: 'court2', mark: 'flood', trap: 'court2', pincer: 'flood',
	crosscut: 'slap', trident: 'court2', guillotine: 'slap', hammer: 'court2',
	comet: 'flood', crown: 'ebb', eclipse: 'flood', clock: 'court2',
	shears: 'slap', undertow: 'flood', fan: 'ebb', whirl: 'flood',
	ebb: 'ebb', flood: 'flood', slap: 'slap', bow: 'court2',
};

export function castPose(casts) {
	const c = casts?.find(c => poses[c.kind] && c.t < c.duration);
	return c && { kind: poses[c.kind], t: c.t, offset: 0 };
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

function chain(ctx, sp, game, { x, y, t, duration, ev, ends }) {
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
	const cy = mix(y - 28, (a.y + b.y) / 2 + (far ? 0 : 13), pull);
	for (const [p, side] of [[a, -1], [b, 1]]) {
		rim(ctx, p.x, p.y, 24, '#231424', 5);
		rim(ctx, p.x, p.y, 24, accent, 3, unit(t / duration));
		const dx = mix(x + side * Math.cos(spin) * 46 * wind, p.x, flight) - cx;
		const dy = mix(y - 28 + side * Math.sin(spin) * 46 * wind, p.y, flight) - cy;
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

// The whole projected footprint hits at once. Form it above the floor,
// then drop it into its warning, including both flat ends of a lane.
function cut(ctx, sp, c, k) {
	const [type, x, y, a, b, width] = c.ev;
	const lane = type === 'bline', angle = lane ? Math.atan2(b - y, a - x) : a;
	const len = lane ? Math.hypot(a - x, b - y) : width;
	const fall = unit((k - .7) / .3) ** 2, reach = unit((k - .14) / .6);
	const lift = 65 * (1 - fall);
	const strip = sp.get('duo_dashcut');
	if (c.kind === 'double') sprite(ctx, sp.get('lord_court2'), Math.min(3, Math.floor(c.t * 6)), x, y + 34, .5);
	ctx.translate(x, y - lift);
	ctx.rotate(angle);
	if (lane) {
		const origin = Math.max(0, Math.min(len, (c.x - x) * Math.cos(angle) + (c.y - y) * Math.sin(angle)));
		// The side lanes and transverse cuts start away from the caster.
		const arrive = unit(k / .36);
		const across = (c.y - y) * Math.cos(angle) - (c.x - x) * Math.sin(angle);
		ctx.translate(0, across * (1 - arrive));
		const left = origin * (1 - reach), right = mix(origin, len, reach);
		sprite(ctx, sp.get('ember_flame_hot'), Math.floor(c.t * 7), origin, 12, .65 * (1 - reach));
		ctx.translate(left, 0);
		const length = right - left;
		ctx.fillStyle = 'rgba(51,19,37,.55)';
		ctx.fillRect(0, -width / 2, length, width);
		if (strip && length > 0) {
			const n = Math.ceil(length / 75);
			for (let i = 0; i < n; i++) ctx.drawImage(strip.img, Math.floor(c.t * 7) % strip.frames * strip.cw, 0, strip.cw, strip.ch,
				i * length / n, -width / 2, length / n, width);
		}
	} else {
		const half = b * Math.PI / 360, r = reach * len;
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.arc(0, 0, r, -half, half);
		ctx.closePath();
		ctx.fillStyle = 'rgba(58,37,90,.52)';
		ctx.fill();
		ctx.strokeStyle = '#d4c6ff';
		ctx.lineWidth = 3;
		ctx.stroke();
		const n = Math.ceil(half * len / 22);
		for (let i = 0; i <= n; i++) {
			const dir = half * (2 * i / n - 1);
			sprite(ctx, sp.get('sickle'), 0, r * Math.cos(dir), r * Math.sin(dir), 1.4 * reach, dir);
		}
	}
}

// These rings strike the entire footprint at a single deadline. Bring
// them down vertically so their motion cannot be mistaken for a tide.
function drop(ctx, sp, c, k) {
	const disc = c.kind === 'slap';
	const [, x, y, a, b] = c.ev;
	const outer = disc ? a : b, inner = disc ? 0 : a;
	const spread = unit((k - .16) / .58);
	const lift = 78 * (1 - unit((k - .7) / .3) ** 2);
	const cx = mix(c.x, x, spread), cy = mix(c.y, y, spread) - lift;
	const r = (outer + inner) * spread / 2;
	if (!r) return;
	rim(ctx, cx, cy, r, 'rgba(58,37,90,.5)', (outer - inner) * spread);
	for (let i = 0; i < 24; i++) {
		const dir = i * TAU / 24;
		sprite(ctx, sp.get('sickle'), 0, cx + Math.cos(dir) * r, cy + Math.sin(dir) * r,
			spread * 1.4, dir + k * Math.PI);
	}
	rim(ctx, cx, cy, outer * spread, '#c6a9ec', 2);
	if (inner) rim(ctx, cx, cy, inner * spread, '#c6a9ec', 2);
}

function lob(ctx, sp, c, k, x, y, radius) {
	const u = unit((k - .18) / .82);
	const px = mix(c.x, x, u), py = mix(c.y - 32, y, u) - Math.sin(Math.PI * u) * 108;
	const frame = Math.floor(c.t * 8);
	if (c.kind === 'trap') {
		sprite(ctx, sp.get('lord_trap'), Math.min(3, Math.floor(u ** 3 * 3.5)), px, py, (.18 + .82 * u) * radius / 70, TAU * u);
	} else if (c.kind === 'pincer' || c.kind === 'eclipse' || c.kind === 'mark') {
		sprite(ctx, sp.get('lord_dark'), frame, px, py, (10 + 12 * u + (radius - 22) * u ** 10) / 200);
		sprite(ctx, sp.get('sickle'), frame, px, py, 1.15);
	} else {
		sprite(ctx, sp.get('ember_flame_hot'), frame, px, py + 12, .48 + .5 * u);
		if (k > .83) rim(ctx, px, py, radius * u ** 7, '#ffbd71', 4);
	}
}

export function drawLordCasts(ctx, sp, game) {
	for (const c of game.lordCasts ?? []) {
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
			if (p) lob(ctx, sp, c, k, p.x, p.y, ev[2]);
		} else if (kind === 'slap' || ev[0] === 'lring') {
			drop(ctx, sp, c, k);
		} else if (ev[0] === 'warn' || ev[0] === 'ltrap') lob(ctx, sp, c, k, ev[1], ev[2], ev[3]);
		else if (ev[0] === 'lcone' || (ev[0] === 'bline' && kind !== 'steps')) cut(ctx, sp, c, k);
		else if (ev[0] === 'mid') {
			for (let i = 0; i < 8; i++) {
				const a = i * TAU / 8 + k;
				sprite(ctx, sp.get('sickle'), Math.floor(t * 6), x + Math.cos(a) * k * 65, y - 45 + Math.sin(a) * k * 24, k * 1.3);
			}
		}
		ctx.restore();
	}
}
