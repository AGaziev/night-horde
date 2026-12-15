// К1. Synthetic cards, ordinary Room.start and archive. No simulation loop.
import assert from 'node:assert/strict';
import { Room } from '../../app/server/game.js';
import { runStore } from '../../app/server/runlog.js';
import { isNativeCard } from '../../app/server/hero-verbs.js';
import { duoPulls } from '../../app/public/shared/content.js';
import { target, history } from './policy.mjs';

assert.equal(runStore.runs.length, 0);
assert.ok(!runStore.dir);
for (const [i, builds] of history.entries()) {
	runStore.add({ id: 'TEST0' + i, at: '2000-01-0' + (i+1) + 'T00:00:00Z', mode: 'lunch',
		win: false, grade: 0, time: 0, team: [], summary: [] }, Object.keys(builds), null, builds);
}
function start(uid, ordinary = true) {
	const room = new Room('CTRL', () => {});
	if (!ordinary) room.preferNovelWeapons = () => {};
	room.setMode('lunch');
	room.setMap('field');
	room.addPlayer(1, 'Guard', 'knight', null, uid);
	room.start();
	const h = room.heroes.get(1);
	assert.equal(h.startWeapon, 'whip');
	return { room, h };
}
const weapon = (id, level = 1) => ({ kind: 'weapon', id, level });
const bomb = weapon('bomb'), prism = weapon('prism');
function check({ room, h }, card, alt, expected, rolls = 0, value = 0.49) {
	const cards = [card], used = new Set(['weapon' + card.id]);
	let calls = 0;
	room.preferNovelWeapons(h, cards, used, [card, ...alt], () => { calls++; return value; });
	assert.deepEqual(cards, [expected]);
	assert.deepEqual(used, new Set(['weapon' + expected.id]));
	assert.equal(calls, rolls);
}

const guard = start('sim1');
const { room, h } = guard;
assert.deepEqual(h.recent, new Set(history.flatMap(b => b.sim1)));
check(guard, bomb, [prism], prism, 1);
check(guard, bomb, [prism], bomb, 1, 0.50);
check(guard, bomb, [], bomb);
assert.ok(duoPulls('orbit', 'whip'));
check(guard, weapon('orbit'), [prism], weapon('orbit'));
// orbit is also native. Check the two exemptions separately.
assert.ok(duoPulls('lightning', 'whip') && !isNativeCard('knight', 'lightning'));
check(guard, weapon('lightning'), [prism], weapon('lightning'));
assert.ok(!duoPulls('aura', 'whip') && isNativeCard('knight', 'aura'));
h.recent.add('aura');
check(guard, weapon('aura'), [prism], weapon('aura'));
h.weapons.set('frost', { lvl: 1 });
assert.ok(room.fitsBuild(h, bomb) && !room.fitsBuild(h, prism));
const fit = { ...bomb, draft: 'fit' };
check(guard, fit, [prism], fit);
check(guard, weapon('frost', 2), [prism], weapon('frost', 2));

function sequence(uid, ordinary) {
	const random = Math.random;
	let state = 18, draws = 0;
	Math.random = () => {
		draws++;
		state = (Math.imul(1664525, state) + 1013904223) >>> 0;
		return state / 2 ** 32;
	};
	try {
		const sample = start(uid, ordinary);
		assert.equal(sample.h.recent.size, 0);
		check(sample, bomb, [prism], bomb);
		const offers = Array.from({ length: 96 }, () => structuredClone(sample.room.makeChoices(sample.h)));
		assert.ok(offers.flat().some(c => c.id === 'bomb'));
		return { offers, draws };
	} finally { Math.random = random; }
}
for (const uid of [null, 'unseen']) assert.deepEqual(sequence(uid, false), sequence(uid, true));

const first = () => 0, upgrade = weapon('frost', 2);
assert.equal(target(h, [upgrade, bomb], first), 1);
assert.equal(target(h, [bomb, { kind: 'duo', id: 'icebomb' }], first), 1);
assert.equal(target(h, [prism, upgrade], first), 1);
assert.equal(target({ pid: 2 }, [prism, bomb], first), 0);
const evo = { kind: 'evo', from: 'frost' }, other = { kind: 'duo', parts: ['bomb', 'orbit'] };
assert.equal(target(h, [evo, other, prism], first), 2);
assert.equal(target(h, [evo, other], first), 0);
h.weapons.set('bomb', { lvl: 1 });
assert.equal(target(h, [upgrade, weapon('bomb', 2)], first), 0);
h.weapons.get('frost').lvl = 3;
assert.equal(target(h, [prism, weapon('frost', 4)], first), 0);
console.log('К1 OK · 0.49 → prism, 0.50 → bomb · exceptions OK · guest/empty 2 × 96 identical offers · target OK');
