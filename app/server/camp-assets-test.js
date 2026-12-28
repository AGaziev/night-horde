import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HEROES } from '../public/shared/content.js';
import { campFiles } from './camp-assets.js';
import { spriteBudget } from './sprite-budget.js';

const dir = new URL('../public/', import.meta.url);
const read = file => fs.readFileSync(new URL(file, dir));

// #645. The browser check in pm/camp-first-frame-browser.mjs also holds the combat atlas open.
test('first frame reuses original pixels and both scripts of each font without packing battle or shop atlases', () => {
	const files = campFiles(fileURLToPath(dir));
	const html = files.get('/index.html').toString();
	const css = files.get('/camp.css').toString();
	const { images, heroes, art, preload } = JSON.parse(html.match(/id="camp-assets">(.*?)<\/script>/)[1]);
	assert.deepEqual(Object.keys(heroes), Object.keys(HEROES));
	assert.deepEqual(preload, spriteBudget().preload);
	const expected = ['ground.png', 'campfire.png', 'camp-stump.png', 'hat_halo.png', 'ogranka/sign_owl.png'];
	for (const [id, sheet] of Object.entries(heroes)) {
		expected.push(sheet.file, sheet.mask, id + '_sit.png', id + '_sit_mask.png');
	}
	for (const sheet of Object.values(art['/sprites/ui_key.json'])) expected.push(sheet.file);
	for (const file of expected) assert.ok(images[file], file);
	for (const [file, url] of Object.entries(images)) {
		assert.equal(url, 'data:image/png;base64,' + read(file === 'camp-stump.png' ? file : 'sprites/' + file).toString('base64'), file);
	}
	assert.ok(!images['bat.png'] && !images['shop139.png']);
	assert.doesNotMatch(html, /rel="preload"[^>]+\.woff2/);
	for (const file of ['camp-stump.png', ...fs.readdirSync(new URL('fonts/', dir))
		.filter(name => name.startsWith('alegreya-') && name.endsWith('.woff2')).map(name => 'fonts/' + name)]) {
		assert.ok(css.includes(read(file).toString('base64')), file);
	}
});
