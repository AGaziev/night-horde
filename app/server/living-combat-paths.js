import { SECOND_SPARK } from '../public/shared/living-enchants.js';
import { patterns, patternPower, FIXED_ORIGIN } from '../public/shared/living-patterns.js';
import { bounce, fanAngle } from '../public/shared/living-geometry.js';
import { fx, nearest, available, pos, near, distance2, contact, splash, areaScale } from './living-effects.js';

const TAU = Math.PI * 2;
const toward = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const along = (a, angle, r) => ({ x: a.x + Math.cos(angle) * r, y: a.y + Math.sin(angle) * r });
const anchor = ({ h }) => h;
const turning = (from, to, speed) => from + Math.max(-speed, Math.min(speed, Math.atan2(Math.sin(to - from), Math.cos(to - from))));

const groundStrike = kind => kind === 'thunder' || kind === 'hammer' || kind === 'flask';
const sectorCos = Math.cos(40 * Math.PI / 180);
function inSector(aim, start, e) {
	const dx = e.x - start.x, dy = e.y - start.y;
	return dx * aim.x + dy * aim.y >= sectorCos * Math.hypot(dx, dy);
}

// Pick only at launch, from the origin that is actually firing.
export function aimedTarget({ room, aim, g, b }, start) {
	const far = g.kind === 'flask' && !b.vise;
	const candidates = g.kind === 'thunder' && !b.vise ? [] : null;
	let best, d = far ? 0 : g.range ** 2;
	for (const e of near(room, start, g.range)) {
		const l = distance2(start, e);
		if (l > g.range ** 2 || !available(room, e) || !inSector(aim, start, e)) continue;
		if (candidates) candidates.push(e);
		else if (far ? l >= d : l <= d) {
			best = e;
			d = l;
		}
	}
	return candidates?.length ? candidates[Math.floor(Math.random() * candidates.length)] : best;
}

export function segmentDistance(a, b, p) {
	const dx = b.x - a.x, dy = b.y - a.y;
	const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
	return (a.x + t * dx - p.x) ** 2 + (a.y + t * dy - p.y) ** 2;
}

// Clip to the actual edge before reflecting. The open field has only the world limits.
export function boundary(room, a, angle, length) {
	const ux = Math.cos(angle), uy = Math.sin(angle), f = room.fin;
	if (f?.r > 0) {
		const x = a.x - f.cx, y = a.y - f.cy, dot = x * ux + y * uy;
		const disc = dot * dot + f.r ** 2 - x * x - y * y;
		if (disc >= 0) {
			const d = Math.sqrt(disc) - dot;
			if (d >= 0 && d <= length) return { length: d, nx: x + d * ux, ny: y + d * uy };
		}
	}
	const tx = (Math.sign(ux) * 100000 - a.x) / ux, ty = (Math.sign(uy) * 100000 - a.y) / uy;
	if (tx >= 0 && tx <= length && !(ty < tx)) return { length: tx, nx: 1, ny: 0 };
	if (ty >= 0 && ty <= length) return { length: ty, nx: 0, ny: 1 };
	return { length, nx: ux, ny: uy };
}

function intercept(p, a, b, r) {
	const { root } = p;
	if (!root.intercepts || p.shard) return;
	for (const s of root.room.hostile) {
		if (s.life <= 0 || s.shooter?.boss || s.pct || s.from?.startsWith('boss') || s.fanShot) continue;
		if (s.vx * (b.x - a.x) + s.vy * (b.y - a.y) >= 0 || segmentDistance(a, b, s) > (r + (s.r || 6)) ** 2) continue;
		s.life = 0;
		root.intercepted = true;
		const target = s.shooter ?? nearest(root.room, s, root.g.range);
		if (available(root.room, target)) {
			fx(root, 'return', s, target, r, .18, 1, root.room.time, 0, 'mirror');
			contact({ root, limited: true, kind: 'mirror', power: p.power * root.b.mirror * 0.5 }, target);
		}
		if (--root.intercepts === 0) break;
	}
}

function strike(p, e) {
	const { root } = p, { b, h, room } = root;
	if (!available(room, e)) return;
	const first = !p.hit;
	p.hit = true;
	const initial = p.power;
	if (p.through && b.pierce) p.power *= 1 + b.pierce * 0.13;
	if (b.vise && p.focus === e) p.power *= 1 + 0.22 * b.vise;
	if (h.hero === 'spearmaiden') p.power *= 1 + 0.08 * p.index;
	for (let i = 0; i < p.mult && !e.dead; i++) {
		contact(p, e);
		if (first && !p.shard) root.first?.(p, e);
	}
	if (first && !p.shard && !p.returning && !p.counter && !root.flash) {
		root.flash = true;
		fx(root, 'contact', e, e, Math.min(28, e.r + 10), .145);
	}
	if (b.mirror && !p.shard && !root.intercepted && !root.mirrored) {
		root.mirrored = true;
		fx(root, 'return', along(e, p.angle, 60), e, 10, .18, 1, room.time, 0, 'mirror');
		contact({ root, limited: true, kind: 'mirror', power: p.power * b.mirror * 0.25 }, e);
	}
	if (!p.shard && b.reap && !root.reaped && e.hp < e.maxHp / 2) {
		root.reaped = true;
		root.reap?.(e);
	}
	p.index++;
	p.power = initial;
}

// Sweep one segment. Each frontal passage owns a set of already touched enemies.
function sweep(p, a, b, shape, r) {
	const { root } = p, { room, h } = root;
	const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), ux = dx / (len || 1), uy = dy / (len || 1);
	const radial = shape === 'collapse' || shape === 'arc';
	const point = groundStrike(shape) || shape === 'aftershock';
	const middle = radial ? a : point ? b : { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
	const hits = [];
	for (const e of near(room, middle, (radial ? len : point ? 0 : len / 2) + r)) {
		if (!available(room, e) || p.seen.has(e) || e === p.exclude) continue;
		const x = e.x - a.x, y = e.y - a.y, dot = x * ux + y * uy, rr = r + e.r;
		if (radial) {
			const d = Math.sqrt(x * x + y * y);
			if (d > len + rr) continue;
			if (shape === 'arc' && dot < d * 0.34 - rr) continue;
		} else if (point) {
			if (distance2(b, e) > rr * rr) continue;
		} else if (segmentDistance(a, b, e) > rr * rr) continue;
		hits.push({ e, dot: radial && p.returning ? -(x * x + y * y) : dot });
	}
	hits.sort((x, y) => x.dot - y.dot);
	let stop;
	// A counter leaves the victim it starts inside. This contact still deals
	// damage, but it cannot immediately terminate the newly launched path.
	let originHits = 0;
	if (p.counter && !p.returning && p.route.length === 1) {
		while (originHits < hits.length && distance2(a, hits[originHits].e) <= (r + hits[originHits].e.r) ** 2) originHits++;
	}
	if (!p.through && hits.length > p.pierce + originHits) {
		stop = hits[p.pierce + originHits];
		hits.length = p.pierce + originHits + 1;
		const d = Math.max(0, Math.min(len, stop.dot));
		b = { x: a.x + ux * d, y: a.y + uy * d };
	}
	if (p.root.intercepts) intercept(p, a, b, r);
	if (p.final || (stop && !p.ricochet && !p.jump)) root.pool?.(p, b);
	for (const { e } of hits) {
		p.seen.add(e);
		p.last = e;
		strike(p, e);
	}
	if (!p.through) p.pierce = Math.max(0, p.pierce - hits.length + originHits);
	p.exclude = null;
	return { end: b, stop: stop?.e };
}

function forward(root, start, angle, power, primary, delay, group, extras = {}) {
	const { room, g, b, h } = root;
	const p = {
		root, primary, power, angle, group, kind: g.kind, mult: 1, index: 0,
		start, at: room.time + delay, route: [start], seen: new Set(), pass: { stored: 0, done: false },
		through: h.hero !== 'ranger' && h.hero !== 'witch', pierce: b.pierce || 0,
		ricochet: b.ricochet || 0, jump: b.jump || 0, orbit: b.orbit || 0, back: b.back || 0,
		...extras,
	};
	h.livePaths.push(p);
	return p;
}

// Schedule geometry only. Sample the hand and direction once per actual
// launch so a burst follows the player but a projectile cannot turn in flight.
export function cast(root, side, scale, delay = 0, original = false) {
	const { g, b } = root;
	const curves = Math.max(1, b.crescent || 0), group = { size: g.count * curves };
	for (let shot = 0; shot < g.burst; shot++) {
		const launch = { side };
		for (let i = 0; i < g.count; i++) {
			const offset = b.vise ? 0 : fanAngle(i, g.count);
			for (let k = 0; k < curves; k++) {
				const curve = b.crescent ? (k % 2 ? -1 : 1) * (1 + 0.1 * k) : 0;
				forward(root, null, 0, g.damage * scale, original, delay + shot * 0.1 / g.clock,
					group, { launch, offset, curve, original, motif: !original && b.echo && !b.counter && delay>=g.delay ? 'echo' : '' });
			}
		}
	}
}

// A formation is drawn in the frame of the initial cast. In particular,
// turning or releasing the keys cannot tear apart a delayed sequence.
export function castPatterns(root) {
	const { h, b, g, aim, room } = root;
	for (const id in patterns) {
		if (!b[id]) continue;
		const { strokes } = patterns[id], group = { size: strokes.length };
		const origin = Math.atan2(aim.y, aim.x);
		const power = g.damage * g.shotScale * g.burst * (h.hero === 'witch' ? 2 : 1) * patternPower(id, b[id]) / 100;
		for (const {x, y, delay, fromX, fromY} of strokes) {
			const heading = origin + Math.atan2(fromY, fromX);
			const shift = boundary(room, h, heading, Math.hypot(fromX, fromY) * g.range);
			const start = along(h, heading, shift.length);
			const angle = origin + Math.atan2(y - fromY, x - fromX);
			const patternRange = Math.hypot(x - fromX, y - fromY) * g.range;
			forward(root, start, angle, power, false, delay / g.clock, group, {patternRange, motif: id, orbit: 0});
		}
	}
}

function aimPath(p, start, target) {
	const { root, offset } = p;
	p.aim = root.aim;
	p.target = target;
	if (root.b.vise) p.focus = target;
	p.angle = offset + (target && (root.b.vise || p.kind === 'thunder' || p.kind === 'flask') ?
		toward(start, target) : Math.atan2(p.aim.y, p.aim.x));
}

function targetAt(root, start) {
	const { g, b } = root;
	if (b.vise || b.homing || g.kind === 'spark' || g.kind === 'thunder' || g.kind === 'flask')
		return aimedTarget(root, start);
}

function launchPath(p) {
	const { launch, root } = p, { h, aim } = root;
	if (!launch.start) {
		launch.start = { x: h.x - aim.y * launch.side, y: h.y + aim.x * launch.side };
		launch.target = targetAt(root, launch.start);
	}
	p.start = p.route[0] = launch.start;
	if (launch.side > 0) p.secondSpark = true;
	aimPath(p, p.start, launch.target);
	p.curve *= Math.sign(h.mvx * Math.sin(p.angle) - h.mvy * Math.cos(p.angle)) || 1;
	p.launch = null;
}

export function fan(path, e, n, skipOrigin = false) {
	const { root } = path, start = pos(e);
	for (let i = 0; i < n; i++) {
		const angle = (path.angle || 0) + (i - (n - 1) / 2) * 0.54;
		forward(root, start, angle, path.power * 0.25, false, 0, { size: n }, {
			kind: 'shard', shard: true, exclude: skipOrigin ? e : null, orbit: 0, through: true, jump: path.jump || 0,
			ricochet: path.ricochet || 0, back: path.returning ? 0 : path.back || 0,
		});
	}
}

function release(p) {
	const { root } = p, { room, b, h } = root;
	for (let i = 0; i < p.back; i++) {
		// Pull changes the geometry seen by the next blade. Only identical
		// sweeps can share a collision query in this volley.
		const parts = 1 + (b.fork || 0), mult = b.pull ? 1 : parts;
		const start = p.route.at(-1);
		for (let j = 0; j < parts; j += mult) {
			h.livePaths.push({ ...p, kind: 'return', returning: true, back: 0, mult,
				at: room.time + i * 0.10, cursor: p.route.length - 2, seen: new Set(), index: 0, through: true,
				hold: 0, start, lineId: 0, crossed: null, pass: { stored: 0, done: false } });
		}
	}
	p.hold = 0;
	p.done = true;
}

function endPass(p, end) {
	const { root } = p, { b } = root;
	p.pass.done = true;
	if (root.pulse && !p.shard) p.pass.stored += p.power * 0.60 * b.pulse * p.mult;
	if (p.pass.stored) splash(p.pass.limited ? { ...p, limited: true } : p, end, 76, p.pass.stored, b.fuse ? 'fuse' : 'pulse');
	if (b.pull) {
		const r = (90 + b.pull * 15) * areaScale(root);
		for (const e of near(root.room, end, r)) {
			if (e.boss || e.dead || distance2(e, end) > (r + e.r) ** 2) continue;
			root.room.liveWaterCache = null;
			e.x += (end.x - e.x) * 0.4;
			e.y += (end.y - e.y) * 0.4;
		}
		splash(p, end, 90 + b.pull * 15, p.power * 0.18 * b.pull * p.mult, 'pull');
	}
}

function finish(p) {
	const { root, group } = p, { room, g, b } = root;
	const end = p.route.at(-1);
	endPass(p, end);
	if (b.counter && !p.shard && !p.counter && p.original) {
		const count = b.counter + (b.echo || 0);
		for (let i = 0; i < count; i++) {
			forward(root, end, toward(end, p.start), p.power * (i < b.counter ? 0.32 : 0.50),
				false, g.delay * (i + 1), { size: group.size }, { counter: true, to: anchor(root), motif:i < b.counter ? 'rear' : 'echo' });
		}
	}
	if (b.thread && !p.shard) {
		const from = group.previous && distance2(group.previous, end) > 1 ? group.previous : p.start;
		const life = Math.max(g.hold, 0.55 + b.thread * 0.4);
		fx(root, 'thread', from, end, 7 * areaScale(root), life);
		root.zone?.(p, 'thread', from, end, 7 * areaScale(root), life, 0.12 * b.thread);
		group.previous = end;
	}
	if (g.hold && !p.shard) {
		p.hold = room.time + g.hold;
		fx(root, 'barb', end, end, g.width / 2, g.hold);
		root.zone?.(p, 'barb', end, end, g.width / 2, g.hold, 0.16 * b.barb);
	} else release(p);
}

function reverse(p) {
	const { root, start } = p;
	const end = p.cursor > 0 ? p.route[p.cursor] : p.counter ? p.route[0] : pos(anchor(root));
	p.angle = toward(start, end);
	p.final = p.cursor <= 0;
	// The final front converges towards the owner. Jump and ricochet legs
	// still travel their recorded segments, and shards remain narrow.
	const area = p.final && !p.shard && root.g.kind === 'hammer';
	fx(root, area ? 'collapse' : 'return', start, end, root.g.width / 2, 0.22, p.mult);
	if (area) sweep(p, end, start, 'collapse', root.g.width / 2);
	else sweep(p, start, end, 'return', root.g.width / 2);
	root.trace?.(p, start, end);
	p.start = end;
	p.at = root.room.time + 0.07;
	if (--p.cursor < 0) {
		endPass(p, end);
		p.done = true;
	}
}

function circle(p, dt) {
	const { root } = p, { room, h, g } = root;
	const r = g.kind === 'hammer' ? 126 : 78;
	if (!p.spin) {
		p.spin = TAU;
		p.seen.clear();
		p.at = room.time;
		fx(root, 'orbit', h, along(h, p.angle, r), g.width / 2, Math.ceil(0.68 / (g.clock * dt)) * dt, 1, room.time - dt);
	}
	const step = Math.min(p.spin, dt * TAU * g.clock / 0.68);
	const start = along(h, p.angle, r);
	p.angle += step;
	p.spin -= step;
	const end = along(h, p.angle, r);
	const through = p.through;
	p.through = true;
	sweep(p, start, end, 'orbit', g.width / 2);
	p.through = through;
	root.trace?.(p, start, end, r);
	p.exit = end;
	if (p.spin <= 1e-8) {
		p.spin = 0;
		p.ring = null;
		p.orbit--;
		p.seen.clear();
		if (!p.orbit) {
			p.route.push(end);
			aimPath(p, end, targetAt(root, end));
		}
	}
}

// A curved area strike sweeps the flank on impact. The original centre,
// pool and return point stay locked. Both halves share the same hit set.
function sweepFlank(p, end) {
	if (!p.curve || p.curved) return;
	p.curved = true;
	const r = p.root.g.width / 2;
	const side = along(end, p.angle + Math.sign(p.curve) * Math.PI / 2, .8 * r);
	fx(p.root, 'flank', end, side, r);
	const final = p.final;
	p.final = false;
	sweep(p, end, side, p.kind, r);
	p.final = final;
}

// One segment per snapshot, with continuous simulation times at both ends.
// Never edit an event after its batch has been sent to the clients.
function flightSegment(p, start, end, dt, last) {
	const { root } = p, { room, g } = root;
	let row = p.segment;
	if (p.batch !== room.fx) {
		const flags = p.tip || p.born != null ? 1 : !p.patternRange && !p.counter && !p.bounced && !p.to ? 4 : 0;
		p.born ??= Math.round((room.time - dt) * 1000);
		p.batch = room.fx;
		p.segment = row = fx(root, p.kind, start, end, g.width / 2, dt, 1, room.time - dt, flags | 8 | (p.secondSpark ? SECOND_SPARK : 0), p.motif);
		if (row) {
			row.push(p.born);
			if (flags === 4) row.push(Math.round(root.h.x), Math.round(root.h.y));
		}
	}
	if (!row) return;
	row[5] = Math.round(end.x);
	row[6] = Math.round(end.y);
	row[8] = Math.round(room.time * 1000) - row[10];
	if (last) row[11] |= 2;
}

// A crescent has two connected legs. Keep the original endpoint and sweep
// the outer half through enemies before turning back into the closing half.
function bend(p, dt) {
	const { root, curveFlight: leg } = p;
	const from = p.tip || p.route.at(-1), to = leg.mid || leg.end;
	p.angle = toward(from, to);
	const step = 1080 * dt, last = distance2(from, to) <= step ** 2;
	const end = last ? to : along(from, p.angle, step);
	const through = p.through;
	if (leg.mid) p.through = true;
	p.final = !leg.mid && last && !p.jump && !p.ricochet;
	const hit = sweep(p, from, end, 'line', root.g.width / 2);
	p.through = through;
	flightSegment(p, from, hit.end, dt, !leg.mid && (last || hit.stop));
	if (!last && !hit.stop) {
		p.tip = end;
		return;
	}
	root.trace?.(p, p.route.at(-1), hit.end);
	p.route.push(hit.end);
	p.tip = p.batch = p.segment = null;
	if (leg.mid) {
		leg.mid = null;
		return;
	}
	p.curveFlight = p.born = null;
	p.at = root.room.time + .075;
	completeLeg(p, hit, leg.edge);
}

function travel(p, dt) {
	if (p.curveFlight) return bend(p, dt);
	const { root } = p, { room, g, b } = root;
	let start = p.tip || p.route.at(-1);
	const outbound = !p.shard && !p.to && !p.reflected && !p.afterExit && !p.tangent && !p.bounced;
	if (outbound && p.target && (!available(room, p.target) ||
		(p.target.x - start.x) * p.aim.x + (p.target.y - start.y) * p.aim.y < 0)) p.target = null;
	// A pattern keeps its silhouette on the first leg. Later ricochets
	// and jumps use ordinary targeting, just like the owner's main shot.
	const fixed = outbound && p.patternRange;
	const homing = !fixed && b.homing;
	// A moving area locks on for a short wind-up. Its centre may follow the
	// target's displacement, without moving the origin of the next return.
	if (homing && !p.shard && !p.to && p.route.length === 1 && (g.kind === 'arc' || groundStrike(g.kind))) {
		if (!p.aiming) {
			p.aiming = p.target ? pos(p.target) : pos(start);
			p.at = room.time + dt;
			return;
		}
		if (p.target && g.kind !== 'flask') {
			const drift = Math.min(24 * b.homing, Math.sqrt(distance2(p.aiming, p.target)));
			start = along(start, toward(p.aiming, p.target), drift);
		}
	}
	if (outbound && b.vise && p.target) p.angle = toward(start, p.target);
	const guided = !fixed && (b.homing || g.kind === 'spark');
	if (guided && p.to && !p.counter && !available(room, p.to)) {
		// No live neighbour left: coast to the old endpoint. Clearing
		// p.to would turn the unfinished jump into a new full-range shot.
		p.to = nearest(room, start, 230, p.visited) || nearest(room, start, 230) || pos(p.to);
		if (p.to === p.exclude) p.exclude = null;
	}
	const target = p.to ?? p.target;
	let length = p.shard ? 100 : fixed || g.range;
	const exit = guided && p.reflected && !groundStrike(p.kind);
	if (exit) {
		// The straight exit and the guided continuation are one reflected leg.
		// Wide knives may still overlap the previous victim after 24 pixels.
		if (p.exclude) p.seen.add(p.exclude);
		length = Math.min(24, length);
	}
	else if (p.afterExit) length -= 24;
	if (p.to) {
		p.angle = toward(start, target);
		length = Math.sqrt(distance2(start, target));
	} else if (target && (g.kind === 'flask' || g.kind === 'thunder' || b.vise)) {
		length = Math.min(length, Math.sqrt(distance2(start, target)));
	}
	if (guided && !p.to && !exit) {
		let follow;
		if (outbound) {
			if (target && !p.seen.has(target)) follow = target;
		} else if (b.homing) {
			const skip = p.afterExit ? new Set([...p.seen, p.last]) : p.seen;
			follow = available(room, target) && !skip.has(target) ? target : nearest(room, start, length, skip);
			p.target = follow;
		} else {
			follow = available(room, target) ? target : nearest(room, start, length, p.afterExit ? new Set([p.last]) : null);
		}
		if (follow) {
			const spark = outbound && p.route.length === 1 && !p.tip ? 0.7 : 0.25;
			p.angle = turning(p.angle, toward(start, follow), 0.40 * (b.homing || 0) + (g.kind === 'spark' ? spark : 0));
		}
	}
	// Steer travelling blades on successive server ticks. A leg gets a finite
	// distance budget, so a moving target cannot prolong a volley forever.
	let remaining = 0;
	const missile = p.kind === 'knife' || p.kind === 'spark';
	const flying = missile && (!p.curve || p.curved) && !p.to && !exit;
	if (flying || (homing && !p.to && !exit && !p.curve && p.kind !== 'arc' && !groundStrike(p.kind))) {
		const budget = p.budget ?? length * (1 + 0.06 * (homing || 0));
		length = Math.min(budget, (flying ? 1080 : 2340) * Math.max(dt, 1 / 120));
		remaining = budget - length;
	}
	const point = groundStrike(p.kind);
	const shape = p.route.length > 1 && !point ? 'line' : p.kind;
	const edge = boundary(room, start, p.angle, length);
	const end = along(start, p.angle, edge.length);
	p.final = (!remaining || edge.length < length) && !exit && !p.ricochet && !p.jump;
	if (p.kind === 'flask') {
		const flight = 0.33 / g.clock;
		fx(root, 'flask', start, end, g.width / 2, flight, 1, room.time, fixed ? FIXED_ORIGIN : 0, p.motif);
		p.at = room.time + flight;
		p.flight = { start, end, edge };
		return;
	}
	let a = start;
	if (!point && p.curve && !p.curved) {
		p.curved = true;
		a = along(along(start, p.angle, edge.length * 0.5), p.angle + Math.PI / 2, 0.32 * edge.length * p.curve);
		if (missile) {
			p.curveFlight = { mid: a, end, edge };
			return bend(p, dt);
		}
		const through = p.through, final = p.final;
		p.through = true;
		p.final = false;
		sweep(p, start, a, 'line', g.width / 2);
		p.final = final;
		p.through = through;
		p.route.push(a);
		fx(root, p.kind, start, a, g.width / 2);
		root.trace?.(p, start, a);
	}
	const hit = sweep(p, a, end, shape, g.width / 2);
	if (flying) {
		const last = !remaining || hit.stop || edge.length < length;
		flightSegment(p, a, hit.end, dt, last);
		// Record a bend once the live head moves off the last straight line.
		// All pieces retain one path id and the same zone hit cooldown.
		if (root.trace && guided && p.tip && segmentDistance(p.traceFrom || p.route.at(-1), hit.end, a) > 4) {
			const final = p.final;
			p.final = false;
			root.trace(p, p.traceFrom || p.route.at(-1), a);
			p.final = final;
			p.traceFrom = a;
		}
		if (!last) {
			p.tip = hit.end;
			p.budget = remaining;
			return;
		}
		p.tip = p.segment = p.batch = p.born = null;
		a = p.traceFrom || p.route.at(-1);
		p.traceFrom = null;
	}
	if (point) sweepFlank(p,hit.end);
	p.route.push(hit.end);
	if (shape === 'hammer' && !p.bounced && !p.to) {
		root.h.livePaths.push({ root, kind: 'aftershock', start: hit.end, at: room.time + 0.23 / g.clock,
			power: p.power * 0.55, angle: p.angle, limited: true, through: true, hit: true, seen: new Set(), mult: 1, index: 0 });
	}
	if (!flying) fx(root, p.kind, a, hit.end, g.width / 2, 0.26, 1, room.time, fixed ? FIXED_ORIGIN : 0, p.motif);
	root.trace?.(p, a, hit.end);
	if (remaining > 0 && !hit.stop && edge.length === length) {
		p.budget = remaining;
		p.at = room.time + dt;
		return;
	}
	p.budget = null;
	p.at = room.time + 0.075;
	if (exit && !hit.stop && edge.length === length) {
		p.reflected = false;
		p.afterExit = true;
		return;
	}
	completeLeg(p, hit, edge);
}

function land(p) {
	const { start, end, edge } = p.flight;
	const { root } = p, r = root.g.width / 2;
	p.flight = null;
	const hit = sweep(p, start, end, 'flask', r);
	sweepFlank(p, hit.end);
	p.route.push(hit.end);
	fx(root, 'impact', hit.end, hit.end, r);
	root.trace?.(p, start, hit.end);
	p.at = root.room.time + 0.075;
	completeLeg(p, hit, edge);
}

function completeLeg(p, hit, edge) {
	const { room } = p.root;
	p.afterExit = false;
	p.reflected = false;
	p.seen.clear();
	if (p.ricochet) {
		p.ricochet--;
		let { nx, ny } = edge;
		if (hit.stop) {
			const impact = along(hit.end, p.angle, -hit.stop.r);
			nx = impact.x - hit.stop.x;
			ny = impact.y - hit.stop.y;
		}
		const out = bounce(Math.cos(p.angle), Math.sin(p.angle), nx, ny);
		p.motif = 'ricochet';
		p.angle = Math.atan2(out.y, out.x);
		p.exclude = hit.stop;
		p.pierce = 0;
		p.target = null;
		p.reflected = true;
		p.bounced = true;
	} else if (p.jump) {
		p.motif = 'jump';
		p.jump--;
		(p.visited ??= new Set()).add(p.last);
		const next = nearest(room, hit.end, 230, p.visited) || nearest(room, hit.end, 230);
		p.to = next || p.route.at(-2);
		p.exclude = p.last !== next ? p.last : null;
	} else finish(p);
}

export function advance(room, h, dt) {
	const list = h.livePaths;
	let kept = 0;
	for (let i = 0; i < list.length; i++) {
		const p = list[i];
		if ((p.launch || p.orbit) && h.liveAim) p.root.aim = h.liveAim;
		if (!p.done && p.at <= room.time + 1e-8) {
			if (p.launch) launchPath(p);
			if (p.kind === 'aftershock') {
				const r = p.root.g.width / 2;
				fx(p.root, p.kind, p.start, p.start, r);
				sweep(p, p.start, p.start, p.kind, r);
				p.done = true;
			} else if (p.hold) { if (p.hold <= room.time) release(p); }
			else if (p.flight) land(p);
			else if (p.returning) reverse(p);
			else if (p.orbit) circle(p, dt);
			else travel(p, dt);
		}
		if (!p.done) list[kept++] = p;
	}
	list.length = kept;
}

export function recall(h) {
	for (const p of h.livePaths || []) {
		if (p.hold && p.back) release(p);
		else if (p.orbit && p.exit) {
			fx(p.root, 'recall', h, h, 0, 0.01);
			p.orbit = 0;
			p.angle += Math.PI / 2;
			p.tangent = true;
			p.route.push(p.exit);
			p.seen.clear();
		}
	}
}
