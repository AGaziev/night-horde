// #685. One chain per throw. A hit on the outgoing leg and a hit on the
// return are separate weapon contacts. Head and links share the latter.
import { angle, distance, hitCircle, point, position, round } from './smithy-native.js';
import { count, effectSource, usable } from './arsenal-effects.js';

import { HAMMER_REACH as reachBonus } from '../public/shared/arsenal.js';
const sideStep = 29;
const arc = 2 * Math.PI / 3;
const active = (room, h) => room.forgeLevels && h.hero === 'smith' && h.arsenal && usable(room, h);

export function aim({ room, h, id }, p, kind, range) {
	if (id !== 'orbit' || !active(room, h)) return undefined;
	const reach = range + reachBonus;
	let target = null, best = Infinity;
	for (const e of room.grid.query(p.x, p.y, reach + room.maxEnemyR, [])) {
		if (e.dead) continue;
		const d = distance(p, e);
		if (d > reach + e.r) continue;
		const score = d - (e.boss ? 30 : 0);
		if (score < best) {
			target = e;
			best = score;
		}
	}
	return target;
}

export function fire(c, src, api) {
	const { room, h, p, a, b, area, power, mul, kind, s } = c;
	if (c.id !== 'orbit' || !room.forgeLevels || h.hero !== 'smith' || !h.arsenal) return false;
	// An old spring/flag callback can outlive a downed hero's state.
	if (s !== h.arsenalState || !usable(room, h)) return true;
	const throws = s.evo ??= [];
	const len = Math.max(138, Math.min(c.range + reachBonus + 19, distance(p, c.target) + 42));
	const main = kind === 'main';
	const hand = main || kind === 'spring';
	const hot = h.weapons.get('orbit')?.anvilT > room.time;
	const send = (dir, length, side) => {
		const whirl = main && !side && !!b.whirl;
		const end = point(p, dir, length);
		// Cap only pathological overlapping bursts. Prefer keeping the main hammer.
		if (throws.length >= 24) {
			const i = throws.findIndex(q => !q.main);
			if (i < 0 && !main) return;
			throws.splice(Math.max(i, 0), 1);
		}
		throws.push({
			at: room.time, finale: room.fin, start: position(p), end, head: position(p), hand, main, dir, area,
			out: Math.max(.22, length / 811), damage: power * mul * (b.teeth ? .71 : 1),
			src: side ? api.sourceFor(c) : src, special: !side && !!b.special,
			passed: new Map(), caught: new Set(), whirl, tremor: whirl && !!b.tremor,
			flags: Number(hand) | (side ? 2 : 0) | (whirl ? 4 : 0) | (hot ? 8 : 0) | (main ? 16 : 0),
		});
	};
	send(a, len, false);
	if (b.teeth) send(a + Math.PI, len * .89, true);
	return true;
}

// The hand and outer end can both move between simulation ticks. Test the
// swept chain too, without turning an entire sector into an instant hit.
function crosses(q, hand, before, head, e) {
	const limit = e.r + 6;
	const n = Math.ceil(Math.max(distance(before, head), distance(q.lastHand, hand)) / 9);
	for (let i = 0; i < n; i++) {
		const t = i / n;
		const x = q.lastHand.x + (hand.x - q.lastHand.x) * t;
		const y = q.lastHand.y + (hand.y - q.lastHand.y) * t;
		const dx = before.x + (head.x - before.x) * t - x;
		const dy = before.y + (head.y - before.y) * t - y;
		const u = Math.max(0, Math.min(1, ((e.x - x) * dx + (e.y - y) * dy) / Math.max(.0001, dx * dx + dy * dy)));
		if ((e.x - x - u * dx) ** 2 + (e.y - y - u * dy) ** 2 <= limit ** 2) return true;
	}
	return false;
}

function shake({ room, h }, q, first) {
	q.tremor = false;
	const r = 73 * q.area;
	const src = effectSource(q.src, 'tremor');
	count(h, 'tremor');
	room.fx.push(['forgefx', h.pid, 2, round(first.x), round(first.y), round(r)]);
	for (const e of room.grid.query(first.x, first.y, r + room.maxEnemyR, [])) {
		if (e === first || e.dead || distance(first, e) > r + e.r * .5) continue;
		if (room.hurtEnemy(e, q.damage * .55, h, src) > 0 && !e.dead && !e.boss && !e.outpost && !e.caravan)
			room.stun(e, .35);
	}
}

function advance(c, q, api) {
	const { room, h } = c;
	const age = room.time - q.at;
	const hand = q.hand ? h : q.start;
	const before = q.head;
	const past = age - q.out - .23;
	const pulling = past >= 0;
	const land = age >= q.out && !q.landed;
	if (land) {
		q.landed = true;
		if (q.main && !q.special) room.fx.push(['forgefx', h.pid, 4, round(q.end.x), round(q.end.y), round(57 * q.area)]);
	}
	if (pulling && !q.lastHand) {
		q.lastHand = position(hand);
		const side = Math.cos(q.dir) * (hand.y - q.start.y) - Math.sin(q.dir) * (hand.x - q.start.x);
		if (q.whirl && Math.abs(side) >= sideStep) {
			q.spin = Math.sign(side);
			q.pivot = position(hand);
			q.radius = distance(hand, q.end);
			q.from = angle(hand, q.end);
			count(h, 'whirl');
		}
	}
	const back = Math.min(1, Math.max(0, past / (q.spin ? .54 : .34)));
	if (q.spin) {
		const dir = q.from + q.spin * arc * Math.min(1, past / .36);
		q.head = point(hand, dir, q.radius * Math.max(0, Math.min(1, (.54 - past) / .18)));
	} else {
		const u = Math.min(1, age / q.out), t = back * (.58 + .42 * back);
		q.head = {
			x: q.start.x + (q.end.x - q.start.x) * u + (hand.x - q.end.x) * t,
			y: q.start.y + (q.end.y - q.start.y) * u + (hand.y - q.end.y) * t,
		};
	}
	const head = q.head;
	const seen = pulling ? q.caught : q.passed;
	const pad = (land ? 57 : 24) * q.area;
	const travel = Math.max(distance(before, head), q.lastHand ? distance(q.lastHand, hand) : 0);
	for (const e of api.nearLine(room, pulling ? hand : before, head, pad + travel)) {
		if (e.dead || seen.has(e.id)) continue;
		const direct = api.edge(before, head, e) <= e.r + 24 * q.area;
		const slam = land && distance(head, e) <= e.r + pad;
		if (!direct && !slam && !(pulling && (api.edge(hand, head, e) <= e.r + 6 || crosses(q, hand, before, head, e)))) continue;
		// For close targets the outgoing 79% leaves only 21% on the return.
		const repeat = q.passed.get(e.id);
		const ratio = pulling ? (repeat ?? .76) : .79;
		const force = q.spin ? ratio * .8 : ratio;
		if (!(room.hurtEnemy(e, q.damage * force, h, q.src) > 0)) continue;
		if (pulling) q.caught.add(e.id);
		else q.passed.set(e.id, distance(q.start, e) <= e.r + 90 ? .21 : .38);
		if (h.mods.armor > 0 && !repeat) h.guard = Math.min(3, h.guard + 1);
		if (slam && !e.dead && !e.boss && !e.caravan && !e.outpost) room.stun(e, .3);
		if (q.main && seen.size <= 2) room.fx.push(['forgefx', h.pid, 1, round(e.x), round(e.y)]);
		if (q.spin && q.tremor) shake(c, q, e);
	}
	if (land && q.special) {
		const r = 60 * q.area;
		room.fx.push(['forgefx', h.pid, 3, round(head.x), round(head.y), round(r)]);
		hitCircle(c, head, r, q.damage * .65, effectSource(q.src, 'special'));
		count(h, 'special');
	}
	if (pulling) q.lastHand = position(hand);
	return back < 1;
}

export function step(c, dt, old, api) {
	const { h, s, room } = c;
	const throws = s.evo;
	if (!throws?.length) return;
	if (!active(room, h) || distance(old, h) > 120) {
		s.evo = null;
		return;
	}
	for (let i = throws.length - 1; i >= 0; i--) {
		if (throws[i].finale !== room.fin || !advance(c, throws[i], api)) throws.splice(i, 1);
	}
}

// Send fixed geometry once and append the pivot only when the swing locks.
// No enemy ids, per-tick positions or mutable collision records cross the wire.
export function row(h, room) {
	const throws = h.arsenalState?.evo;
	if (!throws?.length || !room || !active(room, h)) return null;
	return throws.map(q => {
		const out = [round(q.at * 100), round(q.start.x), round(q.start.y), round(q.end.x), round(q.end.y), q.flags, round(q.area * 100)];
		if (q.spin) out.push(q.spin, round(q.pivot.x), round(q.pivot.y));
		return out;
	});
}
