import test from 'node:test';
import assert from 'node:assert/strict';
import { seat, measure, validate } from './measure.mjs';

const content = {
	GAME_VERSION: 'v38', HEROES: { hero: { weapon: 'a' } }, WEAPONS: { a: {}, b: {}, c: {} },
	ITEM_ATTACKS: { item: {} }, DUOS: { pair: { parts: ['a', 'item'] } }, EVOS: { evo: { from: 'b' } },
};
function player(pid, weapon) {
	return { pid, hero: 'hero', build: { weapons: ['a1', weapon + '2'] }, picks: [[2, 1, 'pick', weapon, 'weapon', 2]] };
}

test('a high-rarity pick counts once, independently of final slots and item parts', () => {
	const p = player(1, 'c');
	p.build.weapons = ['pair3', 'evo1'];
	p.picks.push([2, 1, 'pick', 'pair', 'weapon', 3], [3, 2, 'pick', 'c', 'weapon', 4], [4, 3, 'ban', 'b', 'weapon', 1], [5, 4, 'pick', 'a', 'weapon', 2]);
	assert.deepEqual(seat(p, content), { start: 'a', picks: ['c'], build: ['a', 'b'] });
	assert.throws(() => seat({ ...p, build: { weapons: ['unknown1'] } }, content));
});

test('two full predecessors, same pid across reordered teams, rolling out the oldest', () => {
	const runs = ['b', 'c', 'c', 'b'].map((w, i) => {
		const team = [player(1, w), player(2, 'b')];
		return i % 2 ? team.reverse() : team;
	});
	const s = measure(runs, content, new Set(['a', 'b', 'c']));
	assert.equal(s.windows, 4);
	assert.deepEqual(s.picks, [3, 4]);
	assert.deepEqual(s.final, [3, 4]);
	assert.deepEqual(s.legacy, [4, 8]);
	assert.deepEqual(s.identical, [4, 6]);
	assert.deepEqual(measure(runs, content, new Set(['b'])).picks, [2, 3]);
	assert.deepEqual(measure(runs.slice(0, 2), content, new Set(['b'])).picks, [0, 0]);
});

test('reject a broken series instead of bridging gaps', () => {
	const log = { v: 'v35', mode: 'night', team: [player(1, 'b')] };
	const done = { k: 3, terminal: true, state: 'over', finishCalls: 1 };
	const check = (d, l = log) => validate(l, d, 3, 'v35', '1-human-night');
	check(done);
	assert.throws(() => check({ ...done, terminal: false }));
	assert.throws(() => check({ ...done, k: 4 }));
	assert.throws(() => check(done, { ...log, team: [player(2, 'b')] }));
	assert.throws(() => check(done, { ...log, v: 'v59' }));
});
