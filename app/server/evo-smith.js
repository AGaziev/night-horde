// #685, #687. The native hammer: one chain per throw, a hit on the outgoing leg and a hit on the
// return are separate contacts. The moves live beside it: evo-smith-whirl, -nails and -anvil.
import { distance, hitCircle, point, position, round } from './smithy-native.js';
import { count, effectSource, usable } from './arsenal-effects.js';
import { releaseAll } from './evo-puppet.js';
import { HAMMER_REACH as reachBonus } from '../public/shared/arsenal.js';
import { folkRow } from './evo-smith-folk.js';
import * as whirl from './evo-smith-whirl.js';
import * as nails from './evo-smith-nails.js';
import * as anvil from './evo-smith-anvil.js';

const active = (room, h) => room.forgeLevels && h.hero === 'smith' && h.arsenal && usable(room, h);
const rest = .23;

export function aim(c, p, kind, range) {
	const { room, h, id, s } = c;
	if (id !== 'orbit' || !active(room, h)) return undefined;
	// The one hammer is busy: it circles, flies into the heap or hangs over the heads.
	if (kind === 'main' && (s.smithWhirl || nails.busy(c))) return null;
	const reach = range + reachBonus;
	let target = null, best = Infinity;
	for (const e of room.grid.query(p.x, p.y, reach + room.maxEnemyR, [])) {
		if (e.dead) continue;
		const d = distance(p, e);
		if (d > reach + e.r) continue;
		const score = d - (e.boss ? 30 : 0) + (e.hold ? 1000 : 0);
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
		const end = point(p, dir, length);
		// Cap only pathological overlapping bursts. Prefer keeping the main hammer.
		if (throws.length >= 24) {
			const i = throws.findIndex(q => !q.main);
			if (i < 0 && !main) return;
			throws.splice(Math.max(i, 0), 1);
		}
		throws.push({
			at: room.time, finale: room.fin, start: position(p), end, head: position(p), hand, main, area,
			out: Math.max(.22, length / 811), damage: power * mul * (b.teeth ? .71 : 1),
			src: side ? api.sourceFor(c) : src, special: !side && !!b.special,
			passed: new Map(), caught: new Set(),
			flags: Number(hand) | (side ? 2 : 0) | (hot ? 8 : 0) | (main ? 16 : 0),
		});
	};
	send(a, len, false);
	if (b.teeth) send(a + Math.PI, len * .89, true);
	return true;
}

// The hand and outer end can both move between simulation ticks. Test the
// swept chain too, without turning an entire sector into an instant hit.
function crosses(q, hand, before, head, e, limit = e.r + 6) {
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

function advance(c, q, api) {
	const { room, h } = c;
	const age = room.time - q.at;
	const hand = q.hand ? h : q.start;
	const before = q.head;
	const past = age - q.out - rest;
	const pulling = past >= 0;
	const land = age >= q.out && !q.landed;
	if (land) {
		q.landed = true;
		if (q.main && !q.special) room.fx.push(['forgefx', h.pid, 4, round(q.end.x), round(q.end.y), round(57 * q.area)]);
	}
	if (pulling && !q.lastHand) q.lastHand = position(hand);
	const back = Math.min(1, Math.max(0, past / .34));
	const u = Math.min(1, age / q.out), t = back * (.58 + .42 * back);
	const head = q.head = {
		x: q.start.x + (q.end.x - q.start.x) * u + (hand.x - q.end.x) * t,
		y: q.start.y + (q.end.y - q.start.y) * u + (hand.y - q.end.y) * t,
	};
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
		const force = pulling ? (repeat ?? .76) : .79;
		if (!(room.hurtEnemy(e, q.damage * force, h, q.src) > 0)) continue;
		if (pulling) q.caught.add(e.id);
		else q.passed.set(e.id, distance(q.start, e) <= e.r + 90 ? .21 : .38);
		if (h.mods.armor > 0 && !repeat) h.guard = Math.min(3, h.guard + 1);
		if (slam && !e.dead && !e.boss && !e.caravan && !e.outpost) room.stun(e, .3);
		if (q.main && seen.size <= 2) room.fx.push(['forgefx', h.pid, 1, round(e.x), round(e.y)]);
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
	const { h, s, room, b } = c;
	const len = distance(old, h);
	if (!active(room, h) || len > 120 && !h.dash && !h.dashPath) return clear(h, s);
	if (s.smithFin !== undefined && s.smithFin !== !!room.fin) clear(h, s);
	s.smithFin = !!room.fin;
	if (b.whirl) whirl.step(c, len, api);
	else if (b.smithNails || b.smithAccordion) whirl.course(c, len);
	if (b.smithNails) nails.step(c, api);
	if (b.smithAccordion) anvil.step(c);
	const throws = s.evo;
	if (!throws?.length) return;
	for (let i = throws.length - 1; i >= 0; i--) {
		if (throws[i].finale !== room.fin || !advance(c, throws[i], api)) throws.splice(i, 1);
	}
}

function clear(h, s) {
	s.evo = s.smithRun = s.smithWhirl = s.smithSlam = s.smithAnvil = s.smithTop = s.smithSpark = s.smithRows = s.smithBand = s.smithTrail = null;
	releaseAll(h);
}

export function dash(room, h) {
	if (active(room, h)) anvil.dash(room, h);
}

// Fixed geometry of every throw, sent once. No enemy ids or per-tick positions.
export function row(h, room) {
	const throws = h.arsenalState?.evo;
	if (!throws?.length || !room || !active(room, h)) return null;
	return throws.map(q => [round(q.at * 100), round(q.start.x), round(q.start.y), round(q.end.x), round(q.end.y), q.flags, round(q.area * 100)]);
}

// [whirl, slam, anvil, sparks on a boss, led bodies]
export function extraRow(h, room) {
	if (!room || !active(room, h)) return null;
	const s = h.arsenalState;
	if (!s?.gear || !(s.gear.whirl || s.gear.smithNails || s.gear.smithAccordion)) return null;
	const out = [whirl.row(s, s.k.area * h.mods.areaMul), nails.row(s), anvil.row(s), whirl.sparkRow(s), folkRow(h)];
	return out.some(Boolean) ? out : null;
}
