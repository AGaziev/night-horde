// Forge levels only. All paths are advanced by the room clock, including delayed
// cuts. No timer owns the hero after his arsenal state has been discarded.
import { BLADE_MEND } from '../public/shared/content.js';
import { angle, distance, point, position, round } from './smithy-native.js';
import { count, usable } from './arsenal-effects.js';

const BASH = .28, TRAVEL = 188, HOLD = 2, SWING = .2;
function state({ s, h }) {
	if (!s.evo) {
		// Death and reconnect replace the arsenal but keep the hero verb.
		// No charge from a previous life can predate this arsenal's first tick.
		h.verb.riposte = false;
		s.evo = { swings: [], turn: 1, ready: false };
	}
	return s.evo;
}
const forward = h => Math.atan2(h.mvy || 0, h.mvx || 0);
const onMove = (c, kind) => kind === 'main' && c.room.time - c.h.movedT < .14;
const valid = c => c.room.forgeLevels && c.h.hero === 'knight' && c.h.arsenal && c.id === 'whip';

export function aim(c, p, kind, range) {
	if (!valid(c)) return;
	const { room, h, area, b } = c;
	const reach = range + (b.special ? 155 + 17 * area : 7 * (area - 1));
	const moving = onMove(c, kind), dir = forward(h);
	let best = Infinity, target = null;
	for (const e of room.grid.query(p.x, p.y, reach + room.maxEnemyR, [])) {
		const d = distance(p, e);
		if (e.dead || d > reach + e.r) continue;
		const behind = moving && d > 48 && Math.cos(angle(p, e) - dir) < .28;
		const score = d + (behind ? 130 : 0) - (e.boss ? 30 : 0);
		if (score < best) { best = score; target = e; }
	}
	return target;
}

export function fire(c, src, api) {
	if (!valid(c)) return false;
	const { room, h, b, kind, p, a, power, mul, area, s } = c;
	if (s !== h.arsenalState || !usable(room, h)) return true;
	const v = state(c), main = kind === 'main';
	const hand = main || kind === 'spring', riposte = main && !!h.verb.riposte;
	if (riposte) h.verb.riposte = false;
	const dir = forward(h);
	// A distant target is reachable only by the narrow wave, not the broad cut.
	const swordRange = c.range + 7 * (area - 1);
	const ranged = b.special && distance(p, c.target) > swordRange + c.target.r;
	const facing = !ranged && onMove(c, kind) && Math.cos(dir - a) > .38 ? dir : a;
	const reach = swordRange * (riposte ? 1.22 : 1);
	const sign = v.turn;
	v.turn = -sign;
	// Shared src means one first-contact callback per cast, even with Волчок.
	for (const back of b.teeth ? [false, true] : [false]) {
		const at = room.time + (back ? SWING : 0);
		const q = {
			at, origin: hand ? h : p, a: back ? facing + Math.PI : facing,
			sign: back ? -sign : sign, half: back ? 1.04 : 1.38, reach, src,
			damage: power * mul * (back ? .68 : (riposte ? 1.55 : 1.07) * (b.teeth ? .88 : 1)),
			main: main && !back, hits: 0, seen: new Set(), progress: 0,
		};
		if (!back && b.special) q.wave = { width: 17 * area, src: api.sourceFor(c) };
		v.swings.push(q);
		// 1: clock, axis, reach, handedness, bit flags, fixed origin for remote casts.
		const flags = +back | (+hand << 1) | (+riposte << 2) | (+main << 3);
		room.fx.push(['forgefx', h.pid, 1, round(at * 100), round(q.a * 100), round(reach), q.sign, flags, round(p.x), round(p.y)]);
	}
	return true;
}

function contact(c, q, e) {
	q.seen.add(e.id);
	const { room, h } = c;
	if (!(room.hurtEnemy(e, q.damage, h, q.src) > 0)) return false;
	// One visible spark per short beat even if the wave contains hundreds of bats.
	const v = c.s.evo;
	if (!(room.time < v.sparkAt)) {
		room.fx.push(['forgefx', h.pid, 2, round(e.x), round(e.y)]);
		v.sparkAt = room.time + .085;
	}
	return true;
}

function segment(c, q, from, to, width, api, onHit) {
	for (const e of api.nearLine(c.room, from, to, width)) {
		if (e.dead || q.seen.has(e.id) || api.edge(from, to, e) > e.r + width) continue;
		if (contact(c, q, e) && !e.dead && !e.boss) onHit?.(e);
	}
}

function swing(c, q, api) {
	const { h, room } = c, t = room.time - q.at;
	if (t < 0) return true;
	const p = q.origin, f = Math.min(1, t / SWING);
	if (q.progress < 1) {
		const edge = u => q.half * (2 * u * u * (3 - 2 * u) - 1);
		const from = edge(q.progress), to = edge(f);
		for (const e of room.grid.query(p.x, p.y, q.reach + room.maxEnemyR, [])) {
			if (e.dead || q.seen.has(e.id)) continue;
			const d = distance(p, e);
			if (d > q.reach + e.r) continue;
			const da = angle(p, e) - q.a;
			const delta = q.sign * Math.atan2(Math.sin(da), Math.cos(da));
			const pad = Math.asin(Math.min(1, (e.r + 6) / Math.max(1, d)));
			if (delta < from - pad || delta > to + pad || !contact(c, q, e)) continue;
			if (q.main && ++q.hits === BLADE_MEND.hits && room.time >= (h.mendT ?? 0)) {
				h.mendT = room.time + BLADE_MEND.every;
				h.hp = Math.min(h.maxHp, h.hp + BLADE_MEND.hp);
			}
		}
		if (q.progress < .5 && f >= .5) {
			const mid = point(p, q.a, q.reach / 2);
			room.breakAround(mid.x, mid.y, q.reach / 2, h);
			if (q.wave) {
				Object.assign(q.wave, { origin: position(p), last: position(p), seen: new Set(), damage: q.damage * .56 });
				room.fx.push(['forgefx', h.pid, 3, round(room.time * 100), round(p.x), round(p.y), round(q.a * 100), round(q.reach), round(q.wave.width)]);
				count(h, 'special');
			}
		}
		q.progress = f;
	}
	if (!q.wave?.origin) return f < 1;
	// The leading edge leaves the tip when the sword crosses the centre line.
	const w = q.wave, part = Math.min(1, (t - SWING / 2) / .18);
	const end = point(w.origin, q.a, q.reach + 155 * part);
	segment(c, w, w.last, end, w.width, api);
	w.last = end;
	return part < 1;
}

function bash(c, old, api) {
	const { room, s, h, b, area, power } = c;
	const a = angle(old, h), origin = position(h), end = point(h, a, TRAVEL);
	const span = b.outpost ? 95 * Math.min(1.3, Math.sqrt(area)) : 0;
	s.evo.shield = {
		at: room.time, a, origin, end, last: origin, span, returnHit: !!b.rebound,
		src: api.sourceFor(c), power, damage: power * 1.03, seen: new Set(),
	};
	count(h, 'bash');
}

function shieldStep(c, q, dt, api) {
	const { room, h } = c, age = room.time - q.at;
	if (!q.set) {
		const r = TRAVEL * Math.min(1, age / BASH), tip = point(q.origin, q.a, r);
		segment(c, q, q.last, tip, 35 + r * .205, api, e => {
			room.knock(e, q.origin.x, q.origin.y, 76);
			room.stun(e, .46);
		});
		q.last = tip;
		if (age < BASH) return true;
		if (!q.span) return false;
		q.set = true;
		q.left = point(q.end, q.a + Math.PI / 2, q.span);
		q.right = point(q.end, q.a - Math.PI / 2, q.span);
		q.seen.clear();
		q.damage = q.power * .78;
		count(h, 'outpost');
	}
	if (age < BASH + HOLD) {
		segment(c, q, q.left, q.right, 14, api, e => room.stun(e, .85));
		return true;
	}
	if (!q.returnHit || age >= BASH + HOLD + .8) return false;
	if (!q.flying) {
		q.flying = true;
		q.seen.clear();
		q.damage = q.power * .85;
		count(h, 'rebound');
	}
	const d = distance(q.last, h), length = 720 * dt;
	const next = point(q.last, angle(q.last, h), Math.min(d, length));
	segment(c, q, q.last, next, 23, api);
	q.last = next;
	return d > length;
}

export function step(c, dt, old, api) {
	if (!valid(c)) return;
	const { h, room, s } = c, v = state(c);
	const len = distance(old, h);
	if (!usable(room, h) || len > 120 || (v.finale != null && v.finale !== !!room.fin)) {
		s.evo = null;
		h.verb.riposte = false;
		return;
	}
	v.finale = !!room.fin;
	if (len > .01 && v.ready && !h.dash && !h.dashPath) bash(c, old, api);
	v.ready = !h.dash && !h.dashPath && s.still >= .5 - 1e-8;
	if (v.shield && !shieldStep(c, v.shield, dt, api)) v.shield = null;
	if (v.swings.length) v.swings = v.swings.filter(q => swing(c, q, api));
}

export function dash(room, h) {
	if (h.arsenalState?.evo) h.arsenalState.evo.ready = false;
}

// Stable while deployed. Only a moving return needs a new world position.
export function row(h, room) {
	const v = h.arsenalState?.evo;
	if (!v || !room?.forgeLevels || !usable(room, h)) return null;
	const flags = +v.ready | (+!!h.verb.riposte << 1), q = v.shield;
	if (!q) return flags ? [flags] : null;
	const out = [flags, round(q.at * 100), round(q.origin.x), round(q.origin.y), round(q.a * 100), round(q.span), +q.returnHit];
	if (q.flying) out.push(round(q.last.x), round(q.last.y));
	return out;
}
