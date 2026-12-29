import { armRicochet, knifeSlot } from './ranger-path.js';
import { brewRanks, brewVolley } from './alchemist-paths.js';
import { chainLayout, wristSpan, chainRepeat } from '../public/shared/boss-chain.js';
import { randomUUID } from 'node:crypto';
import { clampToRing, PLAYER_RADIUS, ENEMIES } from '../public/shared/content.js';
import { point, position, shotKind, zap, hitCircle } from './smithy-native.js';
import { DASH, segmentDistance2 } from '../public/shared/mobility.js';
import { inheritOrigin } from './arsenal-effects.js';
import { nativeItemStrike, replayMelee } from './arsenal-combat.js';
import { BOSS_ITEMS } from '../public/shared/boss-items.js';

const keys = Object.keys(BOSS_ITEMS).filter(id => BOSS_ITEMS[id].group !== 'trophy');
const earlyItems = new Set(['lantern', 'strange-hide', 'coffin-nail', 'pin-doll', 'cursed-crown']);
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
	const events = (room.bossFields || []).filter(e => e.end > start - .25);
	const event = { key: ++room.bossFieldSeq, pid: h?.pid ?? 0, id, x: origin.x, y: origin.y, ...extra, start, end: extra.end ?? start + lifetime[id] };
	events.push(event);
	room.bossFields = events;
	return event;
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
	const pool = keys.filter(id => !b.ids.includes(id) && (BOSS_ITEMS[id].group !== 'party' || count > 1) && (!earlyItems.has(id) || batch.boss < 4) && (id !== 'catcher-glove' || room.nt >= 180) && (id !== 'aegis' || aegis));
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
	return { id: randomUUID(), options, ...(options.includes('cursed-crown') && h.maxHp<=110 ? {danger:true} : {}), index: options[index] === batch.trophy && options.length > 1 ? 1 : index, left: batch.seconds };
}

export function sendBossHand(room, h) {
	const b = h.bossItems;
	if (b) room.send(h.pid, { t: 'boss-hand', hand: b.hand && !b.suspended ? { ...b.hand } : null });
}

export function takeBossItem(room, h, msg) {
	const b = h?.bossItems, hand = b?.hand;
	// The answer that closed the hand may be lost. A repeat takes nothing and brings the current one.
	if (room.state === 'play' && b && !h.offline && msg.t === 'boss-pick' && msg.id !== hand?.id) return sendBossHand(room, h);
	if (room.paused || room.frozen || room.state !== 'play' || !hand || b.suspended || h.offline || msg.id !== hand.id || !Number.isInteger(msg.i)) return;
	const id = hand.options[msg.i];
	if (!id) return;
	if (msg.t === 'boss-focus') {
		hand.index = msg.i;
		return;
	}
	b.ids.push(id);
	if (id === 'lamp') b.nextFlame = room.time + 5;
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
	if (hasItem(h,'catcher-glove')) h.bossItems.lastGlove = h.dash.glove = {count:0,times:[],at:room.time,dx:h.dash.x,dy:h.dash.y};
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

export function hideKind(room, h) {
	const hide = h?.bossItems?.hide;
	return hide?.end > room.time ? hide.kind : null;
}

export function itemWound(room, h) {
	const b = h.bossItems;
	if (!hasItem(h, 'lamp')) return;
	b.flames = Math.max(0, (b.flames || 0) - 2);
	b.flameAt = room.time;
	b.nextFlame = room.time + 5;
}

export function nativeItemContact(room, h, e, src, dealt) {
	if (!h?.bossItems?.ids.length || src.bossItem || dealt <= 0) return;
	const b = h.bossItems;
	if (e.elite && hasItem(h, 'strange-hide')) {
		const shares = e.hideDamage ??= new Map();
		shares.set(h.pid, (shares.get(h.pid) || 0) + dealt);
	}
	if (h.st || h.offline || src.weapon !== h.startWeapon || src.echo || src.react || src.raw) return;
	if (hideKind(room, h) === 'leech' && ++b.hideHits % 10 === 0) {
		b.heals = b.heals.filter(at => at > room.time - 1);
		if (b.heals.length < 2) {
			h.hp = Math.min(h.maxHp, h.hp + 2);
			b.heals.push(room.time);
		}
	}
	if (b.flames >= 3) {
		// Один гребень на взмах, до ближней кромки самой дальней задетой цели.
		const dx = e.x - h.x, dy = e.y - h.y, reach = Math.max(1, Math.hypot(dx, dy) - e.r);
		if (b.arc?.start !== room.time) {
			b.arc = field(room, h, 'lamp', h, { end: room.time + .22, angle: Math.atan2(dy, dx), reach });
		} else if (reach > b.arc.reach) Object.assign(b.arc, { reach, angle: Math.atan2(dy, dx) });
	}
	if ((!e.elite && !e.boss) || !ready(room, h, 'coffin-nail') || e.itemLimits?.nailReady > room.time || e.hp <= 0) return;
	const end = room.time + (e.finLord ? 1 : e.boss ? 3 : 5);
	e.nail = { x: e.x, y: e.y, end };
	itemLimits(e).nailReady = e.finLord ? room.time + 20 : end + (e.boss ? 12 : 0);
	if (!e.finLord && (e.bs === 'aim' || e.bs === 'dash')) {
		e.bs = 'rest';
		e.bt = e.def.rest || .5;
		e.windT = 0;
	}
	b.ready['coffin-nail'] = room.time + 25;
	e.nail.field = field(room, h, 'coffin-nail', e, { target: e.id, r: e.r, end });
}

export function skinOnDeath(room, killer, e, src) {
	if (src.bossItem) return;
	if (e.elite) {
		for (const h of room.heroes.values()) {
			if (!hasItem(h, 'strange-hide') || h.offline || h.st ||
				(h !== killer && !(e.hideDamage?.get(h.pid) >= e.maxHp * .25))) continue;
			const b = h.bossItems;
			if (e.elite === 'fast' && hideKind(room,h) !== 'fast' && h.dashReadyAt > room.time)
				h.dashReadyAt = room.time + (h.dashReadyAt - room.time) / 2;
			b.hide = { kind: e.elite, start: room.time, end: room.time + 25 };
			b.hideHits = 0;
			b.heals ??= [];
			field(room, h, 'strange-hide', e, { kind: e.elite, toX: h.x, toY: h.y, end: room.time + .45 });
		}
	} else if (!e.boss && hideKind(room,killer) === 'volatile') {
		const {power, src: blast} = nativeItemStrike(room,killer);
		blast.weapon = 'strange-hide';
		for (const other of room.enemies) if (!other.dead && near(e, other, 70 + other.r))
			room.hurtEnemy(other, power, killer, blast);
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
	const partners = chainPartners(room);
	for (const h of room.heroes.values()) {
		const b = h.bossItems;
		if (!b?.ids.length) continue;
		if (b.ids.includes('duo-chain')) linkPartner(room,h,partners.get(h));
		if (b.ids.includes('cursed-crown')) {
			const pack = h.st || h.offline ? 0 : room.enemies.reduce((n,e)=>n+Number(commonBody(e) && near(h,e,150)),0);
			if (pack !== b.pack) { b.pack=pack; b.packAt=room.time; }
		}
		if (b.missiles) landMissiles(room,h);
		if (b.ids.includes('pin-doll') && !h.offline && !h.st) bindDoll(room,h);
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
		if (b.ids.includes('lamp')) {
			b.nextFlame ??= room.time + 5;
			if (room.time + 1e-8 >= b.nextFlame) {
				b.flames = Math.min(4, (b.flames || 0) + 1);
				b.flameAt = room.time;
				b.nextFlame = room.time + 5;
			}
		}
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

export const attractsCrowd = (h,e) => !h.offline && !h.st && commonBody(e) && hasItem(h,'cursed-crown') && near(h,e,500) && !ignoresBat(h,e);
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
	if (!hasItem(h,'horns') || d.ferry || d.startX === undefined) return;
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
	const attack = inheritOrigin({ p, a, range, area, power, id, target:position(target), teeth:c.b.teeth, chain:c.chain ?? [target.id], smithy:c.src.smithy }, c.src);
	if (id === 'whip' && h.smithy?.paths) {
		const { cleave = 0, longBlade = 0 } = h.smithy.paths;
		attack.knightPaths = { cleave, longBlade };
		attack.lamp = c.lamp;
	}
	if (id === 'knives' && h.smithy?.paths?.ricochet) attack.ricochet = h.smithy.paths.ricochet;
	if (id === 'flask' && h.smithy?.paths) attack.brew = brewRanks(h);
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
	const src = inheritOrigin({ raw:true, bossItem:true, weapon:item, tags:[], smithy:attack.smithy }, attack);
	const c = {room,h,src,own:true};
	field(room,h,item,p,{end:room.time+.35, weapon:id, a, range});
	if (shotKind[id]) {
		const count = pipes ? (id==='knives' ? 12 : 6) : id==='knives' ? (attack.teeth ? 5 : 3) : (attack.teeth ? 2 : 1);
		const speed = id==='bolt' ? 453 : id==='spear' ? 700 : 600;
		for (let i=0;i<count;i++) {
			const dir = a + (pipes ? i*2*Math.PI/count : (i-(count-1)/2)*.22);
			if (attack.ricochet && !pipes && !knifeSlot(room, h)) break;
			const shot = room.addProjectile(h,shotKind[id],dir,speed,damage,id==='spear'?Infinity:1,range/speed,null,0,{...p,src,r:(id==='knives'?5:10)*area});
			if (attack.ricochet && !pipes) armRicochet(room, shot, attack.ricochet, area);
		}
	} else if (id === 'flask') {
		if (attack.brew && !pipes) {
			brewVolley({room, h, p, a, area, src}, target, attack.brew, damage);
			return;
		}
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

const commonBody = e => !e.dead && !e.boss && !e.elite;
const distance2 = (a,b) => (a.x-b.x)**2 + (a.y-b.y)**2;

function bindDoll(room,h) {
	const b = h.bossItems;
	const boss = room.enemies.reduce((best,e) => {
		if (e.dead || !(e.boss || e.elite)) return best;
		return !best || distance2(h,e) < distance2(h,best) ? e : best;
	},null);
	b.dollTarget = boss;
	// Ближайшие идут первыми: клиент показывает часть связей, работают все десять.
	b.threads = boss ? room.enemies.filter(e => commonBody(e) && near(boss,e,350))
		.sort((a,c) => distance2(h,a)-distance2(h,c) || a.id-c.id).slice(0,10) : [];
}

export function threadRows(h) {
	const b = h.bossItems, target = b.dollTarget;
	if (!target || target.dead || h.st === 1 || h.offline) return [];
	return (b.threads || []).filter(e => !e.dead).map(e =>
		[e.id,e.x,e.y,e.r,target.id,target.x,target.y,target.r]);
}

function sendMissile(room,h,id,from,target,power,src,fan=0,source) {
	const dx = target.x-from.x, dy = target.y-from.y, distance = Math.hypot(dx,dy) || 1;
	const speed = id === 'pin-doll' ? 400 : 600;
	const end = room.time + Math.max(1/30,(distance-target.r)/speed);
	const trail=field(room,h,id,from,{source,toX:target.x-dx/distance*target.r,toY:target.y-dy/distance*target.r,
		target:target.id, ...(id === 'pin-doll' && {radius:target.r}), fan, arrival:end, end:end+.14});
	const flight = {target, power, src:{...src,weapon:id}, field:trail};
	(h.bossItems.missiles ??= []).push(flight);
}

export function dollDeath(room,e,src) {
	if (src.bossItem || e.elite || e.boss) return;
	for (const h of room.heroes.values()) {
		const b = h.bossItems, target = b?.dollTarget;
		if (!target || target.dead || h.offline || h.st || !b.threads.includes(e) || !near(e,target,350)) continue;
		const {power,src:strike}=nativeItemStrike(room,h);
		const angle=Math.atan2(target.y-e.y,target.x-e.x);
		sendMissile(room,h,'pin-doll',point(e,angle,e.r),target,power,strike,0,e.id);
		b.tugAt = room.time;
	}
}

// Обе половины Двуликого продолжают один бой с общей полосой здоровья.
export function itemLimits(e) {
	return e.itemLimits ??= { hp:e.maxHp, times:[], shares:new Map(), total:0 };
}

function landMissiles(room,h) {
	const b=h.bossItems;
	b.missiles=b.missiles.filter(({target,field:f,power,src})=>{
		if (target.dead || h.st === 1 || h.offline) {
			f.end=Math.min(f.end,room.time);
			if (f.id === 'pin-doll') f.stopped = true;
			return false;
		}
		const a=Math.atan2(target.y-f.y,target.x-f.x);
		f.toX=target.x-Math.cos(a)*target.r;
		f.toY=target.y-Math.sin(a)*target.r;
		if (room.time+1e-8 < f.arrival) return true;
		f.arrival=room.time;
		f.end=room.time+.14;
		const budget=src.weapon==='pin-doll' ? itemLimits(target) : null;
		if (budget) {
			budget.times=budget.times.filter(t=>t>room.time-1+1e-8);
			const own=budget.shares.get(h.pid) || 0;
			const hpBudget=target.bk==='half' ? budget.hp : target.maxHp;
			src.itemLimit=Math.max(0,Math.min(hpBudget*(target.finLord ? .1 : .25)-own,
				hpBudget*(target.finLord ? .1 : .4)-budget.total));
			if (budget.times.length>=5 || !src.itemLimit) { f.end=room.time; return false; }
		}
		const hp=target.hp;
		const damage=room.hurtEnemy(target,power,h,src);
		if (!(damage>0)) { f.end=room.time; return false; }
		f.impact=room.time;
		if (budget) {
			const dealt=Math.min(hp,damage);
			budget.times.push(room.time);
			budget.total+=dealt;
			budget.shares.set(h.pid,(budget.shares.get(h.pid) || 0)+dealt);
		}
		return false;
	});
	if (!b.missiles.length) delete b.missiles;
}

export function catchShot(h,at) {
	const glove=h.dashPath?.glove;
	if (!glove || glove.count>=8 || h.offline || h.st) return false;
	glove.count++;
	glove.caught=at;
	glove.times.push(at);
	return true;
}

// Последний отрезок рывка ещё собирает выстрелы в общей очереди попаданий.
export function releaseGloves(room) {
	for (const h of room.heroes.values()) {
		const g=h.dashPath?.glove;
		if (!g || h.dash?.glove===g || h.st || h.offline) continue;
		h.bossItems.releaseAt=room.time;
		if (!g.count) continue;
		const target=room.enemies.reduce((best,e)=>e.dead || best && distance2(h,best)<=distance2(h,e) ? best : e,null);
		if (!target) continue;
		const {power,src}=nativeItemStrike(room,h);
		const mul=target.boss ? Math.min(2,6/g.count) : 2;
		for (let i=0;i<g.count;i++) sendMissile(room,h,'catcher-glove',h,target,power*mul,src,i-(g.count-1)/2);
	}
}

// Каждое ребро достаётся одному носителю. Если ближайшее уже занято,
// пробуем передать его соседу с другой свободной связью (треугольник).
function chainPartners(room) {
	const choices=new Map(), result=new Map(), owners=new Map();
	for (const h of room.heroes.values()) {
		if (!hasItem(h,'duo-chain') || h.st || h.offline) continue;
		const nearby=[...room.heroes.values()].filter(p=>p!==h && !p.st && !p.offline && near(h,p,350));
		choices.set(h,nearby.sort((a,b)=>distance2(h,a)-distance2(h,b) || a.pid-b.pid));
	}
	function assign(h,visited) {
		for (const replace of [false,true]) for (const ally of choices.get(h)) {
			const key=[Math.min(h.pid,ally.pid),Math.max(h.pid,ally.pid)].join('/');
			const prior=owners.get(key);
			if (!!prior!==replace || visited.has(key)) continue;
			visited.add(key);
			if (prior && !assign(prior,visited)) continue;
			owners.set(key,h);
			result.set(h,ally);
			return true;
		}
		return false;
	}
	for (const h of choices.keys()) assign(h,new Set());
	return result;
}

// При быстром подъёме следующий такт уже видит живого героя.
export function breakHeroChains(room, hero) {
	for (const h of room.heroes.values()) {
		const b=h.bossItems;
		if (b?.partner && (h===hero || b.partner===hero.pid)) linkPartner(room,h,null);
	}
}

function linkPartner(room,h,ally) {
	const b=h.bossItems;
	if (b.partner && ally?.pid!==b.partner) {
		const old=room.heroes.get(b.partner);
		b.relink=!ally || !old || old.offline || old.st || !near(h,old,350);
		delete b.partner;
		b.partnerAt=room.time;
		b.chainHits?.clear();
		delete b.chainLit;
	}
	if (!ally) { delete b.candidate; return; }
	if (b.relink) {
		if (b.candidate!==ally.pid) { b.candidate=ally.pid; b.linkAt=room.time+2; }
		if (b.linkAt>room.time+1e-8) return;
		delete b.relink;
		delete b.candidate;
	}
	if (b.partner!==ally.pid) b.partnerAt=room.time;
	b.partner=ally.pid;

	const hits=b.chainHits ??= new Map();
	for (const [id,until] of hits) if (until<=room.time) hits.delete(id);
	const tight=distance2(h,ally)>=250**2;
	const [start,end]=wristSpan(h,ally);
	const tiles=chainLayout(start,end,tight?1:0,chainRepeat);
	let strike;
	for (const e of room.enemies) {
		if (e.dead || hits.has(e.id) || segmentDistance2(e.x,e.y,...start,...end)>(e.r+16)**2) continue;
		if (!tiles.some((tile,i)=>{
			const next=tiles[i+1];
			return segmentDistance2(e.x,e.y,tile.x,tile.y,next?.x ?? end[0],next?.y ?? end[1])<=(e.r+1.5)**2;
		})) continue;
		strike ??= nativeItemStrike(room,h);
		strike.src.weapon='duo-chain';
		const damage=room.hurtEnemy(e,strike.power*(tight?2:1)*(e.boss ? .5 : 1),h,strike.src);
		if (damage<=0) continue;
		hits.set(e.id,room.time+.6);
		b.chainLit=room.time;
		if (commonBody(e)) room.stun(e,.4);
	}
}
