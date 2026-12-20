import assert from 'node:assert/strict';
import { CARDS } from '../public/shared/living.js';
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
	assert.equal(cards.some(c=>c.group === 'form'), i === 3);
	assert.equal(cards.some(c=>c.group === 'rule'), i % 6 === 0);
	draw('elite');
	draft.redraw(h, rng);
}
for (const id of Object.keys(CARDS)) for (let k=0;k<11;k++) draft.collect(h,id);
assert.equal(Object.values(h.build).reduce((a,b)=>a+b),704);
h.build.luck = 1e6;
for (let i=0;i<1200;i++) for (const source of ['level','altar','elite','opener','curse','boss']) {
	const cards = draw(source);
	assert.equal(cards.length, 3);
	assert.equal(new Set(cards.map(c=>c.id)).size, 3);
	assert(cards.every(c => c.rar !== 3 && (!c.target || CARDS[c.target].rar < 2)));
	if (source === 'opener' || source === 'elite') assert(cards[1].rar >= 1);
	if (source === 'curse') assert.equal(cards[1].rar,2);
	if (source === 'boss') assert.deepEqual(cards.map(c=>c.group), ['stat','form','rule']);
}
const gold = draw('gold');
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
console.log('Living offers, bans, guarantees, 704 cards and boss pity OK');
