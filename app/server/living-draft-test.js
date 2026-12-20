import assert from 'node:assert/strict';
import { HEROES } from '../public/shared/content.js';
import { CARDS } from '../public/shared/living.js';
import { schools } from '../public/shared/living-schools.js';
import * as draft from './living-draft.js';
const fresh = () => ({ hp: 100, maxHp: 100, banned: new Set(), build: {} });
let seed = 121;
const rng = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2**32;
const h = fresh();
const draw = (source = 'level', rnd = rng) => draft.draw(h, source, rnd);
assert.equal(draft.weight(0, 5), 12);
assert.equal(draft.weight(1, 5), 5);
assert.equal(draft.weight(2, 5), 1.75);
for (let i=1; i<=12; i++) {
	const cards = draw('level', () => 0);
	assert.equal(cards.some(c=>c.group === 'form'), i === 5);
	assert.equal(cards.some(c=>c.group === 'rule'), i % 6 === 0);
	if (i === 5 || i % 6 === 0) {
		const again = draft.redraw(h, rng);
		assert.equal(again[2].group, cards[2].group);
		assert(!again.some(c => cards.some(p => p.id === c.id)));
	}
	draw('elite');
	draft.redraw(h, rng);
	assert.equal(h.levelDeals, i);
}
const early = fresh();
assert.equal(draft.draw(early, 'level', () => .87)[2].group, 'form');
for (let i=2; i<=5; i++) {
	assert(!draft.draw(early, 'level', () => 0).some(c => c.group === 'form'));
}
for (const id of Object.keys(CARDS)) for (let k=0;k<11;k++) draft.collect(h,id);
assert.equal(Object.values(h.build).reduce((a,b)=>a+b),11 * Object.keys(CARDS).length);
h.build.luck = 1e6;
for (let i=0;i<1200;i++) for (const source of ['level','altar','elite','opener','curse','boss']) {
	const cards = draw(source);
	assert.equal(cards.length, 3);
	assert.equal(new Set(cards.map(c=>c.id)).size, 3);
	assert(cards.every(c => c.rar !== 3 && (!c.target || CARDS[c.target].rar < 2)));
	if (source === 'opener' || source === 'elite') assert(cards[1].rar >= 1);
	if (source === 'curse') assert.equal(cards[1].rar,2);
	if (source === 'boss') {
		assert.equal(cards[0].group, 'stat');
		assert(['form','effect'].includes(cards[1].group));
		assert.equal(cards[1].rar, 2);
		assert.equal(cards[2].group, 'rule');
		assert.equal(cards[2].rar, 2);
	}
}
const gold = draw('gold');
assert.deepEqual(gold.map(c => c.group), ['stat','form','rule']);
assert.equal(gold[1].rar,2);
assert.equal(gold[2].rar,3);
assert.equal(draft.replace(h, 2, rng),null);
const changed = draft.replace(h, 0, rng);
assert.equal(gold[2].id, changed[2].id);
assert.equal(gold[1].id, changed[1].id);
assert.notEqual(changed[0].id, gold[0].id);
assert(!draft.redraw(h,rng).some(c=>gold.some(p=>c.id===p.id)));
h.hp=20;
assert.equal(draw('curse')[2].id,'heal');
assert.equal(draw('gold')[2].rar,3);
for (let bits=0;bits<16;bits++) {
	const room={};
	let misses=0;
	for(let i=0;i<4;i++) {
		assert.equal(draft.odds(room),[15,35,100][misses]);
		const expected=!!(bits & (1<<i)) || misses===2;
		assert.equal(draft.rollBoss(room,()=>bits&(1<<i)?0:.999),expected);
		misses=expected?0:misses+1;
	}
}
const hero = fresh();
hero.build.glass = 1;
const pair=draft.trophies(hero,rng);
assert.notEqual(pair[0],'glass');
assert.equal(pair[1],'glass');
assert.equal(CARDS[pair[0]].rar,3);
const forge=draft.draw(hero,'opener',()=>0);
assert(!forge.some(c=>c.id==='forge'));
hero.build.power=1;
assert.equal(draft.draw(hero,'opener',()=>0)[2].target,'power');
assert(draft.replace(hero,2,rng).every(c=>c.target!=='power' && c.id!=='power'));
console.log('Living offers, bans, guarantees, 11 copies of every card and boss pity OK');

// Equal RNG and inventory, even when every hero can use every card.
// Keep the forge eligible but compare named cards, not the special slot.
function samples(luck, source) {
	const tally = {};
	seed = 137;
	for (let i=0; i<2000; ++i) {
		const actor = fresh();
		actor.build.luck = luck;
		for (const c of draft.draw(actor,source,rng)) tally[c.id] = (tally[c.id] ?? 0)+1;
	}
	return tally;
}
for (const source of ['level','opener','curse','boss','gold']) {
	const plain = samples(0,source), lucky = samples(5,source);
	assert(lucky.crit > plain.crit && lucky.power < plain.power,source);
	if (source==='gold') assert.equal(lucky.galvanism,plain.galvanism);
	else assert(!plain.galvanism && !lucky.galvanism);
}
for (const id of ['level','boss','gold','curse','elite','opener','altar']) {
	const draws = new Set();
	for (const hero of Object.keys(HEROES)) {
		seed = 251;
		const actor = {...fresh(),hero};
		draws.add(JSON.stringify(Array.from({length:20},()=>draft.draw(actor,id,rng).map(c=>c.id))));
	}
	assert.equal(draws.size,1);
}
console.log('PASS hero-independent offers and luck by source');

// Track actual offers over full runs, including drought protection.
function formRate(source) {
	seed = 137;
	const runs = 512, levels = 60;
	let offers = 0;
	for (let run = 0; run < runs; run++) {
		const actor = fresh();
		for (let i = 0; i < levels; i++) {
			const cards = draft.draw(actor, source, rng);
			if (cards.some(c => c.group === 'form')) offers++;
		}
	}
	return offers / (runs * levels);
}
for (const [source, baseline] of [['curse', .5406], ['boss', 1]]) {
	const ratio = formRate(source) / baseline;
	assert(ratio > .45 && ratio < .55, source + ' form offer ratio ' + ratio);
}

for (const [source, roll, group] of [['boss', .1, 'form'], ['boss', .9, 'effect'], ['curse', .1, 'form'], ['curse', .9, 'rule']]) {
	const actor = fresh();
	const initial = draft.draw(actor, source, () => roll);
	const again = draft.redraw(actor, () => 1 - roll);
	assert.equal(actor.livingDeal.source, source);
	for (const cards of [initial, again]) {
		assert.equal(cards[1].group, group);
		assert.equal(cards[1].rar, 2);
	}
	assert(!again.some(c => initial.some(p => p.id === c.id)));
	const next = draft.replace(actor, 1, rng);
	assert.equal(next[1].group, group);
	assert.equal(next[1].rar, 2);
	assert.notEqual(next[1].id, again[1].id);
	assert.equal(next[2].id, again[2].id);
}
const depleted = fresh();
depleted.banned.add('vein');
const last = draft.draw(depleted, 'boss', () => .9);
assert.equal(last[1].id, 'risk');
const fallback = draft.replace(depleted, 1, rng);
assert.equal(fallback[2].id, last[2].id);
for (const cards of [fallback, draft.redraw(depleted, rng), draft.draw(depleted, 'boss', () => .9)]) {
	assert.equal(cards[1].group, 'effect');
	assert.equal(cards[1].rar, 1);
	assert.equal(cards[2].rar, 2);
	assert(cards.every(c => !depleted.banned.has(c.id)));
}
const rate = formRate('level');
assert(rate > .1 && rate < .14, rate);
console.log('PASS form rate', rate, 'protected redraws and depleted boss effects');

const dry = fresh(), hand = [];
for (let i=1;i<=95;i++) {
	const offer = draft.draw(dry, 'level', () => 0);
	const form = offer.find(c => c.group === 'form');
	assert.equal(!!form, i % 10 === 5, i);
	assert.equal(offer.some(c => c.group === 'rule'), i % 6 === 0);
	if (form) {
		assert(!hand.slice(-6).includes(form.id));
		hand.push(form.id);
	}
}
const rotation = fresh();
const seen = [];
for (let i=0;i<15;i++) {
	const id = (i%2 ? draft.redraw(rotation,()=>0) : draft.draw(rotation,'gold',()=>0))[1].id;
	assert(!seen.slice(-6).includes(id));
	seen.push(id);
}
for (const c of Object.values(CARDS)) if (c.group==='form' && c.id!=='fork') rotation.banned.add(c.id);
for (let i=0;i<3;i++) assert.equal(draft.draw(rotation,'gold')[1].id,'fork');
console.log('PASS first form by five, ten-level limit and rotation including rerolls and only one legal form');

for (const id of ['missing', 'constructor', '__proto__', ['risk']]) {
	const actor = fresh();
	assert.throws(() => draft.collect(actor, id), /Unknown living card/);
	assert.deepEqual(actor.build, {});
	const cards = draft.draw(actor, 'boss', rng);
	cards[1].id = id;
	const before = structuredClone(actor);
	for (const index of [-1, 3, 1]) assert.equal(draft.replace(actor, index, rng), null);
	assert.deepEqual(actor, before);
}
console.log('PASS invalid card IDs and ban indices leave offers and inventory intact');

for (const {ids} of Object.values(schools)) {
	const actor = fresh();
	actor.build[ids[0]]=1;
	let gap=0, followups=0;
	for (let i=0;i<60;i++) {
		const hand=draft.draw(actor,'level',()=>.4);
		const card=hand.find(c=>ids.includes(c.id));
		if (card) {
			followups++;
			gap=0;
			assert(card.rar<3);
			assert(draft.replace(actor,hand.indexOf(card),rng).every(c=>c.id!==card.id));
			assert(!draft.redraw(actor,rng).some(c=>actor.banned.has(c.id)));
			actor.banned.clear();
		} else assert(++gap<=4,ids[0]+' gap '+gap);
	}
	assert(followups>=12);
	for (const id of ids) actor.banned.add(id);
	for (let i=0;i<20;i++) assert(!draft.draw(actor,'level',rng).some(c=>ids.includes(c.id)));
}
console.log('PASS leading school follow-ups with a free choice, bans and no legendary leaks');

for (const [build, expected] of [[{heat:1},'furnace'], [{heat:6},null], [{heat:1,frost:1},null]]) {
	const actor = {...fresh(),build};
	const normal = fresh();
	for (let i=0;i<4;i++) {
		const a = draft.draw(actor,'level',()=>.4);
		const b = draft.draw(normal,'level',()=>.4);
		assert.equal(a[1].id,(i===3 && expected) || b[1].id);
	}
}
