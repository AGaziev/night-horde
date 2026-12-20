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
