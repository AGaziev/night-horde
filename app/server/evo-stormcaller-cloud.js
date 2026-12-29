// #751 «Ручная туча» and «Гром напоследок». A pet of the storm: it floats at her shoulder and gathers strength,
// a dash sends it hunting, every strike lets some air out, and the empty wisp hurries back to her.
import { chainStrike, chainTargets, shapedStorm, stormRoutes } from './chain-storm.js';
import { PLAYER_RADIUS } from '../public/shared/content.js';
import { distance, round, zap } from './smithy-native.js';
import { castLamp, count } from './arsenal-effects.js';
import { crowd, FX, hurt, noise, open, tell } from './evo-stormcaller-kit.js';

export const FULL = 12;
export const MODE = { home: 0, hunt: 1, back: 2 };
// Strength: a body struck by her lightning, a tick of the long bolt, every second of rest, an arrow she has touched.
export const FEED = { hit: .35, tick: .05, rest: .3, arrow: 2 };
const LEAST = 2, FAT = 8, PLUMP = 4;
const HUNT = { speed: 430, pace: .26, reach: 125, bodies: 3, power: .85, see: 460, idle: .9, stay: 3 };
const BACK = 520, SCREEN = { x: 560, y: 285 };
const LAST = { base: 64, per: 6.5, power: 1.5 };
// #699. While it is at home the main lightning comes out of it: legs by strength, three bodies a shot at most.
const TREAD = 160, APART = 40, JUMP = 116, LIMIT = 3;

export const look = k => (k.n >= FAT ? 3 : k.n >= PLUMP ? 2 : 1);
export const home = k => !!k && k.mode === MODE.home;

export function hang(c) {
	const { h, s } = c;
	if (!c.b.stormcallerPet) s.stormcallerPet = null;
	else s.stormcallerPet ??= { x: h.x, y: h.y, n: 0, mode: MODE.home, from: 0, next: 0, idle: 0, left: 0, goal: null };
}

export function feed(c, amount) {
	const k = c.s.stormcallerPet;
	if (home(k)) k.n = Math.min(FULL, k.n + amount);
}

function blastOnRoute(c, e) {
	const run = c.s.stormRun;
	if (e.ai !== 'exploder' || !run || Math.hypot(run.x, run.y) < .4) return false;
	const { h } = c, lead = h.speed * h.mods.speedMul * (e.fuseT > 0 ? 0 : e.def.fuse);
	return Math.hypot(e.x - h.x - run.x * lead, e.y - h.y - run.y * lead) < e.def.blastR + PLAYER_RADIUS;
}

function jumpTarget(c, from, seen, reach) {
	const nearest = c.room.nearestFrom(from, seen, reach);
	if (!nearest || !blastOnRoute(c, nearest)) return nearest;

	let target = nearest, best = reach;
	for (const e of crowd(c.room, from, reach)) {
		if (!open(c.room, e) || seen.includes(e) || blastOnRoute(c, e)) continue;
		const d = distance(from, e);
		if (d < best) {
			target = e;
			best = d;
		}
	}
	return target;
}

// First everybody is chosen, then struck. The first leg goes for her own target, the others tread near the cloud.
export function treads(c, k) {
	const { room, area, target } = c, n = look(k);
	const paths = [[target]], seen = [target];
	// Если дополнительная нога может ударить другую цель, не взрываем раздутого на пути героини.
	if (n > 1) {
		const candidates = crowd(room, k, TREAD).filter(e => open(room, e) && distance(e, k) <= TREAD)
			.map(e => ({ e, order: distance(e, k) + (blastOnRoute(c, e) ? TREAD + 1 : 0) })).sort((a, b) => a.order - b.order);
		for (const { e } of candidates) {
			if (seen.includes(e) || paths.some(p => distance(p[0], e) < APART)) continue;
			paths.push([e]);
			seen.push(e);
			if (paths.length === n) break;
		}
	}
	const rank = c.h.smithy?.paths?.chainStorm;
	const limit = rank ? chainTargets(rank) : LIMIT;
	for (let i = 0, idle = 0; seen.length < limit && idle < paths.length; i++) {
		const path = paths[i % paths.length], next = jumpTarget(c, path.at(-1), seen, JUMP * area);
		if (!next) idle++;
		else {
			idle = 0;
			path.push(next);
			seen.push(next);
		}
	}
	return paths;
}

export function legs(c, src, api) {
	const { room, h, s, power, mul, target } = c, k = s.stormcallerPet, n = look(k), paths = treads(c, k);
	// The frost that answers this shot is hers as well, wherever it breaks out.
	if (src.arsenalHit) src.arsenalHit.own = true;
	if (shapedStorm(h.smithy?.paths)) {
		const routes = h.smithy.paths.forkedStorm ? stormRoutes({ ...c, p: k }) : paths.map(targets => ({ from: k, targets }));
		const end = chainStrike(c, src, routes);
		if (end) {
			feed(c, FEED.hit * routes.reduce((n, r) => n + r.targets.length, 0));
			api.afterStorm({ ...c, own: true }, end);
		}
		return;
	}
	// A leg without a body of its own still stands on a lone boss, but only as a picture.
	if (h.bossItems?.ids.includes('pipes')) c.chain = paths.flat().map(e=>e.id);
	const feet = [...paths.map(p => p[0]), ...(target.boss ? Array(n - paths.length).fill(target) : [])];
	tell(c, FX.legs, k.x, k.y, n, ...feet.flatMap(e => [e.x, e.y]));
	const spots = paths.map(p => p.map(e => ({ x: e.x, y: e.y }))), dmg = power * mul;
	paths.forEach((path, i) => path.forEach((e, j) => {
		if (j) zap({ ...c, src, own: true }, spots[i][j - 1], e, dmg);
		else if (!e.dead) room.hurtEnemy(e, dmg, h, src);
	}));
	feed(c, FEED.hit * paths.flat().length);
	api.afterStorm({ ...c, own: true }, spots[0].at(-1));
}

export function launch(c) {
	const k = c.s.stormcallerPet, now = c.room.time;
	if (!home(k) || k.n < LEAST) return;
	if (c.h.smithy?.paths) k.cast = c;
	Object.assign(k, { mode: MODE.hunt, lamp: c.lamp, from: k.n, second: false, travel: false, casts: 0, next: now + .12, idle: now + HUNT.idle, left: HUNT.stay, goal: null });
	tell(c, FX.launch, k.x, k.y, k.n);
	count(c.h, 'stormcallerPet');
}

// The thickest group near the cloud that she can see. `not` is the one it has just worked over.
function group(c, k, not = null) {
	const { room, h } = c;
	const all = crowd(room, k, HUNT.see).filter(e => open(room, e) && Math.abs(e.x - h.x) < SCREEN.x && Math.abs(e.y - h.y) < SCREEN.y);
	let best = null, most = -Infinity;
	for (const e of all.slice(0, 40)) {
		const d = distance(e, k);
		if (d > HUNT.see || not && distance(e, not) < HUNT.reach) continue;
		let n = e.boss ? 4 : 0;
		for (const o of all) if (distance(o, e) < 90) n++;
		// One body more is worth sixty steps of the way.
		n -= d / 60;
		if (n > most) {
			most = n;
			best = e;
		}
	}
	return best;
}

function hunt(c, k, dt, api) {
	const { room, h } = c, now = room.time;
	if (!k.goal || k.goal.dead || k.left <= 0) {
		k.goal = k.left <= 0 && group(c, k, k) || group(c, k);
		k.left = HUNT.stay;
	}
	if (k.goal) {
		const d = distance(k, k.goal), go = Math.min(d, HUNT.speed * dt);
		if (d > .5) {
			k.x += (k.goal.x - k.x) / d * go;
			k.y += (k.goal.y - k.y) / d * go;
		}
	}
	if (k.travel && k.goal && distance(k, k.goal) > HUNT.reach * .5) return;
	k.travel = false;
	if (now < k.next) return;
	const list = crowd(room, k, HUNT.reach).filter(e => open(room, e) && distance(e, k) <= HUNT.reach + e.r * .5)
		.sort((a, b) => distance(a, k) - distance(b, k));
	if (!list.length) {
		// Nobody left to hunt: it keeps what it has and goes home.
		if (!k.goal && now > k.idle) turn(c, k);
		return;
	}
	const feet = [];
	const rank = h.smithy?.paths?.stormcallerPet ?? 0;
	const cap = rank ? 5 : HUNT.bodies;
	for (const e of list) {
		if (feet.every(o => distance(o, e) > 26)) feet.push(e);
		if (feet.length === cap) break;
	}
	const power = HUNT.power * Math.min(1, HUNT.bodies / feet.length) * (k.second ? .6 : 1);
	if (!rank) tell(c, FX.strike, k.x, k.y, k.n, ...feet.flatMap(e => [e.x, e.y]));
	const contacts = [], ids = [];
	for (const e of feet) {
		const { x, y } = e;
		if (hurt(c, e, power, 'stormcallerPet') > 0 && rank) {
			contacts.push(x, y);
			ids.push(e.id);
		}
		if (!e.dead) room.slowEnemy(e, .3, .4, h);
	}
	if (contacts.length) {
		tell(c, FX.strike, k.x, k.y, k.n, ...contacts);
		// У старой вкладки все числа после силы — координаты ног. Метаданные идут отдельно.
		room.fx.push(['pathContact', h.pid, FX.strike, round(now * 1000), ids]);
	}
	if (contacts.length && rank === 3 && k.casts < 3 && api.fire(c, k, 'path')) k.casts++;
	if (contacts.length && rank >= 2 && !k.second) {
		const next = group(c, k, k);
		if (next) { k.goal = next; k.second = true; k.travel = true; k.left = HUNT.stay; k.n = Math.max(2, k.n); }
	}
	k.next = now + HUNT.pace;
	k.idle = now + HUNT.idle;
	k.left--;
	k.n = Math.max(0, k.n - 1);
	if (k.n < .5) {
		if (c.b.stormcallerFarewell) farewell(c, k);
		k.n = 0;
		turn(c, k);
	}
}

export const farewellRadius = from => LAST.base + LAST.per * from;

function farewell(c, k) {
	const { room, h } = c, r = farewellRadius(k.from);
	tell(c, FX.farewell, k.x, k.y, r);
	noise(c, 'boom', k.x, k.y, r, 3);
	for (const e of crowd(room, k, r)) if (open(room, e) && distance(e, k) <= r + e.r * .5) {
		hurt(c, e, LAST.power, 'stormcallerFarewell');
		if (!e.dead) room.slowEnemy(e, .5, .7, h);
	}
	count(h, 'stormcallerFarewell');
}

function turn(c, k) {
	k.mode = MODE.back;
	k.cast = null;
	k.goal = null;
}

export function step(c, dt, api) {
	const { h, s, room } = c, k = s.stormcallerPet;
	if (!k) return;
	if (k.mode === MODE.hunt) return hunt(k.cast ?? castLamp(c, k.lamp), k, dt, api);
	const a = room.time * 1.1, to = { x: h.x + Math.cos(a) * 58, y: h.y + Math.sin(a) * 26 }, d = distance(k, to);
	if (k.mode === MODE.back) {
		const go = Math.min(d, BACK * dt);
		if (d > .5) {
			k.x += (to.x - k.x) / d * go;
			k.y += (to.y - k.y) / d * go;
		}
		if (d - go > 30) return;
		k.mode = MODE.home;
		tell(c, FX.home, k.x, k.y);
		return;
	}
	const u = Math.min(1, dt * 7);
	k.x += (to.x - k.x) * u;
	k.y += (to.y - k.y) * u;
	feed(c, FEED.rest * dt);
}

export const row = k => [round(k.x), round(k.y), round(k.n * 10), k.mode, round(k.from * 10)];
