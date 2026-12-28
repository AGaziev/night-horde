// #685. A dash anchors the native double. The lure can divert an ordinary
// pursuer of its own witch only while the whole approach is clear of players.
import { takeDashMove } from './mobility.js';
import { PLAYER_RADIUS } from '../public/shared/content.js';
import { segmentDistance2 } from '../public/shared/mobility.js';
import { copyPosition } from '../public/shared/sabbath.js';
import { distance, hitCircle, round } from './smithy-native.js';
import { count, usable, effectSource } from './arsenal-effects.js';
import { held, releaseAll } from './evo-puppet.js';
import { bodies } from './evo-witch-tumble.js';
import { broom, broomRow } from './evo-witch-broom.js';
import { hat, hatRow } from './evo-witch-hat.js';
import { toad, toadRow } from './evo-witch-toad.js';

const EPS = 1e-8, RADIUS = 288;

export function dash(room, h) {
	const hold = h.verb?.hold;
	if (!h.arsenal?.sabbath || !h.arsenalState || !hold || hold.until <= room.time || !usable(room, h)) return;
	if (!takeDashMove(room, h)) return;
	h.arsenalState.evo = {
		...hold, blast: !!h.arsenal.cackle, finale: room.fin, born: room.time,
		pulling: new Set(), joined: new Set(), copies: [],
	};
	count(h, 'sabbath');
}

export function readyLures(room, alive) {
	let ready = null;
	for (const h of alive) {
		if (h.hero !== 'witch') continue;
		const q = h.arsenalState?.evo;
		if (!q) continue;
		q.pulling.clear();
		if (!usable(room, h) || q.finale !== room.fin || h.verb.hold?.until !== q.until) {
			h.arsenalState.evo = null;
			continue;
		}
		if (!h.dash && !h.dashPath && room.time + EPS < q.until && distance(h, q) > 106) {
			(ready ??= new Map()).set(h, q);
		}
	}
	return ready;
}

function visitor(e) {
	return !e.dead && !e.boss && !e.bk && !e.elite && !e.champion && !e.ai && !e.chain && !e.def.body
		&& !e.def.special && !e.outpost && !e.caravan && !e.bs && !(e.windT > 0);
}

function summon(h, q, e, now) {
	if (q.copies.length >= 3 || q.joined.has(e.id)) return;
	q.joined.add(e.id);
	const slot = q.copies.length;
	q.copies.push({ slot, born: now, fireAt: now + .235 + .06 * slot, castAt: 0 });
	count(h, 'summon');
}

// Called after the normal target selection, before a normal chase step.
// A blocked invitation is ignored. Never pull a taunted or special enemy
// away from its own attack, or push a visitor through the row in front.
export function steer(room, alive, h, e, q, speed, dt) {
	if (!visitor(e) || e.hold || e.knockT > room.time || e.statueUntil > room.time || e.goldUntil > room.time || e.glassUntil > room.time) return false;
	const d = distance(e, q);
	if (d > RADIUS || d + 12 >= distance(e, h) || speed <= 0) return false;
	const lip = e.r + 15 + (e.id % 3) * 7;
	// At the starting point this witch is already closest. Squared distance
	// differences are linear along a segment. Keeping her closest at the
	// stopping point prevents a stationary teammate inheriting the chase.
	const k = d > lip ? lip / d : 1;
	const stop = { x: q.x + (e.x - q.x) * k, y: q.y + (e.y - q.y) * k };
	const toOwner = distance(stop, h);
	for (const p of alive) {
		if (p !== h && distance(stop, p) <= toOwner + 1) return false;
		// Taunt overrides nearest-target selection anywhere on the approach.
		const taunt = p.trait.taunt;
		if (p !== h && taunt && segmentDistance2(p.x, p.y, e.x, e.y, stop.x, stop.y) <= taunt ** 2) return false;
		if (distance(p, q) < 90 || segmentDistance2(p.x, p.y, e.x, e.y, q.x, q.y) < (PLAYER_RADIUS + e.r + 36) ** 2) return false;
	}
	let move = Math.max(0, Math.min(d - lip, speed * 3.1 * dt, 12));
	if (move > 0) {
		const vx = (q.x - e.x) / d, vy = (q.y - e.y) / d;
		for (const other of room.grid.query(e.x, e.y, e.r + room.maxEnemyR + move + 12, [])) {
			if (other === e || other.dead) continue;
			const ox = other.x - e.x, oy = other.y - e.y;
			const along = ox * vx + oy * vy, clearance = (e.r + other.r) * .92;
			if (along <= 0 || along >= move + clearance) continue;
			const across = ox * vy - oy * vx;
			if (Math.abs(across) >= clearance) continue;
			move = Math.max(0, Math.min(move, along - Math.sqrt(clearance ** 2 - across ** 2)));
			if (!move) break;
		}
		e.x += vx * move;
		e.y += vy * move;
	}
	q.pulling.add(e.id);
	if (d - move <= lip + 2) summon(h, q, e, room.time);
	return true;
}

export function aim(c, p, kind, range) {
	if (kind === 'sabbath') return c.sabbathAim;
	// Whoever plays along is the last target. Without a choice the usual rule decides.
	if (!c.b.witchBroom && !c.b.witchHat) return;
	const led = held(c.h);
	if (led.length) return c.room.nearestFrom(p, led, range) ?? undefined;
}

export function step(c, dt, old, api) {
	const { h, s, room } = c, q = s.evo, now = room.time;
	if (c.b.witchBroom || c.b.witchHat) play(c, dt, old, api);
	if (!q) return;
	if (q.finale !== room.fin || h.verb.hold?.until !== q.until || distance(old, h) > 120) {
		s.evo = null;
		return;
	}
	if (now + EPS >= q.until) {
		s.evo = null;
		if (q.blast) {
			const r = 122 * c.area;
			hitCircle(c, q, r, c.power * 1.8, effectSource(c.src, 'sabbath'));
			room.fx.push(['forgefx', h.pid, 1, round(q.x), round(q.y), round(r)]);
			count(h, 'cackle');
		}
		return;
	}
	// A nearby teammate can veto all forced movement, but cannot veto an
	// ordinary enemy already reaching the double on its own. This check is
	// read-only for enemies: never change their position, speed or target.
	if (!h.dash && !h.dashPath && q.copies.length < 3) {
		for (const e of room.grid.query(q.x, q.y, 52 + room.maxEnemyR, [])) {
			if (!visitor(e) || e.statueUntil > now || e.goldUntil > now || e.glassUntil > now || distance(e, q) > 52 + e.r) continue;
			summon(h, q, e, now);
			if (q.copies.length === 3) break;
		}
	}
	for (const copy of q.copies) {
		if (now + EPS < copy.fireAt) continue;
		const from = copyPosition(q.x, q.y, copy.slot, now - copy.born);
		let best = null, near = Infinity;
		for (const e of room.grid.query(q.x, q.y, 128 + room.maxEnemyR, [])) {
			if (e.dead || distance(e, q) > 128 + e.r || distance(e, from) > c.k.range + e.r) continue;
			const cost = distance(e, q) + (q.pulling.has(e.id) ? 0 : 200);
			if (cost < near) { best = e; near = cost; }
		}
		if (!best) continue;
		const cast = { ...c, sabbathAim: best, src: { ...c.src, sabbath: true, echo: true } };
		if (!api.fire(cast, from, 'sabbath', .36)) continue;
		copy.castAt = now;
		copy.fireAt = now + .78;
	}
}

// Stable except for an arrival, an actual spell or a change in the lure's state.
export function row(h, room) {
	const q = h.arsenalState?.evo;
	if (!q || room.time >= q.until) return null;
	return [round(q.x), round(q.y), round(q.until * 100), Number(q.blast), Number(!!q.pulling.size),
		...q.copies.map(copy => [round(copy.born * 100), round(copy.castAt * 100)])];
}

// #687. The broom and the hat live beside the double and never wait for it.
function play(c, dt, old, api) {
	const { room, h, s, b } = c;
	if (distance(old, h) > 120 || s.witchFin !== !!room.fin) {
		const fresh = s.witchFin === undefined;
		s.witchFin = !!room.fin;
		if (!fresh) {
			releaseAll(h);
			if (h.mount) h.mount.until = Math.min(h.mount.until, room.time);
			s.witchBroom = s.witchHat = s.witchToad = null;
			return;
		}
	}
	if (b.witchBroom) broom(c, dt, old, api);
	if (b.witchHat) hat(c, dt, old, api);
	if (s.witchToad) toad(c, dt);
}

export function extraRow(h, room) {
	const s = h.arsenalState, b = h.arsenal;
	if (!s || !usable(room, h) || !(b.witchBroom || b.witchHat)) return null;
	return [broomRow(s, room), hatRow(s, h), toadRow(s), bodies(h)];
}
