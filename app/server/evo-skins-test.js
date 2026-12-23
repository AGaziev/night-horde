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

test('#687 A picture waits for its own moment, not for the snapshot that brings it', async () => {
	const [ranger, witch, herald] = await Promise.all(['evo-ranger', 'evo-witch-pranks', 'evo-herald'].map(n => import(`../public/js/${n}.js`)));
	const seen = (module, extra, prevExtra, tm, due = Infinity) => {
		const ids = new Map(), game = { me: 1, meta: () => ({}), enemyPos: () => null, view: { b: { tm: due, eIdx: new Map(), e: [] } } };
		module.skins({ game, renderer: { sprites: { get: () => null, tinted: () => null } }, row: [1], state: [], extra, prevExtra, tm, t: .5, events: [], own: true, x: 0, y: 0 }, (id, skin) => ids.set(id, skin), () => {});
		return ids;
	};
	const ids = (...a) => [...seen(...a).keys()];
	// Nobody is tied before the rope is pulled tight, and those lying there do not jump up.
	const sheaf = [, , , , , , [1000, 0, 0, 0, 1000, 0, 7, 8]];
	assert.deepEqual(ids(ranger, sheaf, [], 9.95), []);
	assert.deepEqual(ids(ranger, sheaf, [, , , [7, 0]], 9.95), [7]);
	assert.deepEqual(ids(ranger, sheaf, sheaf, 10.05), [7, 8]);
	// The hat stays on its victim until the pack leaps, the heap stays hidden until it bursts.
	const worn = [0, [2, 7, 0, 0, 900, 8]], brawl = [0, [3, 0, 0, 1080], 0, [7, 900, 910, 1]], home = [0, [4, 0, 0, 1130]];
	assert.deepEqual(ids(witch, brawl, worn, 9.95), [7, 8]);
	assert.equal(seen(witch, brawl, brawl, 10.05).get(7).hide, true);
	assert.equal(seen(witch, home, brawl, 10.75).get(7).hide, true);
	assert.deepEqual(ids(witch, home, worn, 10.75), [7, 8], 'the hat alone leaves in time too');
	assert.deepEqual(ids(witch, home, home, 10.85), []);
	// The swallowed ones appear together with the burp.
	const full = [0, 0, [0, 0, 400, 5, 900, 7, 1000], [7, 900, 910, 2]];
	assert.equal(seen(witch, [0, 0, 0, 0], full, 9.95).get(7).hide, true);
	// When the next packet is late the clock runs on, and the new picture does not wait for it.
	assert.deepEqual(ids(ranger, sheaf, [], 10.12, 10.1), [7, 8]);
	assert.deepEqual(ids(witch, home, brawl, 10.92, 10.9), []);
	// The bell falls on a head that is still in sight.
	const bell = [[2, 0, 0, 1000, 7, 0, 0]];
	assert.equal(seen(herald, bell, [], 10.05).has(7), false);
	assert.equal(seen(herald, bell, [], 10.2).get(7).hide, true);
});
