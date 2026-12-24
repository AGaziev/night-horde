// #751 «Долгая молния» and «Обрыв». While she stands the lightning does not go out: it takes one body more
// every moment. The first step lets it go, and with the development everybody on it gets the snap.
import { distance, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { FX, hurt, open, tell } from './evo-stormcaller-kit.js';
import { feed, FEED } from './evo-stormcaller-cloud.js';

export const HOLD = { stop: .2, grow: .3, most: 8, link: 135, stretch: 200, tick: .25, power: .17, slow: .35, main: 3, rest: .4 };
export const SNAP = { base: .45, per: .4, most: 3 };

export const held = s => (s.stormcallerHold?.chain.length ? s.stormcallerHold : null);

const still = c => c.s.still >= HOLD.stop - 1e-8 && c.h.lastPosStill !== false && !c.h.dash && !c.h.dashPath;

// The dead drop out. Where two neighbours are too far apart, the rest of the chain is lost.
function mend(c, q) {
	const { room, h, k, area } = c, out = [];
	let prev = h, reach = k.range + 40;
	for (const e of q.chain) {
		if (!open(room, e)) continue;
		if (distance(prev, e) > reach) break;
		out.push(e);
		prev = e;
		reach = HOLD.stretch * area;
	}
	q.chain = out;
}

function grow(c, q, api) {
	const { room, h, area, k } = c;
	const next = q.chain.length ? room.nearestFrom(q.chain.at(-1), q.chain, HOLD.link * area) : api.targetFor(c, h, k.range);
	if (next && open(room, next)) q.chain.push(next);
}

export function step(c, api) {
	const { room, h, s, b } = c, now = room.time, q = s.stormcallerHold;
	if (!b.stormcallerHold) return void (s.stormcallerHold = null);
	if (!still(c)) {
		if (q?.chain.length) snap(c, q);
		if (q) s.stormcallerHold = null;
		return;
	}
	if (!q) {
		if (now < (s.stormHoldAt ?? 0)) return;
		const fresh = { since: now, chain: [], next: now + HOLD.grow, tick: now + HOLD.tick };
		grow(c, fresh, api);
		if (!fresh.chain.length) return;
		s.stormcallerHold = fresh;
		count(h, 'stormcallerHold');
		return tell(c, FX.hold, h.x, h.y);
	}
	mend(c, q);
	if (now >= q.next || !q.chain.length) {
		q.next = now + HOLD.grow;
		if (q.chain.length < HOLD.most) grow(c, q, api);
	}
	if (!q.chain.length) return void (s.stormcallerHold = null);
	if (now < q.tick) return;
	q.tick = now + HOLD.tick;
	for (const e of q.chain) {
		hurt(c, e, HOLD.power, 'stormcallerHold');
		if (!e.dead) room.slowEnemy(e, HOLD.slow, .35, h);
	}
	feed(c, FEED.tick * q.chain.length);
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
	if (!c.b.stormcallerSnap) return;
	mend(c, q);
	const list = q.chain.filter(e => !e.dead), power = snapPower(room.time - q.since);
	if (!list.length) return;
	tell(c, FX.snap, h.x, h.y, power * 100, ...list.flatMap(e => [e.x, e.y]));
	for (const e of list) hurt(c, e, power, 'stormcallerSnap');
	count(h, 'stormcallerSnap');
}

export const row = q => [round(q.since * 100), ...q.chain.map(e => e.id)];
