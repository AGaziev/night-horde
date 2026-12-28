// «Долгая молния» растёт в стойке и укорачивается на первом шаге. Ранг задаёт пределы
// бега и стойки. «Обрыв» на первом шаге разряжает всю удержанную цепь.
import { distance, round } from './smithy-native.js';
import { ordinary } from './evo-common.js';
import { count } from './arsenal-effects.js';
import { crowd, FX, hurt, open, tell } from './evo-stormcaller-kit.js';
import { feed, FEED } from './evo-stormcaller-cloud.js';

export const HOLD = { stop: .2, grow: .25, most: 8, run: 3, link: 150, bridge: 210, step: 44, wait: .6, stretch: 200, tick: .25, power: .17, slow: .35, pushRange: 72, push: 44, main: 3, rest: .4 };
export const SNAP = { base: .45, per: .4, most: 3 };

export const held = s => (s.stormcallerHold?.chain.length ? s.stormcallerHold : null);
// Only a stance leads the usual shot along the chain. On the run that shot goes its own way.
export const stands = s => held(s)?.stood != null;

const still = c => c.s.still >= HOLD.stop - 1e-8 && c.h.lastPosStill !== false && !c.h.dash && !c.h.dashPath;

const runLimit = rank => HOLD.run + Math.min(2, rank - 1);
const limit = (rank, stance) => stance ? HOLD.most + rank - 1 : runLimit(rank);

// Потеря дальнего звена обрывает хвост. Погибшие освобождают место.
function mend(c, q) {
	const { room, h, k, area } = c, out = [];
	let prev = h, reach = k.range + 40;
	for (const e of q.chain) {
		if (!open(room, e)) continue;
		if (distance(prev, e) > reach) break;
		out.push(e);
		prev = e;
		// Удержанный переброс остаётся в цепи, когда за ним появится следующее звено.
		reach = (c.b.stormcallerHold >= 3 ? HOLD.bridge + HOLD.stretch - HOLD.link : HOLD.stretch) * area;
	}
	q.chain = out;
}

// The nearest one a step away: in a dense crowd it reaches deeper instead of coiling up in one spot.
function next(c, q) {
	const last = q.chain.at(-1), near = HOLD.link * c.area;
	const canBridge = c.b.stormcallerHold >= 3 && !q.chain.some((e, i) => i && distance(q.chain[i - 1], e) > near);
	const far = canBridge ? HOLD.bridge * c.area : near;
	let best = null, least = Infinity, across = null, gap = far;
	for (const e of crowd(c.room, last, far)) {
		if (e === last || !open(c.room, e) || q.chain.includes(e)) continue;
		const d = distance(e, last);
		if (d > near) {
			if (d <= gap) { across = e; gap = d; }
			continue;
		}
		const way = d < HOLD.step ? near + d : d;
		if (way < least) {
			least = way;
			best = e;
		}
	}
	return best ?? across;
}

// The time of the snap is counted from here, the run before it gives nothing.
function stand(c, q) {
	q.stood = c.room.time;
	q.next = c.room.time + HOLD.grow;
	count(c.h, 'stormcallerHold');
	tell(c, FX.hold, c.h.x, c.h.y);
}

// It takes bodies up to the length it has reached.
function fill(c, q, api) {
	const { room, h, k } = c;
	while (q.chain.length < q.size) {
		const e = q.chain.length ? next(c, q) : api.targetFor(c, h, k.range);
		if (!e || !open(room, e)) return;
		q.chain.push(e);
	}
}

// Три звена уже заняты. От основания бегущей цепи рядового противника отбрасывает на шаг.
function repel(room, h) {
	const e = room.nearestFrom(h, [], HOLD.pushRange);
	if (!e || !ordinary(e, room.time) || e.hold || e.immuneT > room.time) return;
	const { x, y } = e;
	room.knock(e, h.x, h.y, HOLD.push);
	if (e.x !== x || e.y !== y) room.fx.push(['zap', round(h.x), round(h.y), round(x), round(y)]);
}

export function step(c, api) {
	const { room, h, s, b } = c, now = room.time, q = s.stormcallerHold;
	if (!b.stormcallerHold) return void (s.stormcallerHold = null);
	const stance = still(c);
	if (!q) {
		if (now < (s.stormHoldAt ?? 0)) return;
		const fresh = { stood: null, seen: now, size: 1, chain: [], next: now + HOLD.grow, tick: now + HOLD.tick };
		fill(c, fresh, api);
		if (!fresh.chain.length) return void (stance || (s.stormHoldAt = now + .1));
		s.stormcallerHold = fresh;
		if (stance) stand(c, fresh);
		return;
	}
	if (stance && q.stood == null) stand(c, q);
	if (!stance && q.stood != null) {
		if (b.stormcallerSnap && q.chain.length) {
			snap(c, q);
			return void (s.stormcallerHold = null);
		}
		q.stood = null;
		q.size = Math.min(q.size, runLimit(b.stormcallerHold));
		q.chain.length = Math.min(q.chain.length, q.size);
	}
	mend(c, q);
	// It learns to be longer only on the bodies it already holds.
	if (now >= q.next && q.chain.length === q.size) {
		q.next = now + HOLD.grow;
		q.size = Math.min(limit(b.stormcallerHold, stance), q.size + 1);
	}
	fill(c, q, api);
	if (q.chain.length) q.seen = now;
	else if (now - q.seen > HOLD.wait) s.stormcallerHold = null;
	if (now < q.tick) return;
	q.tick = now + HOLD.tick;
	let contact;
	for (const e of q.chain) {
		const hit = hurt(c, e, HOLD.power, 'stormcallerHold');
		if (hit > 0 && b.stormcallerHold >= 4 && e === q.chain.at(-1)) contact = e;
		if (!e.dead) room.slowEnemy(e, HOLD.slow, .35, h);
	}
	if (stance) feed(c, FEED.tick * q.chain.length);
	else if (q.chain.length >= HOLD.run && h.lastPosStill !== true && !h.dash && !h.dashPath && now - h.movedT < HOLD.stop) repel(room, h);
	return contact;
}

// The usual shot runs along the burning lightning: the same bodies, the same damage, the same answers of the cards.
export function pulse(c, src, api) {
	const { room, h, s, power, mul } = c, q = s.stormcallerHold;
	mend(c, q);
	const list = q.chain.slice(0, HOLD.main);
	if (!list.length) return false;
	const spots = list.map(e => ({ x: e.x, y: e.y }));
	tell(c, FX.hold, h.x, h.y);
	for (const e of list) room.hurtEnemy(e, power * mul, h, src);
	feed(c, FEED.hit * list.length);
	api.afterStorm({ ...c, target: list[0] }, spots.at(-1));
	return true;
}

export const snapPower = seconds => SNAP.base + SNAP.per * Math.min(SNAP.most, seconds);

function snap(c, q) {
	const { room, h, s } = c;
	s.stormHoldAt = room.time + HOLD.rest;
	mend(c, q);
	const list = q.chain.filter(e => !e.dead), power = snapPower(room.time - q.stood);
	if (!list.length) return;
	tell(c, FX.snap, h.x, h.y, power * 100, ...list.flatMap(e => [e.x, e.y]));
	for (const e of list) hurt(c, e, power, 'stormcallerSnap');
	count(h, 'stormcallerSnap');
}

// Zero for the time means the short one of the run.
export const row = q => [q.stood == null ? 0 : round(q.stood * 100), ...q.chain.map(e => e.id)];
