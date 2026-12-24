// #687. The pink flask makes the pack the size of a boot. The small ones never notice it,
// catch up and trot in two files beside the hero: turn into a file and crush them. With the
// second card the first crunch blows the hero up, and ordinary bodies go under the boot too.
import { distance, position, round } from './smithy-native.js';
import { effectSource, count, later } from './arsenal-effects.js';
import { frighten, ordinary } from './evo-common.js';
import { hold, heldBy, loose, release, releaseAll } from './evo-puppet.js';

const LIFE = 5, SPLASH = 104, MOST = 10, SIZE = .5;
const CATCH = 340, FILE = 64, STEP = 26, AHEAD = 20;
const FEAR = 130, SCURRY = 95, FALL = .35, BOOT = 34;
const PAUSE = 2, PAUSE_GIANT = 4, BREATH = 1, CLEAR = 120, DAZED = .8;
const GROWTH = 2.2, MORE = .5, LONGEST = 5, SOLE = 58, FLAT = .6;
const RECOIL = .6; // a big body that got the boot does not bite for a while
const FRIGHT = .35, NERVE = .9; // a start and a frozen moment, so the boot catches up
export const TINY = 'tiny';
export const CALM = 0, PANIC = 1, DOWN = 2, TIRED = 3, GOLD = 4;

const segment = (p, a, b) => {
	const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
};
const alive = o => o.st === 0 && !o.offline;

export const tinyState = () => ({ pinkAt: 0, list: [], kids: [], next: 1, dir: { x: 1, y: 0 }, still: 0, streak: 0, crushedAt: -9, giant: null, flats: [], from: new Map(), walked: 0, show: 0 });

export const pinkReady = (c, m) => c.room.time >= m.pinkAt && !m.giant && !m.list.length && !m.kids.length;

// Own potions wait for the return to full size, the boot and the friends do not.
const owed = h => (who, src) => who === h && src?.arsenalEffect !== 'alchemistTiny';

export function splash(c, m, spot) {
	later(c, .24, () => {
		const { room, h, area } = c;
		if (h.arsenalState !== c.s || c.s.evo?.tiny !== m) return;
		const r = SPLASH * area, now = room.time, bodies = [];
		let big = null;
		for (const e of room.grid.query(spot.x, spot.y, r + room.maxEnemyR, [])) {
			if (e.dead || distance(spot, e) > r + .5 * e.r) continue;
			if (!e.hold && loose(e, now)) bodies.push(e);
			else if (!e.hold && !e.outpost && !e.caravan && (!big || e.hp > big.hp)) big = e;
		}
		bodies.sort((a, b) => distance(spot, a) - distance(spot, b));
		for (const e of bodies.slice(0, MOST)) shrink(c, m, e);
		if (big) m.kids.push({ id: m.next++, of: big, type: big.type, x: big.x, y: big.y, until: now + LIFE, born: now, mood: CALM, side: 0, slot: 0 });
		room.fx.push(['forgefx', h.pid, 20, round(spot.x), round(spot.y), round(r), m.list.length + m.kids.length]);
		if (!m.list.length && !m.kids.length) m.pinkAt = now + .5;
	});
}

function shrink(c, m, e) {
	const { room, h } = c, now = room.time, body = { e, r: e.r, born: now, mood: CALM, side: 0, slot: 0, x: e.x, y: e.y };
	const q = hold(room, h, e, TINY, LIFE, {
		any: true, ghost: true, debt: owed(h), data: body,
		move(o, dt, hold) {
			trot(c, m, o, body, dt, hold.until - room.time);
			if (hold.until - room.time > dt * 2 || room.time - body.born > LIFE + 2) return;
			// Nobody swells up under the feet of a player.
			for (const p of room.heroes.values()) if (alive(p) && distance(p, o) < CLEAR) hold.until = room.time + .1;
		},
		end: (o, why) => regrow({ ...c, m: { tiny: m } }, o, body, why),
	});
	if (!q) return;
	e.r = body.r * SIZE;
	m.list.push(body);
	count(h, 'alchemistTiny');
}

// A golden wave turns a small one into a coin-sized statue, still good for the boot.
export function statuette(e, h, until) {
	const q = heldBy(e, h, TINY);
	if (!q) return false;
	q.data.gold = until;
	return true;
}

// Back to the full size. Whoever survives his own debt sits down in surprise.
export function regrow(c, e, body, why) {
	const { room, h } = c, m = c.m.tiny;
	e.r = body.r;
	if (m) m.list = m.list.filter(q => q !== body);
	if (why === 'lost' || e.dead) return;
	room.fx.push(['forgefx', h.pid, 22, round(e.x), round(e.y), round(e.r)]);
	if (hold(room, h, e, 'dazed', DAZED, { any: true, debt: false })) m?.flats.push({ id: e.id, end: room.time + DAZED, kind: 1 });
}

// Shared by a shrunk enemy and by the small copy that bounces off a big one.
function trot(c, m, o, q, dt, left) {
	const { room, h } = c, now = room.time;
	let boot = null, d = FEAR;
	for (const p of room.heroes.values()) {
		const v = m.from.get(p.pid)?.v;
		if (!alive(p) || !v) continue;
		const x = o.x - p.x, y = o.y - p.y, l = Math.hypot(x, y) || 1;
		if (l < d && (v.x * x + v.y * y) / l > .5) { d = l; boot = { x: x / l, y: y / l, v }; }
	}
	if (q.gold > now) { q.mood = GOLD; return; }
	if (q.down > now) return;
	if (boot) {
		if (q.mood !== PANIC) q.scare = now;
		q.mood = PANIC;
		q.calm = now + .35;
		// One of three trips over once.
		if (!q.fell && q.odd && now - q.scare > .16) { q.fell = true; q.down = now + FALL; q.mood = DOWN; return; }
		const side = boot.v.x * boot.y - boot.v.y * boot.x > 0 ? 1 : -1;
		const x = boot.x * .8 - boot.v.y * side * .5, y = boot.y * .8 + boot.v.x * side * .5, l = Math.hypot(x, y) || 1;
		o.x += x / l * SCURRY * dt;
		o.y += y / l * SCURRY * dt;
		return;
	}
	if (q.calm > now) return;
	if (left < BREATH) {
		q.mood = TIRED;
		const x = o.x - h.x, y = o.y - h.y, l = Math.hypot(x, y) || 1;
		if (l < CLEAR + 20) { o.x += x / l * 200 * dt; o.y += y / l * 200 * dt; }
		return;
	}
	q.mood = CALM;
	let to;
	if (m.still > .2) {
		const a = now * 1.6 + q.slot * 2.4 + (q.side > 0 ? 1.2 : 0);
		to = { x: h.x + Math.cos(a) * FILE, y: h.y + Math.sin(a) * FILE };
	} else {
		const ahead = AHEAD - STEP * q.slot, side = q.side * (FILE + (q.slot % 2) * 9);
		to = { x: h.x + m.dir.x * ahead - m.dir.y * side, y: h.y + m.dir.y * ahead + m.dir.x * side };
	}
	const x = to.x - o.x, y = to.y - o.y, l = Math.hypot(x, y) || 1, step = Math.min(l, CATCH * dt);
	o.x += x / l * step;
	o.y += y / l * step;
}

// Two even files. A body takes the side it is already on.
function files(m, h) {
	const n = [0, 0];
	for (const q of [...m.list, ...m.kids]) {
		const o = q.e ?? q;
		if (!q.side) {
			const right = m.dir.x * (o.y - h.y) - m.dir.y * (o.x - h.x) > 0 ? 1 : 0;
			const k = Math.abs(m.sides?.[0] - m.sides?.[1]) > 1 ? +(m.sides[1] < m.sides[0]) : right;
			q.side = k ? 1 : -1;
			q.odd = (q.e?.id ?? q.id) % 3 === 0;
		}
		q.slot = n[q.side > 0 ? 1 : 0]++;
		m.sides = n;
	}
}

function crunch(c, m, o, big, q = null) {
	const { room, h } = c, now = room.time;
	m.streak = now - m.crushedAt < .8 ? m.streak + 1 : 0;
	m.crushedAt = now;
	m.show = now + 1.6;
	room.fx.push(['forgefx', h.pid, big ? 24 : 21, round(o.x), round(o.y), o.type, Math.min(m.streak, 20), Number(o.gold > now || q?.gold > now)]);
	count(h, big ? 'trample' : 'crush');
}

function grow(c, m) {
	const { room, h } = c, now = room.time;
	if (!c.b.alchemistGiant) return;
	if (m.giant && m.giant.until > now) m.giant.until = Math.min(m.giant.from + LONGEST, m.giant.until + MORE);
	else {
		m.giant = { from: now, until: now + GROWTH, hits: new Map(), fear: new Map() };
		room.fx.push(['forgefx', h.pid, 30, round(h.x), round(h.y)]);
		count(h, 'alchemistGiant');
	}
}

// The boot takes exactly what is left of a small one, no multipliers: the number and the results of the run stay true.
function squash(room, e, p, src) {
	for (let i = 0; i < 4 && !e.dead; i++) room.hurtEnemy(e, e.hp + .5, p, { ...src, smithy: undefined, raw: true });
}

function boots(c, m) {
	const { room, h } = c, src = effectSource(c.src, 'alchemistTiny');
	for (const p of room.heroes.values()) {
		const old = m.from.get(p.pid)?.at;
		if (!alive(p) || !old || distance(old, p) < .5 || distance(old, p) > 120) continue;
		for (const q of m.list.slice()) {
			const e = q.e;
			if (e.dead || segment(e, old, p) > BOOT) continue;
			squash(room, e, p, src);
			if (!e.dead) continue;
			crunch(c, m, e, false, q);
			if (p === h) grow(c, m);
		}
		for (const k of m.kids.slice()) {
			if (segment(k, old, p) > BOOT) continue;
			m.kids = m.kids.filter(q => q !== k);
			crunch(c, m, k, false);
			if (!k.of.dead) {
				room.hurtEnemy(k.of, c.power * 1.3, p, src);
				room.fx.push(['forgefx', h.pid, 23, round(k.of.x), round(k.of.y), round(k.of.r)]);
			}
			if (p === h) grow(c, m);
		}
	}
}

// A shieldbearer looks like the rest of the crowd and goes flat like it, the shield is no use under a boot.
const bearer = e => e.ai === 'shield' && !e.elite && !e.champion && !e.chain;

function trample(c, m, old) {
	const { room, h } = c, now = room.time, g = m.giant, d = distance(old, h);
	if (!g) return;
	if (now >= g.until) {
		m.giant = null;
		m.pinkAt = now + PAUSE_GIANT;
		m.shrunkAt = now;
		m.show = now + .6;
		room.fx.push(['forgefx', h.pid, 31, round(h.x), round(h.y)]);
		return;
	}
	if (d < .5) return;
	m.walked += d;
	if (m.walked > 46) {
		m.walked = 0;
		room.fx.push(['forgefx', h.pid, 32, round(h.x), round(h.y)]);
	}
	const src = effectSource(c.src, 'alchemistGiant');
	for (const e of room.grid.query(h.x, h.y, 140 + room.maxEnemyR, [])) {
		if (e.dead || heldBy(e, h, TINY) || e.outpost || e.caravan) continue;
		const l = segment(e, old, h), shield = bearer(e), plain = shield || loose(e, now);
		if (plain && l > SOLE && (h.x - old.x) * (e.x - h.x) + (h.y - old.y) * (e.y - h.y) > 0 && !(g.fear.get(e.id) > now)) {
			g.fear.set(e.id, now + NERVE);
			frighten(room, e, FRIGHT);
		}
		if (l > SOLE + (plain ? 0 : e.r * .6) || g.hits.get(e.id) > now) continue;
		g.hits.set(e.id, now + (plain ? FLAT - .1 : .35)); // a pancake still under the boot is pressed again before it gets up
		if (!plain) {
			room.hurtEnemy(e, c.power * .3, h, src);
			// Its marked attacks go on as usual, only the plain touch is off.
			if (!e.boss && !e.bk && e.bs !== 'aim' && e.bs !== 'dash' && !(e.windT > 0)) e.pikeUntil = now + RECOIL;
			continue;
		}
		if (e.hold) release(e, 'lost');
		room.hurtEnemy(e, c.power * 1.6 / (shield ? room.shieldMul(e, h) : 1), h, src);
		if (e.dead) { crunch(c, m, e, true); grow(c, m); continue; }
		if (shield) {
			e.bs = 'rest'; // a charge in progress is over
			e.bt = FLAT;
			e.windT = 0;
			room.stun(e, FLAT);
		}
		e.pikeUntil = now + FLAT + .15;
		if (shield || hold(room, h, e, 'flat', FLAT, { any: true, debt: false })) m.flats.push({ id: e.id, end: now + FLAT, kind: 0 });
	}
}

export function stepTiny(c, m, dt, old) {
	const { room, h } = c, now = room.time;
	const moved = distance(old, h);
	if (moved > .5) {
		m.still = 0;
		const k = Math.min(1, dt / .3), x = m.dir.x + ((h.x - old.x) / moved - m.dir.x) * k, y = m.dir.y + ((h.y - old.y) / moved - m.dir.y) * k, l = Math.hypot(x, y);
		m.dir = l > .05 ? { x: x / l, y: y / l } : { x: (h.x - old.x) / moved, y: (h.y - old.y) / moved };
	} else m.still += dt;
	const busy = m.list.length || m.kids.length;
	m.list = m.list.filter(q => !q.e.dead && heldBy(q.e, h, TINY));
	if (m.flats.length) m.flats = m.flats.filter(q => q.end > now);
	files(m, h);
	for (const k of m.kids) trot(c, m, k, k, dt, k.until - now);
	m.kids = m.kids.filter(k => {
		if (k.until > now && !k.of.dead) return true;
		room.fx.push(['forgefx', h.pid, 22, round(k.x), round(k.y), 10]);
		return false;
	});
	boots(c, m);
	trample(c, m, old);
	if (busy && !m.list.some(q => !q.e.dead) && !m.kids.length) m.pinkAt = Math.max(m.pinkAt, now + PAUSE);
	for (const p of room.heroes.values()) {
		const q = m.from.get(p.pid), at = position(p), l = q ? distance(q.at, at) : 0;
		m.from.set(p.pid, { at, v: l > .5 && l < 120 ? { x: (at.x - q.at.x) / l, y: (at.y - q.at.y) / l } : null });
	}
}

export function dropTiny(h) {
	for (const key of [TINY, 'dazed', 'flat']) releaseAll(h, key, 'lost');
}

export const tinyExtra = (m, now) => [
	m.list.filter(q => !q.e.dead).flatMap(q => [q.e.id, round(q.born * 100), q.mood, q.e.type]),
	m.kids.map(k => [k.id, round(k.x), round(k.y), k.type, k.mood, round(k.born * 100)]),
	m.giant ? [round(m.giant.from * 100), round(m.giant.until * 100)] : m.shrunkAt > now - .5 ? [0, round(m.shrunkAt * 100)] : 0,
	m.flats.filter(q => q.end > now).flatMap(q => [q.id, round(q.end * 100), q.kind]),
];
export const tinyBusy = (m, now) => m.list.length || m.kids.length || m.giant || m.flats.length || m.show > now;
