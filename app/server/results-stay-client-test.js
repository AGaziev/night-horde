// #689: the results stay with each player until that player leaves them.
// Runs the production results-stay.js with a small DOM and net. node server/results-stay-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const { setupResultsStay } = await import('../public/js/results-stay.js');
const hooks = registerHooks({
	resolve: (id, context, next) => next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context),
});
const { UI } = await import('../public/js/ui.js');
hooks.deregister();

function fixture(me = 2) {
	const nodes = {};
	for (const id of ['over-again', 'over-lobby', 'over-lobby-note']) {
		const events = {};
		nodes[id] = { hidden: true, textContent: '', addEventListener: (name, fn) => { events[name] = fn; }, click: () => events.click() };
	}
	const handlers = {}, entered = [], sent = [], notes = [], visibleOnEnter = [];
	const net = {
		on: (type, fn) => (handlers[type] ??= []).push(fn),
		send: (msg) => sent.push(msg),
	};
	const stay = setupResultsStay({ net, me: () => me, enter: (msg) => { entered.push(msg); visibleOnEnter.push(!nodes['over-lobby'].hidden); }, notify: (text) => notes.push(text),
		setHost: (own) => { nodes['over-again'].hidden = !own; }, doc: { getElementById: (id) => nodes[id] } });
	const get = (type, msg = {}) => { for (const fn of handlers[type] ?? []) fn({ t: type, ...(type === 'lobby' ? { code: 'AAAA' } : {}), ...msg }); };
	const getSame = (type, msg) => { for (const fn of handlers[type] ?? []) fn(msg); };
	get('welcome', { room: 'AAAA' });
	return { nodes, entered, sent, notes, visibleOnEnter, stay, get, getSame, button: nodes['over-lobby'], note: nodes['over-lobby-note'] };
}

test('К1: a guest keeps the results when the host returns the room to the lobby', () => {
	const f = fixture();
	f.get('over');
	assert.equal(f.button.hidden, true, 'nothing to go to while the room is on the results');
	f.get('lobby', { host: 1 });
	assert.deepEqual(f.entered, [], 'the lobby must not replace the results');
	assert.equal(f.button.hidden, false);
	assert.match(f.note.textContent, /Отряд уже в лобби/);
});

test('К2: the reader is told once, whatever the lobby updates', () => {
	const f = fixture();
	f.get('over');
	assert.deepEqual(f.notes, []);
	f.get('lobby', { host: 1 });
	f.get('lobby', { host: 1 });
	assert.equal(f.notes.length, 1);
	f.button.click();
	f.get('lobby', { host: 1 });
	assert.equal(f.notes.length, 1, 'no notice in the lobby itself');
});

test('К1: the host who pressed «Ещё раз» goes to the lobby at once', () => {
	const f = fixture(1);
	f.get('over');
	f.nodes['over-again'].click();
	assert.deepEqual(f.sent, [{ t: 'again' }]);
	f.get('lobby', { host: 1, n: 1 });
	assert.deepEqual(f.entered.map((m) => m.n), [1]);
	f.get('lobby', { host: 1, n: 2 });
	assert.deepEqual(f.entered.map((m) => m.n), [1, 2], 'later lobby updates pass');
	assert.equal(f.button.hidden, true);
});

test('К3: the button opens the latest lobby, then updates pass as usual', () => {
	const f = fixture();
	f.get('over');
	f.get('lobby', { host: 1, n: 1 });
	f.get('lobby', { host: 1, n: 2 });
	f.button.click();
	assert.deepEqual(f.entered.map((m) => m.n), [2]);
	assert.equal(f.button.hidden, true);
	assert.equal(f.note.hidden, true);
	f.get('lobby', { host: 1, n: 3 });
	assert.deepEqual(f.entered.map((m) => m.n), [2, 3]);
	f.button.click();
	assert.equal(f.entered.length, 2, 'an old lobby cannot open twice');
});

test('К4: a new run drops the held lobby', () => {
	const f = fixture();
	f.get('over');
	f.get('lobby', { host: 1, n: 1 });
	f.get('start');
	assert.equal(f.button.hidden, true);
	f.get('lobby', { host: 1, n: 2 });
	assert.deepEqual(f.entered.map((m) => m.n), [2], 'a lobby without results opens at once');
});

test('К4: results of the next run start without the old button and host request', () => {
	const f = fixture(1);
	f.get('over');
	f.nodes['over-again'].click();
	f.get('lobby', { host: 1 });
	f.get('start');
	f.get('over');
	assert.equal(f.button.hidden, true);
	f.get('lobby', { host: 3, n: 9 });
	assert.equal(f.entered.length, 1, 'the request of the previous run is spent');
	assert.equal(f.button.hidden, false);
});

test('К5: the reader learns about becoming the host', () => {
	const f = fixture(2);
	f.get('over');
	f.get('lobby', { host: 1 });
	f.get('lobby', { host: 2 });
	assert.match(f.note.textContent, /Теперь вы хост/);
	assert.deepEqual(f.entered, []);
});

test('К6: leaving to the menu forgets the lobby', () => {
	const f = fixture();
	f.get('over');
	f.get('lobby', { host: 1 });
	f.stay.reset();
	assert.equal(f.button.hidden, true);
	f.get('lobby', { host: 5, n: 1 });
	assert.deepEqual(f.entered.map((m) => m.n), [1], 'the same room joined again opens at once');
});

test('К6: a lobby without results opens at once (first entry, solo quit)', () => {
	const f = fixture();
	f.get('lobby', { host: 2, n: 1 });
	f.get('start');
	f.get('lobby', { host: 2, n: 2 });
	assert.deepEqual(f.entered.map((m) => m.n), [1, 2]);
});

test('К6: the server repeats the results after a reconnect', () => {
	const f = fixture();
	f.get('over');
	f.get('over');
	f.get('lobby', { host: 1, n: 1 });
	f.get('lobby', { host: 1, n: 2 });
	assert.deepEqual(f.entered, []);
	f.button.click();
	assert.deepEqual(f.entered.map((m) => m.n), [2]);
});

test('К3: the focused button is still visible while the lobby opens', () => {
	const f = fixture();
	f.get('over');
	f.get('lobby', { host: 1 });
	f.button.click();
	assert.deepEqual(f.visibleOnEnter, [true], 'ui.show moves the focus only from a node inside the closed screen');
	assert.equal(f.button.hidden, true);
});

test('К6: a link to another room opens its lobby from the results, a held one included', () => {
	for (const held of [false, true]) {
		const f = fixture();
		f.get('over');
		if (held) f.get('lobby', { host: 1 });
		f.get('lobby', { code: 'BBBB', host: 7, n: 1 });
		assert.deepEqual(f.entered.map((m) => m.n), [1]);
		assert.equal(f.button.hidden, true);
		f.get('over');
		f.get('lobby', { code: 'BBBB', host: 7, n: 2 });
		assert.equal(f.entered.length, 1, 'the new room keeps its own results');
	}
});

test('К1: a player who joined the run late keeps the results too', () => {
	const f = fixture();
	f.get('over');
	f.get('lobby', { host: 1 });
	f.get('late', { code: 'CCCC' });
	assert.equal(f.button.hidden, true, 'the lobby of the previous room is gone');
	f.get('over');
	f.get('lobby', { code: 'CCCC', host: 1 });
	assert.deepEqual(f.entered, []);
	assert.equal(f.button.hidden, false);
});

test('К1: a late hero with nothing to pick gets no `late`, the results still stay', () => {
	// From the menu, and by a link from the results of another room.
	for (const from of [null, 'AAAA']) {
		const f = fixture();
		f.get('welcome', { room: from });
		if (from) f.get('over');
		f.get('start');
		f.get('chat', { code: 'CCCC', log: [] });
		f.get('over');
		f.get('chat', { code: 'CCCC', m: { text: 'gg' } });
		f.get('lobby', { code: 'CCCC', host: 1 });
		assert.deepEqual(f.entered, [], `from ${from}`);
		assert.equal(f.button.hidden, false);
	}
});

test('К6: results repeated after a reconnect do not cancel the own «Ещё раз»', () => {
	const f = fixture(1);
	f.get('over');
	f.nodes['over-again'].click();
	f.get('welcome', { room: 'AAAA' });
	f.get('over');
	f.get('lobby', { host: 1, n: 1 });
	assert.deepEqual(f.entered.map((m) => m.n), [1]);
});

// #691: the host left the results before «Ещё раз».
test('#691 К1: the new host gets «Ещё раз» on the open results and is told once', () => {
	const f = fixture(2);
	f.get('over', { host: 1 });
	f.get('host', { host: 2 });
	assert.equal(f.nodes['over-again'].hidden, false);
	assert.equal(f.notes.length, 1);
	assert.match(f.notes[0], /Теперь вы хост.*«Ещё раз»/);
});

test('#691 К1: the other readers keep only «В меню»', () => {
	const f = fixture(3);
	f.get('over', { host: 1 });
	f.get('host', { host: 2 });
	assert.equal(f.nodes['over-again'].hidden, true);
	assert.deepEqual(f.notes, []);
});

test('#691 К1: the host changed during the dawn, the results drawn after it know the new one', () => {
	const f = fixture(2);
	const over = { host: 1 };
	f.getSame('over', over);
	f.get('host', { host: 2 });
	assert.equal(over.host, 2, 'main.js draws this very message when the dawn ends');
});

test('#691 К2: «Ещё раз» of the new host leads to the lobby at once', () => {
	const f = fixture(2);
	f.get('over', { host: 1 });
	f.get('host', { host: 2 });
	f.nodes['over-again'].click();
	assert.deepEqual(f.sent, [{ t: 'again' }]);
	f.get('lobby', { host: 2, n: 1 });
	assert.deepEqual(f.entered.map((m) => m.n), [1]);
});

test('#691 К1: a host message that comes after leaving to the menu is ignored', () => {
	const f = fixture(2);
	f.get('over', { host: 1 });
	f.stay.reset();
	f.get('host', { host: 2 });
	assert.equal(f.nodes['over-again'].hidden, true);
	assert.deepEqual(f.notes, []);
});

test('#691 К1: the results redrawn when the sprites arrive keep «Ещё раз» of the new host', (t) => {
	const node = () => ({ hidden: false, textContent: '', style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, append() {}, appendChild() {}, replaceChildren() {}, setAttribute() {}, removeAttribute() {}, addEventListener() {} });
	const nodes = new Map(), doc = globalThis.document;
	const get = (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
	globalThis.document = { getElementById: get, createElement: node, createTextNode: String };
	t.after(() => { globalThis.document = doc; });
	const ui = Object.create(UI.prototype);
	ui.renderOver({ win: false, grade: 0, time: 1, len: 900, mode: 'night', stats: [], card: null }, 2, false);
	assert.equal(get('over-again').hidden, true);
	ui.setOverHost(true);
	assert.equal(get('over-again').hidden, false);
	ui.renderOver(...ui.lastOver); // what sprites.whenReady does
	assert.equal(get('over-again').hidden, false);
});

test('#691 К1: main.js gives the host change to the results screen', () => {
	const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
	assert.match(main, /setupResultsStay\(\{[^\n]*setHost: \(own\) => ui\.setOverHost\(own\)/);
});

test('К6: main.js forgets the held lobby on the way to the menu', () => {
	const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
	const goMenu = main.slice(main.indexOf('function goMenu() {'), main.indexOf('function goGame() {'));
	assert.match(goMenu, /resultsStay\.reset\(\);/);
});
