// #687 «Сытая туча» and «Упыриный дождь». A cloud on a leash grows fat on the pursuit.
// It is always the step out of its shade that lets it go: first the thunder, then the catch.
import { distance, round, zap } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { clearOfHeroes, release } from './evo-puppet.js';
import { big, crowd, free, hurt, KEY, lead, mine, noise, pose, POSE, tell, toss, trip } from './evo-stormcaller-kit.js';

export const SHADE = 125;
const BEHIND = 85, FULL = 14, FAST = 250, REST = 1.5;
const XRAY = .55, STARE = 1.05, CATCH = 6, GULP = .42, KEEP = 8, PATIENCE = 4, FALL = .5, SLAM = 54;
const LEAP = .25, FAR = 260, GROUP = 3;
// #699. The cloud walks on lightning: legs by how fat it is, and how many bodies one shot may touch.
// More than three thins the crowd out before the thunder gets it, and so do three with a catch on board.
const FAT = 8, PLUMP = 4, TREAD = 160, APART = 40, HUSH = .35, JUMP = 116, LIMIT = 3, HAUL = 2;

export function hang(c) {
	const { h, s, room } = c;
	if (s.stormcallerCloud || !c.b.stormcallerCloud) return;
	s.stormcallerCloud = { x: h.x, y: h.y, n: 0, fedAt: 0, seen: new Set(), under: true, at: 0, hollow: 0, rest: 0, load: null, rain: 0, leap: null, held: [] };
	tell(c, 20, h.x, h.y, 0);
}

// The thunder is the main event: a shot next to it is held back and comes out thin.
export const waits = (k, now) => !!(k.at || k.leap || k.boom && now < k.boom + HUSH);

const look = k => (k.load || k.n >= FAT ? 3 : k.n >= PLUMP ? 2 : 1);

// First everybody is chosen, then struck. The first leg goes for her own target, the others tread near the shade.
export function treads(c, k) {
	const { room, h, area } = c, n = k.load ? HAUL : look(k), most = k.load ? HAUL : LIMIT;
	const ok = e => !e.dead && !(e.immuneT > room.time) && !e.outpost && !e.caravan;
	// Whoever is already in the belly is not to be seen: a bolt into them would strike the bare ground.
	const food = k.load ?? [];
	let target = c.target.dead ? c.aim() : c.target;
	if (food.includes(target)) target = room.nearestFrom(h, food, c.range);
	if (!target) return null;
	const paths = [[target]], seen = [target];
	for (const e of crowd(room, k, TREAD).filter(e => ok(e) && distance(e, k) <= TREAD).sort((a, b) => distance(a, k) - distance(b, k))) {
		if (paths.length >= n) break;
		if (seen.includes(e) || food.includes(e) || paths.some(p => distance(p[0], e) < APART)) continue;
		paths.push([e]);
		seen.push(e);
	}
	for (let i = 0, idle = 0; seen.length < most && idle < paths.length; i++) {
		const path = paths[i % paths.length], next = room.nearestFrom(path.at(-1), [...seen, ...food], JUMP * area);
		if (!next) idle++;
		else {
			idle = 0;
			path.push(next);
			seen.push(next);
		}
	}
	return { n, target, paths };
}

export function legs(c, src, api) {
	const { room, h, s, power, mul } = c, k = s.stormcallerCloud;
	const t = treads({ ...c, aim: () => api.targetFor(c, h, c.range) }, k);
	if (!t) return;
	// The frost that answers this shot is hers as well, wherever it breaks out.
	if (src.arsenalHit) src.arsenalHit.own = true;
	// A leg without a body of its own still stands on a lone boss, but only as a picture.
	const feet = [...t.paths.map(p => p[0]), ...(t.target.boss ? Array(t.n - t.paths.length).fill(t.target) : [])];
	tell(c, 26, k.x, k.y, look(k), ...feet.flatMap(e => [e.x, e.y]));
	const spots = t.paths.map(p => p.map(e => ({ x: e.x, y: e.y })));
	const dmg = power * mul;
	t.paths.forEach((path, i) => path.forEach((e, j) => {
		if (j) zap({ ...c, src, own: true }, spots[i][j - 1], e, dmg);
		else if (!e.dead) room.hurtEnemy(e, dmg, h, src);
	}));
	api.afterStorm({ ...c, own: true, target: t.target }, spots[0].at(-1));
}

function follow(c, k, dt, run) {
	if (k.leap) {
		const { from, x, y, tx, ty } = k.leap, u = Math.min(1, (c.room.time - from) / LEAP);
		k.x = x + (tx - x) * u;
		k.y = y + (ty - y) * u;
		return;
	}
	const { h } = c, to = { x: h.x - run.x * BEHIND, y: h.y - run.y * BEHIND };
	const d = distance(k, to), out = distance(k, h) > SHADE;
	const speed = k.load ? (k.under && c.room.time > k.full ? 130 : FAST) : k.n && !k.hollow ? Math.max(64, 176 - 26 * k.n) : out ? FAST : 190;
	const go = Math.min(d, speed * dt * Math.min(1, d / 14));
	if (d > .5) {
		k.x += (to.x - k.x) / d * go;
		k.y += (to.y - k.y) / d * go;
	}
}

function feed(c, k) {
	const { room } = c;
	if (k.n >= FULL || room.time < k.rest) return;
	for (const e of crowd(room, k, SHADE)) {
		if (e.dead || e.hold && ![POSE.hop, POSE.step].includes(pose(e, c.h)) || e.outpost || e.caravan || k.seen.has(e.id) || distance(e, k) > SHADE) continue;
		k.seen.add(e.id);
		k.n = Math.min(FULL, k.n + (e.boss ? 8 : big(e) ? 3 : 1));
		k.fedAt = room.time;
		tell(c, 27, e.x, e.y);
	}
}

const inside = (c, k, r = SHADE) => crowd(c.room, k, r).filter(e =>
	!e.dead && !(e.immuneT > c.room.time) && !e.outpost && !e.caravan && distance(e, k) <= r &&
	(free(e) || [POSE.hop, POSE.toss].includes(pose(e, c.h)))).sort((a, b) => distance(a, k) - distance(b, k));

function thunder(c, k, full = false) {
	const { room, h, s } = c, now = room.time, list = inside(c, k).slice(0, 26);
	if (!list.length) {
		k.at = 0;
		// With a catch on board the next jump decides, there is nobody to wait for.
		if (!full) k.hollow ||= now + 1.2;
		return;
	}
	const n = k.n, fat = n >= 8, load = [];
	let i = 0;
	for (const e of list) {
		if (e.boss) {
			for (let j = 0; j < 3; j++) room.after(j * .14, () => { if (!e.dead && h.arsenalState === s) hurt(c, e, .5, 'stormcallerCloud'); });
			tell(c, 22, e.x, e.y, e.id, 1);
		} else if (big(e)) {
			hurt(c, e, .9, 'stormcallerCloud');
			if (!e.dead) room.slowEnemy(e, .4, 1, h);
			tell(c, 22, e.x, e.y, e.id, 0);
		} else if (!full && c.b.stormcallerRain && load.length < CATCH && gulp(c, k, e, load.length)) load.push(e);
		else if (lead(c, e, POSE.soot, .22 * i / list.length + XRAY + STARE, { at: now + .22 * i / list.length, end: ash(c) }))
			hurt(c, e, .6, 'stormcallerCloud');
		else continue;
		i++;
		count(h, 'stormcallerCloud');
	}
	if (fat) for (const e of crowd(room, k, SHADE + 62)) if (free(e) && !big(e) && distance(e, k) > SHADE && distance(e, k) < SHADE + 62) {
		const d = distance(e, k);
		trip(c, e, .6, (e.x - k.x) / d * 24, (e.y - k.y) / d * 24);
	}
	tell(c, 21, k.x, k.y, n, load.length);
	noise(c, 'boom', k.x, k.y, fat ? SHADE : 80, 3);
	k.n = k.at = k.hollow = 0;
	k.seen.clear();
	k.rest = now + REST;
	k.boom = now;
	if (full) k.rest = 0;
	if (load.length) {
		k.load = load;
		k.under = false;
		k.rain = now + KEEP + GULP;
		// It catches up with her first and shows the legs, only then the next step out counts.
		k.full = now + .95;
	}
}

// The body crumbles when the blows it owes are more than it had.
const ash = c => (e, why) => {
	if (why !== 'lost') c.room.after(0, () => { if (e.dead) tell(c, 23, e.x, e.y); });
};

function gulp(c, k, e, i) {
	const from = { x: e.x, y: e.y };
	let t = -i * .03;
	return lead(c, e, POSE.gulp, KEEP + PATIENCE + 3, { v: i, ghost: true, move(b, dt, q) {
		t += dt;
		const u = Math.min(1, Math.max(0, t / GULP)), a = u * 5 + i, r = 26 * Math.sin(u * Math.PI);
		b.x = from.x + (k.x - from.x) * u + Math.cos(a) * r;
		b.y = from.y + (k.y - from.y) * u + Math.sin(a) * r * .5;
		if (u >= 1) q.data.m = POSE.belly;
	} });
}

// Those stunned by the thunder a moment ago are as good to fall on.
const open = (c, e) => (free(e) || pose(e, c.h) === POSE.soot) && !e.dead && !big(e) && !(e.immuneT > c.room.time) && !e.outpost && !e.caravan;

// The thickest group the cloud can reach with one jump, and only where she sees it.
function group(c, k, least) {
	const { room, h } = c, all = crowd(room, k, FAR + 60).filter(e => open(c, e) && Math.abs(e.x - h.x) < 540 && Math.abs(e.y - h.y) < 270);
	let best = null, most = least - 1;
	for (const e of all.slice(0, 40)) {
		if (distance(e, k) > FAR) continue;
		let n = 0, x = 0, y = 0;
		for (const o of all) if (distance(o, e) < 85) {
			n++;
			x += o.x;
			y += o.y;
		}
		if (n > most) {
			most = n;
			best = { x: x / n, y: y / n };
		}
	}
	return best;
}

// Whoever still stands in the shade gets the thunder, then the cloud jumps on the next group.
// Without a group it keeps the catch and flies on.
function aim(c, k, late) {
	const now = c.room.time;
	if (k.n >= 2 && !late) thunder(c, k, true);
	// Bursting it takes anybody, but does not spill on the bare ground while there is hope.
	const to = group(c, k, late ? 1 : GROUP) ?? (now > k.rain + PATIENCE ? k : null);
	if (!to) return;
	k.leap = { from: now, x: k.x, y: k.y, tx: to.x, ty: to.y };
}

function rain(c, k) {
	const { room, h } = c, load = k.load.filter(e => !e.dead && mine(e, h));
	const heads = crowd(room, k, SHADE).filter(e => open(c, e) && distance(e, k) < SHADE).sort((a, b) => distance(a, k) - distance(b, k));
	let i = 0;
	const spots = [];
	for (const e of load) {
		// Each takes its own head, not the neighbour of the previous one.
		const head = heads.find(o => spots.every(p => distance(p, o) > 40)), a = i * 2.4 + 1, r = 26 + (i * 37) % 56;
		const to = clearOfHeroes(room, head ? { x: head.x, y: head.y } : { x: k.x + Math.cos(a) * r, y: k.y + Math.sin(a) * r }, 70);
		spots.push(to);
		drop(c, k, e, to, i * .07, i === load.length - 1, head);
		i++;
	}
	tell(c, 24, k.x, k.y, i);
	count(h, 'stormcallerRain', i);
	k.load = k.leap = null;
	k.felled = 0;
	k.n = k.hollow = 0;
	k.seen.clear();
	k.rest = room.time + REST;
	k.boom = room.time;
}

function drop(c, k, e, to, wait, last, head) {
	const { room } = c, from = { x: k.x + (to.x - k.x) * .3, y: k.y + (to.y - k.y) * .3 };
	let t = -wait, down = false;
	lead(c, e, POSE.fall, wait + FALL + 1, { at: room.time + wait, v: FALL * 100, ghost: true, move(b, dt, q) {
		t += dt;
		const u = Math.min(1, Math.max(0, t / FALL));
		// It comes down on that very head, even when the head walks on.
		if (head && !down && open(c, head) && distance(head, to) < 90) to = clearOfHeroes(room, head, 70);
		if (!down) {
			b.x = from.x + (to.x - from.x) * u;
			b.y = from.y + (to.y - from.y) * u;
		}
		if (u < 1 || down) return;
		down = true;
		q.ghost = false;
		// The neighbours fly apart like ninepins.
		let hit = 0;
		for (const o of crowd(room, b, SLAM)) {
			const d = distance(o, b);
			if (o === b || o.dead || d > SLAM + o.r * .5 || o.outpost || o.caravan) continue;
			if (open(c, o)) {
				const a = d > 4 ? Math.atan2(o.y - b.y, o.x - b.x) : hit * 2.4;
				if (toss(c, o, { x: o.x + Math.cos(a) * 58, y: o.y + Math.sin(a) * 46 }, .8, .3)) hit++;
			}
			hurt(c, o, .4, 'stormcallerRain');
		}
		tell(c, 25, b.x, b.y, hit);
		// The shake comes with the ready boom, once and only for a real hit.
		k.felled += hit;
		if (k.felled >= 3 && !k.shook || last && !k.shook) noise(c, 'boom', b.x, b.y, SLAM, k.felled >= 3 ? 3 : 0);
		k.shook = !last && (k.shook || k.felled >= 3);
		hurt(c, b, .4, 'stormcallerRain');
	} });
}

// The move is gone: whoever was inside falls out softly.
export function spill(c, k) {
	let i = 0;
	for (const e of k.load ?? []) if (mine(e, c.h)) {
		const a = i++ * 1.05;
		if (!toss(c, e, { x: k.x + Math.cos(a) * 44, y: k.y + Math.sin(a) * 34 }, .5)) release(e);
	}
}

export function step(c, dt, run) {
	const { h, s, room } = c, k = s.stormcallerCloud, now = room.time;
	if (!k) return;
	follow(c, k, dt, run);
	const under = distance(h, k) <= SHADE;
	if (k.load) {
		k.load = k.load.filter(e => mine(e, h));
		for (const e of k.load) if (pose(e, h) === POSE.belly) {
			e.x = k.x;
			e.y = k.y;
		}
		if (!k.load.length) k.load = null;
		else if (k.leap) {
			if (now >= k.leap.from + LEAP) rain(c, k);
		} else {
			feed(c, k);
			if (now >= k.rain) aim(c, k, true);
			// Out of the shade already and a group turns up later: that counts as well.
			else if (!under && now > k.full && now >= (k.look ?? 0)) {
				k.look = now + .2;
				aim(c, k, false);
			}
		}
		k.under = under;
		return;
	}
	feed(c, k);
	if (k.at) {
		if (now >= k.at) thunder(c, k);
	} else if (k.hollow) {
		// She left too early for those inside: the first one to run in takes it.
		if (now >= k.hollow) {
			k.n = k.hollow = 0;
			k.seen.clear();
		} else if (inside(c, k).length) k.at = now;
	} else if (!under && k.n) k.at = now + .1;
	k.under = under;
}

export function row(k, now) {
	return [round(k.x), round(k.y), k.n, k.load?.length ?? 0, round(k.fedAt * 100), round((k.boom ?? 0) * 100),
		k.leap ? 2 : k.load && k.rain - now < 1 ? 1 : 0];
}
