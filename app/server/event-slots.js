import { sendSmithy } from './smithy.js';
import { EVENT_INDEX, EVENTS } from '../public/shared/content.js';
import { EVENT_SLOTS, SHORT_ROUTES, SLOT_HUNTS } from '../public/shared/event-slots.js';
import { rotation, spawnChampion } from './living-encounters.js';
import { touches, wispPoint, WISP_SWAY } from './living-routes.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const offset = (p, angle, d) => ({ x: p.x + Math.cos(angle) * d, y: p.y + Math.sin(angle) * d });
const inside = p => Math.max(Math.abs(p.x), Math.abs(p.y)) <= 99990;

// Сначала ищем место у самого плотного отряда. У края поля поворачиваем
// весь рисунок, сохраняя углы между печатями и расстояния до героев.
function place(heroes, shape, min, origin, follow = false, previous = []) {
	const density = heroes.map(h => heroes.filter(g => distance(h, g) <= 900).length);
	const highest = Math.max(...density);
	const anchors = origin ? [origin] : heroes.filter((_, i) => density[i] === highest);
	const first = Math.random() * Math.PI * 2;
	const clear = p => inside(p) && heroes.every(h => distance(p, h) >= min)
		&& previous.every(q => distance(p, q) >= 300);
	for (const h of anchors) {
		const heading = follow && (h.mvx || h.mvy) ? Math.atan2(h.mvy, h.mvx) : first;
		for (let i = 0; i < 64; i++) {
			const a = heading + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 32;
			const points = shape(h, a);
			if (points.every(clear)) return { a, points };
		}
	}
}

function ownCard(room, h) {
	// До #867 вместо карты своего оружия выдаём долю действующего уровня.
	room.addXp(h, .4 * room.xpNeed(h));
}

export class EventSlots {
	constructor(room) {
		this.room = room;
		this.slots = EVENT_SLOTS[room.mode];
		this.index = 0;
		this.flightTime = 0;
		this.route = null;
		this.hunt = null;
		this.link = null;
		this.flashes = [];
		this.shards = new Set();
	}

	tick(alive, dt) {
		if (this.index === Infinity) return;
		const room = this.room, now = room.time, minor = room.events;
		if (now >= (room.finPlan?.pre ?? room.runLength) || room.fin) {
			if (minor.cur) {
				if (minor.cur.shade) minor.cur.shade.dead = true;
				minor.finish(0);
			}
			if (this.route) this.finishRoute(false);
			if (this.hunt) this.finishHunt(false);
			room.items = room.items.filter(it => !it.slotReward && !this.shards.has(it));
			this.index = Infinity;
			this.flashes.length = 0;
			this.shards.clear();
			this.link = null;
			return;
		}
		if (this.flashes.length && now >= this.flashes[0].at + .4) this.flashes = this.flashes.filter(f => now < f.at + .4);
		const flying = room.heroes.values().some(h => h.flight);
		const pause = flying ? Math.min(dt, Math.max(0, 10 - this.flightTime)) : 0;
		this.flightTime = flying ? this.flightTime + pause : 0;
		if (minor.cur) {
			minor.cur.end += pause;
			if (minor.cur.stars) this.stepStars(alive);
			else minor.step(alive);
		}
		if (this.route) {
			this.route.end += pause;
			this.route.paused += pause;
			this.stepRoute(alive);
		}
		if (this.hunt) {
			this.hunt.end += pause;
			if (now >= this.hunt.end) this.finishHunt(false);
		}
		if (this.link && now >= this.link.end) this.link = null;
		while (this.index < this.slots.length) {
			const [at, size, options] = this.slots[this.index];
			if (now + 1e-8 < at) break;
			const bosses = new Set(room.bosses.filter(e => !e.dead).map(e => e.group || e.id)).size;
			if (size === 'big' && bosses >= 2 && now < at + 20) break;
			this.index++;
			if (now > at + (size === 'big' ? 20 : dt) + 1e-8) continue;
			if (size === 'big' ? this.hunt || bosses >= 2 : this.route || minor.cur) continue;
			const anchors = alive.length ? alive : [...room.heroes.values()].filter(h => h.flight);
			if (!anchors.length) continue;
			let id = options[0];
			if (options.length > 1) {
				const choices = room.eventChoices ??= new Map();
				if (!choices.has(options)) choices.set(options, rotation(options));
				id = choices.get(options)();
			}
			this.start(id, anchors, bosses > 0);
		}
	}

	start(id, alive, quiet = false) {
		const room = this.room, now = room.time;
		const hunt = SLOT_HUNTS.find(h => h.id === id);
		if (hunt) {
			// Обычно охота выходит рядом. Если там стоят напарники, отступаем дальше, но не за 1100 от ближайшего.
			let placed;
			for (const d of [280, 500, 800, 1050]) if ((placed = place(alive, (h, a) => [offset(h, a, d)], 250))) break;
			if (!placed) return;
			const [p] = placed.points;
			const enemy = spawnChampion(room, hunt, alive, [p.x, p.y]);
			enemy.slotHunt = true;
			this.hunt = { def: hunt, enemy, at: now, end: now + hunt.dur };
			room.fx.push(['slotStart', hunt.id, 0]);
			return;
		}
		if (Object.hasOwn(SHORT_ROUTES, id)) {
			const def = SHORT_ROUTES[id];
			const d = id === 'seals' ? (alive.length === 1 ? 450 : 650) : 600;
			const placed = place(alive, (h, a) => {
				const p = offset(h, a, d);
				if (id === 'seals') return [p, offset(h, a+1.18, d)];
				if (id === 'wisp') {
					const end = offset(p, a, 90 * def.duration);
					return [p, ...[p,end].flatMap(q => [-1,1].map(side => offset(q, a + Math.PI/2, side * WISP_SWAY)))];
				}
				return [p];
			}, 250);
			if (!placed) return;
			const points = id === 'wisp' ? placed.points.slice(0, 1) : placed.points;
			this.route = { id, at: now, changed: now, end: now + def.duration, done: 0, paused: 0,
				a: placed.a, points, first: points[0] };
			room.fx.push(['slotStart', id, +quiet]);
			return;
		}
		const placed = place(alive, (h, a) => id === 'star'
			? [-.68, 0, .68].map(turn => offset(h, a+turn, 600))
			: [offset(h, a, 500)], 250, null, id === 'star');
		if (!placed) return;
		const p = placed.points[0];
		room.events.begin(EVENT_INDEX[id], alive, { point: [p.x, p.y], quiet });
		if (id === 'star') {
			room.events.cur.stars = placed.points;
			room.events.cur.fallen = 0;
			room.events.cur.collected = 0;
		}
	}

	stepStars(alive) {
		const room = this.room, ev = room.events.cur;
		if (room.time < ev.end && ev.phase === 0) return;
		if (ev.phase === 1) {
			if (room.time >= ev.end || !room.items.some(it => it.starfall === ev)) room.events.finish(+(ev.collected > 0));
			return;
		}
		room.events.starFall(ev);
		if (ev.item) {
			ev.item.starfall = ev;
			this.shards.add(ev.item);
		}
		let next = ev.stars[++ev.fallen];
		if (!next) return;
		if (alive.length && (!alive.some(h => distance(next, h) <= 1000) || alive.some(h => distance(next, h) < 250))) {
			const previous = ev.stars.slice(0, ev.fallen);
			for (const d of [600, 850, 1000]) {
				const placed = place(alive,(h, a) => [offset(h, a, d)], 250, null, true, previous);
				if (placed) {
					next = ev.stars[ev.fallen] = placed.points[0];
					break;
				}
			}
		}
		ev.phase = 0;
		ev.x = next.x;
		ev.y = next.y;
		ev.r = EVENTS[EVENT_INDEX.star].r;
		ev.end = room.time + 3;
		room.fx.push(['warn', Math.round(ev.x), Math.round(ev.y), ev.r, 3]);
	}

	collectShard(item) {
		if (!this.shards.delete(item)) return;
		item.starfall.collected++;
		for (const h of this.room.heroes.values()) {
			this.room.addXp(h, .12 * this.room.xpNeed(h));
			if (!h.st) h.hp = Math.min(h.maxHp, h.hp + 10);
		}
	}

	stepRoute(alive) {
		const r = this.route, room = this.room;
		if (room.time >= r.end) return this.finishRoute(false);
		if (r.id === 'wisp') {
			const elapsed = room.time - r.at - r.paused;
			r.points[0] = wispPoint(r.first, r.a, 90, elapsed);
		}
		for (let i = r.points.length-1; i >= 0; i--) {
			const p = r.points[i], taker = alive.find(h => touches(h, p));
			if (!taker) continue;
			r.points.splice(i, 1);
			r.changed = room.time;
			r.done++;
			this.flashes.push({ x: Math.round(p.x), y: Math.round(p.y), at: room.time });
			for (const h of alive) h.hp = Math.min(h.maxHp, h.hp + .1 * h.maxHp);
			for (const e of room.enemies) {
				if (!e.dead && !e.boss && !e.hold && !(e.glassUntil > room.time || e.immuneT > room.time)
					&& distance(e, p) < 150 + e.r) room.knock(e, p.x, p.y, 85);
			}
			if (r.id === 'beacons' && r.done < 3) {
				const next = place(alive, (h, a) => [offset(h, a, 500)], 250, taker);
				if (!next) return this.finishRoute(false);
				r.points = next.points;
				return;
			}
			if (r.id === 'seals') {
				if (r.done === 1) r.touched = p;
				else this.link = { points: [r.touched, p], at: room.time, end: room.time + 6 };
			}
			if (!r.points.length) return this.finishRoute(true);
		}
	}

	finishRoute(won) {
		const r = this.route, room = this.room;
		this.route = null;
		room.fx.push(['slotEnd', r.id, +won]);
		room.runLog?.event(room,{ id: r.id, name: SHORT_ROUTES[r.id].name, scheduled: true, at: r.at, end: room.time, res: +won, done: r.done });
		if (!won) return;
		for (const h of room.heroes.values()) {
			if (r.id === 'seals') {
				h.rerolls++;
				room.addXp(h, .4 * room.xpNeed(h));
				if (h.offer) room.sendOffer(h);
				if (h.smithy) sendSmithy(room, h);
			} else ownCard(room, h);
		}
	}

	huntKilled(e) {
		if (this.hunt?.enemy !== e) return;
		this.finishHunt(true);
		const chest = this.room.dropItem('chest', e.x, e.y);
		if (chest) chest.slotReward = true;
	}

	finishHunt(won) {
		const { enemy, def, at } = this.hunt, room = this.room;
		this.hunt = null;
		enemy.dead = true;
		for (const e of room.enemies) if (e.huntOwner === enemy) e.dead = true;
		room.blasts = room.blasts.filter(b => b.from !== def.id + ':blast');
		room.hostile = room.hostile.filter(s => {
			if (s.shooter !== enemy) return true;
			room.fx.push(['epend', s.id, room.time, s.x, s.y, 0]);
			return false;
		});
		room.fx.push(['slotEnd', def.id, +won]);
		room.runLog?.event(room,{ id: def.id, name: def.name, scheduled: true, at, end: room.time, res: +won });
	}

	snapshot(msg) {
		const r = this.route, h = this.hunt;
		if (this.room.events.cur?.scheduled) msg.slotSmall = true;
		if (this.flashes.length) msg.slotFlashes = this.flashes.slice();
		if (r) msg.slotRoute = { id: r.id, changed: r.changed, end: r.end, done: r.done, points: r.points.map(p => ({...p})) };
		if (h) msg.slotHunt = { id: h.def.id, end: h.end, x: Math.round(h.enemy.x), y: Math.round(h.enemy.y) };
		if (this.link) msg.sealLink = this.link;
	}
}
