import { randomUUID } from 'node:crypto';
import { BOSS_ITEMS } from '../public/shared/boss-items.js';

const keys = Object.keys(BOSS_ITEMS);
const near = (a, b, r) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= r * r;
const hasItem = (h, id) => h?.bossItems?.ids.includes(id);
export function initBossItems(room, h) {
	const catchup = h.lateJoin ? Math.ceil(Math.min(4, room.bossChests) / 2) : 0;
	h.bossItems = { ids: [], ready: {}, queue: [], rejected: [], log: [], runes: 0,
		catchupStage: h.lateJoin ? h.level - 1 : 0 };
	for (let i = 0; i < catchup; i++) h.bossItems.queue.push(batch(room));
}

export function holdsBossSeat(room, pid) {
	const h = room?.heroes.get(pid), b = h?.bossItems;
	return room?.state === 'play' && !room.fin?.lord && h?.offline && (b?.hand || b?.queue.length)
		&& [...room.heroes.values()].some(ally => !ally.offline);
}

function waitingForLanding(room, h) {
	const landed = h.flightPose?.[2];
	return h.flight || (Number.isFinite(landed) && room.time < landed + 1)
		|| (h.smithyChoice && h.evoTurn >= 0) || h.bossItems.afterEvo > room.time;
}

function batch(room) {
	return { boss: room.bossChests, shown: {}, seconds: room.finPlan?.lord - room.time <= 12 ? 8 : 12 };
}

function repel(room, origin, r) {
	for (const e of room.enemies) {
		if (e.dead || e.boss || e.elite || !near(origin, e, r)) continue;
		room.knock(e, origin.x, origin.y, 120);
		room.stun(e, 1.5);
	}
}

const lifetime = { fall: .5, ward: .5, aegis: 2, sand: 3, salt: 4, smoke: 2, anchor: 1.1, camp: 5, debt: .35 };
function field(room, h, id, origin = h) {
	const start = room.time;
	const events = (room.bossFields || []).filter(e => e.end > start);
	events.push({ key: ++room.bossFieldSeq, pid: h?.pid ?? 0, id, x: origin.x, y: origin.y, start, end: start + lifetime[id] });
	room.bossFields = events;
}

export function bossLoot(room, boss) {
	repel(room, boss, 400);
	field(room, null, 'fall', boss);
	const reward = batch(room);
	for (const h of room.heroes.values()) {
		const b = h.bossItems;
		if (b && b.ids.length + b.queue.length + Number(!!b.hand) < 6) b.queue.push(reward);
	}
}

function draw(room, h, batch) {
	const b = h.bossItems, count = room.heroes.size;
	const reserved = [...room.heroes.values()].filter(o => o.bossItems?.hand?.options.includes('aegis')).length;
	const available = Math.max(0, Math.ceil(count / 3) - room.aegisTaken - reserved);
	batch.aegisOffers ??= available;
	const aegis = batch.boss >= 2 && available > 0 && batch.aegisOffers > 0;
	const pool = keys.filter(id => !b.ids.includes(id) && (id !== 'camp' || count > 1) && (id !== 'aegis' || aegis));
	const options = [], groups = new Set();
	// При тесном пуле выдаём наименее показанную карту. Отвергнутые
	// возвращаются лишь когда из остальных уже нельзя составить тройку.
	const roll = Object.fromEntries(pool.map(id => [id, Math.random()]));
	const rank = id => {
		const seen = batch.shown[id] || 0, group = BOSS_ITEMS[id].group;
		return Number(b.rejected.includes(id)) * 1000 + Math.max(0, seen - 1) * 10
			- Number(id === 'camp' && !b.seenCamp && batch.boss <= 2) * (batch.boss === 2 ? 200 : 8)
			- Number(id === 'aegis') * 5
			+ Number(groups.has(group)) * 4 + seen + roll[id];
	};
	while (pool.length && options.length < 3) {
		pool.sort((a, b) => rank(a) - rank(b));
		const id = pool.shift();
		options.push(id);
		groups.add(BOSS_ITEMS[id].group);
		batch.shown[id] = (batch.shown[id] || 0) + 1;
	}
	if (options.includes('aegis')) batch.aegisOffers--;
	if (options.includes('camp')) b.seenCamp = true;
	const index = Math.max(0, options.findIndex(id => ['ward', 'sand', 'aegis', 'smoke', 'salt'].includes(id)));
	return { id: randomUUID(), options, index, left: batch.seconds };
}

export function sendBossHand(room, h) {
	const b = h.bossItems;
	if (b) room.send(h.pid, { t: 'boss-hand', hand: b.hand && !b.suspended ? { ...b.hand } : null });
}

export function takeBossItem(room, h, msg) {
	const b = h?.bossItems, hand = b?.hand;
	// The answer that closed the hand may be lost. A repeat takes nothing and brings the current one.
	if (room.state === 'play' && b && !h.offline && msg.t === 'boss-pick' && msg.id !== hand?.id) return sendBossHand(room, h);
	if (room.state !== 'play' || !hand || b.suspended || h.offline || msg.id !== hand.id || !Number.isInteger(msg.i)) return;
	const id = hand.options[msg.i];
	if (!id) return;
	if (msg.t === 'boss-focus') {
		hand.index = msg.i;
		return;
	}
	b.ids.push(id);
	if (id === 'salt') b.saltFrom = room.time;
	b.log.push([room.time, id]);
	b.rejected = hand.options.filter(other => other !== id);
	b.hand = null;
	if (id === 'aegis') {
		room.aegisTaken = (room.aegisTaken || 0) + 1;
		if (h.st === 1) activateAegis(room, h);
	}
	sendBossHand(room, h);
}

// Бой на выборе предмета идёт и в соло. Пауза останавливает и бой, и отсчёт руки.
export function tickBossHands(room, dt) {
	for (const h of room.heroes.values()) {
		const b = h.bossItems;
		if (!b || h.offline || (!b.hand && !b.queue.length)) continue;
		if (waitingForLanding(room, h)) {
			if (b.hand && !b.suspended) {
				b.suspended = true;
				sendBossHand(room, h);
			}
			continue;
		}
		if (b.suspended) {
			b.suspended = false;
			sendBossHand(room, h);
		}
		if (b.hand) {
			b.hand.left -= dt;
			if (b.hand.left <= 1e-8) takeBossItem(room, h, { id: b.hand.id, i: b.hand.index });
		}
		if (b.hand || !b.queue.length || h.smithy.stage < b.catchupStage) continue;
		b.hand = draw(room, h, b.queue.shift());
		sendBossHand(room, h);
	}
}

export function discardAbsentHands(room) {
	for (const h of room.heroes.values()) if (h.offline && h.bossItems) {
		h.bossItems.queue.length = 0;
		h.bossItems.hand = null;
	}
}

export function activateAegis(room, h) {
	const b = h.bossItems;
	if (!hasItem(h, 'aegis') || b.spent) return false;
	// Два смертельных попадания в одном такте делят уже начавшийся подъём.
	for (const ally of room.heroes.values()) if (ally !== h && ally.bossItems?.aegisAt === room.time && near(h, ally, 320)) {
		room.manualRevive(h, [ally]);
		h.hp = h.maxHp * .4;
		return true;
	}
	b.spent = true;
	b.aegisAt = room.time;
	b.riseAt = room.time + 2;
	h.hp = 1;
	h.st = 0;
	h.rev = 0;
	h.downCause = null;
	h.iframes = 2;
	repel(room, h, 320);
	for (const ally of room.heroes.values()) if (ally.st === 1 && !ally.offline && near(h, ally, 320)) {
		room.manualRevive(ally, [h]);
		ally.hp = ally.maxHp * .4;
	}
	field(room, h, 'aegis');
	return true;
}

export function wardHit(room, h, damage, strike) {
	const b = h.bossItems;
	if (!hasItem(h, 'ward') || b.ready.ward > room.time) return damage;
	if (!(b.nextRune > room.time)) {
		b.nextRune = room.time + .4;
		if (++b.runes === 5) {
			b.runes = 0;
			b.ready.ward = room.time + 8;
			const { power, src } = strike(room, h);
			for (const e of room.enemies) {
				if (e.dead || !near(h, e, 220 + e.r)) continue;
				const dealt = room.hurtEnemy(e, power * (e.boss ? 1 : 3), h, src);
				if (dealt && !e.boss && !e.dead) room.knock(e, h.x, h.y, 120);
			}
			field(room, h, 'ward');
		}
	}
	return damage * .6;
}

export function tickRise(room, h) {
	const b = h.bossItems;
	if (!b?.riseAt || room.time < b.riseAt) return;
	delete b.riseAt;
	if (!h.offline && !h.st) h.hp = h.maxHp * .6;
}

function ready(room, h, id) {
	return hasItem(h, id) && !(h.bossItems.ready[id] > room.time);
}
function used(room, h, id, cooldown) {
	h.bossItems.ready[id] = room.time + cooldown;
	field(room, h, id);
}

export function stopTime(room, h, before) {
	if (!ready(room, h, 'sand') || before < h.maxHp * .35 || h.hp >= h.maxHp * .35) return false;
	for (const ally of room.heroes.values()) {
		const zone = ally.bossItems?.sand;
		if (zone?.end > room.time && near(h, zone, 450)) return false;
	}
	h.bossItems.sand = { x: h.x, y: h.y, end: room.time + 3 };
	used(room, h, 'sand', 50);
	for (const e of room.enemies) if (!e.dead && !e.finLord && near(h, e, 450)) {
		if (e.boss) room.slowEnemy(e, .5, 3, h, .5);
		else {
			e.frozenT = Math.max(e.frozenT, room.time + 3);
			e.sandUntil = room.time + 3;
		}
	}
	for (const s of room.hostile) if (s.life > 0 && near(h, s, 450)) {
		s.sandAt = room.time;
		s.sandUntil = room.time + 3;
		room.fx.push(['sandshot', s.id, s.x, s.y, room.time, s.sandUntil, s.life]);
	}
	h.hp = Math.max(1, h.hp);
	return true;
}

// Место, скорость и остаток полёта выстрелов, которых коснулись часы.
export const sandRows = room => room.hostile.filter(s => s.sandUntil && s.life > 0)
	.map(s => [s.id, s.x, s.y, s.vx, s.vy, s.r ?? 0, s.sandUntil, s.life, s.sandAt]);

export function bossDash(room, h) {
	// До ускорения рывка Шпора снимала 0,24 с за ранг с базовых 12 с.
	const period = 12 - .24 * (h.arsenal?.dash || 0);
	if (hasItem(h, 'debt')) h.bossItems.ready.debt = room.time + .35;
	if (ready(room, h, 'anchor')) {
		const targets = room.enemies.filter(e => !e.dead && !e.boss && !e.chain && !e.hornCarrier && !(e.anchorUntil > room.time) && near(h, e, 210));
		if (targets.length >= 5) {
			used(room, h, 'anchor', period);
			for (const e of targets.slice(0, 40)) {
				e.chain = { t0: room.time, t1: room.time + .3, x0: e.x, y0: e.y,
					x1: e.elite ? (e.x + h.x) / 2 : h.x, y1: e.elite ? (e.y + h.y) / 2 : h.y };
				e.anchorUntil = room.time + 1.1;
				room.stun(e, 1.1);
			}
		}
	}
	if (ready(room, h, 'smoke')) {
		used(room, h, 'smoke', period);
		room.smokes.push({ owner: h, x: h.x, y: h.y, r: 110, t: room.time + 2, bossItem: true });
	}
}

export function canBorrow(room, h) {
	return ready(room, h, 'debt') && h.hp >= 10 && h.hp > h.maxHp * .06;
}
export function payDash(room, h) {
	const paid = h.maxHp * .06;
	h.hp -= paid;
	const debts = h.bossItems.debts ??= [];
	debts.push({ paid, kills: 0, end: room.time + 3 });
	field(room, h, 'debt');
}
export function repayKill(room, h) {
	const debts = h.bossItems?.debts;
	if (!debts?.length) return;
	h.bossItems.debts = debts.filter(d => {
		if (d.end < room.time) return false;
		if (++d.kills < 10) return true;
		if (!h.st) h.hp = Math.min(h.maxHp, h.hp + d.paid);
		return false;
	});
}

export function tickBossFields(room, dt) {
	for (const h of room.heroes.values()) {
		const b = h.bossItems;
		if (!b?.ids.length || h.offline || h.st) continue;
		if (ready(room, h, 'salt') && room.time - Math.max(h.movedT || 0, b.saltFrom || 0) >= .8) {
			used(room, h, 'salt', 16);
			room.salts.push({ owner: h, x: h.x, y: h.y, r: 130, t: room.time + 4, touches: new Map(), bossItem: true });
		}
		if (!ready(room, h, 'camp')) continue;
		const close = [...room.heroes.values()].filter(o => o !== h && !o.offline && near(h, o, 60));
		b.campWait = close.length && room.time - h.movedT >= dt ? (b.campWait || 0) + dt : 0;
		if (b.campWait < 1.5 && !close.some(o => o.st === 1)) continue;
		used(room, h, 'camp', 30);
		room.fx.push(['campfire', h.x, h.y]);
		b.campWait = 0;
		room.camps.push({ owner: h, x: h.x, y: h.y, r: 150, t: room.time + 5, born: room.time, bossItem: true });
	}
}
