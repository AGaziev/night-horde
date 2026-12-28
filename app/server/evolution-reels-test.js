import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { evolutionCards, evolutionPairs } from '../public/shared/evolutions.js';
import { MOVES } from '../public/shared/card-brief.js';
import { HEROES, ST } from '../public/shared/content.js';
import { REEL_FRAMES } from '../public/shared/reel-framing.js';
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

test('у всех 24 боевых превью собственный кадр внутри фильма', () => {
	assert.deepEqual(Object.keys(REEL_FRAMES).sort(), Object.keys(REELS).sort());
	for (const [id, [left, top, width]] of Object.entries(REEL_FRAMES)) {
		assert(left >= 0 && top >= 0 && width > 0 && width < 100, id);
		assert(left + width <= 100 && top + width <= 100, id);
	}
});

test('для каждого из 24 роликов есть отдельный кадр WebP весом до 10 КБ', () => {
	const posters = new URL('../public/reel-posters/', import.meta.url);
	const ids = Object.keys(REELS);
	assert.equal(ids.length, 24);
	assert.deepEqual(fs.readdirSync(posters).sort(), ids.map(id => id + '.webp').sort());
	const images = new Set();
	for (const id of ids) {
		const file = fs.readFileSync(new URL(id + '.webp', posters));
		assert.equal(file.toString('ascii', 0, 4), 'RIFF', id);
		assert.equal(file.toString('ascii', 8, 12), 'WEBP', id);
		assert.equal(file.readUInt32LE(4) + 8, file.length, id);
		assert(file.length <= 10000, id);
		images.add(file.toString('base64'));
	}
	assert.equal(images.size, ids.length);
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

test('#758 Заряд, шаг и раскол в записи обычного боя', () => {
	const clip = JSON.parse(fs.readFileSync(new URL('../../pm/reels/alchemist-glass-run.json', import.meta.url)));
	const offset = 2, length = 5;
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
