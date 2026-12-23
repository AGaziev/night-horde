// #687: borrowed looks live for one frame, whatever mode comes next.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

registerHooks({
	resolve: (name, context, next) => next(name.startsWith('/shared/')
		? pathToFileURL(path.join(import.meta.dirname, '../public', name)).href : name, context),
});
const { collectSkins } = await import('../public/js/evo-weapons.js');

test('#687 The looks of the last run do not survive into a mode without the forge', () => {
	const renderer = { skins: new Map([[7, { hide: true }]]), heroSkins: new Map([[1, { hide: true }]]), sprites: { ready: true } };
	collectSkins(renderer, { forgeLevels: false, view: {} });
	assert.equal(renderer.skins.size + renderer.heroSkins.size, 0);
});
