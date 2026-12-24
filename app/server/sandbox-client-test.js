// #708: the panel of the sandbox and the marks of the squad. node server/sandbox-client-test.js
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { readyCount, seatLabel, SANDBOX_LABEL } from '../public/shared/camp.js';
import { evolutionCards, evolutionPairs } from '../public/shared/evolutions.js';
import { common } from '../public/shared/arsenal.js';
import { MOVES, evolutionBriefs } from '../public/shared/card-brief.js';

registerHooks({ resolve: (id, context, next) => next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context) });

// Just enough of a page for the panel: children, text, classes, attributes and clicks.
class Node {
	constructor(tag = 'div') {
		Object.assign(this, { tag, children: [], dataset: {}, style: { setProperty() {} }, attrs: {}, on: {}, hidden: true, text: '', className: '' });
		const own = () => new Set(this.className.split(' ').filter(Boolean)), set = s => { this.className = [...s].join(' '); };
		this.classList = { add: c => set(own().add(c)), remove: c => { const s = own(); s.delete(c); set(s); }, contains: c => own().has(c), toggle: (c, on) => this.classList[on ? 'add' : 'remove'](c) };
	}
	append(...list) { this.children.push(...list); }
	replaceChildren(...list) { this.children = list; this.text = ''; }
	contains(n) { return n === this || this.children.some(c => c instanceof Node && c.contains(n)); }
	setAttribute(k, v) { this.attrs[k] = v; }
	addEventListener(k, fn) { this.on[k] = fn; }
	click(detail = 1) { this.blurred = false; this.on.click({ currentTarget: this, detail }); }
	blur() { this.blurred = true; }
	focus() { doc.activeElement = this; }
	get textContent() { return this.text + this.children.map(c => (c instanceof Node ? c.textContent : c)).join(' '); }
	set textContent(v) { this.text = v; this.children = []; }
}
const nodes = {}, doc = { activeElement: null, createElement: tag => new Node(tag), getElementById: id => (nodes[id] ??= new Node()) };
globalThis.document = doc;
const { setupSandbox } = await import('../public/js/sandbox.js');

function setup() {
	for (const id of Object.keys(nodes)) delete nodes[id];
	const sent = [], toasts = [], sounds = [], on = {}, hud = new Node();
	const box = setupSandbox({ net: { send: m => sent.push(m), on: (t, fn) => { on[t] = fn; } }, sound: { card: k => sounds.push(k) }, me: () => 2, hud,
		notify: t => toasts.push(t), doc, win: { performance, setInterval: () => 1, clearInterval() {} } });
	const lobby = (mine, extra = {}) => box.lobby({ host: 1, serverNow: 0, players: [{ pid: 1 }, { pid: 2, sandbox: mine || undefined }], ...extra });
	const [[first, then], [second]] = evolutionPairs('knight');
	return { box, sent, toasts, sounds, on, hud, lobby, first, then, second };
}

test('the panel names the movement and switches by keys and clicks', () => {
	const { box, sent, hud, first, then, second } = setup();
	assert.equal(box.active, false);
	box.open(first);
	assert.deepEqual(sent.pop(), { t: 'sandbox', op: 'open', evo: first, grow: false });
	box.begin({ sandbox: { evo: first, grow: false } });
	assert.ok(box.active && !nodes.sandbox.hidden && hud.classList.contains('in-sandbox'));
	const { children: rows } = nodes['sandbox-moves'];
	assert.equal(rows.length, 1);
	assert.ok(rows[0].textContent.includes(MOVES[evolutionBriefs[first][0]]) && rows[0].textContent.includes(evolutionBriefs[first][1]) && rows[0].textContent.includes(evolutionCards[first][2]));
	const tabs = nodes['sandbox-tabs'].children;
	assert.deepEqual(tabs.map(t => t.attrs['aria-pressed']), ['true', 'false', 'false']);

	assert.equal(box.key(0), true);
	assert.equal(sent.length, 0, 'the one on the meadow is not asked again');
	box.key(1);
	assert.deepEqual(sent.pop(), { t: 'sandbox', op: 'set', evo: second, grow: false });
	assert.equal(box.key(3), true);
	assert.deepEqual(sent.pop(), { t: 'sandbox', op: 'set', evo: first, grow: true });
	assert.equal(box.key('read'), false);
	tabs[1].click();
	assert.equal(sent.pop().evo, second);
	assert.ok(tabs[1].blurred, 'the next Space is the dash');
	tabs[1].click(0);
	assert.ok(!tabs[1].blurred, 'the keyboard stays on the button');

	box.begin({ sandbox: { evo: first, grow: true } });
	assert.deepEqual(nodes['sandbox-moves'].children.map(n => n.dataset.card), [first, then]);
});

test('a move that worked is praised once and aloud for a screen reader', () => {
	const { box, on, sounds, first } = setup();
	on.sandbox({ done: first });
	assert.equal(sounds.length, 0, 'nothing outside the sandbox');
	box.begin({ sandbox: { evo: first, grow: false } });
	on.sandbox({ done: first });
	assert.ok(nodes['sandbox-moves'].children[0].classList.contains('worked'));
	assert.ok(nodes['sandbox-live'].textContent.includes(evolutionCards[first][2]));
	assert.equal(sounds.length, 1);
});

test('news of the lobby keep the player on the meadow, a closed sandbox or a run takes him away', () => {
	const { box, sent, toasts, lobby, first } = setup();
	assert.equal(lobby(false), false);
	box.begin({ sandbox: { evo: first, grow: false } });
	assert.equal(lobby(true), true);
	assert.match(nodes['sandbox-squad'].textContent, /готовы 1 из 2/);
	assert.equal(lobby(true, { startsAt: 3000 }), true);
	assert.match(nodes['sandbox-squad'].textContent, /начнётся через 3 с/);

	box.leave();
	assert.deepEqual(sent.pop(), { t: 'sandbox', op: 'leave' });
	assert.equal(lobby(false), false);
	assert.deepEqual([box.active, nodes.sandbox.hidden, toasts.length], [false, true, 0]);

	box.begin({ sandbox: { evo: first, grow: false } });
	assert.equal(lobby(false), false);
	assert.equal(toasts.length, 1, 'closed by the room: the player is told why');

	box.begin({ sandbox: { evo: first, grow: false } });
	box.begin({});
	assert.deepEqual([box.active, nodes.sandbox.hidden, toasts.length], [false, true, 1]);
});

test('a new pair without a brief or a picture still opens: its name and what its card says', () => {
	const pairs = evolutionPairs('knight'), odd = ['newMove', 'newGrowth'];
	pairs.push(odd);
	for (const id of odd) evolutionCards[id] = common[id] = [1, 6, 'Новинка', 'Сделай так. И ещё так.', '', 'special', null, 'knight'];
	evolutionBriefs.newGrowth = ['jump', 'Прыгни'];
	try {
		const { box } = setup();
		box.begin({ sandbox: { evo: 'newMove', grow: true } });
		const [one, two] = nodes['sandbox-moves'].children;
		assert.ok(one.textContent.includes('Новинка') && one.textContent.includes('Сделай так.') && !one.textContent.includes('И ещё'));
		assert.ok(two.textContent.includes('Прыгни'));
		assert.ok(!/undefined|null/.test(nodes['sandbox-moves'].textContent + nodes['sandbox-tabs'].textContent + nodes['sandbox-grow'].textContent));
		assert.equal(nodes['sandbox-tabs'].children.length, 4);
	} finally {
		for (const id of odd) { delete evolutionCards[id]; delete common[id]; }
		delete evolutionBriefs.newGrowth;
		pairs.pop();
	}
});

test('the squad sees where he is and does not wait for him', () => {
	const away = { pid: 2, name: 'Pa', hero: 'witch', role: 'hero', ready: false, sandbox: true };
	assert.deepEqual(readyCount([away, { pid: 3, ready: false }]), { ready: 1, total: 2 });
	assert.ok(seatLabel(away).endsWith(SANDBOX_LABEL));
});
