// #689: the results stay with each player until that player leaves them.
// Runs the production results-stay.js with a small DOM and net. node server/results-stay-client-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { setupResultsStay } = await import('../public/js/results-stay.js');

function fixture(me = 2) {
	const nodes = {};
	for (const id of ['over-again', 'over-lobby', 'over-lobby-note']) {
		const events = {};
		nodes[id] = { hidden: true, textContent: '', addEventListener: (name, fn) => { events[name] = fn; }, click: () => events.click() };
	}
	const handlers = {}, entered = [], sent = [], notes = [];
	const net = {
		on: (type, fn) => (handlers[type] ??= []).push(fn),
		send: (msg) => sent.push(msg),
	};
	const stay = setupResultsStay({ net, me: () => me, enter: (msg) => entered.push(msg), notify: (text) => notes.push(text), doc: { getElementById: (id) => nodes[id] } });
	const get = (type, msg = {}) => { for (const fn of handlers[type] ?? []) fn({ t: type, ...msg }); };
	return { nodes, entered, sent, notes, stay, get, button: nodes['over-lobby'], note: nodes['over-lobby-note'] };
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
	assert.deepEqual(f.entered.map((m) => m.n), [1], 'another room opens at once');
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
