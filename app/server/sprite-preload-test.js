import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Room } from './game.js';
import { spriteBudget } from './sprite-budget.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { registerHooks } from 'node:module';
import test from 'node:test';
import manifest from '../public/sprites/manifest.json' with { type: 'json' };
import { HEROES, ITEM_TYPES, RELIC_IDS, bossTimes } from '../public/shared/content.js';
import { Sprites, RETRY_MS } from '../public/js/sprites.js';

const hooks = registerHooks({ resolve(name, context, next) {
	return next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, context);
} });
const { followSpriteGroups } = await import('../public/js/sprite-preload.js');
const { Game, P } = await import('../public/js/game.js');
hooks.deregister();
const settle = () => new Promise(resolve => setImmediate(resolve));

const { preload } = spriteBudget();
function scene(t, budget = preload) {
	const net = new EventEmitter(), atlas = new Sprites(budget), requests = [];
	t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => manifest }));
	atlas.loadFallback = () => {};
	atlas.decode = async (id, m, src) => { requests.push(src); return { id }; };
	followSpriteGroups(net, atlas);
	return { net, atlas, requests };
}

test('Вход запрашивает предупреждения, тела героев, вещи и их маски. Редкие группы ждут сигнала', async t => {
	const { atlas, requests } = scene(t);
	await atlas.load();
	for (const [id, m] of Object.entries(manifest)) {
		assert.equal(requests.includes('/sprites/' + m.file), !m.load && !id.startsWith('cos_'), id);
	}
	for (const id of [...Object.keys(HEROES), ...ITEM_TYPES.map(id => 'item_' + id), 'gems', 'hostile', 'trap_root',
		'lord_midnight', 'lord_flood', 'lord_steps4', 'lord_trap', 'down_sign', 'evo_smith_ring']) assert.ok(atlas.get(id), id);
});

test('Выбор до манифеста, смена героя и повтор лобби сохраняют группы без повторных запросов', async t => {
	const { net, atlas, requests } = scene(t);
	const roster = hero => net.emit('lobby', { players: [{ pid: 1, hero }] });
	roster('herald');
	await atlas.load();
	assert.ok(atlas.get('evo_herald_swell'));
	assert.equal(atlas.get('ram_pike'), null);
	roster('spearmaiden');
	roster('herald');
	await settle();
	assert.ok(atlas.get('ram_thrust'));
	assert.equal(requests.filter(src => src === '/sprites/' + manifest.evo_herald_swell.file).length, 1);
});

test('Вход в середине боя и камера напарника берут весь состав и публичное снаряжение', async t => {
	const { net, atlas, requests } = scene(t);
	await atlas.load();
	net.emit('start', { len: 900, players: [{ pid: 1, hero: 'witch' }, { pid: 2, hero: 'smith' }] });
	net.emit('late-joined', { pid: 3, hero: 'spearmaiden', arena: true });
	const row = [];
	row[P.pid] = 2; row[P.w] = [['thunderslash', 1]];
	row[P.arsenal] = []; row[P.arsenal][9] = [0, 0, [1]];
	const snap = { tm: 890, p: [row], it: [1, ITEM_TYPES.length + RELIC_IDS.indexOf('horn'), 0, 0],
		fx: [['relic', 3, 'smoke']], relicField: { rows: [['salt', 2, 3, 100, 895]] } };
	net.emit('s', snap);
	net.emit('s', snap);
	await settle();
	for (const id of ['ram_pike', 'evo_smith_ring_gold', 'blade_thunder', 'boss', 'brood', 'caravan', 'item_smoke', 'item_horn', 'salt_ring']) {
		assert.ok(atlas.get(id), id);
		assert.equal(requests.filter(src => src === '/sprites/' + manifest[id].file).length, 1, id);
	}
});

test('Предмет и приём запрашиваются при предложении, босс и караван — за десять игровых секунд', async t => {
	const { net, atlas } = scene(t);
	await atlas.load();
	net.emit('start', { len: 600, players: [] });
	net.emit('lvl', { choices: [{ kind: 'relic', id: 'smoke' }] });
	net.emit('smithy', { choice: { options: ['smithHeat'] } });
	const at = bossTimes(600)[0];
	net.emit('s', { tm: at - 11 });
	await settle();
	assert.equal(atlas.get('brood'), null);
	assert.ok(atlas.get('item_smoke') && atlas.get('evo_smith_ring_hot'));
	net.emit('s', { tm: at - 10 });
	await settle();
	assert.ok(atlas.get('brood')); assert.equal(atlas.get('boss'), null);
	assert.equal(atlas.get('caravan'), null);
	net.emit('s', { tm: 200 });
	await settle();
	assert.ok(atlas.get('caravan'));
});

test('Отказ WebP даёт три повтора с паузами, повтор предложения не начинает новый цикл', async t => {
	const { atlas, net } = scene(t);
	await atlas.load();
	const timers = [], attempts = [];
	t.mock.method(globalThis, 'setTimeout', (fn, ms) => { timers.push([fn, ms]); });
	atlas.decode = async (id, m, src) => {
		attempts.push(src);
		if (id === 'item_smoke' || (id === 'item_horn' && attempts.indexOf(src) === attempts.length - 1)) throw Error('404');
		return { id };
	};
	const signal = () => net.emit('rel', { ids: ['smoke', 'horn'] });
	signal();
	await settle();
	for (const ms of RETRY_MS) {
		signal();
		const batch = timers.splice(0);
		assert.ok(batch.length);
		for (const [fn, delay] of batch) { assert.equal(delay, ms); await fn(); }
	}
	signal(); await settle();
	assert.equal(atlas.get('item_smoke'), null);
	assert.ok(atlas.get('item_horn'));
	assert.equal(attempts.filter(s => s === '/sprites/' + manifest.item_horn.file).length, 2);
	assert.equal(attempts.filter(s => s === '/sprites/' + manifest.item_smoke.file).length, 4);
	assert.equal(timers.length, 0);
});

test('После возвращения в комнату камера павшего видит применение дыма напарником через кодек', async t => {
	const { net, atlas, requests } = scene(t);
	const game = new Game({}), decoder = new SnapshotDecoder();
	game.me = 1;
	let joined = false, last;
	const room = new Room('WATCH', (pid, msg, json) => {
		if (!joined || pid !== game.me || msg.t !== 's') return;
		last = decoder.decode(JSON.parse(json));
		net.emit('s', last);
		game.onSnapshot(last);
	});
	room.addPlayer(1, '1', 'knight');
	room.addPlayer(2, '2', 'witch');
	room.start();
	room.time = 450;
	room.downHero(room.heroes.get(1), 'offline');
	joined = true;
	const start = room.startMsg();
	game.begin(start);
	net.emit('start', start);
	await atlas.load();
	room.snapshot();
	game.spectateStep(1);
	assert.equal(game.spectate, 2);
	assert.equal(atlas.get('item_smoke'), null);
	assert.ok(room.takeRelic(room.heroes.get(2), 'smoke'));
	room.time += .1; room.snapshot();
	await settle();
	assert.ok(atlas.get('item_smoke'));
	room.onUse(2);
	room.time += .1; room.snapshot();
	assert.ok(last.fx.some(([kind]) => kind === 'smoke'));
	net.emit('s', last);
	assert.equal(requests.filter(url => url === '/sprites/' + manifest.item_smoke.file).length, 1);
});

test('При ошибке манифеста запрос группы сохраняется до повтора', async t => {
	const { net, atlas, requests } = scene(t);
	const timers = [];
	let reads = 0;
	t.mock.method(globalThis, 'fetch', async () => ({ ok: ++reads > 1, json: async () => manifest }));
	t.mock.method(globalThis, 'setTimeout', (fn, ms) => { timers.push([fn, ms]); });
	await atlas.load();
	net.emit('rel', { ids: ['horn'] });
	assert.equal(requests.length, 0);
	assert.equal(timers.length, 1);
	assert.equal(timers[0][1], RETRY_MS[0]);
	await timers.shift()[0]();
	await settle();
	assert.ok(atlas.get('item_horn'));
	assert.equal(atlas.get('item_smoke'), null);
	assert.equal(timers.length, 0);
});

test('Стартовый бюджет общий для смены героя, состава и событий до первого кадра', async t => {
	const cost = preload.costs['hero:herald'];
	const { atlas, net, requests } = scene(t, { remaining: cost, costs: preload.costs });
	net.emit('lobby', { players: [{ hero: 'herald' }] });
	net.emit('lobby', { players: [{ hero: 'spearmaiden' }] });
	net.emit('rel', { ids: ['smoke'] });
	await atlas.load();
	assert.ok(atlas.get('evo_herald_swell'));
	assert.equal(atlas.get('ram_pike'), null);
	assert.equal(atlas.get('item_smoke'), null);
	net.emit('rel', { ids: ['smoke'] });
	atlas.afterFirstFrame();
	await settle();
	assert.ok(atlas.get('ram_pike') && atlas.get('item_smoke'));
	assert.equal(requests.filter(src => src === '/sprites/' + manifest.item_smoke.file).length, 1);
});

test('Статический HTML без таблицы весов откладывает редкую группу до первого кадра', async t => {
	const { atlas, net } = scene(t, null);
	net.emit('rel', { ids: ['smoke'] });
	await atlas.load();
	assert.ok(atlas.get('item_dew'));
	assert.equal(atlas.get('item_smoke'), null);
	atlas.afterFirstFrame();
	await settle();
	assert.ok(atlas.get('item_smoke'));
});

test('При 404 маски повтор загружает только маску', async t => {
	const atlas = new Sprites(preload), requests = [], timers = [];
	const pair = manifest.ram_thrust;
	const old = Object.getOwnPropertyDescriptor(globalThis, 'Image');
	t.after(() => { if (old) Object.defineProperty(globalThis, 'Image', old); else delete globalThis.Image; });
	globalThis.Image = class {
		set src(url) {
			const first = !requests.includes(url);
			requests.push(url);
			queueMicrotask(() => first && url.endsWith(pair.mask) ? this.onerror(Error('404')) : this.onload());
		}
	};
	t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ ram_thrust: pair }) }));
	t.mock.method(globalThis, 'setTimeout', (fn, ms) => { timers.push([fn, ms]); });
	atlas.loadFallback = () => {};
	atlas.decode = async (id, m, src, mask, read) => {
		const [img, tint] = await Promise.all([read(src), read(mask)]);
		return { id, img, mask: tint };
	};
	atlas.warm(pair.load);
	await atlas.load();
	await settle();
	assert.equal(atlas.get('ram_thrust'), null);
	assert.equal(timers.length, 1);
	assert.equal(timers[0][1], RETRY_MS[0]);
	await timers.shift()[0]();
	assert.ok(atlas.get('ram_thrust')?.mask);
	assert.deepEqual(requests, [pair.file, pair.mask, pair.mask].map(name => '/sprites/' + name));
});

test('Карты пути получают URL своей группы. Отложенный лист не запрашивается через CSS', async t => {
	const css = new Map(), previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
	Object.defineProperty(globalThis, 'document', { configurable: true, value: {
		documentElement: { style: { setProperty: (key, value) => css.set(key, value) } },
	} });
	t.after(() => {
		if (previous) Object.defineProperty(globalThis, 'document', previous);
		else delete globalThis.document;
	});
	const { atlas, requests } = scene(t, { remaining: preload.costs['cards:herald'], costs: preload.costs });
	for (const hero of ['herald', 'smith', 'stormcaller']) atlas.warm('cards:' + hero);
	await atlas.load();
	assert.equal(css.get('--path_cards_herald'), 'url("/sprites/path_cards_herald.png")');
	for (const hero of ['smith', 'stormcaller']) {
		assert.equal(css.has('--path_cards_' + hero), false);
		assert.equal(requests.includes('/sprites/path_cards_' + hero + '.png'), false);
	}
	atlas.afterFirstFrame();
	await settle();
	for (const hero of ['herald', 'smith', 'stormcaller']) {
		const url = '/sprites/path_cards_' + hero + '.png';
		assert.equal(css.get('--path_cards_' + hero), 'url("' + url + '")');
		assert.equal(css.get('--path_cards_' + hero + '-icon'), 'hidden');
		assert.equal(requests.filter(src => src === url).length, 1);
	}
});

test('При отказе PNG обоих путей у Рыцаря загружены запасные клинок и волна', async t => {
	const { atlas, requests } = scene(t);
	const decode = atlas.decode;
	atlas.decode = async (id, m, url) => {
		if (url === '/sprites/path_knight_blade.png' || url === '/sprites/path_knight_crest.png') {
			requests.push(url);
			throw Error('404');
		}
		return decode(id,m,url);
	};
	atlas.warm('hero:knight');
	atlas.warm('move:whip');
	await atlas.load();
	await settle();
	for (const id of ['path_knight_blade','path_knight_crest']) {
		assert.ok(requests.includes('/sprites/' + id + '.png'));
		assert.equal(atlas.get(id),null);
	}
	assert.ok(atlas.get('evo_knight_sword'));
	assert.ok(atlas.get('blade_steel'));
});

test('При отказе PNG Алхимика доступны прежние склянка и лужа', async t => {
	const { atlas, requests } = scene(t);
	const decode = atlas.decode;
	atlas.decode = async (id, m, url) => {
		if (['path_alchemist','path_alchemist_burst','path_cards_alchemist'].includes(id)) {
			requests.push(url);
			throw Error('404');
		}
		return decode(id,m,url);
	};
	atlas.warm('hero:alchemist');
	atlas.warm('cards:alchemist');
	await atlas.load();
	await settle();
	for (const id of ['path_alchemist','path_alchemist_burst','path_cards_alchemist']) {
		assert.ok(requests.includes('/sprites/' + id + '.png'));
		assert.equal(atlas.get(id),null);
	}
	assert.ok(atlas.get('evo_quick') && atlas.get('evo_tide'));
});
