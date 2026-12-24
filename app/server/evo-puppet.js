// #687. One body, one owner. A weapon move takes an enemy out of the usual pursuit
// and leads it for a moment: a ball on a lace, a passenger, a sleeper in a queue.
// The room calls only drive(), harmless() and owe(). Everything else belongs to a move.
import { distance } from './smithy-native.js';
import { ordinary } from './evo-common.js';

const LIMIT = 40; // bodies one hero can lead at once, the client draws each of them

// opts:
//   move(e, dt, hold)  every tick instead of the pursuit. Set e.x / e.y yourself, or return
//                      { x, y, speed } to walk that way with the usual crowding. Nothing: stand still.
//   calm = true        does not bite and does not light its fuse
//   debt = true        blows are remembered and land together on release, so a weak body lives to the end.
//                      A function (hero, src) => bool delays only the blows it names
//   ghost = false      neighbours walk through it (a body in the air, a passenger)
//   any = false        true lets a spitter or a bloater in; bosses, elites and guards never are
//   end(e, reason)     'time', 'free' (released by the move), 'lost' (the owner is gone)
//   data               anything the move wants to keep beside the body
export function hold(room, h, e, key, seconds, opts = {}) {
	const now = room.time;
	if (e.dead || e.hold || !h?.arsenalState || h.st !== 0 || h.offline) return null;
	if (!(opts.any ? loose(e, now) : ordinary(e, now))) return null;
	let n = 0;
	for (const o of h.evoHeld ??= new Set()) if (o.dead || o.hold?.h !== h) h.evoHeld.delete(o); else n++;
	if (n >= LIMIT) return null;
	h.evoHeld.add(e);
	const q = { room, h, key, state: h.arsenalState, fin: !!room.fin, from: now, until: now + seconds,
		calm: opts.calm !== false, debt: opts.debt ?? true, ghost: !!opts.ghost, move: opts.move ?? null,
		end: opts.end ?? null, data: opts.data ?? null, owed: null };
	e.windT = 0;
	if (e.fuseT > 0) e.fuseT = 0;
	return e.hold = q;
}

// Spitters and bloaters may be led too. A marked attack in progress is broken by the hold.
export const loose = (e, now) => !e.dead && !e.boss && !e.bk && !e.elite && !e.champion && !e.chain && !e.outpost && !e.caravan &&
	!e.def.body && !e.def.special && (!e.ai || e.ai === 'ranged' || e.ai === 'exploder') && !e.bs &&
	!(e.statueUntil > now || e.goldUntil > now || e.immuneT > now);

export const heldBy = (e, h, key) => e.hold && e.hold.h === h && (!key || e.hold.key === key) ? e.hold : null;

export function release(e, reason = 'free') {
	const q = e.hold;
	if (!q) return;
	e.hold = null;
	q.h.evoHeld?.delete(e);
	if (!e.dead) q.end?.(e, reason);
	settle(e, q);
}

// Hand the body over to another move of the same hero together with its debt.
export function pass(e, h, key, seconds, opts) {
	const q = e.hold;
	if (!q || q.h !== h) return null;
	e.hold = null;
	h.evoHeld?.delete(e);
	const next = hold(q.room, h, e, key, seconds, opts);
	if (next && next.debt) next.owed = q.owed;
	else settle(e, q);
	return next;
}

// Drops everything a hero leads. A move does not have to call it on a fall: the holds notice themselves.
export function releaseAll(h, key, reason = 'free') {
	for (const e of [...(h.evoHeld ?? [])]) if (heldBy(e, h, key)) release(e, reason);
}

export function held(h, key) {
	const out = [];
	for (const e of h.evoHeld ?? []) if (!e.dead && heldBy(e, h, key)) out.push(e);
	return out;
}

function settle(e, q) {
	if (!q.owed || e.dead) return;
	for (const { h, src, dmg } of q.owed) if (!e.dead) q.room.hurtEnemy(e, dmg, h, src);
}

// How much is waiting for the body. A move can mark the doomed.
export const owedTo = e => e.hold?.owed?.reduce((a, d) => a + d.dmg, 0) ?? 0;

export const deferred = (e, h, src) => { const d = e.hold?.debt; return typeof d === 'function' ? d(h, src) : !!d; };

// Room.hurtEnemy asks deferred() first. One entry per hero and weapon, so a long hold stays cheap.
export function owe(e, dmg, h, src) {
	const list = e.hold.owed ??= [], old = list.find(d => d.h === h && d.src?.weapon === src?.weapon && d.src?.arsenalHit === src?.arsenalHit);
	if (old) old.dmg += dmg;
	else if (list.length < 8) list.push({ h, src, dmg });
	else list[0].dmg += dmg;
	return dmg;
}

// Room.moveEnemies. null: the usual pursuit. true: done. An object: walk there.
export function drive(room, e, dt) {
	const q = e.hold, h = q.h;
	if (room.heroes.get(h.pid) !== h || h.st !== 0 || h.offline || h.arsenalState !== q.state || q.fin !== !!room.fin) {
		release(e, 'lost');
		return e.dead || null;
	}
	if (room.time >= q.until) {
		release(e, 'time');
		return e.dead || null;
	}
	if (e.frozenT > room.time) return true;
	const at = { x: e.x, y: e.y };
	const go = q.move?.(e, dt, q);
	if (e.dead || e.hold !== q) return true;
	if (go && Number.isFinite(go.x) && Number.isFinite(go.y) && (go.x || go.y)) {
		const l = Math.hypot(go.x, go.y);
		return { x: go.x / l, y: go.y / l, speed: go.speed ?? e.speed };
	}
	if (e.dashMotion && distance(at, e) > 48) e.dashMotion.warped = true;
	return true;
}

// #730. A body thrown by a rider: e.toss = { e, h, state, from, until, vx, vy, done, air, side }, a flight and a rise.
// It is not a hold and takes no place of one. Until the end it neither walks, bites nor shoots, for everyone, and the
// same two times go to every screen in the row of the rider. Another move, frost or a fall of the rider ends it at once.
export const thrown = (e, t) => {
	const q = e.toss;
	return q && q.until > t && !e.dead && !e.hold && !(e.frozenT > t) && q.h.st === 0 && q.h.arsenalState === q.state ? q : null;
};

// Room.moveEnemies. true: he is still in the air or on the ground.
export function tossed(room, e) {
	const now = room.time, q = thrown(e, now);
	if (!q) {
		e.toss = null;
		return false;
	}
	const k = Math.min(1, (now - q.from) / q.air), done = k * (2 - k);
	const x = e.x + q.vx * (done - q.done), y = e.y + q.vy * (done - q.done);
	// Never through a player: he falls short instead.
	for (const o of room.heroes.values()) if (o.st === 0 && !o.offline && Math.hypot(x - o.x, y - o.y) < Math.min(40, Math.hypot(e.x - o.x, e.y - o.y))) q.vx = q.vy = 0;
	if (q.vx || q.vy) {
		e.x = x;
		e.y = y;
	}
	q.done = done;
	return true;
}

// Both body contact checks. The early one runs along a dash with its own clock.
export const harmless = (e, t = 0) => !!e.hold?.calm || !!thrown(e, t);

// A flight for move(): from here to there in `seconds`, ending in release or in `then`.
export function flight(e, to, seconds, then) {
	const from = { x: e.x, y: e.y };
	let t = 0;
	return (body, dt) => {
		t = Math.min(1, t + dt / seconds);
		body.x = from.x + (to.x - from.x) * t;
		body.y = from.y + (to.y - from.y) * t;
		if (t >= 1) then ? then(body) : release(body);
	};
}

// No body may land on a living player. Shifts the point aside, away from the nearest hero.
export function clearOfHeroes(room, p, gap = 60) {
	let { x, y } = p;
	for (let i = 0; i < 2; i++) for (const h of room.heroes.values()) {
		if (h.st !== 0 || h.offline) continue;
		const dx = x - h.x, dy = y - h.y, d = Math.hypot(dx, dy);
		if (d >= gap) continue;
		const ux = d > .01 ? dx / d : 1, uy = d > .01 ? dy / d : 0;
		x = h.x + ux * gap;
		y = h.y + uy * gap;
	}
	return { x, y };
}

// The hero rides something. `speed` multiplies walking on both sides, `glide` keeps going without keys
// and limits the turn to `turn` degrees a second. Vaulting is separate: h.vaultUntil.
// #730 `gallop`: on a horse, 1 or -1 is the hand with the sword. The ground slows it as usual and any move may still seat him.
export function mount(room, h, seconds, { speed = 1, glide = false, turn = 480, gallop = false, from = 0 } = {}) {
	return h.mount = { speed, until: room.time + seconds, glide, turn, gallop, from };
}
export const mounted = (h, t) => (h.mount && h.mount.until > t && h.st === 0 ? h.mount : null);
export const carried = (h, t) => { const m = mounted(h, t); return m?.gallop ? null : m; };
// Packets of the last steps still arrive after the end, the allowance outlives the ride.
export const mountSpeed = (h, t) => (h.mount && h.mount.until + .3 > t ? h.mount.speed : 1);
export const mountRow = (h, t) => {
	const m = mounted(h, t);
	return m ? [Math.round(m.speed * 100), Math.round(m.until * 100), +m.glide, m.turn, ...(m.gallop ? [m.gallop < 0 ? -1 : 1, Math.round(m.from * 100)] : [])] : null;
};
