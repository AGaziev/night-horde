// The nine cutouts have fixed pivots and a single 2:1 art scale. The
// shoulders follow the chest, both wrists ride the same rigid handle.
import { FINALE } from '/shared/content.js';

const parts = typeof Image === 'function' ? new Image() : null;
if (parts) parts.src = '/sprites/lord-hammer.png';
const clamp = t => Math.max(0, Math.min(1, t));
const blend = (a, b, u) => a + (b - a) * u;
const smooth = t => clamp(t) ** 2 * (3 - 2 * clamp(t));
export const shift = (p, angle, dx, dy = 0) => ({
	x: p.x + dx * Math.cos(angle) - dy * Math.sin(angle),
	y: p.y + dx * Math.sin(angle) + dy * Math.cos(angle),
});

// Time from the blow, hip x/y, spine, hood, cape and trailing hem angles.
// The hips lead on the downswing. Cloth keeps moving after the head stops.
const stance = [
	[-.76,  0,  1,  .06,  .02,   .02,   0],
	[-.63,  2,  6,  .28,  .18,  -.16, -.09],
	[-.33, -4, -2, -.22, -.14,   .05,  .04],
	[-.18, -6, -3, -.36, -.18,   .19,  .12],
	[-.09, -1,  0,  .05, -.13,   .33,  .09],
	[   0,  5,  9,  .72,  .57,   .68,  .22],
	[ .07,  6, 11,  .84,  .77,   .87,  .28],
	[ .23,  4,  9,  .69,  .48,   .28,  .16],
	[ .36,  3,  7,  .57,  .28,  -.05,  .09],
	[ .51, -2,  1,  .08,  .04,  -.18, -.07],
	[ .65, -3, -1, -.14, -.11,   .10,  .01],
	[ .84,  0,  1,  .06,  .02,   .02,   0],
];

export const SHOCK_TRAVEL = .44; // ground travel up to the lane's server deadline
export const BURST_DELAY = .4; // the tip disc also survives a rejoin after the lane
export const FACE_RADIUS = 15 + Math.hypot(42, 15);

export function hammerPose(c) {
	const [, tx, ty] = c.ev;
	const dx = tx - c.x, dy = ty - c.y;
	const aim = Math.atan2(dy, Math.abs(dx));
	const t = c.t - c.duration + BURST_DELAY + SHOCK_TRAVEL;
	let i = 1;
	while (i < stance.length - 1 && stance[i][0] < t) i++;
	const a = stance[i - 1], b = stance[i];
	const u = smooth((t - a[0]) / (b[0] - a[0]));
	const [, x, y, spine, head, cape, hem] = a.map((v, j) => blend(v, b[j], u));
	const lift = smooth((t + .63) / .42);
	const swing = smooth((t + .22) / .22) ** 1.65;
	const pry = smooth((t - .31) / .32);
	const hold = swing * (1 - pry);
	const wind = lift * (1 - swing);
	// A strike towards the top of the arena reaches behind the hood.
	// Keep the torso under the hands instead of diving out to the side.
	const up = Math.max(0, -Math.sin(aim)) ** 2 * hold;
	const hip = { x: x * (1 - up), y: y * (1 - up) };
	const lean = spine * (1 - up), nod = head * (1 - up);
	const neck = shift(hip, lean, 1, -21);
	// The ends of this small settling motion match the start of the
	// next windup exactly, including its zero angular velocity.
	const rest = Math.sin(Math.PI * clamp((c.t - c.duration) / FINALE.waltz.step)) ** 2;
	const dip = smooth((t + .76) / .13) * (1 - lift) + .13 * rest;
	// The centre of the bottom striking face is (42,15) from the rear
	// grip. Align that point with the lane even for a vertical swing.
	const ready = -.66 + dip * .7;
	const angle = ready + (-2.32 + aim * .43 - ready) * wind
		+ (aim - Math.atan2(15, 42) - ready) * hold;
	const grip = {
		x: blend(13, 15 * Math.cos(aim), hold) - 7 * wind,
		y: blend(-8 + 8 * dip, 15 * Math.sin(aim), hold) - 26 * wind,
	};
	const fore = shift(grip, angle, 13);
	const back = shift(hip, lean, 9, -15), front = shift(hip, lean, -7, -15);
	return { t, flip: dx < 0, hip, lean, nod, cape: cape - .06 * rest, hem, neck, grip, fore, angle, back, front };
}

function part(ctx, index, p, a, ox = 0, oy = 0) {
	ctx.save();
	ctx.translate(p.x, p.y);
	ctx.rotate(a);
	ctx.drawImage(parts, index * 192, 0, 192, 192, -48 - ox, -48 - oy, 96, 96);
	ctx.restore();
}

// Two equal bones. Keep the elbow on the same side of the shoulder–wrist
// axis and let the pauldrons cover the shoulder seam.
function arm(ctx, shoulder, wrist, bend) {
	const dx = wrist.x - shoulder.x, dy = wrist.y - shoulder.y;
	const theta = Math.atan2(dy, dx);
	const upper = theta + bend * Math.acos(clamp(Math.hypot(dx, dy) / 31));
	const elbow = shift(shoulder, upper, 15.5);
	part(ctx, 5, shoulder, upper);
	part(ctx, 6, elbow, 2 * theta - upper);
}

export function drawLordHammer(ctx, c, x, y, carry) {
	if (!parts?.naturalWidth) return false;
	const p = hammerPose(c);
	return drawFigure(ctx, p, x, y, () => {
		ctx.save();
		if (!carry) ctx.globalAlpha *= smooth(c.t / .12);
		part(ctx, 4, p.grip, p.angle, -19);
		ctx.restore();
	});
}

// All living actions share the same scale, sockets and painter's order.
export function drawFigure(ctx, p, x, y, weapon) {
	if (!parts?.naturalWidth) return false;
	const { hip, lean, neck, grip, fore, angle, back, front } = p;
	ctx.save();
	ctx.translate(x, y);
	if (p.flip) ctx.scale(-1, 1);
	part(ctx, 3, front, p.cape, 7, -7);
	part(ctx, 2, hip, p.hem);
	arm(ctx, back, fore, 1);
	part(ctx, 1, hip, lean);
	part(ctx, 0, neck, p.nod);
	arm(ctx, front, grip, -1);
	part(ctx, 8, front, lean * .55);
	weapon?.();
	part(ctx, 7, fore, p.offAngle ?? angle);
	part(ctx, 7, grip, angle);
	ctx.restore();
	return true;
}
