import { randomUUID } from 'node:crypto';
import { clampToRing, PLAYER_RADIUS, ENEMIES } from '../public/shared/content.js';
import { point, position, shotKind, zap, hitCircle } from './smithy-native.js';
import { DASH, segmentDistance2 } from '../public/shared/mobility.js';
import { nativeItemStrike, replayMelee } from './arsenal-combat.js';
import { BOSS_ITEMS } from '../public/shared/boss-items.js';

const keys = Object.keys(BOSS_ITEMS).filter(id => BOSS_ITEMS[id].group !== 'trophy');
const trophies = {ram:'horns', brood:'swarm', gunner:'pipes', twin:'face', half:'face'};
const near = (a, b, r) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= r * r;
const hasItem = (h, id) => h?.bossItems?.ids.includes(id);
export function initBossItems(room, h) {
	const catchup = h.lateJoin ? Math.ceil(Math.min(4, room.bossChests) / 2) : 0;
	h.bossItems = { ids: [], ready: {}, queue: [], rejected: [], log: [], runes: 0,
		catchupStage: h.lateJoin ? h.level - 1 : 0 };
	for (let i = 0; i < catchup; i++) {
		const boss = Math.min(room.bossChests, (i+1)*2);
		h.bossItems.queue.push({ ...batch(room), boss, trophy:room.bossTrophies?.[boss-1] });
	}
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

const lifetime = { fall: .5, ward: .5, aegis: 2, sand: 3, salt: 4, smoke: 2, anchor: 1.1, camp: 5, debt: .35, lantern: 1, soul: .35 };
function field(room, h, id, origin = h, extra = {}) {
	const start = room.time;
	const events = (room.bossFields || []).filter(e => e.end > start);
	events.push({ key: ++room.bossFieldSeq, pid: h?.pid ?? 0, id, x: origin.x, y: origin.y, ...extra, start, end: extra.end ?? start + lifetime[id] });
	room.bossFields = events;
}

export function bossLoot(room, boss) {
	repel(room, boss, 400);
	field(room, null, 'fall', boss);
	const reward = { ...batch(room), trophy: trophies[boss.bk] };
	room.bossTrophies[reward.boss-1] = reward.trophy;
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
	const pool = keys.filter(id => !b.ids.includes(id) && (BOSS_ITEMS[id].group !== 'party' || count > 1) && (id !== 'lantern' || batch.boss < 4) && (id !== 'aegis' || aegis));
	const options = batch.trophy && !b.ids.includes(batch.trophy) ? [batch.trophy] : [];
	const groups = new Set();
	// При тесном пуле выдаём наименее показанную карту. Отвергнутые
	// возвращаются лишь когда из остальных уже нельзя составить тройку.
	const roll = Object.fromEntries(pool.map(id => [id, Math.random()]));
	const rank = id => {
		const seen = batch.shown[id] || 0, group = BOSS_ITEMS[id].group;
		return Number(b.rejected.includes(id)) * 1000 + Math.max(0, seen - 1) * 300
			- Number(group === 'party' && !b.seenParty && batch.boss <= 2 && count > 1) * (batch.boss === 2 ? 200 : 8)
			- Number(id === 'aegis') * 5
			+ Number(groups.has(group)) * 4 + seen + roll[id];
	};
	while (pool.length && options.length < 3) {
		const personal = (options.length === 1 && options[0] === batch.trophy) && pool.some(id => BOSS_ITEMS[id].group !== 'party' && !b.rejected.includes(id));
		const score = id => rank(id) + Number(personal && BOSS_ITEMS[id].group === 'party') * 500;
		pool.sort((a, b) => score(a) - score(b));
		const id = pool.shift();
		options.push(id);
		groups.add(BOSS_ITEMS[id].group);
		batch.shown[id] = (batch.shown[id] || 0) + 1;
	}
	if (options.includes('aegis')) batch.aegisOffers--;
	if (options.some(id => BOSS_ITEMS[id].group === 'party')) b.seenParty = true;
	const index = Math.max(0, options.findIndex(id => ['ward', 'sand', 'aegis', 'smoke', 'salt'].includes(id)));
	return { id: randomUUID(), options, index: options[index] === batch.trophy && options.length > 1 ? 1 : index, left: batch.seconds };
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
	if (id === 'swarm') b.bats = 5;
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

export function wardHit(room, h, damage, strike, source) {
	const b = h.bossItems;
	if (!hasItem(h, 'ward') || b.ready.ward > room.time) return damage;
	if (!source?.bossItem && !(b.nextRune > room.time)) {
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
		const targets = room.enemies.filter(e => !e.dead && !e.boss && !e.chain && !(e.anchorUntil > room.time) && near(h, e, 210));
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
		if (!b?.ids.length) continue;
		if (h.ropeOffer?.until < room.time) delete h.ropeOffer;
		if (b.spirit) stepSpirit(room, h, dt);
		if (b.wave) stepSouls(room, h);
		if (b.throws) stepThrows(room, h, dt);
		if (b.ids.includes('face')) stepShade(room, h);
		if (b.bats < 5 && b.nextBat <= room.time) {
			b.bats++;
			b.nextBat += 5;
		}
		if (h.offline || h.st) continue;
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

export function collectSoul(room, h, e) {
	const b = h.bossItems;
	if (!hasItem(h, 'lantern') || h.st || h.offline || b.souls >= 30 || !near(h, e, 300)) return;
	b.souls = (b.souls || 0) + 1;
	field(room, h, 'soul', e, { toX: h.x, toY: h.y });
}

function stepSouls(room, h) {
	const wave = h.bossItems.wave;
	const front = Math.min(420, 420 * (room.time - wave.start));
	for (const e of room.enemies) {
		if (e.dead || wave.hit.has(e.id)) continue;
		const x = e.x - wave.x, y = e.y - wave.y;
		const along = x * wave.dx + y * wave.dy, side = y * wave.dx - x * wave.dy;
		if (along < wave.front - e.r || along > front + e.r || Math.abs(side) > 45 + 45 * Math.max(0, Math.min(1, along / 420)) + e.r) continue;
		wave.hit.add(e.id);
		const damage = room.hurtEnemy(e, wave.power * (e.boss ? 1 : 2), h, wave.src);
		if (damage > 0 && !e.dead && !e.boss && !e.elite) {
			const sign = Math.sign(side) || 1;
			room.knock(e, e.x + wave.dy * sign, e.y - wave.dx * sign, 75);
		}
	}
	wave.front = front;
	if (front === 420) delete h.bossItems.wave;
}

function ferryDestination(h, ally, dash) {
	const other = ally.dash ?? ally.ropeOffer;
	if (other?.ferry === h.pid || other?.held && other.at === dash.at && other.x*dash.x+other.y*dash.y < -.86 && hasItem(ally,'rope')) {
		return {x:other.startX, y:other.startY};
	}
	return ally.bossItems?.spirit ?? ally;
}

function ropeTarget(room, h, d) {
	let best, distance = Infinity;
	for (const ally of room.heroes.values()) {
		if (ally === h || ally.offline || ally.st > 1) continue;
		const dest = ferryDestination(h,ally,d);
		const x = dest.x - d.startX, y = dest.y - d.startY, len = Math.hypot(x,y);
		if (len < 180 || len > 600 || len >= distance || x*d.x + y*d.y < Math.cos(Math.PI/6)*len) continue;
		best = ally;
		distance = len;
	}
	return best;
}

export function ropeAim(room, h) {
	if (h.st || h.offline || !ready(room,h,'rope') || h.dash?.ferry) return;
	const d = h.dash ?? {x:h.mvx ?? h.fx, y:h.mvy ?? h.fy, startX:h.x, startY:h.y};
	return ropeTarget(room,h,d)?.pid;
}

export function finishItemDash(room, h, d) {
	const b = h.bossItems;
	if (d.horns?.length) {
		const strike = nativeItemStrike(room,h);
		const flight = { dx:d.x, dy:d.y, left:160, row:d.horns, ...strike };
		for (const {e} of flight.row) e.hornImpacts = new Set();
		flight.src.weapon = 'horns';
		(h.bossItems.throws ??= []).push(flight);
	}
	if (d.ferry) {
		const ally = room.heroes.get(d.ferry);
		if (ally && !ally.offline && (d.endX === undefined || (h.x === d.endX && h.y === d.endY))) {
			b.shieldUntil = room.time + 3;
			ally.bossItems.shieldUntil = room.time + 3;
			if (ally.st === 1 && near(h,ally,60)) b.lifting = { pid: ally.pid, down: ally.downT };
		}
		return;
	}
	if (d.startX === undefined) return;
	if (b.souls >= 10 && ready(room, h, 'lantern')) {
		const { power, src } = nativeItemStrike(room, h);
		const direction = { dx: d.x, dy: d.y };
		field(room, h, 'lantern', h, { ...direction, souls: b.souls });
		b.wave = { ...direction, x: h.x, y: h.y, start: room.time, front: 0, hit: new Set(), power, src: { ...src, weapon: 'lantern' } };
		b.ready.lantern = room.time + 6;
		b.souls = 0;
	}
	if (!d.held || !ready(room, h, 'rope')) return;
	const ally = ropeTarget(room, h, d);
	if (!ally) return;
	// До ответа игрок свободно ходит и сохраняет заряд.
	h.ropeOffer = { x:d.x, y:d.y, at:d.at, startX:d.startX, startY:d.startY,
		ferry:ally.pid, until:room.time+1 };
	room.send(h.pid, {t:'dash-hold', run:room.runLog.id, request:h.dashAcceptedRequest});
}

export function confirmRope(room, h, msg) {
	const offer = h?.ropeOffer;
	if (!offer || msg.run !== room.runLog?.id || msg.request !== h.dashAcceptedRequest) return;
	delete h.ropeOffer;
	const ally = room.heroes.get(offer.ferry);
	if (room.state !== 'play' || room.frozen || h.st || h.offline || h.trap || h.stunT > room.time ||
		h.dash || offer.until < room.time || !ally || !ready(room,h,'rope') || ropeTarget(room,h,offer) !== ally) return;
	const b = h.bossItems;
	const dest = ferryDestination(h,ally,offer);
	const dx = dest.x - h.x, dy = dest.y - h.y, distance = Math.hypot(dx,dy);
	const duration = distance * DASH.duration / DASH.distance;
	if (!duration) {
		finishItemDash(room,h,{ferry:ally.pid});
		b.ready.rope = room.time+8;
		return;
	}
	h.dash = { x: dx/distance, y: dy/distance, left: duration, plain: true, ferry: ally.pid, endX:dest.x, endY:dest.y, startX:offer.startX, startY:offer.startY };
	h.fx = h.dash.x; h.fy = h.dash.y;
	h.moveEpoch++;
	b.ready.rope = room.time + 8;
	field(room, h, 'rope', h, { toX: dest.x, toY: dest.y, end: room.time + duration });
}

export function lightCandle(room, h) {
	if (!ready(room, h, 'candle') || ![...room.heroes.values()].some(o => o !== h && !o.st && !o.offline)) return;
	h.bossItems.spirit = { start: room.time, x: h.x, y: h.y, dx: 0, dy: 0 };
	h.bossItems.ready.candle = room.time + 90;
}

export function steerSpirit(room, h, msg) {
	const s = h?.bossItems?.spirit;
	if (!s || h.st !== 1 || h.offline || room.frozen || msg.start !== s.start || msg.run !== room.runLog.id) return;
	if (!Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
	const len = Math.max(1, Math.hypot(msg.x, msg.y));
	s.dx = msg.x/len; s.dy = msg.y/len; s.until = room.time + .3;
}

function stepSpirit(room, h, dt) {
	const s = h.bossItems.spirit;
	if (h.st !== 1 || room.time >= s.start + 12) {
		delete h.bossItems.spirit;
		return;
	}
	if (h.offline) return;
	if (s.until >= room.time) {
		s.x = Math.max(-100000, Math.min(100000, s.x + 200*dt*s.dx));
		s.y = Math.max(-100000, Math.min(100000, s.y + 200*dt*s.dy));
	}
	if (room.fin) [s.x,s.y] = clampToRing(s.x,s.y,room.fin.cx,room.fin.cy,Math.max(0,room.fin.r-PLAYER_RADIUS));
	if (room.time < s.start + 2) return;
	for (const ally of room.heroes.values()) if (!ally.st && !ally.offline && near(s, ally, PLAYER_RADIUS*2)) {
		h.x = s.x; h.y = s.y;
		h.moveEpoch = (h.moveEpoch ?? 0) + 1;
		room.manualRevive(h, []);
		h.hp = h.maxHp * .4;
		break;
	}
}

export const ignoresBat = (h,e) => e.def === ENEMIES.bat && !e.elite && hasItem(h,'swarm');

export function interceptBat(room,h,at,x,y) {
	const b = h.bossItems;
	if (!hasItem(h,'swarm') || (b.bats ?? 5) <= 0) return false;
	if ((b.bats ?? 5) === 5) b.nextBat = room.time + 5;
	b.bats = (b.bats ?? 5) - 1;
	const changes = (b.batChanges ?? []).filter(change => change[0] > room.time-.5);
	changes.push([at,b.bats,Math.round(x),Math.round(y)]);
	b.batChanges=changes;
	return true;
}

// Тела везёт этот же рывок. Один враг не может ехать на двух героях.
export function carryHorns(room,h,d,path) {
	if (!hasItem(h,'horns') || d.startX === undefined) return;
	const row = d.horns ??= [];
	const alreadyCarried = row.length;
	const seen = d.touched ??= new Set();
	let stop = Infinity;
	const contacts = [];
	for (const e of room.enemies) {
		if (e.dead || seen.has(e.id) || e.hornCarrier || e.hold || e.chain) continue;
		const dx = e.x-path.x, dy = e.y-path.y, along = dx*d.x+dy*d.y, side = dy*d.x-dx*d.y;
		if (along < 0 || Math.abs(side) > e.r+22 ||
			segmentDistance2(e.x,e.y,path.x,path.y,h.x+18*d.x,h.y+18*d.y) > (e.r+22)**2) continue;
		contacts.push({e, side, entry:Math.max(0,along-e.r-PLAYER_RADIUS)});
	}
	// Босс останавливает рога и закрывает рядовых за ним при любом порядке появления в комнате.
	contacts.sort((a,b) => a.entry-b.entry || Number(b.e.boss)-Number(a.e.boss));
	for (const {e,side,entry} of contacts) {
		if (entry > stop) break;
		if (e.elite || e.boss) {
			seen.add(e.id);
			const {power,src} = nativeItemStrike(room,h);
			src.weapon = 'horns';
			if (room.hurtEnemy(e,power,h,src)>0 && !e.boss) room.stun(e,1);
			if (e.boss) stop = entry;
		} else if (row.length < 12) {
			seen.add(e.id); e.hornCarrier = h.pid;
			if (!row.length) {
				d.left += DASH.duration*.4;
				field(room,h,'horns',h,{dx:d.x,dy:d.y,end:room.time+d.left+.30});
			}
			row.push({e, side});
		}
	}
	if (row.length > alreadyCarried) recordHornContact(room, true, row.slice(alreadyCarried));
	if (stop < Infinity) {
		const t = Math.min(stop,Math.hypot(path.moveX,path.moveY));
		h.x = path.x + d.x*t; h.y = path.y + d.y*t;
		path.moveX = h.x-path.x; path.moveY = h.y-path.y;
		path.duration = t*DASH.duration/DASH.distance;
		d.left = 0;
	}
	for (const [i,{e,side}] of row.entries()) {
		if (e.dead) continue;
		e.x = h.x + (22+i%3*7)*d.x-side*d.y;
		e.y = h.y + (22+i%3*7)*d.y+side*d.x;
	}
}

function recordHornContact(room, carried, row) {
	(room.hornContacts ??= []).push([room.time, carried, ...row.map(({e}) => e.id)]);
}

export function releaseHornBodies(room, row) {
	if (!row?.length) return;
	recordHornContact(room, false, row);
	for (const {e} of row) {
		delete e.hornCarrier;
		delete e.hornImpacts;
	}
}

export function discardHornThrows(room, h) {
	if (!h.bossItems?.throws) return;
	for (const flight of h.bossItems.throws) releaseHornBodies(room, flight.row);
	delete h.bossItems.throws;
}

function stepThrows(room,h,dt) {
	const b = h.bossItems;
	for (const flight of b.throws) {
		const travel = Math.min(flight.left,480*dt);
		for (const {e} of flight.row) {
			if (e.dead) continue;
			const x=e.x, y=e.y;
			e.x += travel*flight.dx; e.y += travel*flight.dy;
			for (const other of room.enemies) {
				if (other.dead || other.hornCarrier === h.pid || e.hornImpacts.has(other.id) ||
					segmentDistance2(other.x,other.y,x,y,e.x,e.y) > (e.r+other.r)**2) continue;
				e.hornImpacts.add(other.id);
				other.hornImpacts?.add(e.id);
				room.hurtEnemy(other,flight.power*(other.elite || other.boss ? 1 : 1.5),h,flight.src);
				room.hurtEnemy(e,flight.power*1.5,h,flight.src);
				if (e.dead) break;
			}
		}
		flight.left -= travel;
		if (flight.left <= 0) releaseHornBodies(room, flight.row);
	}
	b.throws = b.throws.filter(f => f.left>0);
	if (!b.throws.length) delete b.throws;
}

const shadeDelay = 1.5;

// Сохраняем место, направление и силу обычного выстрела до движения героя.
// У копии отдельный источник урона. Приёмы и счётчики родного оружия ему недоступны.
export function recordBossAttack(c) {
	const {room,h,p,a,range,area,power,id,target} = c, b = h.bossItems;
	if (!b || (!b.ids.includes('face') && !b.ids.includes('pipes'))) return;
	const attack = { p, a, range, area, power, id, target:position(target), teeth:c.b.teeth, chain:c.chain ?? [target.id], smithy:c.src.smithy };
	if (b.ids.includes('face')) (b.echoes ??= []).push({...attack, at:room.time+shadeDelay});
	if (b.ids.includes('pipes')) {
		b.pipes = Math.min(6,(b.pipes || 0)+1);
		if (b.pipes === 6 && !(b.ready.pipes > room.time)) {
			b.pipes = 0;
			b.ready.pipes = room.time+2;
			repeatWeapon(room,h,attack,'pipes');
		}
	}
}

function stepShade(room,h) {
	const b = h.bossItems;
	if (h.st || h.offline) {
		delete b.trail; delete b.shade; delete b.echoes;
		return;
	}
	const trail = b.trail ??= [];
	trail.push({ at:room.time, x:h.x, y:h.y, fx:h.fx, fy:h.fy });
	while (trail.length && trail[0].at <= room.time-shadeDelay+1e-8) b.shade = trail.shift();
	while (b.echoes?.[0]?.at <= room.time+1e-8) repeatWeapon(room,h,b.echoes.shift(),'face');
}

function repeatWeapon(room,h,attack,item) {
	const { p,a,range,area,id,target } = attack;
	const pipes = item === 'pipes', damage = attack.power * (pipes ? .5 : .35);
	const src = { raw:true, bossItem:true, weapon:item, tags:[], smithy:attack.smithy };
	const c = {room,h,src,own:true};
	field(room,h,item,p,{end:room.time+.35, weapon:id, a, range});
	if (shotKind[id]) {
		const count = pipes ? (id==='knives' ? 12 : 6) : id==='knives' ? (attack.teeth ? 5 : 3) : (attack.teeth ? 2 : 1);
		const speed = id==='bolt' ? 453 : id==='spear' ? 700 : 600;
		for (let i=0;i<count;i++) {
			const dir = a + (pipes ? i*2*Math.PI/count : (i-(count-1)/2)*.22);
			room.addProjectile(h,shotKind[id],dir,speed,damage,id==='spear'?Infinity:1,range/speed,null,0,{...p,src,r:(id==='knives'?5:10)*area});
		}
	} else if (id === 'flask') {
		const spots = pipes ? [0,1,2].map(i => point(target,a+i*Math.PI*2/3,40*area)) : [target];
		if (!pipes && attack.teeth) for (const side of [-1,1]) spots.push(point(target,a+Math.PI/2,58*side));
		for (const [i,at] of spots.entries()) {
			const small = pipes || i > 0, radius = (small ? 37 : 51)*area;
			const power = !pipes && small ? damage*.5 : damage;
			room.fx.push(['lob',room.nextId++,Math.round(p.x),Math.round(p.y),Math.round(at.x),Math.round(at.y),.24,room.time,4]);
			room.after(.24, () => {
				if (room.heroes.get(h.pid) !== h) return;
				hitCircle(c,at,radius,power,src);
				room.addPatch(h,at.x,at.y,radius,1.65,power*.29,.43,src,0,'mixture',15,{zk:5});
			});
		}
	} else if (id === 'lightning') {
		const visited = pipes ? room.enemies.filter(e => attack.chain.includes(e.id)) : [];
		for (let leg=0;leg<(pipes?3:1);leg++) {
			let from=p;
			for (let hop=0;hop<3;hop++) {
				const to=room.nearestFrom(from,visited,hop ? 116*area : range);
				if (!to) break;
				visited.push(to); zap(c,from,to,damage); from=to;
			}
		}
	} else if (!pipes) {
		replayMelee(room,h,attack,src);
	} else {
		const radius=range*(id==='aura' ? 1.5 : 1.3);
		hitCircle(c,p,radius,damage,src);
	}
}
