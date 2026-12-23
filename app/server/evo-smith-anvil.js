// #687 «Гармошка» and «Плясовая». A dash calls an anvil that hops after the smith and folds
// the chase into accordions: whoever he leads behind him gets under it. With the second card
// they get up, follow the smith and make the rest dance.
import { angle, distance, point, position, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { brute, heavy } from './evo-common.js';
import { release } from './evo-puppet.js';
import { POSE, free, heap, held, lay, pose, small, splash } from './evo-smith-folk.js';

const FIRST = .35, HOP = .62, HITS = 5, BONUS = 3, BORED = 2.2, R = 74, FOLD = 2.8, MAX = 14, BAND = 6, PLAY = 5.4;
const NEAR = 250, WIDE = 400, LEAP = 330, CLEAR = 96, LISTEN = 140, TIRED = 2.6;
const LOOSE = [POSE.back, POSE.face, POSE.sit, POSE.pull, POSE.dance];
const fresh = (e, h, now) => free(e, h, now, LOOSE);

export function dash(room, h) {
	const s = h.arsenalState, now = room.time;
	if (!s || !h.arsenal.smithAccordion) return;
	s.smithAnvil = { from: position(h), at: position(h), born: now, hop: now, land: now + FIRST, n: 0,
		left: HITS, bonus: BONUS, fed: now, dash: true };
}

const clear = (room, p, gap) => {
	for (const h of room.heroes.values()) if (!h.st && !h.offline && distance(h, p) < gap) return false;
	return true;
};

// The first blow falls into the crowd the smith has just left.
function first(c, q) {
	const { room, h } = c, now = room.time;
	return heap(room, q.at, 135, { near: 60, lean: angle(q.at, h), fits: e => fresh(e, h, now) && clear(room, e, 88) })
		?? strong(room, q.at, 240, e => clear(room, e, 88));
}

// No small folk about: a boss or a heavy one will do.
function strong(room, at, reach, fits) {
	let best = null, near = reach;
	for (const e of room.grid.query(at.x, at.y, reach + room.maxEnemyR, [])) {
		if (e.dead || !(e.boss || heavy(e)) || !fits(e)) continue;
		const d = distance(at, e) - e.r;
		if (d < near) { near = d; best = e; }
	}
	return best;
}

// Every next one falls on those who run right behind him: where they will be, not where they are.
function next(c, q) {
	const { room, h, s } = c, now = room.time, run = s.still < .15 ? h.speed * h.mods.speedMul * HOP : 0;
	const a = s.smithRun?.a ?? angle(q.at, h), soon = point(h, a, run);
	const ahead = e => {
		const d = distance(e, soon);
		return point(e, angle(e, soon), Math.max(0, Math.min((e.speed || 0) * HOP * .8, d - CLEAR)));
	};
	// Those it has just hit are nearly gone, the dancers chase nobody.
	const prey = e => !['lie', 'dance'].includes(e.hold?.key) && fresh(e, h, now) && fits(e);
	// The anvil is tall, so less room is left above the smith than below.
	const fits = e => {
		const p = ahead(e);
		return p.y > h.y - 240 && p.y < h.y + 290 && distance(p, q.at) < LEAP && distance(p, soon) >= CLEAR && clear(room, p, CLEAR);
	};
	const opts = { near: 60, lean: run ? a + Math.PI : null, fits: prey };
	// A full band needs listeners: the anvil leaves them alone while there is anybody else.
	const band = held(h, 'band');
	const apart = { ...opts, fits: e => !band.some(m => distance(m, e) < LISTEN) && prey(e) };
	const goal = (band.length >= BAND ? heap(room, h, NEAR, apart) : null)
		?? heap(room, h, NEAR, opts) ?? heap(room, h, WIDE, opts); // the wide look is for one who has outrun his chase
	if (goal) return ahead(goal);
	const big = strong(room, h, WIDE, fits);
	if (big) return position(big);
	// Nobody at his heels: the anvil only keeps up with him.
	const to = point(h, a + Math.PI, 120), d = distance(q.at, to);
	return d < 70 ? null : point(q.at, angle(q.at, to), Math.min(LEAP, d));
}

function crush(c, q) {
	const { room, h, b } = c, now = room.time, r = R * Math.sqrt(c.area), src = splash(c, 'smithAccordion');
	let n = 0, met = 0;
	for (const e of room.grid.query(q.at.x, q.at.y, r + room.maxEnemyR, [])) {
		if (e.dead || distance(e, q.at) > r + e.r * .5 || e.hold?.data?.at === now) continue;
		if (!e.hold || fresh(e, h, now)) met++;
		if (fresh(e, h, now)) {
			// The oldest pops to make room, but one blow folds no more than MAX.
			const old = held(h, 'flat'), full = old.length >= MAX;
			const spare = full && old.find(o => now - o.hold.data.at > .5);
			if (spare) chord(c, spare);
			if ((!full || spare) && fold(c, e)) { n++; room.hurtEnemy(e, c.power, h, src); continue; }
			if (lay(c, e, POSE.sit, .6)) { room.hurtEnemy(e, c.power, h, src); continue; }
		}
		if (e.hold) continue;
		if (brute(e) && lay(c, e, POSE.sit, .6)) { room.hurtEnemy(e, c.power, h, src); continue; }
		room.hurtEnemy(e, c.power * (e.boss ? 1.5 : 1.2), h, src);
	}
	room.breakAround(q.at.x, q.at.y, r, h);
	if (n) count(h, 'smithAccordion', n);
	if (met) count(h, 'smithAnvil');
	room.fx.push(['forgefx', h.pid, 40, round(q.at.x), round(q.at.y), round(r), n]);
	if (b.smithDance && n) c.s.smithBand = Math.max(c.s.smithBand ?? now + PLAY, now + 3.4); // it plays while the anvil is fed
	return [met, n];
}

function fold(c, e) {
	const { room } = c, v = { a: Math.random() * 6.28, turn: 0 };
	return pose(c, e, 'flat', POSE.flat, FOLD + 1, { ghost: false, data: { until: room.time + FOLD }, move(body, dt, q) {
		const now = room.time;
		if (now - q.data.at < .35) return;
		if (now >= v.turn) { v.turn = now + .5 + Math.random() * .5; v.a += (Math.random() - .5) * 2.4; }
		return { x: Math.cos(v.a), y: Math.sin(v.a), speed: 45 };
	} });
}

// The last chord. The strong ones unfold and sit for a breath.
function chord(c, e) {
	const { room, h } = c, at = position(e), band = e.hold?.key === 'band';
	if (band) room.hurtEnemy(e, c.power * .5, h, splash(c, 'smithDance'));
	release(e);
	room.fx.push(['forgefx', h.pid, 41, round(at.x), round(at.y)]);
	if (!e.dead) lay(c, e, POSE.sit, .5);
}

function hop(c) {
	const { room, s } = c, now = room.time, q = s.smithAnvil;
	if (!q) return;
	if (q.dash && now >= q.born + .2) {
		q.dash = false;
		if (distance(c.h, q.from) < 64) { s.smithAnvil = null; return; }
		q.at = position(first(c, q) ?? q.at);
	}
	if (now + 1e-6 < q.land) return;
	if (q.done) { s.smithAnvil = null; return; }
	if (!q.wait) {
		const [met, n] = crush(c, q);
		q.n++;
		if (met) q.fed = now;
		// A good heap is a free blow: the thicker the chase he leads, the longer it hops.
		if (n >= 3 && q.bonus) q.bonus--;
		else if (met) q.left--;
	}
	const to = q.left > 0 && now - q.fed < BORED ? next(c, q) : null;
	q.wait = !to && q.left > 0 && now - q.fed < BORED;
	q.from = position(q.at);
	q.hop = now;
	if (!to && !q.wait) { q.done = true; q.land = now + .55; return; }
	q.land = now + (to ? HOP : .3);
	if (to) q.at = position(to);
}

// --- The band ---
function play(c) {
	const { room, h, s } = c, now = room.time;
	const band = held(h, 'band');
	if (s.smithBand) {
		if (now >= s.smithBand) {
			for (const e of band) chord(c, e);
			s.smithBand = null;
			return;
		}
		if (band.length < BAND) for (const e of held(h, 'flat')) {
			if (now - e.hold.data.at < .3 || e.hold.data.off) continue;
			const place = [...Array(BAND).keys()].find(i => !band.some(o => o.hold.data.place === i));
			if (place === undefined) break;
			if (enlist(c, e, place)) band.push(e);
			if (band.length >= BAND) break;
		}
	} else if (!band.length) return;
	s.smithTrail ??= [];
	const trail = s.smithTrail, last = trail.at(-1);
	if (!last || distance(last, h) > 12) trail.push(position(h));
	if (trail.length > 26) trail.shift();
	if (room.tickNo % 2) return;
	let dancing = held(h, 'dance').length;
	const beat = now >= (s.smithBeat ?? 0);
	if (beat) s.smithBeat = now + .5;
	const hurt = new Set();
	for (const m of band) {
		for (const e of room.grid.query(m.x, m.y, LISTEN + room.maxEnemyR, [])) {
			if (e.dead || distance(m, e) > (e.boss ? 100 + e.r : LISTEN)) continue;
			if (e.boss) {
				if (!beat) continue;
				room.hurtEnemy(e, c.power * .25, h, splash(c, 'smithDance'));
				if (!hurt.has(e)) { hurt.add(e); room.fx.push(['forgefx', h.pid, 42, round(m.x), round(m.y), round(e.x), round(e.y)]); }
				continue;
			}
			if (brute(e) && !e.hold && !(e.danceAt > now)) { e.danceAt = now + 4; pose(c, e, 'dance', POSE.dance, 1.2); continue; }
			if (e.hold || !small(e, now)) { if (heavy(e) && !brute(e)) room.slowEnemy(e, .2, .4, h); continue; }
			if (e.danceAt > now || dancing >= 14) continue;
			if (!pose(c, e, 'dance', POSE.dance, 2, { ghost: false, debt: false, data: { until: now + 1.9 } })) continue;
			e.danceAt = now + TIRED;
			dancing++;
			count(h, 'smithDance');
		}
	}
}

function enlist(c, e, place) {
	const { h, s, room } = c;
	const row = Math.floor(place / 2), side = place % 2 ? 1 : -1;
	return pose(c, e, 'band', POSE.band, 14, { data: { place }, move(body, dt) {
		let to;
		if (s.still > .25) to = point(h, room.time * 1.9 + place * Math.PI / 3, 84);
		else {
			// Along the smith's own footsteps, two abreast.
			const t = s.smithTrail ?? [], i = Math.max(0, t.length - 5 - row * 3), p = t[i] ?? h, n = t[Math.min(t.length - 1, i + 2)] ?? h;
			const a = distance(p, n) > 1 ? angle(p, n) : angle(p, h);
			to = point(p, a + Math.PI / 2, side * 20);
		}
		const d = distance(body, to), pace = Math.min(d / Math.max(dt, .01), d > 150 ? 330 : 215);
		if (d < 1) return;
		body.x += (to.x - body.x) / d * pace * dt;
		body.y += (to.y - body.y) / d * pace * dt;
	} });
}

export function step(c) {
	const { room, h, s, b } = c, now = room.time;
	if (!b.smithAccordion) return;
	hop(c);
	for (const e of held(h, 'flat')) if (now >= e.hold.data.until) chord(c, e);
	if (b.smithDance) play(c);
}

export function row(s) {
	const q = s.smithAnvil;
	return q ? [round(q.hop * 100), round(q.land * 100), round(q.from.x), round(q.from.y), round(q.at.x), round(q.at.y), q.n, Number(!!q.done) | (q.wait ? 2 : 0)] : 0;
}
