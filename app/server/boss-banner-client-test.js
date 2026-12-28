import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { BOSS_POOL, ENEMIES, FINAL_BOSS } from '../public/shared/content.js';

const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const handler = main.match(/^game\.onEvent = [\s\S]*?^\};/m)?.[0];
assert.ok(handler, 'Найден обработчик игровых событий');

function checkBanner(name, expected) {
	const banners = [];
	const ui = { setBossName() {}, banner: text => banners.push(text) };
	const game = {};
	runInNewContext(handler, { game, ui });
	game.onEvent('boss', name);
	assert.deepEqual(banners, [expected]);
}

for (const type of [...BOSS_POOL, FINAL_BOSS.type]) {
	const { name } = ENEMIES[type];
	test(`Баннер появления босса «${name}»`, () => checkBanner(name, `Босс: ${name}!`));
}
test('Событие без имени босса', () => checkBanner(undefined, 'Босс!'));
