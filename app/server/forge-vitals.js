// #677 «Стойкость» on the server: when a survival card enters a hand and what it does in combat.
// Every helper is neutral for heroes without `arsenal`, so the other rulesets keep their numbers.
import { REVIVE_HP_FRACTION } from '../public/shared/content.js';
import { allowed, generator } from '../public/shared/arsenal.js';
import { LINES, PARTY_LINES, VITALS, bandageHp } from '../public/shared/forge-vitals.js';

// passed: line -> last show that must skip it. aidHand: the last hand with «Перевязка».
// moved: the hand that takes a line over from an evolution. aid: bandages in store.
export const newVitals = () => ({ passed: {}, aidHand: -Infinity, moved: 0, aid: 0, spent: 0, shown: {}, healed: 0 });

const handNo = h => (h.momentIndex === undefined ? h.smithy.picks.length : h.smithy.stage) + 1;
const rank = (h, id) => h.arsenal?.[id] ?? 0;

// At most one card, and never from Math.random: the choice must not move the next enemy or drop roll.
export function drawBandage(h) {
	const { aidHand, aid } = h.vitals, B = VITALS.bandage, hand = handNo(h);
	const fresh = !h.forgeRejects; // T may change the line but can never fish for a bandage
	return fresh && hand >= B.from && hand > aidHand + B.pause && !aid && h.st === 0 && h.hp < h.maxHp * B.below
		&& allowed(h.arsenal, 'bandage') ? 'bandage' : null;
}

// The number of the show, the same for a line that an evolution moved a few hands on.
const showNo = h => Math.floor(handNo(h) / VITALS.every);
const lineDue = h => !(handNo(h) % VITALS.every) || h.vitals.moved === handNo(h);
// A queue can bring an evolution to a fifth hand. It comes first and the line takes the next hand.
export function moveLine(h) {
	if (lineDue(h)) h.vitals.moved = handNo(h) + 1;
}

export function drawLine(room, h) {
	const { aidHand, passed } = h.vitals, hand = handNo(h);
	// After T on a bandage the line still waits for its next fifth hand.
	if (!lineDue(h) || hand === aidHand) return null;
	const party = room.heroes.size > 1; // fallen and disconnected allies still belong to the party
	const open = LINES.filter(id => hand >= (VITALS[id].from ?? 0) && showNo(h) > (passed[id] ?? 0)
		&& (party || !PARTY_LINES.includes(id)) && allowed(h.arsenal, id));
	if (!open.length) return null;
	const roll = generator((h.forgeSeed ^ 0x5bd1e995) + Math.imul(hand, 0x9e3779b1) + h.forgeRejects * 971953)();
	return open[Math.floor(roll * open.length)];
}

export function noteVital(h, id) {
	if (id === 'bandage') h.vitals.aidHand = handNo(h);
	h.vitals.shown[id] = (h.vitals.shown[id] ?? 0) + 1;
}

// Call before the pick is counted. A refused line skips the next fifth hand, T is a refusal too.
export function passVital(h, picked = null) {
	for (const id of h.smithyChoice.options) {
		if (id !== picked && LINES.includes(id)) h.vitals.passed[id] = showNo(h) + 1;
	}
}

function restore(room, h) {
	// Both callers leave more room than one bandage, so the printed number is the healed number.
	const heal = bandageHp(h.baseHp);
	h.hp = Math.min(h.maxHp, h.hp + heal);
	h.vitals.healed += heal;
	room.fx.push(['buildring', Math.round(h.x), Math.round(h.y), 44, 4]);
	return heal;
}

// The health at the moment of the answer decides, never the health the hand was drawn with.
export function useBandage(room, h) {
	const now = h.st === 0 && h.maxHp - h.hp >= bandageHp(h.baseHp);
	h.vitals.aid += VITALS.bandage.max - now;
	return now ? restore(room, h) : 0;
}

export function triggerBandage(room, h) {
	if (!h.vitals?.aid || h.st !== 0 || h.hp <= 0 || h.hp >= h.maxHp * VITALS.bandage.at) return 0;
	h.vitals.aid--;
	h.vitals.spent++;
	return restore(room, h);
}

export const mailMul = h => 1 - VITALS.mail.cut[rank(h, 'mail')];
// «Крепкое сердце» must be a real reserve: percent strikes keep counting from the starting health.
export const strikeHp = h => h.arsenal ? h.baseHp : h.maxHp;

const shoulder = helpers => Math.max(0, ...helpers.map(o => rank(o, 'shoulder')));
export const liftSpeed = helpers => VITALS.shoulder.speed[shoulder(helpers)];
export const liftHp = helpers => shoulder(helpers) ? VITALS.shoulder.hp[shoulder(helpers)] : REVIVE_HP_FRACTION;

export const bellBonus = h => VITALS.cup.bell[rank(h, 'cup')];
export function shareCup(room, h) {
	const heal = VITALS.cup.heal[rank(h, 'cup')], R = VITALS.cup.radius;
	if (!heal) return;
	let healed = 0;
	for (const o of room.heroes.values()) {
		if (o === h || room.time < (o.cupAt ?? 0) || (o.x - h.x) ** 2 + (o.y - h.y) ** 2 > R * R) continue;
		const n = room.healSupport(h, o, heal); // skips the fallen and the disconnected
		if (n <= 0) continue; // full health does not spend the pause
		o.cupAt = room.time + VITALS.cup.again;
		healed += n;
	}
	if (healed) room.fx.push(['buildring', Math.round(h.x), Math.round(h.y), R, 4]);
}
