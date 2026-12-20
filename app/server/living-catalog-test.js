import assert from 'node:assert/strict';
import { CARDS } from '../public/shared/living.js';
const cards = Object.values(CARDS);
assert.equal(cards.length, 64);
assert.equal(new Set(cards.map(c => c.name)).size, 64);
assert.deepEqual([0,1,2,3].map(r => cards.filter(c => c.rar === r).length), [22,20,14,8]);
assert.deepEqual(['stat','effect','form','rule'].map(g => cards.filter(c => c.group === g).length), [16,20,12,16]);
for (const c of cards) {
	assert.equal(CARDS[c.id], c);
	assert(c.desc && c.name && c.kind === 'living');
	if (c.rar === 3) assert.equal(c.group, 'rule');
}
assert.equal(CARDS.back.name, 'Веретено');
assert.equal(CARDS.galvanism.rar, 3);
console.log('64 living cards OK');

const { cardText, volleyText } = await import('../public/shared/living-text.js');
for (const hero of ['witch','ranger','knight','smith','alchemist','spearmaiden','stormcaller','herald']) {
	const b = Object.fromEntries(cards.map(c=>[c.id,2]));
	for (const c of cards) {
		const first = cardText(c,hero,{},1);
		const repeat = cardText(c,hero,b,3);
		for (const text of [first,repeat]) {
			assert.ok(text.action && /\d/.test(text.value), c.id);
			assert.doesNotMatch(text.action + text.value,/undefined|NaN|Infinity|\[object/);
		}
		assert.notEqual(first.value,repeat.value,c.id);
	}
}
assert.match(cardText(CARDS.back,'witch',{fork:1},1).value,/6 назад/);
assert.match(cardText(CARDS.barb,'witch',{back:1},1).action,/рывок/i);
assert.match(cardText(CARDS.galvanism,'witch',{poison:1},1).action,/яд/i);
assert.match(cardText(CARDS.leech,'ranger',{},3).value,/4,5/);
assert.match(volleyText('ranger',{fork:1,back:1}),/3 вперёд.*6 назад/);
console.log('PASS concrete first and repeat descriptions for every living weapon');
