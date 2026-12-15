import assert from 'node:assert/strict';

export const history = [
	{ sim1: ['whip', 'bomb', 'frost', 'orbit'], sim2: ['knives', 'traps', 'prism'] },
	{ sim1: ['whip', 'bomb', 'frost', 'lightning'], sim2: ['knives', 'orbit', 'lightning'] },
];

const part = id => id === 'bomb' || id === 'frost';
function competes(card) {
	return (card.kind === 'duo' && card.parts.some(part))
		|| (card.kind === 'evo' && part(card.from));
}

export function target(h, choices, human) {
	if (h.pid !== 1) return human(h, choices);
	for (const match of [
		c => c.kind === 'duo' && c.id === 'icebomb',
		c => c.kind === 'weapon' && part(c.id) && !h.weapons.has(c.id),
		c => c.kind === 'weapon' && part(c.id) && h.weapons.get(c.id)?.lvl < 3,
	]) {
		const i = choices.findIndex(match);
		if (i >= 0) return i;
	}
	const kept = choices.map((_, i) => i).filter(i => !competes(choices[i]));
	if (!kept.length || kept.length === choices.length) return human(h, choices);
	return kept[human(h, kept.map(i => choices[i]))];
}

export function seedHistory(runStore) {
	assert.equal(runStore.dir, null);
	assert.equal(runStore.runs.length, 0);
	for (const [i, builds] of history.entries()) {
		runStore.add({ id: 'TEST0' + i, at: '2000-01-0' + (i+1) + 'T00:00:00Z', mode: 'lunch',
			win: false, grade: 0, time: 0, team: [], summary: [] }, Object.keys(builds), null, builds);
	}
}
