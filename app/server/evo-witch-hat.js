// #687 «Шляпа». Run close by an enemy: the living hat jumps onto him, his own take him for the
// witch, chase him and pile up. Big ones only get bitten: nobody follows them.
import { distance, point, round } from './smithy-native.js';
import { inTechniqueDash } from './mobility.js';
import { castLamp, count, effectSource } from './arsenal-effects.js';
import { brute, ordinary } from './evo-common.js';
import { heldBy, hold, owedTo, pass, release } from './evo-puppet.js';
import { gather, light, thickest, tumble, winged } from './evo-witch-tumble.js';
import { TOAD, hatch } from './evo-witch-toad.js';

export const HAT = {
	gap: 60, dash: 90, big: 90, fly: .16, run: 158, leash: 250, call: 280, join: 130, pack: 12, most: 15,
	early: 1.2, late: 2.3, leap: .24, brawl: .8, home: .5, pause: .8, bite: 1.6, ally: 120,
};
const cs = t => round(100 * t);

export function hat(c, dt, old, api) {
	const { room, h, s } = c, now = room.time, q = s.witchHat ??= { st: 0, ready: now };
	if (q.st) c = castLamp(c, q.lamp);
	if (q.st === 0) {
		if (now >= q.ready && s.still <= .15) aimHat(c, q, old, api);
	} else if (q.st === 2) run(c, q, dt);
	else if (q.st === 3) {
		if (now >= q.until) burst(c, q);
	} else if (q.st === 4) {
		if (now >= q.until) s.witchHat = { st: 0, ready: now + HAT.pause };
	} else if (q.st === 5) bite(c, q);
}

function aimHat(c, q, old, api) {
	const { room, h, s } = c, now = room.time, gap = inTechniqueDash(h) ? HAT.dash : HAT.gap;
	let foe = null, big = null, near = Infinity, wide = Infinity;
	for (const e of api.nearLine(room, old, h, HAT.big)) {
		if (e.dead || e.hold || e.outpost || e.caravan) continue;
		const d = api.edge(old, h, e) - e.r;
		if (ordinary(e, now)) {
			// The joke needs legs under the brim: a bat or a wisp only when it is alone.
			const cost = d + (winged(e) ? 200 : 0);
			if (d < gap && cost < near) { near = cost; foe = e; }
		} else if ((e.boss || e.elite || e.champion || e.ai) && d < HAT.big && d < wide && !(e.immuneT > now)) { wide = d; big = e; }
	}
	const from = { x: h.x, y: h.y };
	if (foe && hold(room, h, foe, 'hat', 9, { ghost: true, move: flee(c) })) {
		s.witchHat = { st: 2, lamp:c.lamp, foe, from, start: now, hit: now + HAT.fly, chase: new Set(), scan: 0, a: Math.atan2(foe.y - h.y, foe.x - h.x), home: { x: foe.x, y: foe.y } };
		foe.hold.data = { hat: s.witchHat };
		recruit(c, s.witchHat, HAT.call, HAT.pack);
		count(h, 'witchHat');
	} else if (!foe && big) {
		s.witchHat = { st: 5, lamp:c.lamp, foe: big, from, start: now, hit: now + HAT.fly, n: 0 };
		count(h, 'witchHat');
	}
}

// The victim runs blind: away from the witch first, then in a wide bend through the thick of his own.
function flee(c) {
	const { room, h, s } = c;
	return (e, dt, hold) => {
		const q = hold.data?.hat, now = room.time;
		if (!q || now < q.hit) return;
		const age = now - q.hit, evo = s.evo;
		let want = q.a;
		if (evo && distance(e, evo) < 320) {
			if (distance(e, evo) < 26) return; // «behind her»: the pack catches him by the double
			want = Math.atan2(evo.y - e.y, evo.x - e.x);
		} else if (age > .35) {
			if (!(q.look > now)) { q.look = now + .3; q.to = thickest(room, q.home, HAT.leash); }
			if (distance(e, q.home) > HAT.leash) want = Math.atan2(q.home.y - e.y, q.home.x - e.x);
			else if (q.to && distance(q.to, e) > 50) want = Math.atan2(q.to.y - e.y, q.to.x - e.x);
			else want = q.a + 1.2;
		}
		for (const p of room.heroes.values()) if (p.st === 0 && !p.offline) {
			const d = distance(p, e), keep = p === h ? 90 : HAT.ally + 60;
			if (d < keep) want = Math.atan2(e.y - p.y, e.x - p.x);
		}
		const turn = Math.atan2(Math.sin(want - q.a), Math.cos(want - q.a));
		q.a += Math.max(-5.5 * dt, Math.min(5.5 * dt, turn));
		const to = point(e, q.a + Math.sin(now * 13) * .5, HAT.run * dt);
		e.x = to.x;
		e.y = to.y;
	};
}

function recruit(c, q, r, most) {
	const { room, h } = c, now = room.time, near = [];
	for (const e of room.grid.query(q.foe.x, q.foe.y, r + room.maxEnemyR, [])) {
		if (e === q.foe || e.hold || !ordinary(e, now) || distance(e, q.foe) > r) continue;
		if ([...room.heroes.values()].some(p => p !== h && p.trait.taunt && p.st === 0 && distance(p, e) < p.trait.taunt)) continue;
		near.push(e);
	}
	near.sort((a, b) => distance(a, q.foe) - distance(b, q.foe));
	for (const e of near) {
		if (q.chase.size >= most) break;
		// They notice one after another: the nearest first.
		const wake = now + (q.chase.size ? .1 + Math.min(.45, distance(e, q.foe) / 420) : .05);
		if (hold(room, h, e, 'chase', 6, { move: (b) => {
			const d = distance(b, q.foe);
			if (room.time < wake || d < b.r + q.foe.r * .4) return;
			return { x: q.foe.x - b.x, y: q.foe.y - b.y, speed: Math.min(178, Math.max(110, b.speed * 2.2)) };
		} })) q.chase.add(e);
	}
	count(h, 'hatChase', q.chase.size - (q.counted ?? 0));
	q.counted = q.chase.size;
}

function run(c, q, dt) {
	const { room, h, s, power, src } = c, now = room.time, age = now - q.hit;
	const worn = !q.foe.dead && (heldBy(q.foe, h, 'hat') || heldBy(q.foe, h, 'thief'));
	for (const e of q.chase) if (e.dead || !heldBy(e, h, 'chase')) q.chase.delete(e);
	if (!worn) return leave(c, q);
	if (age < 0) return;
	if (now >= q.scan) { q.scan = now + .12; recruit(c, q, HAT.join, HAT.most); }
	if (heldBy(q.foe, h, 'thief')) return; // he rides the broom, his pack runs behind
	let close = 0;
	for (const e of q.chase) if (distance(e, q.foe) < 48) close++;
	const ally = [...room.heroes.values()].some(p => p !== h && p.st === 0 && !p.offline && distance(p, q.foe) < 200);
	if (!q.now && (age < HAT.early || (close < 4 && age < HAT.late) || (ally && age < HAT.late + 1))) return;
	if (!q.chase.size) {
		tumble(c, q.foe, { x: Math.cos(q.a), y: Math.sin(q.a) }, 40, .6, power * 1.5, effectSource(src, 'witchHat'));
		return leave(c, q);
	}
	const at = { x: q.foe.x, y: q.foe.y }, heap = [q.foe];
	gather(c, q.foe, at, .05, HAT.brawl + 2, 1, 'heap');
	let i = 0;
	for (const e of q.chase) {
		if (distance(e, at) > 170) { release(e); continue; }
		const a = i++ * 2.4;
		if (gather(c, e, point(at, a, 10 + i % 3 * 7), HAT.leap, HAT.brawl + 2, 1, 'heap')) heap.push(e);
	}
	s.witchHat = { st: 3, lamp: q.lamp, ...at, heap, until: now + HAT.brawl };
	count(h, 'hatBrawl');
}

function burst(c, q) {
	const { room, h, s, power, area } = c, src = effectSource(c.src, 'witchHat');
	const n = q.heap.length;
	q.heap.forEach((e, i) => {
		if (e.dead || !heldBy(e, h, 'heap')) return;
		const a = i / n * Math.PI * 2 + .3, blow = power * (i ? .7 : 2.5);
		if (brute(e)) {
			release(e);
			room.hurtEnemy(e, blow, h, src);
		} else tumble(c, e, { x: Math.cos(a), y: Math.sin(a) * .8 }, 62 + i % 3 * 20, .6, blow, src);
	});
	room.breakAround(q.x, q.y, 80 * area, h);
	room.fx.push(['forgefx', h.pid, 21, round(q.x), round(q.y), n]);
	leave(c, q, q);
}

// The hat finds the way home by itself. What crawls from under it stays.
function leave(c, q, at = q.foe) {
	const { room, h, s, b } = c;
	for (const e of q.chase ?? []) if (heldBy(e, h, 'chase')) release(e);
	if (heldBy(q.foe ?? {}, h, 'hat')) release(q.foe);
	// The toad crawls out first, then the hat takes off.
	s.witchHat = { st: 4, x: at.x, y: at.y, until: room.time + HAT.home + (b.witchToad ? TOAD.out : 0) };
	if (b.witchToad) hatch(c, at);
}

function bite(c, q) {
	const { room, h, power, src } = c, e = q.foe, age = room.time - q.hit;
	if (e.dead || distance(e, h) > 900) return leave(c, q);
	if (q.n < 3 && age >= .25 + q.n * .45) {
		q.n++;
		room.hurtEnemy(e, power * .7, h, effectSource(src, 'witchHat'));
		count(h, 'hatBite');
	}
	if (age >= HAT.bite) leave(c, q);
}

// [0, ready] on the head · [2, victim, from x, from y, landing, ...pack] · [3, x, y, until] the heap ·
// [4, x, y, until] flies home · [5, victim, from x, from y, landing] bites a big one
export function hatRow(s) {
	const q = s.witchHat;
	if (!q) return 0;
	if (q.st === 0) return [0, cs(q.ready)];
	if (q.st === 2) return [2, q.foe.id, round(q.from.x), round(q.from.y), cs(q.hit), ...[...q.chase].map(e => e.id)];
	if (q.st === 5) return [5, q.foe.id, round(q.from.x), round(q.from.y), cs(q.hit)];
	return [q.st, round(q.x), round(q.y), cs(q.until)];
}
