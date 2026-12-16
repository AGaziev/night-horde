// #437: the cap affects the recipient, but the title compares the whole team.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { awards, RunStore } from './runlog.js';

const team = (dmg) => [
	{ pid: 7, name: 'Аня', kills: 50, dmg },
	{ pid: 3, name: 'Борис', kills: 30, dmg: 6169196 },
];
const capped = { finale: { lastHit: 'Аня' } };
const damage = { id: 'dmg', icon: '⚔', title: 'Главный калибр', pid: 3, name: 'Борис', text: '6\u00a0169\u00a0196 урона' };

test('only the sole damage leader gets Главный калибр', () => {
	assert.deepEqual(awards(team(0), {}).find(a => a.id === 'dmg'), damage);
	assert.ok(!awards(team(6169196), {}).some(a => a.id === 'dmg'), 'tie among eligible players');
});

test('the cap preserves the recipient and amount even when the leader is tied', () => {
	for (const [dmg, title] of [[9551504, 'За урон'], [6169196, 'За урон'], [5000000, 'Главный калибр']]) {
		const list = awards(team(dmg), capped);
		assert.deepEqual(list.map(a => [a.id, a.pid]), [['lord', 7], ['kills', 7], ['dmg', 3]]);
		assert.deepEqual(list[2], { ...damage, title });
	}
});

const log = { id: 'OLD437', at: '2026-12-10', team: team(9551504), ...capped };
test('history corrects only the stored title without re-awarding or editing the archive', () => {
	const store = new RunStore();
	for (const dmg of [9551504, 6169196, null, undefined, '0', -1, 0]) {
		const players = team(dmg);
		const card = { players, awards: [{ ...damage }] };
		store.add({ ...log, team: players }, [], card);
		assert.deepEqual(store.getCard(log.id).awards, [{ ...damage, title: dmg === 0 ? 'Главный калибр' : 'За урон' }]);
		assert.equal(card.awards[0].title, 'Главный калибр');
	}
	store.add(log, [], { players: log.team, awards: [] });
	assert.deepEqual(store.getCard(log.id).awards, []);
});

test('partial rosters and unmatched recipients cannot prove a lead', () => {
	const store = new RunStore();
	for (const players of [team(0).slice(1), team(0), undefined]) {
		store.add({ ...log, team: [...log.team, { pid: 9 }] }, [], { players, awards: [damage] });
		assert.equal(store.getCard(log.id).awards[0].title, 'За урон');
	}
	store.add(log, [], { players: [null, team(0)[1]], awards: [damage] });
	assert.equal(store.getCard(log.id).awards[0].title, 'За урон');
	store.add(log, [], { players: team(0), awards: [{ ...damage, pid: 9 }] });
	assert.equal(store.getCard(log.id).awards[0].title, 'За урон');
});

test('legacy logs without a saved card retain the normal award rules', () => {
	const store = new RunStore();
	store.add(log);
	assert.deepEqual(store.getCard(log.id).awards.find(a => a.id === 'dmg'), { ...damage, title: 'За урон' });
	store.add({ ...log, team: team(6169196), finale: null });
	assert.ok(!store.getCard(log.id).awards.some(a => a.id === 'dmg'));
});
