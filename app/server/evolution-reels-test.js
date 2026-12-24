import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { evolutionCards, evolutionPairs } from '../public/shared/evolutions.js';
import { MOVES } from '../public/shared/card-brief.js';
import { HEROES } from '../public/shared/content.js';
import { REELS } from '../public/shared/reels.js';

// #709. The reels of the lobby: written by pm/reels, shown by evolution-reels.js.
const SAID = { run: /бег/i, turn: /сверн|сворач|вернись|кругом|петл/i, stop: /сто[йп]|встань/i, dash: /рывок/i };
const dir = new URL('../public/reels/', import.meta.url);

test('every hero offers three pairs of evolutions, the second grows from the first', () => {
	for (const hero of Object.keys(HEROES)) {
		const pairs = evolutionPairs(hero);
		assert.equal(pairs.length, 3, hero);
		for (const [first, then] of pairs) assert.equal(evolutionCards[then][6][0], first);
	}
});

test('every reel belongs to a pair and its file is there, no file is left over', () => {
	const firsts = Object.keys(HEROES).flatMap(hero => evolutionPairs(hero).map(([id]) => id));
	// «Сытая туча» waits for its new mechanics (#699), its tab tells the cards in words.
	assert.deepEqual(firsts.filter(id => !REELS[id]), ['stormcallerCloud']);
	assert.deepEqual(Object.keys(REELS).filter(id => !firsts.includes(id)), []);
	assert.deepEqual(fs.readdirSync(dir).sort(), Object.keys(REELS).map(id => id + '.mp4').sort());
});

test('the reels stay light: one is loaded at a time, all of them go out with a release', () => {
	let total = 0;
	for (const id of Object.keys(REELS)) {
		const file = fs.readFileSync(new URL(id + '.mp4', dir));
		assert.equal(file.toString('latin1', 4, 8), 'ftyp', id);
		// The index of a reel comes before its picture, or the first frame waits for the whole file.
		assert.ok(file.indexOf('moov') < file.indexOf('mdat'), id);
		assert.ok(file.length < 420e3, id + ' ' + file.length);
		total += file.length;
	}
	assert.ok(total < 6e6, String(total));
});

test('the words follow the picture and name a movement of the player', () => {
	for (const [id, steps] of Object.entries(REELS)) {
		assert.ok(steps.some(s => s[2]), id);
		steps.forEach(([at, words, move], i) => {
			assert.ok(words && at >= 0 && (!i || at > steps[i - 1][0]), id + ' ' + words);
			assert.ok(move === undefined || MOVES[move], id + ' ' + move);
			// The mark of the movement is hidden from a screen reader, so the words name it themselves.
			if (move) assert.match(words, SAID[move], id);
		});
	}
});
