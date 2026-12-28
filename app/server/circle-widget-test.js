// #609: the camp and the circle dialog share the server-confirmed contributions.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { Hub } from './game.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { evolutionPairs } from '../public/shared/evolutions.js';
import { Net } from '../public/js/net.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { setupCircle } = await import('../public/js/circle.js');
const { setupShop } = await import('../public/js/shop.js');
hooks.deregister();

const me = { pid: 1, name: 'Лена' };
const other = { pid: 2, name: 'Вера' };
const room = { code: 'FIRE', ruleset: 'pve' };

function campDom() {
	const make = tag => ({
		tag, children: [], style: {}, dataset: {}, hidden: false,
		append(...nodes) { this.children.push(...nodes); },
		replaceChildren(...nodes) { this.children = nodes; },
		setAttribute(key, value) { this[key] = value; },
		addEventListener(type, fn) { this[type] = fn; },
		focus() { doc.activeElement = this; },
	});
	const stage = make('div'), header = make('button');
	const nodes = Object.fromEntries(['lobby-circle', 'circle-laid', 'circle-put', 'circle-open', 'circle-hint'].map(k => [k, make('div')]));
	const doc = {
		querySelectorAll: () => [], createElement: make, getElementById: k => nodes[k],
		querySelector: selector => selector === '.camp-stage' ? stage : header,
	};
	return { stage, header, doc, nodes };
}

function fixture(cases = 1, portal = false) {
	const { stage, header, doc, nodes } = campDom();
	const net = new EventEmitter(), actions = [], bag = { cases };
	net.send = msg => actions.push(msg);
	net.portal = portal;
	const shop = portal ? setupShop({
		doc, net, win: {}, store: { get: key => key === 'nh.og' ? '{"cases":1}' : null },
	}) : {
		canReserve: () => bag.cases > 0 && !bag.reserve,
		bag: () => bag, onWear(fn) { this.refresh = fn; }, confirmReserve() {}, release() {},
		reserve(pid, request) {
			this.request = request;
			actions.push({ reserve: pid });
		},
	};
	const circle = setupCircle({ doc, win: {}, shop, net, me: () => me.pid });
	circle.lobby(room);
	const visible = n => n.hidden ? [] : [n, ...n.children.flatMap(visible)];
	const action = name => visible(stage).find(n => n.tag === 'button' && n.textContent === name && !n.disabled);
	const laid = (...laid) => net.emit('circle', { phase: 'idle', laid });
	return { stage, header, doc, nodes, actions, bag, shop, net, circle, action, laid, visible: () => visible(stage) };
}

test('empty fire only invites a player who can contribute, and never in Horde', () => {
	const f = fixture(0);
	assert.equal(f.visible().length, 1);
	f.bag.cases = 1;
	f.shop.refresh();
	assert.ok(f.action('Положить к огню'));
	f.bag.reserve = { pid: 99 };
	f.shop.refresh();
	assert.equal(f.visible().length, 1);
	f.bag.reserve = null;
	f.circle.lobby({ ...room, ruleset: 'horde' });
	assert.equal(f.visible().length, 1);
});

test('a spectator with no bundles sees the owner and can still open solo', () => {
	const f = fixture(0);
	f.laid(other);
	assert.ok(f.visible().some(n => n.dataset.cell === 'bundle:0'));
	assert.ok(f.visible().some(n => n.textContent?.includes('Вера')));
	assert.equal(f.action('Добавить свой'), undefined);
	f.action('Вскрыть').click({});
	assert.deepEqual(f.actions, [{ t: 'circle', op: 'open' }]);
});

test('put waits for confirmation, take and open are distinct and agree with the dialog', () => {
	const f = fixture();
	f.laid(other);
	const put = f.action('Добавить свой');
	assert.ok(put);
	put.click({});
	put.click({});
	assert.deepEqual(f.actions, [{ reserve: 1 }]);
	assert.equal(f.nodes['circle-laid'].children.length, 1);
	f.laid(other, me);
	assert.ok(f.visible().some(n => n.textContent?.includes('2 свёртка')));
	assert.equal(f.nodes['circle-put'].textContent, 'Забрать');
	f.action('Забрать').click({});
	assert.deepEqual(f.actions.at(-1), { t: 'circle', op: 'take' });
	f.laid(other);
	f.nodes['circle-put'].click({});
	assert.deepEqual(f.actions.at(-1), { reserve: 1 });
	f.laid(other, me);
	f.action('Вскрыть вместе').click({});
	assert.deepEqual(f.actions.at(-1), { t: 'circle', op: 'open' });
	f.net.emit('circle', { phase: 'open', id: 'one', bundles: [me, other] });
	assert.equal(f.visible().length, 1);
	assert.ok(f.nodes['circle-put'].disabled);
});

test('focus stays outside on arrival and returns to the header when the last action vanishes', () => {
	const f = fixture(0);
	f.header.focus();
	f.laid(other);
	assert.equal(f.doc.activeElement, f.header);
	assert.ok(f.action('Вскрыть'));
	f.action('Вскрыть').focus();
	f.laid();
	assert.equal(f.doc.activeElement, f.header);
});

test('start, re-entry and leave clear stale contributions even without another circle packet', () => {
	const f = fixture();
	f.laid(me);
	f.net.emit('start', {});
	assert.equal(f.circle.inCircle(), false);
	assert.equal(f.visible().length, 1);
	f.circle.lobby(room);
	assert.ok(f.action('Положить к огню'));
	f.laid(other);
	f.net.emit('welcome', { room: room.code });
	f.circle.lobby(room);
	assert.ok(f.action('Положить к огню'));
	f.laid(me);
	f.circle.leave();
	assert.equal(f.visible().length, 1);
	assert.equal(f.circle.inCircle(), false);
});

test('unrelated errors cannot release a pending or confirmed bundle, failed sends allow retry', () => {
	const f = fixture();
	let releases = 0;
	f.shop.release = () => releases++;
	const put = f.action('Положить к огню');
	put.click({});
	f.net.emit('err', { msg: 'Правила выбирает хост' });
	assert.equal(releases, 0);
	f.shop.request.send({ t: 'circle', op: 'put' });
	const failed = f.actions.pop();
	f.net.emit('send-error', { messages: [failed] });
	assert.equal(releases, 1);
	put.click({});
	f.net.emit('send-error', { messages: [failed] });
	assert.equal(releases, 1);
	f.laid(me);
	f.net.emit('err', { msg: 'Правила выбирает хост' });
	assert.equal(releases, 1);
	assert.ok(f.action('Забрать'));
	assert.deepEqual(f.actions, [{ reserve: 1 }, { reserve: 1 }]);
});

test('portal waits for its own wallet, ignores the guest cache and retries a refused put', () => {
	const f = fixture(1, true);
	assert.equal(f.visible().length, 1);
	f.shop.prog({ srv: true, og: 0, cases: 1 });
	f.action('Положить к огню').click({});
	f.net.emit('err', { msg: 'Круг уже вскрыт' });
	f.action('Положить к огню').click({});
	assert.deepEqual(f.actions, [{ t: 'circle', op: 'put' }, { t: 'circle', op: 'put' }]);
	f.laid(me);
	assert.ok(f.action('Забрать'));
});

// #612. Сокет передаёт команды в Hub, а очередь задаёт момент получения Web Lock.
function guestAtFire(cases = 1, roomOptions) {
	const pages = new Map(), delivery = [], sent = [], queue = [];
	const data = new Map([['nh.og', JSON.stringify({ cases })]]);
	const store = { get: key => data.get(key), set: (key, value) => data.set(key, value) };
	const hub = new Hub((pid, msg) => {
		const page = pages.get(pid);
		if (page?.net.connected) page.net.receive(JSON.stringify(msg));
		if (pid === other.pid && msg.t === 'circleCheck') {
			hub.handle(pid, { t: 'circle', op: 'checked', id: msg.id, w: { cases: 1 } });
		}
	}, roomOptions);
	function pageFor(pid) {
		const { doc, nodes } = campDom();
		const net = Object.assign(Object.create(Net.prototype), {
			handlers: new Map(), snapDec: new SnapshotDecoder(), outbox: [], failedAttempts: 0, transport: 'WS', connected: true,
			ws: { readyState: 1, send(raw) {
				const msg = JSON.parse(raw);
				sent.push(msg);
				hub.handle(pid, msg);
			} },
		});
		const win = { navigator: { locks: { request(key, commit) {
			assert.equal(key, 'nh.og');
			queue.push(() => { if (pages.get(pid)?.net === net) commit(); });
		} } }, addEventListener(type, fn) { this[type] = fn; } };
		const tabStore = { get: store.get, set(key, value) {
			store.set(key, value);
			if (key === 'nh.og') for (const [id, page] of pages) {
				if (id !== pid) queueMicrotask(() => { if (pages.get(id) === page) page.sync(); });
			}
		} };
		const shop = setupShop({ doc, net, win, store: tabStore, timers: { set() {}, clear() {} } });
		const circle = setupCircle({ doc, net, win, shop, me: () => pid });
		net.on('lobby', circle.lobby);
		net.on('prog', msg => shop.prog(msg));
		const page = { net, shop, circle, put: nodes['circle-put'], sync: () => win.storage({ key: 'nh.og' }) };
		pages.set(pid, page);
		return page;
	}
	function unlock() {
		while (queue.length) queue.shift()();
	}
	function bundle(op, id, content, day) {
		const msg = { t: 'bundle', op, id, content, day };
		delivery.push(msg);
		if (f.net.connected) f.net.dispatch(msg);
	}
	hub.bundles = {
		verifyGuest: true, cases: (_, guest) => guest.cases, state: (_, guest) => guest,
		opened: (m, content, day, id) => { if (m.pid === me.pid) bundle('opened', id, content, day); },
		receive: (m, content, day, by, id) => { if (m.pid === me.pid) bundle('got', id, content, day); },
	};
	const f = Object.assign(pageFor(me.pid), {
		hub, store, sent, delivery, unlock, queue, pageFor,
		contribute() { f.put.click({}); unlock(); },
		disconnect() { f.net.onDisconnected(true); clearTimeout(f.net.reconnectTimer); },
		reconnect(drain = true) {
			f.net.connected = true;
			hub.welcome(me.pid);
			f.net.dispatch({ t: 'prog', srv: false });
			for (const msg of delivery) f.net.dispatch(msg);
			if (drain) unlock();
		},
		reload(transport = 'SSE') {
			// Браузер уничтожает документ без вызова обработчиков выхода или обрыва.
			f.net.connected = false;
			clearTimeout(f.net.reconnectTimer);
			Object.assign(f, pageFor(me.pid));
			f.net.transport = transport;
			f.reconnect(false);
		},
	});
	hub.addPlayer(me.pid, 'Гость');
	hub.handle(me.pid, { t: 'create' });
	return f;
}

function guestOnMeadow() {
	const f = guestAtFire(2, { smithy: true, forgeItems: true, forgeLevels: true });
	f.hub.addPlayer(other.pid, 'Хост');
	f.hub.handle(other.pid, { t: 'create', hero: 'witch' });
	const room = f.hub.players.get(other.pid).room;
	f.hub.handle(me.pid, { t: 'join', code: room.code, hero: 'knight' });
	f.contribute();
	const owner = f.shop.bag().reserve.owner;
	const [[first], [second]] = evolutionPairs('knight');
	f.hub.handle(me.pid, { t: 'sandbox', op: 'open', evo: first });
	f.unlock();
	assert.ok(room.sandboxes.has(me.pid));
	assert.ok(room.circle.laid.has(me.pid));
	assert.equal(f.shop.bag().reserve?.owner, owner, 'при входе на поляну свёрток остаётся в брони');
	return { f, room, owner, second };
}

test('#708: смена приёма, F5 и возврат сохраняют вклад, вскрытие на поляне даёт одну награду', () => {
	const { f, room, owner, second } = guestOnMeadow();
	const box = room.sandboxes.get(me.pid);
	box.changedAt = 0;
	f.hub.handle(me.pid, { t: 'sandbox', op: 'set', evo: second });
	assert.equal(box.evo, second);
	f.unlock();
	assert.equal(f.shop.bag().reserve?.owner, owner);
	f.reload('WS');
	f.unlock();
	assert.equal(f.shop.bag().reserve?.owner, owner);
	assert.ok(f.circle.inCircle());
	f.hub.handle(me.pid, { t: 'sandbox', op: 'leave' });
	assert.equal(f.put.textContent, 'Забрать');
	assert.equal(f.shop.bag().reserve?.owner, owner);
	f.hub.handle(me.pid, { t: 'sandbox', op: 'open', evo: second });
	f.hub.handle(other.pid, { t: 'circle', op: 'open' });
	f.unlock();
	assert.equal(f.sent.find(m => m.op === 'checked')?.w?.cases, 2);
	f.hub.finishCircles();
	f.unlock();
	assert.deepEqual(f.delivery.map(m => m.op), ['opened', 'got']);
	assert.equal(f.shop.bag().cases, 1);
	assert.deepEqual(f.shop.bag().jr.map(row => row.id), [f.delivery[0].content.id]);
	assert.ok(room.sandboxes.has(me.pid));
	f.hub.handle(me.pid, { t: 'sandbox', op: 'leave' });
	const key = room.members.get(me.pid).putKey;
	f.contribute();
	assert.equal(f.sent.filter(m => m.op === 'put').at(-1).putKey, key);
	assert.ok(room.circle.laid.has(me.pid));
});

test('#708: старт общим отрядом возвращает невскрытый свёрток гостя с поляны', () => {
	const { f, room } = guestOnMeadow();
	f.hub.handle(other.pid, { t: 'start' });
	f.unlock();
	assert.equal(room.state, 'play');
	assert.equal(room.circle.laid.size, 0);
	assert.equal(f.circle.inCircle(), false);
	assert.equal(f.shop.bag().reserve, null);
	assert.equal(f.shop.bag().cases, 2);
	assert.deepEqual(f.delivery, []);
	assert.deepEqual(f.shop.bag().jr, []);
});

function assertFree(f) {
	assert.equal(f.shop.bag().cases, 1);
	assert.equal(f.shop.bag().reserve, null);
	assert.equal(f.put.disabled, false);
	assert.equal(f.put['aria-disabled'], 'false');
}

test('#612: при обрыве до Web Lock свёрток можно положить в той же комнате', () => {
	const f = guestAtFire();
	f.put.click({});
	assert.equal(f.queue.length, 1);
	f.disconnect();
	f.unlock();
	assert.deepEqual(f.sent, []);
	assert.equal(f.shop.bag().reserve, null, 'обрыв до Web Lock не занимает свёрток');
	f.reconnect();
	assertFree(f);
	f.contribute();
	assert.deepEqual(f.sent.map(m => m.op), ['put']);
	assert.ok(f.circle.inCircle());
});

function interceptPosts(t, deliver) {
	t.mock.method(globalThis, 'fetch', async (_, options) => {
		for (const msg of [JSON.parse(options.body)].flat()) await deliver(msg);
		return new Response(null, { status: 204 });
	});
}

test('#612: вклад из очереди SSE снова доступен после обрыва за задержанным ping', async t => {
	const f = guestAtFire();
	f.net.transport = 'SSE';
	const ping = Promise.withResolvers();
	const puts = [];
	interceptPosts(t, async msg => {
		if (msg.t === 'ping') await ping.promise;
		if (msg.op === 'put') puts.push(msg);
		f.hub.handle(me.pid, msg);
	});
	f.net.send({ t: 'ping' });
	const posting = f.net.flush();
	f.contribute();
	assert.equal(f.shop.bag().reserve?.pid, me.pid);
	assert.deepEqual(f.net.outbox.map(msg => msg.op), ['put']);
	f.disconnect();
	f.reconnect();
	ping.resolve();
	await posting;
	assert.deepEqual(puts, []);
	assert.equal(f.circle.inCircle(), false);
	assertFree(f);
	f.contribute();
	await f.net.flush();
	assert.equal(puts.length, 1);
	assert.ok(f.circle.inCircle());
});

test('#612: позднее снятие резерва под Web Lock оставляет свёрток другой команды того же гостя', () => {
	const f = guestAtFire();
	f.contribute();
	const { owner } = f.shop.bag().reserve;
	assert.ok(owner);
	// Другая запись кошелька уже стоит впереди снятия резерва в очереди Web Locks.
	f.queue.push(() => {
		const wallet = JSON.parse(f.store.get('nh.og'));
		wallet.reserve.owner = 'другая-команда';
		f.store.set('nh.og', JSON.stringify(wallet));
	});
	f.put.click({}); // Забрать подтверждённый вклад.
	f.unlock();
	assert.equal(f.shop.bag().reserve.owner, 'другая-команда');
	assert.equal(f.shop.bag().cases, 1);
});

test('#612: потерянный POST освобождает резерв после сверки с пустым Кругом', async t => {
	const f = guestAtFire();
	f.net.transport = 'SSE';
	t.mock.method(globalThis, 'fetch', (_, { signal }) =>
		new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))));
	f.contribute();
	const posting = f.net.flush();
	f.disconnect();
	await posting;
	f.reconnect();
	assert.equal(f.hub.players.get(me.pid).room.circle.laid.size, 0);
	assertFree(f);
	f.net.transport = 'WS';
	f.contribute();
	assert.deepEqual(f.sent.map(msg => msg.op), ['put']);
	assert.ok(f.circle.inCircle());
});

test('#612: POST вклада доходит после возврата по SSE и даёт одну награду', async t => {
	const f = guestAtFire();
	f.net.transport = 'SSE';
	const delayed = Promise.withResolvers();
	let put;
	interceptPosts(t, async msg => {
		if (msg.op === 'put') {
			assert.equal(put, undefined);
			put = msg;
			await delayed.promise;
		}
		f.hub.handle(me.pid, msg);
	});
	f.contribute();
	const posting = f.net.flush();
	assert.equal(put?.op, 'put');
	assert.equal(f.circle.inCircle(), false);
	f.disconnect();
	f.reconnect();
	delayed.resolve();
	await posting;
	assert.ok(f.circle.inCircle());
	f.net.send({ t: 'circle', op: 'open' });
	await f.net.flush();
	f.unlock();
	await f.net.flush();
	f.hub.finishCircles();
	f.unlock();
	assert.deepEqual(f.delivery.map(m => m.op), ['opened', 'got']);
	assert.equal(f.shop.bag().cases, 0);
	assert.deepEqual(f.shop.bag().jr.map(row => row.id), [f.delivery[0].content.id]);
});

for (const lock of ['занят', 'свободен', 'занят до F5']) {
	test(`#612: подтверждённое «Забрать» сохраняет свёрток, Web Lock ${lock}`, async t => {
		const f = guestAtFire();
		const room = f.hub.players.get(me.pid).room;
		f.hub.addPlayer(other.pid, 'Напарник');
		f.hub.handle(other.pid, { t: 'join', code: room.code });
		f.net.transport = 'SSE';
		const delayed = Promise.withResolvers();
		let firstPut;
		interceptPosts(t, async msg => {
			if (msg.op === 'put' && !firstPut) {
				firstPut = msg;
				await delayed.promise;
			}
			f.hub.handle(me.pid, msg);
		});
		f.contribute();
		const firstPost = f.net.flush();
		assert.equal(firstPut?.op, 'put');
		f.disconnect();
		f.reconnect();
		assertFree(f);
		f.contribute();
		await f.net.flush();
		assert.equal(f.put.textContent, 'Забрать');
		if (lock === 'свободен') f.unlock();
		f.put.click({});
		await f.net.flush();
		assert.equal(room.circle.laid.size, 0);
		if (lock === 'занят до F5') f.reload();
		f.unlock();
		assertFree(f);
		assert.equal(f.shop.bag().circlePut, undefined, 'возврат погашает разрешение на старый вклад');

		delayed.resolve();
		await firstPost;
		const laidAfterReplay = room.circle.laid.size;
		f.hub.handle(other.pid, { t: 'circle', op: 'open' });
		f.unlock();
		await f.net.flush();
		f.hub.finishCircles();
		f.unlock();
		f.disconnect();
		f.reconnect();
		f.reload();
		f.unlock();
		assertFree(f);
		assert.equal(laidAfterReplay, 0, 'старая команда не возвращает свёрток к огню');
		assert.deepEqual(f.delivery, []);
		assert.equal(f.shop.bag().jr.length, 0);
		f.contribute();
		await f.net.flush();
		assert.ok(room.circle.laid.has(me.pid), 'после F5 доступен новый вклад');
	});
}

for (const cases of [1, 2]) {
	test(`#612: подтверждённый вклад, возврат и поздний повтор при запасе ${cases}`, () => {
		const f = guestAtFire(cases);
		f.put.click({});
		assert.equal(f.queue.length, 1);
		f.unlock();
		const [original] = f.sent;
		assert.ok(f.circle.inCircle());
		if (cases === 2) {
			f.put.click({}); // Копия после «Забрать» приходит до Web Lock.
			f.hub.handle(me.pid, original);
			f.unlock();
			assert.equal(f.hub.players.get(me.pid).room.circle.laid.size, 0);
			f.contribute();
		}
		f.disconnect();
		f.reconnect();
		f.hub.handle(me.pid, original);
		assert.equal(f.hub.players.get(me.pid).room.circle.laid.size, 1);
		assert.ok(f.circle.inCircle());
		assert.equal(f.shop.bag().reserve?.pid, me.pid);
		assert.equal(f.shop.canReserve(), false);
		f.net.send({ t: 'circle', op: 'open' });
		f.unlock();
		f.hub.finishCircles();
		f.unlock();
		assert.deepEqual(f.delivery.map(m => m.op), ['opened', 'got']);
		for (const msg of f.delivery) f.net.dispatch(msg);
		f.hub.handle(me.pid, original);
		f.unlock();
		assert.equal(f.hub.players.get(me.pid).room.circle.laid.size, 0);
		assert.equal(f.shop.bag().cases, cases - 1);
		assert.equal(f.shop.bag().reserve, null);
		assert.equal(f.put.disabled, cases === 1);
		const reward = f.delivery[0].content.id;
		assert.ok(f.shop.bag().own.includes(reward));
		assert.deepEqual(f.shop.bag().jr.map(row => row.id), [reward]);
	});
}

// Первыми стоят события из сценария ревью. Переставляем их во всех порядках,
// в которых блокировку отпускают после нажатия, а повтор возможен после возврата.
const prerequisites = {
	click: [], lock: ['click'], peer: [], open: ['peer'], drop: ['click'],
	finish: ['open'], back: ['drop'], pong: [], retry: ['back'],
};

function* orders(prefix = []) {
	if (prefix.length === Object.keys(prerequisites).length) {
		yield prefix;
		for (let i = 0; i <= prefix.length; i++) {
			for (const event of ['reload', 'leave', 'tab']) yield [...prefix.slice(0, i), event, ...prefix.slice(i)];
		}
		return;
	}
	for (const [event, required] of Object.entries(prerequisites)) {
		if (!prefix.includes(event) && required.every(step => prefix.includes(step))) {
			yield* orders([...prefix, event]);
		}
	}
}

test('#612: F5, выход и вторая вкладка между событиями вклада', async t => {
	let post;
	interceptPosts(t, msg => post(msg));
	let checked = 0;
	for (const order of orders()) {
		if (!checked) assert.deepEqual(order, Object.keys(prerequisites));
		const f = guestAtFire();
		const room = f.hub.players.get(me.pid).room;
		f.hub.addPlayer(other.pid, 'Напарник');
		f.hub.handle(other.pid, { t: 'join', code: room.code });
		f.net.transport = 'SSE';
		const ping = Promise.withResolvers();
		let puts = 0, locked = true, second;
		post = async msg => {
			if (msg.t === 'ping') await ping.promise;
			if (msg.op === 'put') puts++;
			f.hub.handle(me.pid, msg);
		};
		f.net.send({ t: 'ping' });
		const posting = f.net.flush();
		const events = {
			click() { if (!f.put.disabled) f.put.click({}); },
			lock() { locked = false; },
			pong() { ping.resolve(); },
			peer() { f.hub.handle(other.pid, { t: 'circle', op: 'put', w: { cases: 1 } }); },
			open() { f.hub.handle(other.pid, { t: 'circle', op: 'open' }); },
			finish() {
				if (room.circle.check) room.circle.completeCheck(room.circle.check.id);
				room.circle.finish();
			},
			drop() {
				if (!checked) {
					assert.equal(puts, 0);
					assert.deepEqual(f.net.outbox.map(msg => msg.op), ['put']);
					assert.deepEqual(room.circle.open.bundles.map(b => b.pid), [other.pid]);
				}
				f.disconnect();
			},
			back() { f.reconnect(false); },
			reload() { f.reload(); },
			leave() {
				f.circle.leave();
				f.hub.handle(me.pid, { t: 'leave' });
				f.hub.handle(me.pid, { t: 'join', code: room.code });
			},
			tab() {
				second = f.pageFor(3);
				f.hub.addPlayer(3, 'Гость');
				f.hub.handle(3, { t: 'create' });
				second.put.click({});
			},
			retry() {
				if (!checked) {
					assert.equal(puts, 0);
					assertFree(f);
				}
				if (!f.circle.inCircle() && !f.put.disabled) f.put.click({});
			},
		};
		try {
			for (const event of order) {
				events[event]();
				if (!locked) f.unlock();
				if (second) {
					const otherRoom = f.hub.players.get(3).room;
					assert.ok(!(room.circle.laid.has(me.pid) && otherRoom.circle.laid.has(3)), 'один кошелёк у двух костров');
				}
				await new Promise(resolve => setImmediate(resolve));
			}
			await posting;
			f.unlock();
			if (second) {
				second.circle.leave();
				f.hub.handle(3, { t: 'leave' });
				f.unlock();
				await Promise.resolve();
			}
			assert.equal(f.circle.inCircle(), room.circle.laid.has(me.pid));
			if (!puts || (!f.circle.inCircle() && f.shop.bag().cases)) {
				assertFree(f);
				const before = puts;
				f.contribute();
				await f.net.flush();
				assert.equal(puts, before + 1);
				assert.ok(f.circle.inCircle());
			} else if (f.circle.inCircle()) {
				assert.equal(f.shop.bag().reserve?.pid, me.pid);
			} else {
				assert.equal(f.shop.bag().cases, 0);
				assert.equal(f.shop.bag().jr.length, 1);
			}
			checked++;
		} catch (error) {
			throw new Error(order.join(' → '), { cause: error });
		} finally {
			ping.resolve();
			f.hub.finishCircles();
			clearTimeout(f.net.reconnectTimer);
		}
	}
	assert.equal(checked, 2016 * 31);
});

function openingScene() {
	const make = () => ({
		children: [], style: { setProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, hidden: false, open: false,
		append(...nodes) { this.children.push(...nodes); }, appendChild(node) { this.children.push(node); return node; },
		replaceChildren(...nodes) { this.children = nodes; }, setAttribute() {}, addEventListener() {}, focus() {},
		querySelector: () => null, querySelectorAll: () => [],
		showModal() { this.open = true; }, close() { this.open = false; },
	});
	const scene = make(), nodes = { 'bundle-scene': scene };
	for (const id of ['lobby-circle', 'circle-laid', 'circle-put', 'circle-open', 'circle-hint']) nodes[id] = make();
	const doc = { querySelectorAll: () => [], createElement: make, createTextNode: make, getElementById: id => nodes[id], querySelector: make };
	const net = new EventEmitter();
	net.send = () => {};
	const shop = { canReserve: () => false, bag: () => ({ cases: 0 }), onWear() {}, release() {} };
	const circle = setupCircle({ doc, win: { matchMedia: () => ({ matches: true }) }, shop, net, me: () => me.pid });
	const opening = { phase: 'open', id: 7, left: 2200, laid: [other], bundles: [{ ...other, content: { r: 'soot', og: 3 } }] };
	return { circle, scene, opening, net };
}

// #689: the group is back in the lobby and opens the circle while this player still reads the results.
test('an opening does not cover the results of a player who is not in the lobby yet', () => {
	const { circle, scene, opening, net } = openingScene();
	circle.lobby(room);
	net.emit('start', {});
	net.emit('circle', opening);
	assert.equal(scene.open, false, 'the results stay uncovered');
	circle.lobby(room);
	assert.equal(scene.open, true, 'the opening under way shows after the player enters the lobby');
	scene.close();
	circle.lobby(room);
	assert.equal(scene.open, false, 'a lobby update does not repeat the scene');
});

test('#708: окно вскрытия оставляет управление поляне, в том числе при F5', () => {
	const { circle, scene, opening, net } = openingScene();
	circle.lobby(room);
	net.emit('start', { sandbox: {} });
	net.emit('circle', opening);
	assert.equal(scene.open, false);

	// При восстановлении вкладки снимок открытого Круга приходит перед start.
	const restored = openingScene();
	restored.circle.lobby({ ...room, players: [{ ...me, sandbox: true }] });
	restored.net.emit('circle', opening);
	assert.equal(restored.scene.open, false);
	restored.net.emit('start', { sandbox: {} });
	restored.circle.lobby(room);
	assert.equal(restored.scene.open, true, 'после Esc текущее вскрытие видно у костра');
});
