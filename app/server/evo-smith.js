import { hammerTip } from '../public/shared/hammer-path.js';
import { segmentDistance2 } from '../public/shared/mobility.js';
import { ordinary } from './evo-common.js';
// #685, #687, #750. The native hammer: one chain per throw, a hit on the outgoing leg and a hit on the
// return are separate contacts. The moves live beside it: evo-smith-whirl, -blow and -anvil.
import { distance, hitCircle, point, position, round } from './smithy-native.js';
import { count, effectSource, later, usable } from './arsenal-effects.js';
import { releaseAll } from './evo-puppet.js';
import { HAMMER_REACH as reachBonus } from '../public/shared/arsenal.js';
import { folkRow } from './evo-smith-folk.js';
import * as whirl from './evo-smith-whirl.js';
import * as blow from './evo-smith-blow.js';
import * as anvil from './evo-smith-anvil.js';

const active = (room, h) => room.forgeLevels && h.hero === 'smith' && h.arsenal && usable(room, h);
const rest = .23;

export function aim(c, p, kind, range) {
	const { room, h, id, s } = c;
	if (id !== 'orbit' || !active(room, h)) return undefined;
	// The one hammer is busy: it circles, flies into the heap or hangs over the heads.
	if (kind === 'main' && (s.smithWhirl || blow.busy(c))) return null;
	const reach = range + reachBonus + (h.smithy?.paths?.longChain ? 119 : 0);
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
	const { heavyHammer = 0, hammerYoke = 0, longChain = 0 } = h.smithy?.paths ?? {};
	const len = Math.min(c.range + reachBonus + (longChain ? 119 : 19), Math.max(138, distance(p, c.target) + 42) * (longChain ? 370 / 251 : 1));
	const count = hammerYoke >= 2 ? 4 : hammerYoke || b.teeth ? 2 : 1;
	const main = kind === 'main';
	const hand = main || kind === 'spring' || kind === 'whirlSides';
	const hot = kind === 'anvil' || h.weapons.get('orbit')?.anvilT > room.time;
	const flash = !!h.pathFlash;
	if (flash) h.pathFlash = false;
	const thin = hammerYoke && room.heroes.size >= 8 && s.thinHammers;
	if (hammerYoke) s.thinHammers = !s.thinHammers;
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
			cast: h.smithy?.paths ? c : null,
			out: Math.max(.22, length / 811), damage: power * mul * (count === 4 ? .5 : count === 2 ? .71 : 1),
			heavyHammer, longChain, hidden: side && thin, anvilCast: kind === 'anvil',
			src: side ? api.sourceFor(c) : src, special: !side && !!b.special,
			passed: new Map(), caught: new Set(),
			flags: Number(hand) | (side ? 2 : 0) | (hot || flash ? 8 : 0) | (main ? 16 : 0) |
				(hammerYoke === 3 ? 32 : 0) | (heavyHammer ? 64 : 0) | (longChain >= 2 ? 128 : 0) | (hammerYoke || longChain || heavyHammer ? 256 : 0),
		});
	};
	if (kind !== 'whirlSides') send(a, len, false);
	for (let i = 1; i < count; i++) send(a + i * 2 * Math.PI / count, hammerYoke ? len : len * .89, true);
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

// Полёт тела занимает тот же слот движения, что и якорь. Следующие удары по-прежнему наносят урон.
function scatter({ room, h }, e, hand, tip, remaining) {
	if (!ordinary(e, room.time) || e.hold || e.hornCarrier || e.anchorUntil > room.time) return;
	const length = distance(hand, tip);
	if (!length) return;
	const dx = (tip.x - hand.x) / length, dy = (tip.y - hand.y) / length;
	const across = (e.y - hand.y) * dx - (e.x - hand.x) * dy;
	const side = Math.sign(across) || (e.id % 2 ? 1 : -1);
	for (const sign of [side, -side]) {
		const offset = sign * (84 + e.r + Math.abs(across) / 2) - across;
		const end = { x: e.x + 36 * dx - offset * dy, y: e.y + 36 * dy + offset * dx };
		room.horde?.confine(end, e.r);
		const clearance = (end.y - hand.y) * dx - (end.x - hand.x) * dy;
		if (sign * clearance <= e.r + 12 || distance(end, h) < distance(e, h)) continue;
		let clear = true;
		for (const ally of room.heroes.values()) {
			if (ally === h || ally.st || ally.offline) continue;
			if ((e.x - ally.x) * (end.x - e.x) + (e.y - ally.y) * (end.y - e.y) >= 0) continue;
			if (segmentDistance2(ally.x, ally.y, e.x, e.y, end.x, end.y) < (e.r + 20) ** 2) { clear = false; break; }
		}
		if (!clear) continue;
		if (remaining > 0) {
			e.chain = { x0: e.x, y0: e.y, x1: end.x, y1: end.y, t0: room.time, t1: room.time + Math.min(.22, remaining) };
		} else {
			// Последнее касание у руки: голова уже вернулась в этот такт.
			e.x = end.x;
			e.y = end.y;
			room.dashContactChanged?.add(e);
		}
		room.stun(e, .3);
		return;
	}
}

function advance(c, q, api) {
	const { room, h } = c;
	const age = room.time - q.at;
	const hand = q.hand ? h : q.start;
	const before = q.head;
	const past = age - q.out - rest;
	const pulling = past >= 0;
	const land = age >= q.out && !q.landed;
	const slamRadius = [57, 80, 110, 110][q.heavyHammer] * q.area;
	if (land) {
		q.landed = true;
		if (q.heavyHammer === 3) later(c, .25, () => {
			if (room.fin !== q.finale || h.arsenalState !== c.s) return;
			const r = 160 * q.area;
			hitCircle(c, q.end, r, q.damage * .6, effectSource(q.src, 'heavyHammer'));
			room.fx.push(['forgefx', h.pid, 4, round(q.end.x), round(q.end.y), round(r), 1, round(room.time * 1000)]);
		});
		if (q.heavyHammer) room.fx.push(['forgefx', h.pid, 4, round(q.end.x), round(q.end.y), round(slamRadius), 1, round(room.time * 1000)]);
		else if (q.main && !q.special) room.fx.push(['forgefx', h.pid, 4, round(q.end.x), round(q.end.y), round(57 * q.area)]);
	}
	if (pulling && !q.lastHand) q.lastHand = position(hand);
	const back = Math.min(1, Math.max(0, past / .34));
	const head = q.head = hammerTip(q.start.x, q.start.y, q.end.x, q.end.y, hand.x, hand.y, age, q.out, q.flags & 32);
	const turning = !!(q.flags & 32) && age >= q.out && !pulling;
	if (turning) q.lastHand ??= position(hand);
	const seen = pulling ? q.caught : q.passed;
	const face = (q.heavyHammer ? 38 : 24) * q.area, width = q.longChain >= 2 ? 12 : 6;
	const pad = land ? slamRadius : face;
	const travel = Math.max(distance(before, head), q.lastHand ? distance(q.lastHand, hand) : 0);
	for (const e of api.nearLine(room, pulling || turning ? hand : before, head, pad + travel)) {
		if (e.dead) continue;
		const slam = land && distance(q.end, e) <= e.r + pad;
		if (seen.has(e.id)) {
			if (slam && q.heavyHammer >= 2 && !(e.immuneT > room.time) && !e.boss && !e.caravan && !e.outpost) room.stun(e, .6);
			continue;
		}
		const direct = api.edge(before, head, e) <= e.r + face;
		if (!direct && !slam && !((pulling || turning) && (api.edge(hand, head, e) <= e.r + width || crosses(q, hand, before, head, e, e.r + width)))) continue;
		// For close targets the outgoing 79% leaves only 21% on the return.
		const repeat = q.passed.get(e.id);
		const force = pulling ? (q.longChain >= 2 ? 1 : repeat ?? .76) : .79;
		if (!(room.hurtEnemy(e, q.damage * force, h, q.src) > 0)) continue;
		if (pulling && q.longChain === 3) scatter(c, e, hand, before, .34 - past);
		if (pulling) q.caught.add(e.id);
		else q.passed.set(e.id, distance(q.start, e) <= e.r + 90 ? .21 : .38);
		if (!q.src.bossItem && h.mods.armor > 0 && !repeat) h.guard = Math.min(3, h.guard + 1);
		if (slam && !e.dead && !e.boss && !e.caravan && !e.outpost) room.stun(e, q.heavyHammer >= 2 ? .6 : .3);
		if (q.main && !q.hidden && seen.size <= 2) {
			const fx = ['forgefx', h.pid, 1, round(e.x), round(e.y)];
			if (q.flags & 256) fx.push(e.id, round(room.time * 1000));
			room.fx.push(fx);
		}
	}
	if (!q.src.bossItem) anvil.struck({ ...(q.cast ?? c), src: q.src }, before, head, q, q.damage, (land ? 40 : 24) * q.area);
	if (land && q.special) {
		const r = 60 * q.area;
		room.fx.push(['forgefx', h.pid, 3, round(head.x), round(head.y), round(r)]);
		hitCircle(c, head, r, q.damage * .65, effectSource(q.src, 'special'));
		count(h, 'special');
	}
	if (pulling || turning) q.lastHand = position(hand);
	return back < 1;
}

export function step(c, dt, old, api) {
	const { h, s, room, b } = c;
	const len = distance(old, h);
	if (!active(room, h) || len > 120 && !h.dash && !h.dashPath) return clear(h, s);
	if (s.smithFin !== undefined && s.smithFin !== !!room.fin) clear(h, s);
	s.smithFin = !!room.fin;
	if (b.whirl) whirl.step(c, len, api);
	else if (b.smithBlow) whirl.course(c, len);
	blow.step(c, api);
	const throws = s.evo ?? [];
	for (let i = throws.length - 1; i >= 0; i--) {
		if (throws[i].finale !== room.fin || !advance(c, throws[i], api)) throws.splice(i, 1);
	}
	anvil.step(c, api);
}

function clear(h, s) {
	s.evo = s.smithRun = s.smithWhirl = s.smithSlam = s.smithCrack = s.smithAnvil = s.smithWaves = s.oldAnvils = null;
	releaseAll(h);
}

export function dash(room, h) {
	if (active(room, h)) anvil.dash(room, h);
}

// Fixed geometry of every throw, sent once. No enemy ids or per-tick positions.
export function row(h, room) {
	const throws = h.arsenalState?.evo;
	if (!throws?.length || !room || !active(room, h)) return null;
	const visible = h.smithy?.paths ? throws.filter(q => !q.hidden).slice(-4) : throws;
	return visible.map(q => [round(q.at * 100), round(q.start.x), round(q.start.y), round(q.end.x), round(q.end.y), q.flags, round(q.area * 100)]);
}

// [whirl, blow, anvil, bodies in the air]
export function extraRow(h, room) {
	if (!room || !active(room, h)) return null;
	const s = h.arsenalState;
	if (!s?.gear || !(s.gear.whirl || s.gear.smithBlow || s.gear.smithAnvil)) return null;
	const out = [whirl.row(s, s.k.area * h.mods.areaMul), blow.row(s), anvil.row(s), folkRow(h)];
	if (s.oldAnvils?.length) out.push(s.oldAnvils.map(anvil.ironRow));
	return out.some(Boolean) ? out : null;
}
