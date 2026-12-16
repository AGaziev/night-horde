import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HEROES } from '../public/shared/content.js';
import { COSMETICS } from '../public/shared/cosmetics.js';
import { Sprites } from '../public/js/sprites.js';

test('#596: old manifests never load the shoulder or picker strips, including on retry', () => {
	const atlas = JSON.parse(fs.readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
	const sprites = new Sprites();
	const optional = [];
	sprites.loadOne = async id => { optional.push(id); };
	for (const attempt of [0, 1]) {
		const ids = sprites.baseSheets(atlas, attempt);
		for (const hero of Object.keys(HEROES)) assert.ok(ids.includes(hero));
		assert.ok(optional.includes('hat_halo'));
		assert.deepEqual([...ids, ...optional].filter(id => id.startsWith('cos_')), []);
	}
});

test('#596: legacy choices share the unadorned portrait for every hero', () => {
	const sprites = new Sprites();
	for (const id of Object.keys(HEROES)) {
		sprites.map.set('cos_' + id, { img: 'old sheet' });
		sprites.portraits.set(id + '|blue|0', id);
		for (const cos of [null, ...Object.keys(COSMETICS)]) assert.equal(sprites.portrait(id, 'blue', 0, cos), id);
	}
});
