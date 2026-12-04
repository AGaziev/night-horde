import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEROES, HERO_PERKS, HERO_STORIES } from '../public/shared/content.js';

// Issue #43: every hero has a short story of the same shape; the lore does not promise mechanics.
const MECHANIC_WORDS = /(урон|здоров|скорост|перезаряд|секунд|уровн|слот|бонус|шанс|вдвое|втрое|процент|очк)/i;

test('every hero has a story and there are no stories for unknown heroes', () => {
	assert.deepEqual(Object.keys(HERO_STORIES), Object.keys(HEROES));
});

test('stories have the same small volume', () => {
	for (const [id, story] of Object.entries(HERO_STORIES)) {
		assert.ok(Array.isArray(story) && story.length === 2, `${id}: two paragraphs`);
		for (const p of story) {
			assert.equal(typeof p, 'string', id);
			assert.equal(p, p.trim(), `${id}: no stray spaces`);
			assert.ok(p.length >= 100 && p.length <= 200, `${id}: paragraph of 100–200 characters, got ${p.length}`);
			assert.match(p, /[.!?…]$/, `${id}: paragraph ends with a full stop`);
		}
	}
});

test('stories carry no numbers or mechanic promises and do not copy the ability texts', () => {
	for (const [id, story] of Object.entries(HERO_STORIES)) {
		const text = story.join(' ');
		assert.doesNotMatch(text, /[0-9%×+−]/, `${id}: no numbers in the lore`);
		assert.doesNotMatch(text, MECHANIC_WORDS, `${id}: no mechanic words in the lore`);
		for (const fact of [HERO_PERKS[id]?.desc, HEROES[id].traitDesc, HEROES[id].desc].filter(Boolean)) {
			assert.ok(!text.includes(fact), `${id}: the lore does not repeat «${fact}»`);
		}
	}
	const all = Object.values(HERO_STORIES).flat();
	assert.equal(new Set(all).size, all.length, 'paragraphs are unique');
});
