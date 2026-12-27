import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { evolutionCards, evolutionPairs } from '../public/shared/evolutions.js';
import { MOVES } from '../public/shared/card-brief.js';
import { HEROES, ST } from '../public/shared/content.js';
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

test('every pair has its reel and its file, no file is left over', () => {
	const firsts = Object.keys(HEROES).flatMap(hero => evolutionPairs(hero).map(([id]) => id));
	assert.deepEqual(Object.keys(REELS).sort(), firsts.sort());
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

test('#758 Ролик «Стекла» показывает заряд, шаг и раскол в записанном бою', async () => {
	const { scenes } = await import('../../pm/reels/scenes.mjs');
	const { recording, offset, length } = scenes.alchemistGlass;
	const clip = JSON.parse(fs.readFileSync(new URL('../../pm/reels/' + recording, import.meta.url)));
	const frames = clip.rows.filter(([ms, msg]) => msg.t === 's' && ms >= offset * 1000 && ms < (offset + length) * 1000);
	const flask = msg => msg.p[0][16]?.[9];
	const impact = frames.findIndex(([, msg]) => msg.fx.some(f => f[0] === 'forgefx' && f[2] === 40));
	assert(impact > 0);
	assert(frames.slice(0, impact).some(([, msg]) => flask(msg)?.[3]?.[0] > 0));
	assert(frames.slice(0, impact).some(([, msg]) => flask(msg)?.[4]?.[6] === 3));
	const enemies = frames[impact][1].e;
	const glass = enemies.filter((v, i) => i % 6 === 5 && (v & ST.glass)).length;
	assert.equal(glass, 3);
	assert.equal(clip.glazed, glass);
	assert(frames.slice(impact + 1).some(([, msg]) => msg.fx.some(f => f[0] === 'forgefx' && f[2] === 41)));
});
