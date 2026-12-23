// #609: the camp and the circle dialog share the server-confirmed contributions.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';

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

function fixture(cases = 1, portal = false) {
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
	const net = new EventEmitter(), actions = [], bag = { cases };
	net.send = msg => actions.push(msg);
	net.portal = portal;
	const shop = portal ? setupShop({
		doc, net, win: {}, store: { get: key => key === 'nh.og' ? '{"cases":1}' : null },
	}) : {
		canReserve: () => bag.cases > 0 && !bag.reserve,
		bag: () => bag, onWear(fn) { this.refresh = fn; }, release() {},
		reserve(pid) { actions.push({ reserve: pid }); },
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
	f.net.emit('send-error', { messages: [{ t: 'circle', op: 'put' }] });
	assert.equal(releases, 1);
	put.click({});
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

// #689: the group is back in the lobby and opens the circle while this player still reads the results.
test('an opening does not cover the results of a player who is not in the lobby yet', () => {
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
