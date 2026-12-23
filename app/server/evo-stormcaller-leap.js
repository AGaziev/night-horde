// #694 «Чехарда» and «Эстафета». Her own bolt plays leapfrog. A loop on the run winds it up and sends it skipping over
// the heads of the pursuit for as long as she keeps turning, a straight course makes it slam into the thickest heap.
import { angle, distance, point, position, round } from './smithy-native.js';
import { count, effectSource, later } from './arsenal-effects.js';
import { big, crowd, hurt, lead, mine, noise, pose, POSE, tell, toss, trip } from './evo-stormcaller-kit.js';
import { release } from './evo-puppet.js';

// What starts it is a loop or a sharp about-turn, more than any single key makes: dodging must not set it off by itself.
const START = 100 * Math.PI / 180, FULL = 135 * Math.PI / 180, WINDOW = 1.4, KEYS = 12 * Math.PI / 180;
const BEAT = .15, FAST = .09, LEAP = 210, GAP = 62, PACK = 2; // seconds a hop, how far, the spacing that reads as a leap, how many it takes
const SURE = .42, LEAST = 2, LONG = 3.2, BOUNCE = .36; // up and back down on the same boss
const REST = .55, NEAR = 170; // a head can take the next leap after this long, how far from her the game stays
const SLAM = .17, SEE = 200, SIT = .85;
const RUN = 330, LEGS = 9, LIFE = 7, PASS = 340, CALL = 400, WARM = .1, CARRY = .42;

// She runs on while the bolt is in the air: what starts well inside the screen also ends on it.
const near = (e, h, slack = 0) => Math.abs(e.x - h.x) < 430 + slack && Math.abs(e.y - h.y) < 190 + slack;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const taken = e => e.outpost || e.caravan;

// The course is read off the walked path, never off the look: movement arrives in 15 Hz steps.
function course({ h, room, s }, len) {
	const v = s.stormCourse ??= { ...position(h), a: null, turns: [] }, now = room.time;
	while (v.turns.length && v.turns[0].t < now - WINDOW) v.turns.shift();
	if (len > .01 && distance(v, h) >= 10) {
		const a = angle(v, h);
		if (v.a !== null) v.turns.push({ t: now, d: wrap(a - v.a) });
		v.a = a;
		v.x = h.x;
		v.y = h.y;
	}
	return v;
}
// Which way she has turned since then (-1 or 1), 0 for a straight course.
function bent(v, since, least) {
	let sum = 0;
	for (let i = v.turns.length - 1; i >= 0 && v.turns[i].t >= since; i--) if (Math.abs(sum += v.turns[i].d) >= least) return Math.sign(sum);
	return 0;
}
// How much of the loop is done and which way, -1 to 1. Three keys in a row close it, two do not: it must not
// promise what will not come. It unwinds as soon as she runs straight.
function wound(v, now) {
	let sum = 0, most = 0;
	for (let i = v.turns.length - 1; i >= 0; i--) if (Math.abs(sum += v.turns[i].d) > Math.abs(most)) most = sum;
	return Math.max(-1, Math.min(1, most / FULL)) * Math.max(0, Math.min(1, (.55 - now + lastTurn(v)) / .35));
}
// The moment of the last real change of course: the slam is counted from it, so it comes right after she straightens up.
const lastTurn = v => v.turns.findLast(o => Math.abs(o.d) > .05)?.t ?? 0;

const fresh = (c, e) => !e.dead && !e.hold && !taken(e) && !(e.immuneT > c.room.time);
// Someone who sits after an earlier leap will do when nobody is left standing: the game lasts as long as she turns.
const again = (c, e) => !e.dead && [POSE.step, POSE.toss].includes(pose(e, c.h)) && !(e.stormLeap > c.room.time - REST);

// The next head: about a leap away and round her the way she turns, so the bolt visibly follows her hand.
function next(c, q, from) {
	const { room, h } = c, now = room.time, reach = q.n ? LEAP * Math.sqrt(c.area) : Math.min(260, c.k.range);
	let best = null, top = Infinity;
	for (const e of crowd(room, from, reach)) {
		const d = distance(from, e);
		const old = !fresh(c, e);
		if ((e === q.last && !big(e)) || d > reach + e.r || (old && !again(c, e))) continue;
		if (!near(e, h)) continue;
		let v = q.n ? Math.abs(d - GAP) : d;
		if (q.n && q.way !== null) v += 16 * (1 - Math.cos(angle(from, e) - q.way));
		if (q.n) v += 42 * (1 - Math.cos(angle(from, e) - angle(h, from) - q.side * Math.PI / 2));
		// It plays around her, in the middle of the screen.
		v += .6 * Math.max(0, distance(e, h) - NEAR) + (old ? 120 : 0);
		if (e === q.last) v += 200;
		else if (e.boss || e.elite) v -= 60;
		if (v < top) {
			top = v;
			best = e;
		}
	}
	return best;
}

function aimed(c, q, e, from) {
	const now = c.room.time, rate = c.k.rate * c.k.tempo * 1.09;
	const time = q.n && e === q.last ? Math.max(.16, BOUNCE / rate) : q.n ? Math.max(FAST, BEAT / rate) : Math.max(.07, Math.min(.2, distance(from, e) / 1500));
	q.hop = { e, at: now, until: now + time };
	q.way = distance(from, e) > 4 ? angle(from, e) : q.way;
	put(q, e, q.hop.until);
}
const put = (q, p, t, kind = 0) => {
	q.path.push({ id: p.id ?? 0, x: p.x, y: p.y, t, kind });
	if (q.path.length > 8) q.path.shift();
};

function start(c, side) {
	const { room, h, s } = c, now = room.time;
	const q = { at: now, n: 0, side, tip: position(h), way: null, last: null, path: [], hop: null, slam: null, turn: now, idle: 0, first: null, casts: 0, volleys: [{ src: null, power: c.power * .6, left: 1, seen: new Set() }] };
	const r = s.stormRelay, runner = r && carrier(c, r);
	const seen = runner && !early(c, r) && distance(h, runner) < CALL && Math.abs(runner.y - h.y) < 300;
	const e = seen ? runner : next(c, q, h);
	// A single straggler is no pursuit: the ordinary bolt deals with them.
	if (!e || (e !== runner && !big(e) && crowd(room, h, 260).filter(o => (fresh(c, o) || again(c, o)) && distance(o, h) < 260).length < PACK)) return;
	put(q, h, now);
	aimed(c, q, e, h);
	q.called = e === runner;
	s.stormcallerLeap = q;
}

// Her ordinary bolts do not stop while the game is on, they go into it: a volley charges the next three heads with
// its full blow and all her cards, just as the ordinary chain strikes three. The leaps between them are a bonus.
export function load(c, src) {
	const q = c.s.stormcallerLeap;
	q.casts++;
	q.volleys.push({ src, power: c.power * c.mul, left: 3, seen: new Set() });
	if (q.volleys.length > 4) q.volleys.shift();
}

// Squashed under the spark, springs up with the knees at the chin and sits down.
function stamp(c, q, e) {
	const { room, h } = c, now = room.time;
	const rare = e.hold ? .25 : big(e) ? .15 : .45;
	const full = q.volleys.find(v => !v.seen.has(e));
	q.last = e;
	const src = full ? full.src ?? c.leapSrc(e) : effectSource(c.src, 'stormcallerLeap'), dmg = full ? full.power : c.power * rare;
	if (full) {
		full.seen.add(e);
		if (!--full.left) q.volleys.splice(q.volleys.indexOf(full), 1);
	}
	e.stormLeap = now;
	if (big(e)) {
		room.hurtEnemy(e, dmg, h, src);
		if (!e.dead && !e.boss) room.slowEnemy(e, .4, .6, h);
		tell(c, 10, e.x, e.y, e.id);
	} else {
		lead(c, e, POSE.step, .4 + SIT, { v: q.n });
		room.hurtEnemy(e, dmg, h, src);
	}
	q.first ??= e;
	q.n++;
	count(h, 'stormcallerLeap');
	noise(c, 'wire', e.x, e.y, e.x + 1, e.y, 1);
}

// The thickest heap near the spark. Those already down count too, the slam throws them up again.
function heap(c, from) {
	const { room, h } = c, all = crowd(room, from, SEE).filter(e => !e.dead && !taken(e) && near(e, h));
	let best = null, most = 0;
	for (const e of all.slice(0, 40)) {
		if (distance(e, from) > SEE) continue;
		let n = e.boss ? 6 : 0;
		for (const o of all) if (distance(o, e) < 75) n += fresh(c, o) ? 1 : .6;
		if (n > most) {
			most = n;
			best = e;
		}
	}
	return best;
}

function slam(c, q) {
	const { room, h, b, s } = c, at = q.slam, r = (44 + 5 * Math.min(12, q.n)) * c.area;
	const list = crowd(room, at, r).filter(e => !e.dead && !taken(e) && distance(e, at) < r + e.r * .5).sort((x, y) => distance(x, at) - distance(y, at));
	// A runner who has not handed it over yet keeps the baton, nobody new is picked.
	const old = s.stormRelay && carrier(c, s.stormRelay), kept = !!old && early(c, s.stormRelay);
	let i = 0, runner = null;
	for (const e of list) {
		if (big(e)) {
			hurt(c, e, .6, 'stormcallerLeap');
			if (!e.dead && !e.boss) room.slowEnemy(e, .4, 1, h);
			tell(c, 10, e.x, e.y, e.id);
			continue;
		}
		if (e.hold && ![POSE.step, POSE.hop, POSE.flat].includes(pose(e, h))) continue;
		if (b.stormcallerRelay && !runner && !kept && distance(e, at) < 60) {
			runner = e;
			continue;
		}
		const a = distance(e, at) > 5 ? angle(at, e) : i * 2.4;
		e.stormLeap = room.time;
		if (toss(c, e, point(at, a, distance(e, at) + 62), .8, .3)) hurt(c, e, .6, 'stormcallerLeap');
		i++;
	}
	room.breakAround(at.x, at.y, r, h);
	tell(c, 11, at.x, at.y, r, i);
	noise(c, 'boom', at.x, at.y, 24, 3);
	count(h, 'stormcallerSlam');
	// Her ordinary upgrades end this long bolt just as they end the short one: the thunder of all its volleys is in the slam.
	const loud = Math.min(6, Math.max(.4, q.casts));
	if (b.special) {
		for (const e of list) if (!e.dead && distance(e, at) < 59 * c.area + e.r * .5) hurt(c, e, .74 * loud, 'special');
		count(h, 'special');
	}
	// Volleys that found no head to leap on come down with the slam.
	for (const v of q.volleys.splice(0)) for (const e of list) {
		if (!v.left) break;
		if (e.dead || v.seen.has(e)) continue;
		v.left--;
		room.hurtEnemy(e, v.power, h, v.src ?? effectSource(c.src, 'stormcallerLeap'));
	}
	const first = q.first;
	// The return stroke comes once for every volley, with all her cards, one right after another.
	const src = c.plainSrc, back = c.power * .7 * Math.min(1, loud);
	if (b.teeth && first) for (let k = 0; k < Math.max(1, loud); k++) later(c, .2 + k * .07, () => {
		if (first.dead) return;
		room.fx.push(['zap', round(at.x), round(at.y), round(first.x), round(first.y)]);
		room.hurtEnemy(first, back, h, src);
		count(h, 'teeth');
	});
	if (!b.stormcallerRelay || kept) return;
	const boss = list.find(e => e.boss);
	// Only one baton at a time: the old one, too far to be called, goes off where it is.
	if (old && !old.boss && old !== runner) burst(c, s.stormRelay, old);
	s.stormRelay = { at: room.time, until: room.time + LIFE, legs: 0, e: null, boss: null, tick: 0 };
	if (runner) baton(c, s.stormRelay, runner);
	else if (boss) Object.assign(s.stormRelay, { boss, until: room.time + 3 });
	else s.stormRelay = null;
}

// ---- the relay: whoever got the last blow grabs the bolt like a baton and runs to hand it over

// He is left to hand it over at least once: a quick next turn plays with the others meanwhile.
const early = (c, r) => !r.boss && !r.legs && c.room.time < r.at + 1.6;
const carrier = (c, r) => (r.boss ? (r.boss.dead ? null : r.boss) : r.e && !r.e.dead && mine(r.e, c.h) && pose(r.e, c.h) === POSE.run ? r.e : null);

// Whoever sits or lies after the bolt will do too: up he gets and runs.
const sits = (c, o) => !o.dead && !o.hold?.ghost && [POSE.step, POSE.hop, POSE.toss, POSE.flat].includes(pose(o, c.h));

function mate(c, r, e) {
	const { h, room } = c;
	let best = null, top = Infinity;
	for (const o of crowd(room, e, PASS)) {
		const d = distance(o, e);
		if (o === e || big(o) || !(fresh(c, o) || sits(c, o)) || d > PASS || (o.stormBaton ?? -9) > room.time - 4) continue;
		if (!near(o, h, 50)) continue;
		// Back through the crowd, away from her, yet not out of sight.
		const far = distance(o, h), v = Math.abs(d - 80) - .35 * Math.min(far, 230) + .6 * Math.max(0, far - 260);
		if (v < top) {
			top = v;
			best = o;
		}
	}
	return best;
}

function baton(c, r, e) {
	const { room, h } = c;
	let t = 0, to = null, look = 0;
	e.stormBaton = room.time;
	r.e = e;
	return lead(c, e, POSE.run, LIFE, { ghost: true, move(b, dt, q) {
		t += dt;
		if (t < WARM) return;
		if (!to || to.dead || (to.hold && !sits(c, to))) {
			if (room.time < look) return;
			look = room.time + .1;
			to = mate(c, r, b);
			r.to = to;
			if (!to) return;
		}
		const d = distance(b, to), go = Math.min(d, RUN * dt);
		q.data.v = +(to.x < b.x);
		if (d > 1) {
			b.x += (to.x - b.x) / d * go;
			b.y += (to.y - b.y) / d * go;
		}
		// Long enough in one pair of hands to be seen.
		if (d - go > 24 || t < CARRY) return;
		const o = to, dx = (b.x - o.x) || 1;
		to = r.to = null;
		r.legs++;
		count(h, 'stormcallerRelay');
		tell(c, 12, o.x, o.y, o.id);
		noise(c, 'wire', o.x, o.y, o.x + 1, o.y, 1);
		if (r.legs < LEGS && baton(c, r, o)) {
			lead(c, b, POSE.flat, 1.1, { v: +(dx > 0) });
			hurt(c, b, 1.1, 'stormcallerRelay');
		} else burst(c, r, b);
	} });
}
function fall(c, e, dx) {
	trip(c, e, 1, dx, 0);
	hurt(c, e, 1.1, 'stormcallerRelay');
}
function burst(c, r, e) {
	c.s.stormRelay = null;
	tell(c, 11, e.x, e.y, 60, 1);
	noise(c, 'boom', e.x, e.y, 24, 3);
	for (const o of crowd(c.room, e, 60)) if (o !== e && fresh(c, o) && !big(o) && distance(o, e) < 60) fall(c, o, o.x < e.x ? -26 : 26);
	fall(c, e, 0);
}

function relay(c, r) {
	const { room } = c, e = carrier(c, r);
	if (!e) c.s.stormRelay = null;
	else if (r.boss) {
		if (room.time >= r.until) c.s.stormRelay = null;
		else if (room.time >= r.tick) {
			r.tick = room.time + .5;
			hurt(c, e, .15, 'stormcallerRelay');
			count(c.h, 'stormcallerRelay');
		}
	} else if (room.time >= r.until - .1) burst(c, r, e);
}

export function step(c, len, api) {
	const { room, h, s, b } = c, now = room.time, v = course(c, len);
	let q = s.stormcallerLeap;
	if (q?.over && now > q.over + .5) q = s.stormcallerLeap = null;
	c.plainSrc = api.sourceFor(c);
	c.leapSrc = e => api.sourceFor(c, x => api.fromImpact({ ...c, p: position(h), a: angle(h, e), kind: 'main', mul: 1, range: c.k.range, target: e }, x));
	if (s.stormRelay) relay(c, s.stormRelay);
	const side = bent(v, now - WINDOW, START);
	s.stormWound = s.still < .1 && (!q || q.over) && now > (s.stormRest ?? 0) ? wound(v, now) : 0;
	if ((!q || q.over) && s.still < .1 && side && now > (s.stormRest ?? 0)) {
		start(c, side);
		if (s.stormcallerLeap !== q) {
			v.turns.length = s.stormWound = 0;
			q = s.stormcallerLeap;
		}
	}
	if (!q || q.over) return;
	const on = bent(v, now - .25, KEYS);
	if (on) {
		q.turn = Math.max(q.turn, lastTurn(v));
		q.side = on;
	}
	if (q.slam) {
		if (now < q.slam.until) return;
		slam(c, q);
		q.over = now;
		// The next one takes a loop of its own.
		v.turns.length = 0;
		s.stormRest = now + .3;
		return;
	}
	if (q.hop) {
		const { until } = q.hop;
		if (now < until) return;
		// The baton may have changed hands on the way: the bolt comes to whoever has it now.
		const e = (q.called && s.stormRelay && carrier(c, s.stormRelay)) || q.hop.e;
		q.tip = position(e);
		// The body went on while the spark was in the air.
		Object.assign(q.path.at(-1), q.tip);
		q.hop = null;
		if (q.called) {
			q.called = false;
			const r = s.stormRelay;
			if (r) {
				if (r.boss) hurt(c, r.boss, .7, 'stormcallerRelay');
				else if (!e.dead) burst(c, r, e);
				s.stormRelay = null;
			}
			q.n++;
			q.first = e;
		} else if (fresh(c, e) || again(c, e)) stamp(c, q, e);
	}
	const straight = now - q.turn >= SURE && q.n >= LEAST;
	const e = straight || now - q.at > LONG || s.still > .16 ? null : next(c, q, q.tip);
	if (e) {
		q.idle = 0;
		aimed(c, q, e, q.tip);
		return;
	}
	// Nobody new to leap on: it waits on the last head for a moment, then slams.
	q.idle ||= now;
	if (!straight && now - q.idle < .12) return;
	const to = heap(c, q.tip) ?? q.tip;
	q.slam = { x: to.x, y: to.y, until: now + SLAM };
	put(q, { id: 0, x: to.x, y: to.y }, q.slam.until, 1);
}

export const busy = s => !!s.stormcallerLeap && !s.stormcallerLeap.over;

const OWN = [POSE.step, POSE.hop, POSE.toss, POSE.run, POSE.flat];
export function drop(c) {
	const { s, h } = c;
	for (const e of h.evoHeld ? [...h.evoHeld] : []) if (OWN.includes(pose(e, h))) release(e);
	s.stormcallerLeap = s.stormRelay = s.stormCourse = null;
	s.stormWound = 0;
}

// [the one with the baton, is it a boss, how far the loop is wound and which way (-9 to 9), who gets the baton next, then id, x, y, landing time, kind for every head of the leap]. The last landing is still to come.
export function row(s) {
	const q = s.stormcallerLeap, r = s.stormRelay, w = Math.trunc((s.stormWound ?? 0) * 9);
	if (!q && !r && Math.abs(w) < 3) return 0;
	return [r ? (r.boss ?? r.e)?.id ?? 0 : 0, r?.boss ? 1 : 0, w, r?.to && !r.to.dead ? r.to.id : 0, ...(q?.path ?? []).flatMap(p => [p.id, round(p.x), round(p.y), round(p.t * 100), p.kind])];
}
