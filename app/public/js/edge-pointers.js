// Положение указателя в CSS-пикселях. Обводка и подпись перемещаются вместе.
const EDGE = 28, PAD = 4, GAP = 3;
const BODY = 32; // свободное место для кольца вокруг тела
const EPS = 1e-9;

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

// Интервал расстояний вдоль луча, на котором центр стрелки попадает в прямоугольник.
function rayInterval(box, cx, cy, dx, dy) {
	let lo = -Infinity, hi = Infinity;
	for (const [a, b, origin, step] of [[box.l, box.r, cx, dx], [box.t, box.b, cy, dy]]) {
		if (!step) {
			if (origin < a || origin > b) return null;
		} else {
			const first = (a - origin) / step, last = (b - origin) / step;
			lo = Math.max(lo, Math.min(first, last));
			hi = Math.min(hi, Math.max(first, last));
		}
	}
	return lo <= hi ? { lo, hi } : null;
}

function contains(box, x, y) {
	return x > box.l + EPS && x < box.r - EPS && y > box.t + EPS && y < box.b - EPS;
}

function nearestOnRay(bounds, occupied, cx, cy, dx, dy, max) {
	const room = rayInterval(bounds, cx, cy, dx, dy);
	if (!room) return null;
	let d = Math.min(max, room.hi);
	while (d >= Math.max(0, room.lo) - EPS) {
		const x = cx + dx * d, y = cy + dy * d;
		const panel = occupied.find(box => contains(box, x, y));
		if (!panel) return { x, y };
		d = rayInterval(panel, cx, cy, dx, dy).lo;
	}
	return null;
}

// Вне луча ближайший центр лежит напротив цели или на границах препятствий.
function nearestBeside(bounds, occupied, target) {
	const { l, r, t, b } = bounds;
	const xs = new Set([Math.max(l, Math.min(r, target.x)), l, r]);
	const ys = new Set([Math.max(t, Math.min(b, target.y)), t, b]);
	for (const o of occupied) {
		for (const x of [o.l, o.r]) if (x >= l && x <= r) xs.add(x);
		for (const y of [o.t, o.b]) if (y >= t && y <= b) ys.add(y);
	}
	let best = null, distance = Infinity;
	for (const x of xs) for (const y of ys) {
		const d = (x - target.x) ** 2 + (y - target.y) ** 2;
		if (d < distance && !occupied.some(box => contains(box, x, y))) {
			best = { x, y };
			distance = d;
		}
	}
	return best;
}

function layout({ w, h, origin, target, caption, size, hard, soft = [], taken = [] }, beside, outer = false) {
	const cx = origin?.x ?? w / 2, cy = origin?.y ?? h / 2, dist = Math.hypot(target.x - cx, target.y - cy);
	const dx = dist ? (target.x - cx) / dist : 0, dy = dist ? (target.y - cy) / dist : -1;
	const ang = dist ? Math.atan2(target.y - cy, target.x - cx) : -Math.PI / 2;
	const shape = pointerBoxes(0, 0, ang, caption, size);
	const bounds = { l: EDGE, r: w - EDGE, t: EDGE, b: h - EDGE };
	for (const ink of shape) {
		bounds.l = Math.max(bounds.l, PAD - ink.l);
		bounds.t = Math.max(bounds.t, PAD - ink.t);
		bounds.r = Math.min(bounds.r, w - PAD - ink.r);
		bounds.b = Math.min(bounds.b, h - PAD - ink.b);
	}
	if (bounds.l > bounds.r || bounds.t > bounds.b) return null;
	const outside = target.x < 0 || target.x > w || target.y < 0 || target.y > h;
	const edgeX = dx > 0 ? w - EDGE - cx : cx - EDGE, edgeY = dy > 0 ? h - EDGE - cy : cy - EDGE;
	const edge = Math.max(0, Math.min(dx ? edgeX / Math.abs(dx) : Infinity, dy ? edgeY / Math.abs(dy) : Infinity));
	const max = outside ? edge : dist;
	const anchor = outside ? { x: cx + dx * edge, y: cy + dy * edge } : target;

	// Размеры значка и подписи превращают панели в запрещённые области для одной точки.
	const expand = boxes => boxes.flatMap(o => shape.map(ink => ({
		l: o.l - GAP - ink.r, r: o.r + GAP - ink.l, t: o.t - GAP - ink.b, b: o.b + GAP - ink.t,
	})));
	const panels = [...hard, ...taken];
	// При отходе от края заэкранная подсказка должна оставить видимым самого игрока.
	if (outside) panels.push({ l: cx - BODY, r: cx + BODY, t: cy - BODY, b: cy + BODY });
	const occupied = expand(panels);
	const body = BODY + size;
	occupied.push({ l: target.x - body, r: target.x + body, t: target.y - body, b: target.y + body });
	const passes = soft.length ? [[...occupied, ...expand(soft)], occupied] : [occupied];
	const searches = [obstacles => nearestOnRay(bounds, obstacles, cx, cy, dx, dy, max)];
	if (beside) searches.push(obstacles => nearestBeside(bounds, obstacles, anchor));
	for (const search of searches) for (const obstacles of passes) {
		const spot = search(obstacles);
		if (!spot) continue;
		if (outer && Math.hypot(spot.x - cx, spot.y - cy) < edge * (obstacles === occupied ? 0.45 : 0.62)) continue;
		// Проверяем прямой путь от прошлого положения с размерами стрелки этого кадра.
		function canSlide(x, y) {
			if (x < bounds.l - EPS || x > bounds.r + EPS || y < bounds.t - EPS || y > bounds.b + EPS) return false;
			const vx = spot.x - x, vy = spot.y - y;
			return !obstacles.some(box => {
				const cut = rayInterval(box, x, y, vx, vy);
				if (!cut || cut.hi <= 0 || cut.lo >= 1) return false;
				const f = (Math.max(0, cut.lo) + Math.min(1, cut.hi)) / 2;
				return contains(box, x + f * vx, y + f * vy);
			});
		}
		// При скольжении подпись меняет угол вместе с положением стрелки.
		function captionFits(x, y, cap) {
			const [, box] = pointerBoxes(x, y, cap, caption, size);
			const clear = o => box.r <= o.l - GAP + EPS || box.l >= o.r + GAP - EPS
				|| box.b <= o.t - GAP + EPS || box.t >= o.b + GAP - EPS;
			return box.l >= PAD - EPS && box.r <= w - PAD + EPS && box.t >= PAD - EPS && box.b <= h - PAD + EPS
				&& panels.every(clear) && (obstacles === occupied || soft.every(clear));
		}
		return { ...spot, ang, cap: ang, captionFits, boxes: pointerBoxes(spot.x, spot.y, ang, caption, size), canSlide };
	}
	return null;
}

export function placePointer(opts) { return layout(opts, false); }

// Для обычной заэкранной цели сохраняем выбор соседней прямой у края (#695).
const TURNS = [0, .12, -.12, .24, -.24, .36, -.36, .5, -.5, .65, -.65, .8, -.8];
function outerPointer(opts) {
	const cx = opts.origin?.x ?? opts.w / 2, cy = opts.origin?.y ?? opts.h / 2;
	const dx = opts.target.x - cx, dy = opts.target.y - cy;
	for (const turn of TURNS) {
		const c = Math.cos(turn), s = Math.sin(turn);
		const target = turn ? { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c } : opts.target;
		const spot = layout({ ...opts, target }, false, true);
		if (spot) return { x: spot.x, y: spot.y, cap: spot.cap, ang: Math.atan2(dy, dx), boxes: spot.boxes, size: opts.size };
	}
	return null;
}

export function turnedPointer(opts, outerSize) {
	const { target, w, h } = opts;
	if (outerSize != null && (target.x < 0 || target.x > w || target.y < 0 || target.y > h)) {
		const spot = outerPointer({ ...opts, size: outerSize });
		if (spot) return spot;
	}
	return layout(opts, true);
}

const RATE = 14; // 1/s: how fast a pointer closes the way to its new place
const FASTEST = 1300; // px/s
const FORGET = 0.3; // s out of sight: the next time it appears at once

// Pointers slide to a new place. A turn of the target round a panel or a new neighbour would throw them over the screen.
export class PointerGlide {
	constructor() { this.at = new Map(); }

	move(id, x, y, now, canSlide) {
		const p = this.at.get(id);
		if (!p || now - p.now > FORGET || now < p.now) {
			this.at.set(id, { x, y, now });
			return { x, y };
		}
		const dt = Math.min(0.1, now - p.now), dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
		const step = Math.min(d * (1 - Math.exp(-RATE * dt)), FASTEST * dt);
		if (d > 0.05 && (!canSlide || canSlide(p.x, p.y))) {
			p.x += dx / d * step;
			p.y += dy / d * step;
		} else { p.x = x; p.y = y; }
		p.now = now;
		return { x: p.x, y: p.y };
	}

	sweep(now) {
		for (const [id, p] of this.at) if (now - p.now > FORGET) this.at.delete(id);
	}
}
