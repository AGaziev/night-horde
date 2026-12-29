// #672. XP grants personal decisions. The shared clock still drives the v92/v94 fallback.
import { PATH_LEVELS, trialPathHeroes } from '../public/shared/weapon-paths.js';
import { answerPath, eventPath, initPaths, queuePath, syncPaths } from './path-draft.js';
import { initBossItems } from './boss-items.js';
import { enableMoments, land, nextMoment, stepMoment } from './evolution-moment.js';
import { randomUUID } from 'node:crypto';
import { BASE_MAGNET, MAX_LEVEL } from '../public/shared/content.js';
import { allowed, dealt, gearOf, options, specs } from '../public/shared/arsenal.js';
import { EVOLUTION_HANDS, evolutionCards, evolutionChoices } from '../public/shared/evolutions.js';
import { VITALS, heartHp } from '../public/shared/forge-vitals.js';
import { drawBandage, drawLine, moveLine, newVitals, noteVital, passVital, triggerBandage, useBandage } from './forge-vitals.js';
import { ITEM_STEPS, ITEM_WINDOW, itemOptions } from '../public/shared/forge-items.js';
import {
	SMITHY_STEPS, SMITHY_WINDOW, SMITHY_GEAR, createSmithy, smithyBuild, smithyOptions, applySmithy,
} from '../public/shared/smithy.js';

const RECOMMENDED = {
	knight: ['sickle', 'bomb'], witch: ['prism', 'frost'], ranger: ['sickle', 'prism'], herald: ['frost', 'bomb'],
	smith: ['prism', 'sickle'], stormcaller: ['bomb', 'prism', 'guard'], alchemist: ['frost', 'prism', 'guard'], spearmaiden: ['sickle', 'prism'],
};
const FINDS = Object.keys(SMITHY_GEAR);
const roundTime = t => Math.round(t * 1000) / 1000;
const REWARD_POWER = { chest: .12, altar: .12, caravan: .24, outposts: .24 };

export function smithyClock(mode, forgeItems = false, forgeLevels = false) {
	return { scale: mode === 'night' ? 1.5 : 1, stage: 0, gear: 0, level: 1, until: 0, eliteChests: 0, forgeItems, forgeLevels: forgeItems && forgeLevels };
}

function nextStep({ stage, scale, level, forgeItems, forgeLevels }) {
	if (forgeLevels) return null;
	if (forgeItems) {
		const step = ITEM_STEPS[stage];
		if (!step) return null;
		if (!stage) return step.by;
		const fromLevel = ITEM_STEPS[stage - 1].level;
		const fraction = Math.max(0, Math.min(1, (level - fromLevel) / (step.level - fromLevel)));
		return (step.by - (step.by - step.from) * fraction) * scale;
	}
	const step = SMITHY_STEPS[stage];
	if (!step) return null;
	const fraction = Math.min(1, (level - 1) / (step.level - 1));
	return (step.by - (step.by - step.from) * fraction) * scale;
}

// Unlike v92 the preview does not equip anything. Only a valid answer or the deadline commits it.
function takeItem(h, index) {
	if (index === -1) h.smithyPower += .12;
	else h.smithy.items.push(h.smithyChoice.options[index]);
	h.smithy.stage++;
	h.smithyChoice = null;
}

function offerItems(h, until) {
	const { options, index } = itemOptions(h.smithy.items, h.forgeHands);
	h.forgeHands.push(options);
	h.smithyChoice = { id: randomUUID(), options, index, until };
	if (!until) takeItem(h, index);
}

function advance(h, stage, until) {
	if (h.smithy.items) return offerItems(h, until);
	const options = smithyOptions(h.smithy, stage);
	const preferred = RECOMMENDED[h.hero][stage - 1];
	const index = Math.max(0, options.indexOf(preferred));
	applySmithy(h.smithy, stage, options[index]);
	h.smithyChoice = until ? { id: randomUUID(), options, index, until } : null;
}

// Level one starts empty. Only draw the front of the queue, so the next hand
// always reflects the player's last pick, even after gaining many levels at once.
const pending = h => h.pathDraft ? h.pathDraft.queue.length : h.level - 1 - h.smithy.stage;

// #693. Levels count when they are earned: a due evolution jumps over the queue and waits for one open hand at most.
// The first hand always teaches a move of the body. A turn with nothing to show yet is kept.
function evolutionTurn(h) {
	const { picks } = h.smithy, turn = h.evoTurns;
	if (!picks.length || !(EVOLUTION_HANDS[turn] <= h.level - 1)) return -1;
	return evolutionChoices(h.hero, picks, h.arsenal, h.forgeSeed, turn).length ? turn : -1;
}

function offerLevel(room, h, displayed = null) {
	h.smithyChoice = null;
	if (pending(h) <= 0) return;
	const bandage = drawBandage(h);
	if (!displayed) { // T stays inside the same hand
		h.evoTurn = bandage || h.momentIndex !== undefined ? -1 : evolutionTurn(h);
		if (h.evoTurn >= 0) h.evoTurns++;
	}
	if (h.evoTurn >= 0) moveLine(h);
	const vital = bandage ?? (h.evoTurn >= 0 ? null : drawLine(room, h));
	if (vital) noteVital(h, vital);
	// Only accepted choices advance the personal draw. Keep earlier rerolls
	// private, including a displaced bandage. Resuming resends the same hand.
	h.forgeShown = displayed ? [...(h.forgeShown ?? []), ...displayed] : [];
	const ordinary = h.momentIndex === undefined ? h.smithy.picks : h.smithy.picks.filter(id => !evolutionCards[id]);
	const cards = options(h.hero, ordinary, h.forgeSeed, h.forgeRejects, vital, displayed, h.evoTurn, h.forgeShown, h.arsenal);
	h.smithyChoice = { id: randomUUID(), options: cards };
}

export function initSmithy(room, h) {
	const clock = room.smithyClock;
	h.smithy = createSmithy();
	h.smithyRewards = [];
	h.victoryBanner = room.outposts?.status === 'won';
	h.smithyPower = ((clock.forgeLevels ? 0 : room.bossChests) + clock.eliteChests) * REWARD_POWER.chest
		+ (room.caravan?.status === 'claimed' ? REWARD_POWER.caravan : 0)
		+ (h.victoryBanner ? REWARD_POWER.outposts : 0);
	h.smithyBurst = 0;
	h.smithyKills = 0;
	h.smithyChoice = null;
	if (clock.forgeLevels) {
		initBossItems(room, h);
		h.smithy.levels = true;
		h.momentEntry = room.time;
		h.smithy.items = [];
		h.smithy.picks = [];
		h.evoTurns = 0;
		h.evoTurn = -1;
		h.arsenal = gearOf(h.smithy.items);
		h.forgeSeed = Math.floor(Math.random() * 2 ** 32);
		h.forgeRejects = 0;
		h.rerolls = 3;
		h.vitals = newVitals();
		if (clock.weaponPaths && trialPathHeroes.includes(h.hero)) {
			h.smithyPower = clock.eliteChests * REWARD_POWER.chest;
			return initPaths(room, h);
		}
		return offerLevel(room, h); // Late arrivals already have their own catch-up level.
	}
	if (clock.forgeItems) {
		h.smithy.items = [];
		h.forgeHands = [];
		h.forgeGrowth = clock.gear;
	} else h.smithy.gear = FINDS.slice(0, clock.gear);
	// Legacy catch-up follows the team's actual deadlines.
	for (let stage = 1; stage <= clock.stage; stage++) {
		advance(h, stage, stage === clock.stage && clock.until > room.time ? clock.until : 0);
	}
}

export function sendSmithy(room, h, reward = null, heal = 0, picked = null) {
	if (h.pathDraft) {
		heal = Math.round(h.pathDraft.healed);
		h.pathDraft.healed = 0;
	}
	if (reward && (reward !== 'pick' || h.smithy.items && !h.pathDraft)) h.smithyRewards.push([Math.round(room.time * 10) / 10, reward]);
	const next = nextStep(room.smithyClock);
	room.send(h.pid, {
		t: 'smithy', rev: room.smithyRev = (room.smithyRev ?? 0) + 1, ...smithyBuild(h.smithy), tm: roundTime(room.time), choice: h.smithyChoice,
		// `aidSpent` only grows, so a late packet can't put a used bandage back into the HUD.
		...(h.momentIndex !== undefined ? { flight: h.flight ? { ...h.flight } : null, flightRevision: h.flightRevision ?? 0, nextFlight: nextMoment(room, h) } : {}),
		...(h.smithy.levels ? { pending: pending(h), rerolls: h.rerolls, aid: h.vitals.aid, aidSpent: h.vitals.spent }
			: h.smithy.items ? { nextLevel: ITEM_STEPS[room.smithyClock.stage]?.level ?? null, speedBonus: h.forgeGrowth >= 1 } : {}),
		...(h.pathDraft ? { pathRevision: h.pathDraft.revision, bonusGrowth: h.pathDraft.bonusGrowth } : {}),
		...(picked ? { picked } : {}),
		level: h.level, next: next === null ? null : Math.ceil(next), reward, burstUntil: h.smithyBurst, ...(heal ? { heal } : {}),
	});
}

export function smithyAction(room, pid, msg) {
	const h = room.heroes.get(pid), choice = h?.smithyChoice;
	if (room.state === 'play' && h?.smithy?.levels && !h.offline) {
		if (msg.t === 'evolution-ready') {
			if (h.momentIndex !== undefined) return;
			enableMoments(room, h);
			if (h.pathDraft) {
				h.pathDraft.evolution = null;
				syncPaths(room, h);
				room.updateFrozen();
			} else if (h.evoTurn >= 0 && choice) offerLevel(room, h);
			return sendSmithy(room, h);
		}
		// The answer to an accepted choice may be lost. A repeat with its old number takes nothing and brings the state.
		const current = msg.t === 'evolution-pick' ? h.flight?.id : h.flight ? null : choice?.id;
		if (msg.t !== 'evolution-focus' && msg.id !== current) return sendSmithy(room, h);
		if (h.flight) {
			const f = h.flight;
			if (msg.id !== f.id || room.time >= f.until || !Number.isInteger(msg.i) || !f.options[msg.i]) return;
			if (msg.t === 'evolution-focus') f.index = msg.i;
			if (msg.t === 'evolution-pick') {
				f.index = msg.i;
				land(room, h);
				sendSmithy(room, h);
			}
			return;
		}
	}
	if (!['smithy', 'smithy-open'].includes(msg.t)) return;
	if (room.state !== 'play' || !choice || (h.bossItems?.hand && !h.bossItems.suspended) || h.offline || msg.id !== choice.id || (choice.until != null && room.time >= choice.until)) return;
	if (h.pathDraft) {
		if (msg.t !== 'smithy' || !Number.isInteger(msg.i) || msg.i < 0 || msg.i >= choice.options.length) return;
		if (syncPaths(room, h)) { sendSmithy(room, h); room.updateFrozen(); return; }
		const heal = answerPath(room, h, msg.i);
		if (heal !== null) sendSmithy(room, h, 'pick', heal, choice.options[msg.i]);
		room.updateFrozen();
		return;
	}
	if (msg.t === 'smithy-open') {
		if (typeof msg.v !== 'boolean') return;
		// If another hero joined in flight, release the sender's pending R key without pausing the party.
		if (!room.isSolo() || room.paused || room.smithyOpen === msg.v) {
			room.send(pid, room.pauseMsg());
			return;
		}
		room.smithyOpen = msg.v;
		room.updateFrozen();
		return;
	}
	if (!Number.isInteger(msg.i) || msg.i < (h.smithy.items ? -1 : 0) || msg.i >= choice.options.length) return;
	let heal = 0;
	if (h.smithy.levels) {
		if (msg.i === -1) {
			if (h.rerolls <= 0) return;
			passVital(h);
			h.rerolls--;
			h.forgeRejects++;
			h.smithyRewards.push([Math.round(room.time * 10) / 10, 'reroll']);
			offerLevel(room, h, choice.options);
			return sendSmithy(room, h);
		}
		const id = choice.options[msg.i];
		if (!allowed(h.arsenal, id, h.hero)) return;
		if (h.evoTurn >= 0) h.bossItems.afterEvo = room.time + 1;
		passVital(h, id);
		h.smithy.items.push(...(h.smithy.stage === 0 ? [id] : dealt(h.arsenal, id)));
		h.smithy.picks.push(id);
		h.smithy.stage++;
		h.arsenal = gearOf(h.smithy.items);
		h.forgeRejects = 0;
		updateGear(room, h); // «Крепкое сердце» fills its own increase, once
		if (id === 'bandage') heal = useBandage(room, h);
		offerLevel(room, h); // the next hand looks at the health after this pick
	} else if (h.smithy.items) {
		takeItem(h, msg.i);
		if (msg.i < 0) room.recalcMods(h);
	} else {
		applySmithy(h.smithy, h.smithy.stage, choice.options[msg.i]);
		h.smithyChoice = null;
	}
	sendSmithy(room, h, msg.i < 0 ? 'skip' : 'pick', heal);
	if (room.smithyOpen) {
		room.smithyOpen = false;
		room.updateFrozen();
	}
}

// Room.hurtPlayer calls this after a hit the hero survived.
export function spendBandage(room, h) {
	const heal = triggerBandage(room, h);
	if (heal > 0) sendSmithy(room, h, 'aid', heal);
}

// Only the extra capacity is granted, once. A downed ally gets the higher ceiling on revival.
function updateGear(room, h) {
	const before = h.maxHp;
	room.recalcMods(h);
	if (h.st === 0) h.hp += h.maxHp - before;
}

export function smithyTick(room) {
	const clock = room.smithyClock;
	if (clock.forgeLevels) {
		for (const h of room.heroes.values()) {
			const flightChanged = stepMoment(room, h);
			const pathChanged = h.pathDraft && syncPaths(room, h);
			if (flightChanged || pathChanged) sendSmithy(room, h);
			if (pathChanged) room.updateFrozen();
		}
		return;
	}
	const now = roundTime(room.time);
	for (const h of room.heroes.values()) {
		if (h.smithyChoice && now >= h.smithyChoice.until) {
			if (clock.forgeItems) takeItem(h, h.smithyChoice.index);
			else h.smithyChoice = null;
			sendSmithy(room, h, clock.forgeItems ? 'auto' : null);
		}
		if (h.smithyBurst && now >= h.smithyBurst) {
			h.smithyBurst = 0;
			room.recalcMods(h);
		}
	}
	const steps = clock.forgeItems ? ITEM_STEPS : SMITHY_STEPS;
	while (clock.stage < steps.length && now >= nextStep(clock)) {
		const deadline = steps[clock.stage].by * (clock.forgeItems && !clock.stage ? 1 : clock.scale);
		clock.stage++;
		clock.until = roundTime(Math.min(now, deadline) + (clock.forgeItems ? ITEM_WINDOW : SMITHY_WINDOW));
		for (const h of room.heroes.values()) {
			advance(h, clock.stage, now < clock.until ? clock.until : 0);
			if (h.smithy.mastery) updateGear(room, h);
			sendSmithy(room, h, clock.forgeItems && !h.smithyChoice ? 'auto' : 'forge');
		}
	}
	if (clock.forgeItems) {
		// Keep survival and movement milestones without granting three extra items or occupying the HUD.
		const growth = now >= 395 * clock.scale ? 4 : FINDS.filter(k => now >= SMITHY_GEAR[k].at * clock.scale).length;
		if (growth !== clock.gear) {
			clock.gear = growth;
			for (const h of room.heroes.values()) {
				h.forgeGrowth = growth;
				updateGear(room, h);
				sendSmithy(room, h);
			}
		}
		return;
	}
	while (clock.gear < FINDS.length && now >= SMITHY_GEAR[FINDS[clock.gear]].at * clock.scale) {
		const id = FINDS[clock.gear++];
		for (const h of room.heroes.values()) {
			h.smithy.gear.push(id);
			updateGear(room, h);
			sendSmithy(room, h, 'gear');
		}
	}
}

export function grantOwnCard(room, h) {
	const heal = eventPath(room, h);
	if (heal !== null) {
		sendSmithy(room, h, 'event', heal);
		room.updateFrozen();
	}
}

export function smithyReward(room, h, source) {
	let heal = 0;
	if (source === 'level') {
		if (h.smithy.levels) {
			if (h.pathDraft) {
				updateGear(room, h);
				if (PATH_LEVELS.includes(h.level)) queuePath(room, h, h.level);
				room.updateFrozen();
			} else if (!h.smithyChoice) offerLevel(room, h);
			return sendSmithy(room, h, source);
		}
		room.smithyClock.level = Math.max(room.smithyClock.level, h.level);
		if (h.level % 5 === 0) {
			h.smithyBurst = roundTime(room.time + 5);
			source = 'burst';
			if (h.st === 0 && h.hp < h.maxHp / 2 && (h.forgeGrowth >= 2 || h.smithy.gear.includes('guard'))) {
				heal = Math.round(h.maxHp * SMITHY_GEAR.guard.heal);
				h.hp += heal;
			}
		}
	} else {
		h.smithyPower += REWARD_POWER[source];
	}
	room.recalcMods(h);
	sendSmithy(room, h, source, heal);
}

// Rebuild from totals each time, including after a banner, instead of compounding past rewards.
export function smithyMods(h, m) {
	if (h.smithy.levels) {
		// A fixed starting defence replaces the old timed mail and fifth-level heal.
		m.armor += VITALS.armor;
		m.regen += h.baseHp * (VITALS.regen + VITALS.sap.regen[h.arsenal.sap ?? 0]);
		m.maxHp += heartHp(h.baseHp, h.arsenal.heart ?? 0);
		const { speed, reach } = specs(h.hero, h.arsenal);
		m.speedMul *= speed / h.speed;
		m.magnetMul *= reach / BASE_MAGNET;
		if (h.pathDraft) {
			const steps = h.level - 1 + h.pathDraft.bonusGrowth;
			if (h.hero === 'stormcaller') {
				m.dmgMul += .09 * steps;
				// Веер распределяет молнии по толпе. Добавка против одной крупной цели
				// догоняет поздние повторы обычной Кузни, не ускоряя сбор опыта.
				const late = Math.min(16, Math.max(0, steps - 16));
				m.pathBossMul = 1 + .025 * Math.min(16, steps) + .008 * late ** 2;
			} else if (h.hero === 'alchemist') {
				const late = Math.max(0, steps - 13);
				m.pathPackMul = .80 + .20 * Math.min(7, Math.max(0, steps - 20)) / 7;
				m.dmgMul += .028 * Math.max(0, steps - 5) + .019 * Math.min(17, late) ** 2;
				m.pathBossMul = .96 + .042 * Math.min(8, Math.max(0, steps - 5)) + .067 * Math.min(7, late) - .032 * Math.min(11, Math.max(0, late - 7));
			} else if (h.hero === 'knight') {
				// Повторы обычной Кузни накапливаются к поздним шеренгам и боссам.
				const late = Math.min(24, Math.max(0, steps - 8));
				m.dmgMul += .065 * steps + .018 * late ** 2;
			} else if (h.hero === 'smith') {
				m.dmgMul += .125 * steps + .075 * Math.max(0, steps - 18);
			} else {
				// Начальный звон уже перекрывает обычный. Основной рост — после босса I.
				m.dmgMul += .004 * steps + .073 * Math.min(14, Math.max(0, steps - 6))
					+ .048 * Math.max(0, steps - 20);
			}
			if (h.hero === 'ranger') {
				const late = Math.max(0, steps - 13);
				m.pathPackMul = Math.min(2.08, .64 + .075 * late + .008 * Math.max(0, late - 7) ** 2);
				m.pathBossMul = 1 + .025 * late + .0036 * late ** 2;
			}
			const vitality = h.hero === 'herald' ? .16 : .12;
			m.maxHp += h.baseHp * vitality * steps / (steps + 12);
			m.regen += h.baseHp * .000025 * Math.min(24, steps);
		}
		m.dmgMul += h.smithyPower; // Explicit chest, altar, caravan or outpost rewards only.
		return;
	}
	const levels = h.level - 1;
	h.weapons.get(h.startWeapon).lvl = Math.min(MAX_LEVEL, 1 + Math.floor(h.level / 3));
	m.dmgMul += levels * 0.075 + h.smithyPower;
	if (h.smithyBurst) m.dmgMul *= 1.5;
	m.cdMul -= Math.min(0.22, levels * 0.005);
	m.areaMul += Math.min(0.22, levels * 0.0045);
	const { path, guard, strike } = SMITHY_GEAR;
	if (h.forgeGrowth >= 1 || h.smithy.gear.includes('path')) {
		m.speedMul *= path.speed;
		m.magnetMul *= path.magnet;
	}
	if (h.forgeGrowth >= 2 || h.smithy.gear.includes('guard')) {
		const mastery = h.forgeGrowth >= 4 || h.smithy.mastery;
		const mail = mastery ? guard.mastery : guard;
		m.maxHp += mail.hp;
		m.armor += mail.armor;
		// The Lord strikes for a share of maximum health. Mail at V recovers
		// the same share for each hero, including the slow, high-HP smith.
		m.regen += mastery ? (h.baseHp + m.maxHp) * mail.regenFraction : mail.regen;
	}
	if (h.forgeGrowth >= 3 || h.smithy.gear.includes('strike')) {
		m.cdMul *= strike.cd;
		m.critChance += strike.crit;
	}
}
