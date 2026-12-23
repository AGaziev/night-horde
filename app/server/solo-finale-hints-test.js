// #732: advice about companions is for a squad only. Runs the actual handler of main.js with the real Game.solo().
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FINALE } from '../public/shared/content.js';

const read = name => readFileSync(new URL('../public/js/' + name, import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(read('game.js')).toString('base64'));
const main = read('main.js');
const bind = new Function('game', 'state', 'ui', 'FINALE', 'matchMedia',
	main.slice(main.indexOf('game.onEvent ='), main.indexOf('\nfunction pick(')));

function shown(players, ...event) {
	const texts = [], push = text => texts.push(text);
	const game = Object.assign(Object.create(Game.prototype), { me: 1, running: true, count: players, ruleset: null });
	game.latest = () => ({ tm: 5, p: Array.from({ length: players }, (_, i) => [i + 1]), pMap: new Map() });
	game.meta = () => ({ name: 'Мия' });
	bind(game, { me: 1 }, { banner: push, toast: push }, FINALE, () => ({ matches: false }));
	game.onEvent(...event);
	return texts;
}

const events = [['finw'], ['finph', 3, 1], ['ltrapped', 1, 11]];

test('alone, nothing in the fight with the Lord counts on a companion', () => {
	for (const event of events) {
		const texts = shown(1, ...event);
		assert.ok(texts.length, event[0]);
		for (const text of texts) assert.doesNotMatch(text, /союзник|вместе|строй/i, text);
	}
	assert.equal(shown(1, 'finw')[0], 'Владыка ночи идёт');
});

test('a squad keeps the advice', () => {
	for (const players of [2, 4]) {
		assert.equal(shown(players, 'finw')[0], 'Владыка ночи идёт — соберитесь вместе');
		assert.deepEqual(shown(players, 'finph', 3, 1), ['Тьма смыкается — арена тесная, держите строй']);
		assert.match(shown(players, 'ltrapped', 1, 11)[1], /или союзник разобьёт цепь$/);
	}
});

test('the trap says what to press and is not confused with the dash', () => {
	for (const players of [1, 4]) {
		const [banner, toast] = shown(players, 'ltrapped', 1, 11);
		assert.equal(banner, 'Капкан! Жмите A ⇄ D');
		assert.match(toast, /^Нажмите 11 раз попеременно, влево и вправо/);
		assert.doesNotMatch(toast, /рывк|рывок/i);
	}
});
