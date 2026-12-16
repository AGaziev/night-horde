import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';

test('#439: the fusion offer distinguishes the automatic beam from the separate lantern key', () => {
	const room = new Room('GLOW', () => {});
	room.addPlayer(1, 'P1', 'knight');
	room.start();
	const hero = room.heroes.get(1);
	hero.weapons = new Map([['trail', { lvl: 3, t: 0 }]]);
	assert.ok(room.takeRelic(hero, 'lantern'));
	room.updateCombos(hero);

	const card = room.makeChoices(hero).find(c => c.kind === 'duo' && c.id === 'glow');
	assert.ok(card);
	assert.deepEqual(card.items, ['lantern']);
	assert.ok(card.parts.includes('trail'));
	assert.match(card.desc, /автоматически[^.]*луч/iu);
	assert.match(card.desc, /Фонарь[^.]*отдельно[^.]*\bF\b/u);
	assert.match(card.desc, /метит.*поджигает/iu);
	assert.match(card.desc, /горящ.*метк.*гиб.*пятно/iu);
});
