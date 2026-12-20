// #662. All heroes, including downed ones, share the clock. Each owns a single replaceable step.
import { randomUUID } from 'node:crypto';
import { MAX_LEVEL } from '../public/shared/content.js';
import {
	SMITHY_STEPS, SMITHY_WINDOW, SMITHY_GEAR, createSmithy, smithyBuild, smithyOptions, applySmithy,
} from '../public/shared/smithy.js';

const RECOMMENDED = {
	knight: ['sickle', 'bomb'], witch: ['prism', 'frost'], ranger: ['sickle', 'prism'], herald: ['frost', 'bomb'],
	smith: ['prism', 'sickle'], stormcaller: ['bomb', 'prism', 'guard'], alchemist: ['frost', 'prism', 'guard'], spearmaiden: ['sickle', 'prism'],
};
const FINDS = Object.keys(SMITHY_GEAR);
const roundTime = t => Math.round(t * 1000) / 1000;

export function smithyClock(mode) {
	return { scale: mode === 'night' ? 1.5 : 1, stage: 0, gear: 0, level: 1, until: 0 };
}

function nextStep({ stage, scale, level }) {
	const step = SMITHY_STEPS[stage];
	if (!step) return null;
	const fraction = Math.min(1, (level - 1) / (step.level - 1));
	return (step.by - (step.by - step.from) * fraction) * scale;
}

function advance(h, stage, until) {
	const options = smithyOptions(h.smithy, stage);
	const preferred = RECOMMENDED[h.hero][stage - 1];
	const index = Math.max(0, options.indexOf(preferred));
	applySmithy(h.smithy, stage, options[index]);
	h.smithyChoice = until ? { id: randomUUID(), options, index, until } : null;
}

// Catch-up uses the team's actual deadlines. It gives no retrospective loot or past choices.
export function initSmithy(room, h) {
	const clock = room.smithyClock;
	h.smithy = createSmithy();
	h.smithy.gear = FINDS.slice(0, clock.gear);
	h.smithyRewards = [];
	h.smithyPower = 0;
	h.smithyBurst = 0;
	h.smithyKills = 0;
	h.smithyChoice = null;
	for (let stage = 1; stage <= clock.stage; stage++) {
		advance(h, stage, stage === clock.stage && clock.until > room.time ? clock.until : 0);
	}
}

export function sendSmithy(room, h, reward = null, heal = 0) {
	if (reward && reward !== 'pick') h.smithyRewards.push([Math.round(room.time * 10) / 10, reward]);
	const next = nextStep(room.smithyClock);
	room.send(h.pid, {
		t: 'smithy', ...smithyBuild(h.smithy), tm: roundTime(room.time), choice: h.smithyChoice,
		level: h.level, next: next === null ? null : Math.ceil(next), reward, burstUntil: h.smithyBurst, ...(heal ? { heal } : {}),
	});
}

export function smithyAction(room, pid, msg) {
	const h = room.heroes.get(pid), choice = h?.smithyChoice;
	if (room.state !== 'play' || !choice || h.offline || msg.id !== choice.id || room.time >= choice.until) return;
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
	if (!Number.isInteger(msg.i) || msg.i < 0 || msg.i >= choice.options.length) return;
	applySmithy(h.smithy, h.smithy.stage, choice.options[msg.i]);
	h.smithyChoice = null;
	sendSmithy(room, h, 'pick');
	if (room.smithyOpen) {
		room.smithyOpen = false;
		room.updateFrozen();
	}
}

// Only the extra capacity is granted, once. A downed ally gets the higher ceiling on revival.
function updateGear(room, h) {
	const before = h.maxHp;
	room.recalcMods(h);
	if (h.st === 0) h.hp += h.maxHp - before;
}

export function smithyTick(room) {
	const clock = room.smithyClock;
	const now = roundTime(room.time);
	for (const h of room.heroes.values()) {
		if (h.smithyChoice && now >= h.smithyChoice.until) {
			h.smithyChoice = null;
			sendSmithy(room, h);
		}
		if (h.smithyBurst && now >= h.smithyBurst) {
			h.smithyBurst = 0;
			room.recalcMods(h);
		}
	}
	while (clock.stage < SMITHY_STEPS.length && now >= nextStep(clock)) {
		const deadline = SMITHY_STEPS[clock.stage].by * clock.scale;
		clock.stage++;
		clock.until = roundTime(Math.min(now, deadline) + SMITHY_WINDOW);
		for (const h of room.heroes.values()) {
			advance(h, clock.stage, now < clock.until ? clock.until : 0);
			if (h.smithy.mastery) updateGear(room, h);
			sendSmithy(room, h, 'forge');
		}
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

export function smithyReward(room, h, source) {
	let heal = 0;
	if (source === 'level') {
		room.smithyClock.level = Math.max(room.smithyClock.level, h.level);
		if (h.level % 5 === 0) {
			h.smithyBurst = roundTime(room.time + 5);
			source = 'burst';
			if (h.st === 0 && h.hp < h.maxHp / 2 && h.smithy.gear.includes('guard')) {
				heal = Math.round(h.maxHp * SMITHY_GEAR.guard.heal);
				h.hp += heal;
			}
		}
	} else {
		h.smithyPower += source === 'outposts' || source === 'caravan' ? 0.24 : 0.12;
	}
	room.recalcMods(h);
	sendSmithy(room, h, source, heal);
}

// Rebuild from totals each time, including after a banner, instead of compounding past rewards.
export function smithyMods(h, m) {
	const levels = h.level - 1;
	h.weapons.get(h.startWeapon).lvl = Math.min(MAX_LEVEL, 1 + Math.floor(h.level / 3));
	m.dmgMul += levels * 0.075 + h.smithyPower;
	if (h.smithyBurst) m.dmgMul *= 1.5;
	m.cdMul -= Math.min(0.22, levels * 0.005);
	m.areaMul += Math.min(0.22, levels * 0.0045);
	const { path, guard, strike } = SMITHY_GEAR;
	if (h.smithy.gear.includes('path')) {
		m.speedMul *= path.speed;
		m.magnetMul *= path.magnet;
	}
	if (h.smithy.gear.includes('guard')) {
		const mail = h.smithy.mastery ? guard.mastery : guard;
		m.maxHp += mail.hp;
		m.armor += mail.armor;
		// The Lord strikes for a share of maximum health. Mail at V recovers
		// the same share for each hero, including the slow, high-HP smith.
		m.regen += h.smithy.mastery ? (h.baseHp + m.maxHp) * mail.regenFraction : mail.regen;
	}
	if (h.smithy.gear.includes('strike')) {
		m.cdMul *= strike.cd;
		m.critChance += strike.crit;
	}
}
