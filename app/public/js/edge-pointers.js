// #695: where a pointer to something off the screen stands. Pure geometry, no DOM: the renderer measures the panels, the
// overlay draws. The arrow and its caption are one figure on the straight line from the screen centre to the target. It
// starts at the edge of the window and steps back towards the centre until it is clear of the panels and of the pointers
// placed before it, so its place always tells the true bearing.
const STEP = 3; // px towards the centre while the caption is cut by the window edge
const EDGE = 28; // px from the window edge to the middle of an arrow
const PAD = 4; // px between a caption and the window edge
const GAP = 3; // px between two pointers, and between a pointer and a panel
const BODY = 32; // px from a target inside the window: the ring round a fallen hero stays open
const DEEPEST = 0.45; // share of the way to the edge: closer to the hero a pointer would be taken for a thing in the field
const SOFT = 0.62; // the same while keeping off a passing banner or toast

// The caption stands on the inner side of the arrow, on the same line: its middle is as near as a box of w×h may come to
// the arrow of half size r. It turns smoothly with the arrow and never jumps from side to side.
export function captionOffset(ang, w, h, r) {
	const c = Math.cos(ang), s = Math.sin(ang);
	const d = Math.min((w / 2 + r) / Math.max(1e-6, Math.abs(c)), (h / 2 + r) / Math.max(1e-6, Math.abs(s)));
	return { x: -c * d, y: -s * d };
}

// [arrow, caption] as {l, t, r, b} for an arrow at (x, y).
export function pointerBoxes(x, y, ang, caption, r) {
	const at = captionOffset(ang, caption.w, caption.h, r), l = x + at.x - caption.w / 2, t = y + at.y - caption.h / 2;
	return [{ l: x - r, t: y - r, r: x + r, b: y + r }, { l, t, r: l + caption.w, b: t + caption.h }];
}

// target: a point in window px; hard, soft, taken: boxes {l, t, r, b}. A target inside the window (behind a panel) keeps
// the pointer on this side of it. Returns {x, y, ang, boxes} or null when the panels leave no room on the line.
export function placePointer({ w, h, target, caption, size, hard, soft = [], taken = [] }) {
	const cx = w / 2, cy = h / 2, dx = target.x - cx, dy = target.y - cy, dist = Math.hypot(dx, dy);
	if (dist < 1) return null;
	const c = dx / dist, s = dy / dist, ang = Math.atan2(dy, dx), at = captionOffset(ang, caption.w, caption.h, size);
	const edge = Math.min((cx - EDGE) / Math.max(1e-6, Math.abs(c)), (cy - EDGE) / Math.max(1e-6, Math.abs(s)));
	const from = Math.min(edge, dist - size - BODY), hw = caption.w / 2, hh = caption.h / 2;
	// How far towards the centre a pointer at distance d must step to come clear of a box, 0 when it is clear. The arrow and
	// the caption are boxes sliding along one line, so the way out of a box is known at once.
	const out = (d, o, gap) => Math.max(leave(d, 0, 0, size, size, o, gap), leave(d, at.x, at.y, hw, hh, o, gap));
	const leave = (d, ox, oy, rx, ry, o, gap) => {
		const x = cx + c * d + ox, y = cy + s * d + oy;
		if (x - rx >= o.r + gap || x + rx <= o.l - gap || y - ry >= o.b + gap || y + ry <= o.t - gap) return 0;
		const kx = c > 1e-6 ? (x + rx - o.l + gap) / c : c < -1e-6 ? (o.r + gap - x + rx) / -c : Infinity;
		const ky = s > 1e-6 ? (y + ry - o.t + gap) / s : s < -1e-6 ? (o.b + gap - y + ry) / -s : Infinity;
		return Math.min(kx, ky) + 0.01;
	};
	// The caption must fit into the window.
	const inside = (d) => {
		const x = cx + c * d + at.x, y = cy + s * d + at.y;
		return x - hw >= PAD && x + hw <= w - PAD && y - hh >= PAD && y + hh <= h - PAD;
	};
	for (let pass = 0; pass < 2; pass++) {
		const least = edge * (pass ? DEEPEST : SOFT);
		let d = from;
		while (d >= least) {
			let step = inside(d) ? 0 : STEP;
			for (const o of hard) step = Math.max(step, out(d, o, GAP));
			if (!pass) for (const o of soft) step = Math.max(step, out(d, o, GAP));
			for (const o of taken) step = Math.max(step, out(d, o, GAP));
			if (!step) { const x = cx + c * d, y = cy + s * d; return { x, y, ang, boxes: pointerBoxes(x, y, ang, caption, size) }; }
			d -= step;
		}
	}
	return null;
}

// No room on the line itself (an open hand of cards below, another fallen friend in the same direction): the nearest
// free line beside it. The arrow still turns to the target, `cap` is the line its caption lies on.
const TURNS = [0, .12, -.12, .24, -.24, .36, -.36, .5, -.5, .65, -.65, .8, -.8];
export function turnedPointer(opts) {
	const cx = opts.w / 2, cy = opts.h / 2, dx = opts.target.x - cx, dy = opts.target.y - cy, ang = Math.atan2(dy, dx);
	for (const turn of TURNS) {
		const c = Math.cos(turn), s = Math.sin(turn);
		const spot = placePointer({ ...opts, target: turn ? { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c } : opts.target });
		if (spot) return { ...spot, ang, cap: spot.ang };
	}
	return null;
}

const RATE = 14; // 1/s: how fast a pointer closes the way to its new place
const FASTEST = 1300; // px/s
const FORGET = 0.3; // s out of sight: the next time it appears at once

// Pointers slide to a new place. A turn of the target round a panel or a new neighbour would throw them over the screen.
export class PointerGlide {
	constructor() { this.at = new Map(); }

	move(id, x, y, now) {
		const p = this.at.get(id);
		if (!p || now - p.now > FORGET || now < p.now) {
			this.at.set(id, { x, y, now });
			return { x, y };
		}
		const dt = Math.min(0.1, now - p.now), dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
		const step = Math.min(d * (1 - Math.exp(-RATE * dt)), FASTEST * dt);
		if (d > 0.05) { p.x += dx / d * step; p.y += dy / d * step; } else { p.x = x; p.y = y; }
		p.now = now;
		return { x: p.x, y: p.y };
	}

	sweep(now) {
		for (const [id, p] of this.at) if (now - p.now > FORGET) this.at.delete(id);
	}
}
