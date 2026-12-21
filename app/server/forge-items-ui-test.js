import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Input } from '../public/js/input.js';
import { createSmithy } from '../public/shared/smithy.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { SmithyUI } = await import('../public/js/smithy.js');
const { renderResults, resultsText, resultsCanvas } = await import('../public/js/results.js');
const { heroFacts } = await import('../public/js/hero-stories.js');
const { renderBoard } = await import('../public/js/shop.js');
const { UI } = await import('../public/js/ui.js');
hooks.deregister();

// Browser boundary for the real HUD, input handler and results renderer.
class Node {
	children = [];
	dataset = {};
	style = { setProperty() {} };
	classList = { toggle() {}, add() {} };
	set textContent(s) { this.children = [String(s)]; }
	get textContent() { return this.children.map(n => n.textContent ?? n).join(' '); }
	append(...nodes) {
		for (const n of nodes) {
			if (typeof n === 'object') n.parentNode = this;
			this.children.push(n);
		}
	}
	appendChild(n) { this.append(n); return n; }
	replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
	setAttribute(k, v) { this[k] = String(v); }
	removeAttribute(k) { delete this[k]; }
	addEventListener(k, fn) { this[k] = fn; }
	contains(n) { return n === this || this.children.some(c => c.contains?.(n)); }
	focus() { document.activeElement = this; }
}

const start = { smithy: true, forgeItems: true, players: [{ pid: 1, hero: 'spearmaiden' }] };
const idle = { ...createSmithy(), items: [], tm: 0, level: 1, choice: null, next: 5, nextLevel: null, speedBonus: false };
const offer = {
	...idle, reward: 'forge', tm: 5, next: 85, nextLevel: 8,
	choice: { id: 'one', options: ['back', 'tar', 'clock'], index: 1, until: 23 },
};

function fixture(t) {
	const old = globalThis.document;
	const nodes = new Map();
	const get = id => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
	globalThis.document = { getElementById: get, createElement: () => new Node(), createTextNode: String };
	t.after(() => { globalThis.document = old; });
	const sent = [], sounds = [];
	const net = { connected: true, send: m => sent.push(m) };
	const game = new Game(net);
	game.me = 1;
	game.begin(start);
	const hud = new SmithyUI({ game, net, sound: { smithy: kind => sounds.push(kind) } });
	hud.start();
	hud.receive(idle);
	return { hud, game, get, sent, sounds };
}

test('#670: stage zero opens the first hand without equipping it. Only the server can settle a hand', t => {
	const { hud, game, get, sent } = fixture(t);
	assert.match(get('smithy-head').textContent, /00:05/);
	hud.receive(offer);
	const buttons = get('smithy-options').children;
	assert.equal(buttons.length, 3);
	assert.match(get('smithy-phase').textContent, /1\s*\/\s*8/);
	assert.match(get('smithy-timer').textContent, /18/);
	assert.match(buttons[0].textContent, /Серп/);
	assert.match(buttons[1].textContent, /Смола.*[Аа]вто/);
	assert.match(buttons[2].textContent, /Сжатие времени.*(Яд|Эхо|Слепок)/i);
	assert.doesNotMatch(get('smithy-head').textContent, /Смола/);
	assert.ok(buttons.every(b => b['aria-pressed'] !== 'true'));
	assert.match(get('smithy-live').textContent, /Смола/);
	assert.equal(get('smithy-skip').hidden, false);
	hud.act(3);
	hud.act(0);
	hud.act(-1);
	assert.deepEqual(sent, [{ t: 'smithy', id: 'one', i: 0 }]);
	assert.deepEqual(game.smithy.items, []);
	hud.receive({ ...idle, tm: 6, stage: 1, items: ['back'], reward: 'pick', next: 85, nextLevel: 8 });
	hud.receive({ ...offer, tm: 6 });
	assert.equal(get('smithy-choices').hidden, true);
	assert.deepEqual(game.smithy.items, ['back']);
	assert.match(get('smithy-head').textContent, /01:25/);
	assert.match(get('smithy-gain').textContent, /Серп/);
});

test('#670: T passes one hand without releasing WASD. Chat, shortcuts, composition and repeat are ignored', t => {
	const { hud, game, get, sent } = fixture(t);
	const listen = globalThis.addEventListener, callbacks = {};
	globalThis.addEventListener = (name, fn) => { callbacks[name] = fn; };
	const input = new Input({ addEventListener() {} }, {});
	globalThis.addEventListener = listen;
	input.setEnabled(true);
	input.onSmithy = action => hud.act(action);
	const key = (code, flags = {}) => callbacks.keydown({ code, preventDefault() {}, ...flags });
	hud.receive(offer);
	key('KeyW');
	for (const f of ['repeat', 'isComposing', 'ctrlKey', 'metaKey', 'shiftKey', 'altKey', 'defaultPrevented']) key('KeyT', { [f]: true });
	for (const target of [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { isContentEditable: true }]) key('KeyT', { target });
	assert.deepEqual(sent, []);
	key('KeyT');
	key('Digit2');
	assert.deepEqual(sent, [{ t: 'smithy', id: 'one', i: -1 }]);
	assert.equal(input.vector().y, -1);
	hud.failed(sent);
	get('smithy-skip').click();
	assert.equal(sent.length, 2);
	assert.equal(sent[1].i, -1);
	hud.receive({ ...idle, tm: 6, stage: 1, reward: 'skip', next: 85 });
	assert.match(get('smithy-live').textContent, /12%/);
	assert.equal(get('smithy-choices').hidden, true);
	assert.deepEqual(game.smithy.items, []);
});

test('#670: rejoining a pending hand is silent. The timer never awards an item locally', t => {
	const { hud, game, get, sounds, sent } = fixture(t);
	game.begin({ ...start, players: [...start.players, { pid: 2, hero: 'herald' }] });
	hud.start();
	hud.receive({ ...offer, tm: 20, reward: null });
	assert.equal(get('smithy-read').hidden, true);
	assert.match(get('smithy-timer').textContent, /3 с/);
	assert.deepEqual(sounds, []);
	hud.act('read');
	game.latest = () => ({ tm: 23, p: [1, 2] });
	hud.sync();
	hud.act(1);
	assert.deepEqual(sent, []);
	assert.deepEqual(game.smithy.items, []);
	hud.receive({ ...idle, stage: 1, items: ['tar'], reward: 'auto', tm: 23, next: 85 });
	assert.match(get('smithy-live').textContent, /[Аа]вто.*Смола/);
	assert.equal(get('smithy-choices').hidden, true);
});

test('#670: prediction reads the current run flag, the old boots and daily rules remain independent', () => {
	const game = new Game({});
	game.begin(start);
	assert.equal(game.forgeItems, true);
	game.smithy = { ...idle, speedBonus: true };
	assert.equal(game.speedMul(), 1.10);
	game.begin({ smithy: true });
	assert.equal(game.forgeItems, false);
	assert.equal(game.speedMul(), 1);
	game.smithy.gear = ['path'];
	assert.equal(game.speedMul(), 1.10);
	game.begin({ ...start, ruleset: 'living' });
	assert.equal(game.forgeItems, false);
	assert.equal(game.smithy, null);
});

test('#670: changing rooms discards the old hand, including a late message using the previous rules', t => {
	const { hud, game, get, sent } = fixture(t);
	hud.receive(offer);
	const oldButton = get('smithy-options').children[0];
	game.begin({ ...start, forgeItems: false });
	hud.start();
	hud.receive(offer);
	assert.equal(get('smithy-choices').hidden, true);
	assert.equal(get('smithy-options').children.length, 0);
	const oldHand = { ...createSmithy(), stage: 1, pair: ['prism'], tm: 10,
		choice: { id: 'legacy', options: ['prism', 'sickle', 'bomb', 'frost'], index: 0, until: 22 } };
	hud.receive(oldHand);
	assert.equal(get('smithy-options').children.length, 4);
	assert.equal(get('smithy-skip').hidden, true);
	game.begin(start);
	hud.start();
	hud.receive(oldHand);
	assert.equal(get('smithy-choices').hidden, true);
	hud.receive({ ...offer, choice: { ...offer.choice, id: 'fresh' } });
	oldButton.click();
	assert.deepEqual(sent, []);
	assert.equal(get('smithy-options').children.length, 3);
});

test('#670: item book and unlock hints follow the lobby on a rollback with the same hero', t => {
	const { hud, get } = fixture(t);
	hud.lobby(true, 'spearmaiden', true);
	const book = get('smithy-book');
	assert.match(book.textContent, /Копьё/);
	assert.match(book.textContent, /Смола/);
	assert.match(book.textContent, /Сжатие времени/);
	assert.match(heroFacts('spearmaiden', true, false, true).join(' '), /предмет/i);
	hud.lobby(true, 'spearmaiden', false);
	assert.match(book.textContent, /Призма → Серп/);
	const ui = Object.create(UI.prototype);
	ui.heroCards = new Map();
	ui.selectHero = () => {};
	ui.buildHeroCards('knight');
	const board = new Node(), slots = [{ k: 'duo', thr: { lunch: 1 }, prog: 0 }];
	for (const forgeItems of [true, false]) {
		ui.lastLobby = [{ smithy: true, forgeItems, players: [] }, 1];
		ui.setUnlocks(new Set(['knight', 'witch']), { knifeKills: 71 });
		const { card, cond } = ui.heroCards.get('ranger');
		for (const text of [card.title, cond.textContent]) assert.match(text, forgeItems ? /предмет/i : /двумя свойствами/);
		renderBoard(board, { bud: { slots } }, { day: '2026-12-21', smithy: true, forgeItems });
		assert.match(board.textContent, forgeItems ? /предмет/i : /свойства/);
	}
});

test('#670: the archived build determines HTML, plain text and PNG even after eight passes', t => {
	fixture(t);
	const observer = globalThis.ResizeObserver;
	globalThis.ResizeObserver = class { observe() {} disconnect() {} };
	t.after(() => { globalThis.ResizeObserver = observer; });
	const drawn = [], context = new Proxy({
		createLinearGradient: () => ({ addColorStop() {} }),
		fillText: text => drawn.push(text),
	}, { get: (o, prop) => o[prop] ?? (() => {}) });
	document.createElement = () => Object.assign(new Node(), { getContext: () => context });
	const root = new Node();
	const player = { pid: 1, name: 'Искра', hero: 'spearmaiden', heroName: 'Копейщица', level: 32, weapons: [['Копьё', 700, 100]] };
	const card = { id: 'test', mode: 'lunch', players: [player] };
	for (const [items, want] of [[['back', 'tar', 'width', 'chain'], /Серп.*Смола.*Размах.*Детонация/], [[], /Без предметов/i]]) {
		player.smithy = { ...createSmithy(), items, stage: 8 };
		renderResults(root, card, 1);
		drawn.length = 0;
		resultsCanvas(card, () => '#fed');
		for (const text of [root.textContent, resultsText(card), drawn.join(' ')]) {
			assert.match(text, want);
			assert.doesNotMatch(text, /8\/5|Закалка/);
		}
	}
});

test('#670: a burst heal is a passive bonus, not a v92 chain mail pickup', t => {
	const { get, hud } = fixture(t);
	hud.receive({ ...idle, tm: 190, stage: 4, level: 20, reward: 'burst', burstUntil: 195, heal: 21, items: ['echo'], next: 220 });
	for (const target of ['smithy-live', 'smithy-burst']) {
		assert.match(get(target).textContent, /\+21 ОЗ/);
		assert.doesNotMatch(get(target).textContent, /Кольчуга/);
	}
});

test('#670: a tall hand on the left does not push notifications over team commands on the right', t => {
	const { get, hud } = fixture(t);
	hud.receive(offer);
	const media = globalThis.matchMedia;
	globalThis.matchMedia = () => ({ matches: true });
	t.after(() => { globalThis.matchMedia = media; });
	document.documentElement = { style: { setProperty() {} } };
	document.querySelector = get;
	const ui = Object.assign(Object.create(UI.prototype), { smithy: hud, railObserver: {} });
	for (const [selector, bottom] of [['.hud-top', 458], ['.hud-right', 172], ['.hud-center', 91], ['hud-boss', 133]]) {
		Object.assign(get(selector), { closest: () => null, getClientRects: () => [{}], getBoundingClientRect: () => ({ bottom }) });
	}
	ui.placeRail();
	assert.equal(ui.railTop, 172);
	get('hud-boss').getBoundingClientRect = () => ({ bottom: 181 });
	ui.railDirty = true;
	ui.placeRail();
	assert.equal(ui.railTop, 181);
});

test('#670: the last choice removes a pending dependency, keeps both movement cues and closes the progress track', t => {
	const { get, hud } = fixture(t);
	const items = ['boots', 'stand', 'clock', 'back', 'tar', 'spark', 'width'];
	const initial = { ...idle, tm: 408, stage: 7, level: 39, items, next: null,
		choice: { id: 'eight', options: ['echo', 'field', 'venom'], index: 0, until: 426 } };
	hud.receive(initial);
	const head = get('smithy-head');
	assert.match(get('smithy-phase').textContent, /8\s*\/\s*8/);
	assert.match(get('smithy-options').children[0].textContent, /Сжатие времени/);
	assert.match(head.textContent, /\?/);
	assert.match(head.textContent, /Шпоры.*Сошки/);
	hud.receive({ ...initial, tm: 410, choice: null, stage: 8, items: [...items, 'echo'], reward: 'pick' });
	assert.match(get('smithy-live').textContent, /Эхо.*Сжатие времени/);
	assert.doesNotMatch(head.textContent, /\?|9\s*\/\s*8|00:00/);
	assert.match(head.textContent, /8\s*\/\s*8/);
});
