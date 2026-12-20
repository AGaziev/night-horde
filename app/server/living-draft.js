import { CARDS } from '../public/shared/living.js';
import { schools, schoolOf, points } from '../public/shared/living-schools.js';

const cards = Object.values(CARDS);
const isCardId = id => typeof id === 'string' && Object.hasOwn(CARDS, id);
const gold = cards.filter(c => c.rar === 3).map(c => c.id);
const choose = (list, rng) => list[Math.floor(rng() * list.length)];
export const cargo = (rng = Math.random) => choose(gold, rng);
export const odds = room => [15, 35, 100][room.livingMisses ?? 0];
export function rollBoss(room, rng = Math.random) {
	const won = rng() * 100 < odds(room);
	room.livingMisses = won ? 0 : (room.livingMisses ?? 0) + 1;
	return won;
}
export function trophies(h, rng = Math.random) {
	const fresh = gold.filter(id => !h.build[id]);
	const a = choose(fresh.length ? fresh : gold, rng);
	const rest = gold.filter(id => id !== a);
	const copies = rest.filter(id => h.build[id]);
	return [a, choose(copies.length ? copies : rest, rng)];
}

export function collect(h, id, n = 1) {
	if (!isCardId(id)) throw new Error('Unknown living card');
	h.build[id] = (h.build[id] ?? 0) + n;
}
export function weight(rar, luck = 0) {
	const u = luck / (luck + 5);
	return [12, 4 + 2*u, 1 + 1.5*u, 1][rar];
}
function sample(pool, h, rng) {
	const total = pool.reduce((s,c) => s + weight(c.rar, h.build.luck), 0);
	let r = rng() * total;
	for (const c of pool) if ((r -= weight(c.rar, h.build.luck)) < 0) return c;
	return pool.at(-1);
}

const slot = (group, min = 0, max = 2) => ({ group, min, max });
const pools = [slot('stat'),slot('effect'),slot('form',2),slot('rule',2),slot('effect',1)];
const fits = (s,c) => c.group === s.group && c.rar >= s.min && c.rar <= s.max;
function allowed(h, id) {
	if (!isCardId(id) || CARDS[id].rar === 3) return false;
	const left = cards.filter(c => c.id !== id && !h.banned.has(c.id));
	return pools.every((s,i) => left.filter(c => fits(s,c)).length >= (i === 0 ? 3 : i === 1 ? 2 : 1));
}
// Give a single leading element a follow-up after three misses. Only
// use the ordinary effect slot. A double form/rule guarantee takes
// precedence for one level. A reroll or ban can still opt out.
function leadingSchool(build) {
	let best, high = 0;
	for (const key of Object.keys(schools)) {
		const n = points(build,key);
		if (n > high) { best = key; high = n; }
		else if (n === high) best = undefined;
	}
	// Once the last threshold is unlocked, leave the pool wide open.
	return high < 6 ? best : undefined;
}
function layout(h, source, rng, lead) {
	const stat = slot('stat'), effect = slot('effect');
	if (source === 'gold') return [stat, slot('form',2), slot('rule',3,3)];
	if (source === 'boss') return [stat, rng() < .5 ? slot('form',2) : slot('effect',1), slot('rule',2)];
	if (source === 'curse') return [stat, slot(rng() < .25 ? 'form' : 'rule',2), null];
	if (source === 'elite' || source === 'opener') return [stat, slot('effect',1), null];
	if (source === 'level') {
		const form = h.formSeen ? h.noForm >= 9 : h.levelDeals === 4;
		const rule = h.noRule >= 5;
		if (form && rule) return [stat,slot('form'),slot('rule')];
		if (lead && h.lastLead === lead && h.missedSchool >= 3) effect.school = lead;
		if (form || rule) return [stat, effect, slot(rule ? 'rule' : 'form')];
	}
	return [stat, effect, null];
}

function fill(h, s, used, avoid, rng) {
	const valid = c => !h.banned.has(c.id) && !used.has(c.id);
	if (!s) {
		const r = rng();
		const formChance = { level: .045, curse: .025 }[h.livingDeal.source] ?? .07;
		s = slot(r < .53 ? 'stat' : r < .88 - formChance ? 'effect' : r < .88 ? 'form' : 'rule');
		if (!cards.some(c => fits(s,c) && valid(c))) s = slot('stat');
	}
	let pool = cards.filter(c => fits(s,c) && valid(c));
	if (s.school && !avoid.size) {
		const related = cards.filter(c => schoolOf[c.id] === s.school && c.rar < 2 && valid(c));
		const newCard = related.filter(c => !h.build[c.id]);
		if (related.length) pool = newCard.length ? newCard : related;
	}
	if (h.livingDeal.source === 'boss' && s.group === 'effect') {
		// Prefer epics, but banning both leaves the guaranteed rare-or-better slot playable.
		const epic = pool.filter(c => c.rar === 2);
		if (epic.length) pool = epic;
	}
	const fresh = pool.filter(c => !avoid.has(c.id));
	if (fresh.length) pool = fresh;
	// Rotate across chests, levels, bans and rerolls. Relax the oldest
	// exclusion first if only a few legal forms remain in this rarity.
	if (s.group === 'form') for (const id of h.recentForms ?? []) {
		if (pool.length <= 1) break;
		pool = pool.filter(c => c.id !== id);
	}
	const c = sample(pool, h, rng);
	if (!c) return null;
	if (c.group === 'form') {
		const recent = h.recentForms ??= [];
		recent.unshift(c.id);
		if (recent.length > 6) recent.pop();
	}
	return { ...c, level: (h.build[c.id] ?? 0) + 1, ban: allowed(h,c.id) };
}

function forge(h, avoid, rng) {
	const ids = Object.keys(h.build).filter(id => CARDS[id].rar < 2 && !h.banned.has(id));
	if (!ids.length) return null;
	const alt = ids.filter(id => !avoid.has(id));
	const target = choose(alt.length ? alt : ids, rng);
	return { kind: 'living', id: 'forge', name: 'Кузница удачи', target, level: h.build[target] + 2,
		desc: CARDS[target].name + ' · ещё две копии', ban: allowed(h,target) };
}

// Keep the source, guaranteed slots and the special outcome through redraws.
// Only the initial reveal advances the two level counters.
function deal(h, rng, previous) {
	const d = h.livingDeal, used = new Set();
	const avoid = new Set(previous?.map(c => c.target ?? c.id));
	d.cards = d.slots.map((s,i) => {
		let card;
		if (!s && !previous) {
			if (h.hp < h.maxHp / 2) d.special = 'heal';
			else if (rng() < (['opener','curse'].includes(d.source) ? .30 : .05)) d.special = 'forge';
		}
		if (!s && d.special === 'heal') return { kind:'living', id:'heal', level:0, name:'Лечение', desc:'+40 здоровья', ban:false };
		if (!s && d.special === 'forge') card = forge(h,avoid,rng);
		card ??= fill(h,s,used,avoid,rng);
		used.add(card.id);
		return card;
	});
	return d.cards;
}
export function draw(h, source = 'level', rng = Math.random) {
	const lead = source === 'level' && leadingSchool(h.build);
	h.livingDeal = { source, slots: layout(h,source,rng,lead) };
	const offer = deal(h,rng);
	if (source === 'level') {
		const matched = !lead || offer.some(c => schoolOf[c.target ?? c.id] === lead);
		h.missedSchool = matched ? 0 : (lead === h.lastLead ? h.missedSchool : 0) + 1;
		h.lastLead = lead;
		h.levelDeals = (h.levelDeals ?? 0) + 1;
		const form = offer.some(c => c.group === 'form');
		h.formSeen ||= form;
		h.noForm = form ? 0 : (h.noForm ?? 0) + 1;
		h.noRule = offer.some(c => c.group === 'rule') ? 0 : (h.noRule ?? 0) + 1;
	}
	return offer;
}
export function redraw(h, rng = Math.random) {
	return deal(h,rng,h.livingDeal.cards);
}
export function replace(h, index, rng = Math.random) {
	const d = h.livingDeal, card = d.cards[index];
	const id = card?.target ?? card?.id;
	if (!card?.ban || !allowed(h,id)) return null;
	h.banned.add(id);
	const next = d.cards.slice();
	for (const [i,c] of d.cards.entries()) {
		if (id !== (c.target ?? c.id)) continue;
		const used = new Set(next.filter((_,k) => k !== i).map(o=>o.id));
		const s = d.slots[i] ?? (c.group && slot(c.group));
		const replacement = (c.target && forge(h,new Set(),rng)) || fill(h,s,used,new Set(),rng);
		if (!replacement) { h.banned.delete(id); return null; }
		next[i] = replacement;
	}
	d.cards = next.map(c => c.ban ? {...c,ban:allowed(h,c.target ?? c.id)} : c);
	return d.cards;
}
