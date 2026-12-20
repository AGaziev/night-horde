import assert from 'node:assert/strict';
import { HEROES } from '../public/shared/content.js';
import { geometry, returnCount, fanAngle, elements, bounce, crossing } from '../public/shared/living-geometry.js';

for (const [fork, back, out, incoming] of [
	[0, 0, 1, 0], [0, 1, 1, 1], [1, 1, 3, 6], [2, 1, 5, 15], [2, 2, 5, 30], [4, 1, 9, 45], [11, 11, 23, 3036],
]) {
	assert.equal(returnCount(fork, back), incoming);
	const g = geometry('ranger', { fork, back });
	assert.equal(g.count, out);
	assert.equal(g.returns, incoming);
}
assert.equal(fanAngle(1, 3), 0);
assert.equal(fanAngle(0, 3), -fanAngle(2, 3));
for (const hero in HEROES) {
	const plain = geometry(hero, {});
	const boosted = geometry(hero, { power: 1, range: 1, rate: 1, width: 1 });
	for (const prop of ['damage', 'range', 'rate', 'width']) assert(boosted[prop] > plain[prop]);
}
for (const build of [{ furnace: 1, winding: 2 }, { winding: 2, furnace: 1 }]) {
	assert.deepEqual(elements('phys', build, 120), { phys: 48, fire: 24, shock: 48 });
	assert.deepEqual(elements('shock', build, 120), { shock: 96, fire: 24 });
}
assert.deepEqual(bounce(3, 4, 0, -1), { x: 3, y: -4 });
assert.deepEqual(crossing({ x: 0, y: 0 }, { x: 3, y: 3 }, { x: 2, y: 0 }, { x: 0, y: 2 }), { x: 1, y: 1 });
assert.deepEqual(crossing({ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }), { x: 2, y: 0 });
console.log('PASS geometry, normalised elements, fan count up to 3036');
