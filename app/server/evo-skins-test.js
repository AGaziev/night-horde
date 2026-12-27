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
	const [ranger, witch, herald] = await Promise.all(['evo-ranger', 'evo-witch-spells', 'evo-herald'].map(n => import(`../public/js/${n}.js`)));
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
	// Another witch sits on her broom from the take-off to the landing.
	const flight = [[1000, 1065, 0], 0, 0], rider = (tm, own = false) => {
		const seat = new Set(), art = { cw: 96, ch: 80 };
		witch.skins({ game: { me: 1, meta: () => ({}) }, renderer: { sprites: { get: () => art, tinted: () => art } }, row: [1], state: null, extra: flight, tm, events: [], own, x: 0, y: 0 }, () => {}, pid => seat.add(pid));
		return seat.has(1);
	};
	assert.deepEqual([9.95, 10.05, 10.6, 10.7].map(t => rider(t)), [false, true, true, false]);
	// When the next packet is late the clock runs on, and the new picture does not wait for it.
	assert.deepEqual(ids(ranger, sheaf, [], 10.12, 10.1), [7, 8]);
	// The bell falls on a head that is still in sight.
	const bell = [[2, 0, 0, 1000, 7, 0, 0]];
	assert.equal(seen(herald, bell, [], 10.05).has(7), false);
	assert.equal(seen(herald, bell, [], 10.2).get(7).hide, true);
});

test('#687 A new little bell is in sight as soon as it can be butted, however late the next packet is', async () => {
	const { draw } = await import('../public/js/evo-herald.js');
	const chick = { img: {}, cw: 56, ch: 56 }, spots = [];
	const drawn = (extra, prevExtra, tm, t) => {
		let at = 0;
		const stack = [], ctx = { save: () => stack.push(at), restore: () => at = stack.pop(), translate: x => at += x, rotate() {}, scale() {},
			drawImage: img => img === chick.img && spots.push(at) };
		spots.length = 0;
		draw({ ctx, renderer: { sprites: { get: name => name === 'evo_herald_chick' ? chick : null } }, layer: 'front', events: [], own: true,
			game: { view: { b: { tm: 10.1 } } }, extra, prevExtra, tm, t, now: tm, x: 0, y: 0 });
		return [...spots];
	};
	const next = [0, [1, 100, 0, 0, 0, 2, 300, 0, 0, 0]], was = [0, [1, 80, 0, 0, 0]];
	for (const [tm, t, x] of [[10.05, .5, [90]], [10.099, .99, [99.8]], [10.1, 1, [100, 300]], [10.25, 1, [100, 300]]]) {
		const got = drawn(next, was, tm, t);
		assert.equal(got.length, x.length, `${tm}: ${got}`);
		got.forEach((v, i) => assert(Math.abs(v - x[i]) < .01, `${tm}: ${got}`));
	}
	// The very first brood has nothing before it at all.
	assert.deepEqual(drawn(next, null, 10.05, .5), []);
	assert.deepEqual(drawn(next, null, 10.1, 1), [100, 300]);
	assert.deepEqual(drawn(next, next, 10.15, .5), [100, 300], 'and the next packet does not hide it again');
});
