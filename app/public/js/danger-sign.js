// One sign for «it will hit you here»: stripes in a solid frame. Nothing else in the game is drawn like that.
// The own and friendly blasts are ragged flashes with wedges, never a closed warm circle: the difference must be
// seen without colour too.
const TAU = Math.PI * 2;
const INK = '255,138,128';
const STEP = 22, STRIPE = 6; // art px along the axis: stripes of 4 px, 16 px apart
const patterns = new Map();

// Diagonal stripes tied to the ground, so they do not swim when the camera moves.
function stripes(ctx, alpha) {
	if (typeof document === 'undefined' || !ctx.createPattern) return null;
	const key = alpha.toFixed(2);
	if (patterns.has(key)) return patterns.get(key);
	const c = document.createElement('canvas');
	c.width = c.height = STEP;
	const x = c.getContext('2d');
	if (!x?.fillRect) return null;
	x.fillStyle = `rgba(${INK},${key})`;
	for (let i = 0; i < STEP; i++) for (let j = 0; j < STRIPE; j++) x.fillRect((i + j) % STEP, i, 1, 1);
	const made = ctx.createPattern(c, 'repeat');
	if (made) patterns.set(key, made);
	return made;
}

// The tint on the ground, under the bodies. `k` is the share of the windup that has passed.
export const floor = k => `rgba(239,83,80,${(.12 + .13 * k).toFixed(2)})`;

// Stripes and frame of the current path, over the crowd. `scale` keeps the frame visible when the camera is far.
export function sign(ctx, { dense = .38, scale = 1, rule } = {}) {
	const fill = dense && stripes(ctx, dense);
	if (fill) {
		ctx.fillStyle = fill;
		ctx.fill(...rule ? [rule] : []);
	}
	ctx.lineWidth = 6 * scale;
	ctx.strokeStyle = 'rgba(26,4,8,0.85)';
	ctx.stroke();
	ctx.lineWidth = 3 * scale;
	ctx.strokeStyle = `rgb(${INK})`;
	ctx.stroke();
}

// Twelve wedges that point away from the centre.
export function wedges(ctx, x, y, r, turn = 0) {
	const n = 12, half = .1;
	ctx.beginPath();
	for (let i = 0; i < n; i++) {
		const a = (i + turn) / n * TAU, long = Math.min(26, r * (i % 2 ? .22 : .4));
		ctx.moveTo(x + Math.cos(a - half) * r, y + Math.sin(a - half) * r);
		ctx.lineTo(x + Math.cos(a) * (r + long), y + Math.sin(a) * (r + long));
		ctx.lineTo(x + Math.cos(a + half) * r, y + Math.sin(a + half) * r);
		ctx.closePath();
	}
	ctx.fill();
}

const HEX = /^#[0-9a-f]{6}$/i;
// Red, orange and yellow: on a closed circle these are read as danger.
export const warm = color => HEX.test(color) && parseInt(color.slice(1, 3), 16) > parseInt(color.slice(5, 7), 16) + 40;

// A blast of the squad: a white-hot middle, its own colour, wedges on the wave.
export function flash(ctx, x, y, r, color, alpha, turn) {
	const g = ctx.createRadialGradient(x, y, 0, x, y, r);
	g.addColorStop(0, 'rgba(255,243,224,0.7)');
	g.addColorStop(.45, HEX.test(color) ? color + '80' : 'rgba(255,224,178,0.5)');
	g.addColorStop(1, 'rgba(255,243,224,0)');
	ctx.globalAlpha = alpha;
	ctx.fillStyle = g;
	ctx.beginPath();
	ctx.arc(x, y, r, 0, TAU);
	ctx.fill();
	ctx.fillStyle = color;
	wedges(ctx, x, y, r * .86, turn);
}
