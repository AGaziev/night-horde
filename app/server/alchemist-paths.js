// Ранги, центр и источник принадлежат броску до самого последнего всплеска.
import { effectSource, usable } from './arsenal-effects.js';
import { brewTiming } from '../public/shared/weapon-paths.js';
import { TICK_HZ } from '../public/shared/content.js';
import { canShoveOrdinary } from './evo-common.js';
import { distance, point, round } from './smithy-native.js';

const POOLS = 15, BOTTLES = 12;
const onTick = seconds => Math.ceil(seconds * TICK_HZ) / TICK_HZ;
const milli = n => Math.round(n * 1000) / 1000;

export function brewRanks(h) {
	const { splashes = 0, boiling = 0 } = h.smithy?.paths ?? {};
	return splashes || boiling ? { splashes, boiling } : null;
}

function strike(c, at, radius, damage, src, seen, bossDamage = damage) {
	const { room, h } = c, time = milli(room.time), contacts = [], ids = [];
	for (const e of room.grid.query(at.x, at.y, radius + room.maxEnemyR, [])) {
		const d = distance(at, e);
		if (e.dead || d > radius + e.r || (e.boss && seen?.has(e.id))) continue;
		const hp = e.hp, dx = e.x - at.x, dy = e.y - at.y;
		const power = e.boss ? bossDamage : damage;
		const free = canShoveOrdinary(e, room.time);
		const dealt = room.hurtEnemy(e, power, h, src, -dx, -dy, time, true);
		if (!(dealt > 0) || (!e.dead && e.hp >= hp)) continue;
		if (e.boss) seen?.add(e.id);
		const k = d ? Math.min(1, radius / d) : 0;
		ids.push(e.id);
		contacts.push(round(at.x + dx*k), round(at.y + dy*k));
		if (free && canShoveOrdinary(e, room.time))
			room.knock(e, at.x, at.y, 14);
	}
	if (contacts.length) {
		room.fx.push(['pathContact', h.pid, 'potion', round(time * 1000), ids, contacts]);
	}
	room.breakAround(at.x, at.y, radius, h);
}

function toss(c, from, at, flight, appearance, land, delay = 0) {
	const { room, h } = c;
	if ((h.brewFlights ?? 0) >= BOTTLES) return;
	h.brewFlights = (h.brewFlights ?? 0) + 1;
	// Клиенту нужен точный такт посадки. Прежняя длительность также выбирает рисунок склянки.
	const start = room.time + delay;
	const landingDelay = delay + onTick(flight);
	room.fx.push(['lob', room.nextId++, round(from.x), round(from.y), round(at.x), round(at.y),
		flight, milli(start), 4 + appearance, 1, milli(room.time + landingDelay)]);
	room.after(landingDelay, () => {
		h.brewFlights--;
		if (usable(room, h)) land();
	});
}

function pool(c, at, radius, damage, life, boil, src, first, center = false, appearance = 0) {
	const z = c.room.addPatch(c.h, at.x, at.y, radius, life, damage * .29, .43, src, 0, 'mixture', POOLS, {
		wet: true, slow: .18, zk: 5 + appearance, ...(!center && { lab: false }), ...(first && { firstTick: { src: first, seen: new Set() } }),
	});
	z.t = z.tick;
	z.brew = [z.id, round(at.x), round(at.y), round(radius), milli(c.room.time), milli(c.room.time + (Math.ceil(life*TICK_HZ)-1)/TICK_HZ), boil];
	c.room.fx.push(['brewPool', ...z.brew]);
	return z;
}

function boilOver(c, at, rank, damage) {
	const { room, h, area, a } = c;
	if (!usable(room, h)) return;
	const radius = (rank >= 2 ? 95 : 51) * area, src = effectSource(c.src, 'boiling');
	room.fx.push(['buildring', round(at.x), round(at.y), round(radius), 3, 0, 'boiling', milli(room.time)]);
	strike(c, at, radius, damage * (rank === 3 ? 2.25 : 1), src, null, damage * (rank === 3 ? .85 : .68));
	if (rank < 3) return;
	const seen = new Set();
	for (const offset of [-1, .16, 1.2]) {
		const end = point(at, a + offset, 108 * area);
		toss(c, at, end, .27, 0, () => {
			strike(c, end, 30 * area, damage * .7, src, seen, damage * .34);
			pool(c, end, 30 * area, damage * .5, .73, 0, src);
		});
	}
}

export function brewVolley(c, spot, ranks, damage, primary = {}) {
	const { splashes, boiling } = ranks, seen = new Set();
	const central = primary.hit ?? c.src;
	// Посадка видна с того же такта, на котором Room исполняет таймер.
	const bottle = onTick(brewTiming.bottle);
	const launch = (at, radius, power, center) => {
		const src = center ? central : effectSource(c.src, 'splashes');
		const flight = !splashes ? .24 : center ? brewTiming.bottle : brewTiming.drop;
		toss(c, center ? c.p : spot, at, flight, center ? primary.appearance ?? 0 : 0, () => {
			strike(c, at, radius, power, src, seen);
			const wet = effectSource(c.src, center ? 'potion' : 'splashes');
			const z = pool(c, at, radius, power, 2.97, center ? boiling : 0, wet, center && primary.first, center, center ? primary.appearance : 0);
			if (center) {
				primary.landed?.(z);
				if (boiling) z.onEmpty = () => boilOver(c, at, boiling, power);
			}
		}, center ? 0 : bottle);
	};
	launch(spot, 51 * c.area, damage, true);
	const count = splashes >= 2 ? 4 : splashes ? 2 : 0;
	for (const turn of [Math.PI/2, -Math.PI/2, 0, Math.PI].slice(0, count)) {
		launch(point(spot, c.a + turn, 58 * c.area), (splashes === 3 ? 51 : 37) * c.area,
			damage * (splashes === 3 ? .7 : .5), false);
	}
}
