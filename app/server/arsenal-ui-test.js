import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';
import { initPaths } from './path-draft.js';
import { sendSmithy } from './smithy.js';
import { EventSlots } from './event-slots.js';
import { nextMoment, stepMoment } from './evolution-moment.js';
import { sprites } from '../public/js/sprites.js';
import { Input } from '../public/js/input.js';
import { HEROES } from '../public/shared/content.js';
import { EVOLUTION, evolutionCards } from '../public/shared/evolutions.js';
import { weaponPaths } from '../public/shared/weapon-paths.js';
import { evolutionBriefs } from '../public/shared/card-brief.js';
import { GUARD, gearOf, getName, specs, cardInfo } from '../public/shared/arsenal.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { Game, P } = await import('../public/js/game.js');
const { SmithyUI, COVER } = await import('../public/js/smithy.js');
const { UI } = await import('../public/js/ui.js');
const { heroFacts } = await import('../public/js/hero-stories.js');
const { renderResults, resultsText, resultsCanvas } = await import('../public/js/results.js');
hooks.deregister();

// Only DOM and event dispatch are stand-ins. Offers, game state, keyboard and results use the real client.
class Element {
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

const start = { smithy: true, forgeItems: true, forgeLevels: true, players: [{ pid: 1, hero: 'spearmaiden' }] };
const idle = { levels: true, items: [], stage: 0, tm: 0, level: 1, choice: null, pending: 0, rerolls: 3, next: null, burstUntil: 0 };
const first = { ...idle, tm: 11, level: 2, pending: 1, reward: 'level', choice: { id: 'a', options: ['cord', 'spring', 'flag'] } };
const pile = { ...first, tm: 809, level: 59, pending: 58 };

function scene(t, startMsg = start) {
	const doc = globalThis.document, listen = globalThis.addEventListener, events = {}, nodes = new Map();
	const get = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
	globalThis.document = { getElementById: get, createElement: () => new Element(), createTextNode: String };
	t.after(() => { globalThis.document = doc; });
	globalThis.addEventListener = (name, fn) => { events[name] = fn; };
	const input = new Input(new Element(), {});
	globalThis.addEventListener = listen;
	const sent = [], sounds = [];
	// The cover of an evolution hand (#692) runs on real time, so the tests own both clocks.
	const clock = { now: 1000, tick(ms) {
		for (; ms > 0; ms -= 10) { clock.now += Math.min(10, ms); t.mock.timers.tick(Math.min(10, ms)); }
	} };
	t.mock.timers.enable({ apis: ['setTimeout'] });
	t.mock.method(performance, 'now', () => clock.now);
	const net = { connected: true, send: m => sent.push(m) }, game = new Game(net);
	game.me = 1;
	game.begin(startMsg);
	const hud = new SmithyUI({ game, net, sound: { smithy: kind => sounds.push(kind) } });
	hud.start();
	input.setEnabled(true);
	input.onSmithy = action => hud.act(action);
	input.onDash = () => sent.push('dash');
	const key = (code, flags = {}) => events.keydown({ code, preventDefault() {}, ...flags });
	return { hud, game, get, sent, sounds, input, key, clock };
}

test('#672: the same bottom hand survives 57 queued levels and elapsed time, preserving focus and input', t => {
	const { hud, game, get, sent, key, input } = scene(t);
	hud.receive(idle);
	assert.equal(game.forgeLevels, true);
	assert.equal(hud.panel.hidden, true);
	hud.receive(first);
	assert.equal(hud.panel.parentNode, get('smithy-dock'));
	const buttons = get('smithy-options').children;
	assert.equal(buttons.length, 3);
	for (const [i, name] of ['Шнур', 'Пружина', 'Знамя'].entries()) {
		assert.ok(buttons[i].textContent.includes(name));
		assert.equal(buttons[i]['aria-keyshortcuts'], String(i + 1));
		assert.doesNotMatch(buttons[i].textContent, /Авто/);
	}
	assert.match(buttons[1].textContent, /20%/);
	buttons[1].focus();
	hud.receive(pile);
	hud.sync();
	assert.equal(get('smithy-options').children[1], document.activeElement);
	assert.match(get('smithy-phase').textContent, /2.*57/);
	assert.doesNotMatch(get('smithy-live').textContent, /сильнее|[Аа]вто|12%|\/8/);
	assert.equal(get('smithy-timer').hidden, true);
	assert.equal(get('smithy-gain').hidden, true);
	key('KeyW');
	key('Space', { target: { tagName: 'BUTTON', classList: { contains: cls => cls === 'smithy-action' } } });
	key('Digit2', { target: { tagName: 'INPUT' } });
	key('Digit2');
	key('Digit1');
	assert.equal(input.vector().y, -1);
	assert.deepEqual(sent, ['dash', { t: 'smithy', id: 'a', i: 1 }]);
	assert.deepEqual(game.smithy.items, []);
	hud.receive({ ...pile, items: ['spring'], stage: 1, pending: 57, choice: { id: 'b', options: ['blast', 'ice', 'pin'] }, reward: 'pick' });
	key('Digit2', { repeat: true });
	buttons[1].click();
	hud.receive(pile);
	assert.equal(sent.length, 2);
	assert.match(get('smithy-phase').textContent, /3.*56/);
	assert.match(get('smithy-gain').textContent, /Пружина/);
	key('Numpad1');
	assert.deepEqual(sent.at(-1), { t: 'smithy', id: 'b', i: 0 });
});

test('#672: T changes the current offer, R reads it only in solo, the previous ID cannot spend the new offer', t => {
	const { hud, game, get, sent, key } = scene(t);
	hud.receive(first);
	key('KeyR');
	assert.deepEqual(sent.pop(), { t: 'smithy-open', id: 'a', v: true });
	game.setPause(true, false, true);
	hud.pause();
	assert.match(get('smithy-read').textContent, /бой/);
	key('KeyT');
	assert.deepEqual(sent.pop(), { t: 'smithy', id: 'a', i: -1 });
	const alt = { ...first, choice: { id: 'b', options: ['fly', 'edge', 'width'] }, reward: null, rerolls: 2, rev: 3 };
	hud.receive(alt);
	hud.receive({ ...first, rev: 2 });
	assert.match(get('smithy-skip').textContent, /2/);
	assert.match(get('smithy-options').children[0].textContent, /Закроет.*Литая рукоять/);
	assert.equal(game.smithy.pending, 1);
	hud.receive({ ...alt, rev: 4, rerolls: 0, choice: { ...alt.choice, id: 'd' } });
	key('KeyT');
	assert.equal(sent.length, 0);
	assert.ok(get('smithy-skip').disabled || get('smithy-skip').hidden);
	key('Digit1');
	hud.failed(sent);
	assert.match(get('smithy-hint').textContent, /повторите/);
	key('Digit2');
	assert.equal(sent.length, 2);
});

test('#672: a co-op reconnect restores the queue silently, a fallen hero keeps the same hand and keys (#692)', t => {
	const { hud, game, get, sounds, key, sent } = scene(t, { ...start, players: [...start.players, { pid: 2, hero: 'knight' }] });
	const hand = { ...pile, reward: null };
	hud.receive(hand);
	assert.deepEqual(sounds, []);
	assert.equal(get('smithy-read').hidden, true);
	key('KeyR');
	const row = [];
	row[P.st] = 1;
	game.myRow = () => row;
	hud.sync();
	const ui = Object.assign(Object.create(UI.prototype), { smithy: hud, levelup: get('levelup') });
	ui.levelup.hidden = true;
	ui.syncOfferDowned(true, 0);
	assert.equal(get('hud-down-offer').hidden, false);
	assert.match(get('hud-down-offer').textContent, /выбирай карты · 1–3/);
	assert.equal(hud.panel.hidden, false);
	assert.match(get('smithy-phase').textContent, /57/);
	const buttons = get('smithy-options').children;
	row[P.st] = 0;
	hud.sync();
	ui.syncOfferDowned(false, 0);
	assert.equal(get('hud-down-offer').hidden, true);
	assert.equal(get('smithy-options').children, buttons, 'подъём не пересобирает тройку');
	row[P.st] = 1;
	hud.sync();
	key('Digit3');
	assert.deepEqual(sent, [{ t: 'smithy', id: 'a', i: 2 }]);
	hud.receive({ ...first, levels: false, tm: 820 });
	assert.equal(game.smithy, hand);
});

test('#499 подсказка рывка обновляется при получении Частокола', t => {
	const { hud, get } = scene(t);
	hud.receive({ ...idle, items: ['dash'], stage: 1, level: 2 });
	assert.doesNotMatch(get('hud-dash').title, /Частокол/);
	hud.receive({ ...idle, items: ['dash', 'spearmaidenFence'], stage: 2, level: 3 });
	assert.match(get('hud-dash').title, /Таранный рывок готов, Частокол заряжается/);
});

test('#672: per-rank movement, cooldown, spring, shield and banner follow the local build and snapshot', t => {
	const { hud, get, game } = scene(t);
	const items = ['boots', 'dash', 'boots', 'dash', 'flag', 'two', 'spring', 'spring'];
	const row = [];
	assert.equal(P.arsenal, 16);
	row[P.arsenal] = [2, 6, 1, 21, 33];
	game.myRow = () => row;
	hud.receive({ ...idle, items, stage: items.length, level: items.length + 1 });
	assert.equal(game.speedMul(), 1.16);
	assert.equal(game.dashCooldown(), specs('spearmaiden', gearOf(items)).dash);
	assert.match(get('hud-dash').title, /2,32/);
	const head = get('smithy-head');
	assert.match(head.textContent, /Пружина ×2/);
	assert.match(head.textContent, /2\/3/);
	assert.match(head.textContent, /6\/8/);
	assert.match(head.textContent, /[Оо]тойди/);
	row[P.arsenal] = [0, GUARD, 2, 21, 33];
	hud.sync();
	assert.match(head.textContent, /Щит готов/);
	assert.match(head.textContent, /Знамя бьёт врагов рядом/);
	game.begin({ ...start, forgeLevels: false });
	hud.start();
	hud.receive(first);
	assert.equal(game.speedMul(), 1);
	assert.equal(game.dashCooldown(), 2.8);
	assert.equal(hud.panel.hidden, true);
	game.begin({ ...start, ruleset: 'living' });
	assert.equal(game.forgeLevels, false);
});

test('#672: all hero-specific names, exclusions and repeated ranks work in the book and in combat', t => {
	const { hud, get, game } = scene(t);
	for (const hero of Object.keys(HEROES)) {
		game.begin({ ...start, players: [{ pid: 1, hero }] });
		hud.start();
		hud.lobby(true, hero, true, true);
		hud.receive({ ...first, items: ['cord', 'blast'], level: 4, stage: 2, choice: { id: 'c', options: ['teeth', 'special', 'spindle'] } });
		for (const id of ['teeth', 'special']) {
			assert.ok(get('smithy-book').textContent.includes(getName(id, hero)));
			assert.ok(get('smithy-options').textContent.includes(getName(id, hero)));
		}
		assert.doesNotMatch(get('smithy-book').textContent, /Восемь раз|Авто|12% к базовому/);
		assert.match(heroFacts(hero, true, false, true, true).join(' '), /кажд.*уров/i);
	}
	hud.receive({ ...first, items: ['cord', 'blast'], level: 4, stage: 2, rerolls: 2, choice: { id: 'd', options: ['spring', 'edge', 'blast'] } });
	assert.match(get('smithy-options').children[0].textContent, /20%.*Закроет.*Знамя/);
	assert.match(get('smithy-options').children[2].textContent, /Петарда ×2.*\+ Запал ?: метит соседей/);
	hud.lobby(true, hud.hero, true, false);
	assert.match(get('smithy-book').textContent, /Восемь раз/);
});

test('#672: history and sharing collapse repeated items without mistaking v94 cord and boots for new ones', t => {
	scene(t);
	const observer = globalThis.ResizeObserver;
	globalThis.ResizeObserver = class { observe() {} disconnect() {} };
	t.after(() => { globalThis.ResizeObserver = observer; });
	const drawn = [], context = new Proxy({
		createLinearGradient: () => ({ addColorStop() {} }),
		measureText: text => ({ width: text.length * 11 }),
		fillText: text => drawn.push(text),
	}, { get: (o, prop) => o[prop] ?? (() => {}) });
	document.createElement = () => Object.assign(new Element(), { getContext: () => context });
	const root = new Element();
	const p = { pid: 1, hero: 'ranger', name: 'Искра', heroName: 'Следопыт', level: 59, weapons: [['Ножи', 700, 100]] };
	const card = { id: 'test', mode: 'night', players: [p] };
	for (const [build, wanted] of [
		[{ levels: true, items: ['cord', 'teeth', 'boots', ...Array(55).fill('edge')], stage: 58 }, /Шнур.*Игольница.*Подковы.*Заточка ×55/],
		[{ items: ['cord', 'boots'], stage: 2 }, /Струна.*Шпоры/],
	]) {
		p.smithy = build;
		renderResults(root, card, 1);
		drawn.length = 0;
		resultsCanvas(card, () => '#fed');
		for (const text of [root.textContent, resultsText(card), drawn.join(' ')]) {
			assert.match(text, wanted);
			if (build.levels) assert.doesNotMatch(text, /58\/8|Струна|Шпоры/);
		}
	}
	// The four reworked cards of a run saved before #687 keep the words they had.
	const said = node => [node.title, ...[...(node.children ?? [])].map(said)].join(' ');
	for (const [moves, wanted] of [[undefined, /шаг вбок возвращал молот/], [2, /молот крутится/]]) {
		p.hero = 'smith';
		p.smithy = { levels: true, items: ['whirl'], stage: 1, moves };
		renderResults(root, card, 1);
		assert.match(said(root), wanted);
	}
	p.hero = 'ranger';
	p.smithy = { levels: true, items: ['cord'], stage: 1 };
	const small = resultsCanvas(card, () => '#fed');
	const items = ['cord', 'blast', 'spindle', 'edge', 'teeth', 'special', 'width', 'reach', 'dash', 'boots', 'ice', 'ash', 'hold'];
	p.smithy = { levels: true, items, stage: items.length };
	drawn.length = 0;
	const extended = resultsCanvas(card, () => '#fed');
	assert.ok(extended.height > small.height, 'allocate a second line for a large build');
	assert.match(drawn.join(' '), /Шнур.*Пристрелка/);
});

test('#672: real co-op messages and keyboard drain 29 queued upgrades, preserving the other hand', t => {
	const { hud, game, key, get, sounds, clock } = scene(t);
	let closed = 0;
	const room = new Room('RACK', (pid, msg) => {
		if (pid !== game.me || !msg) return;
		if (msg.t === 'start') {
			game.begin(msg);
			hud.start();
		} else if (msg.t === 'smithy') hud.receive(structuredClone(msg));
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('night');
	room.addPlayer(1, 'Искра', 'spearmaiden');
	room.addPlayer(2, 'Север', 'ranger');
	assert.ok(room.start());
	hud.net.send = msg => room.handle(1, msg);
	const h = room.heroes.get(1), other = room.heroes.get(2);
	for (let i = 0; i < 29; i++) {
		room.addXp(h, room.xpNeed(h));
		room.addXp(other, room.xpNeed(other));
	}
	const pending = game.smithy.choice.id, untouched = other.smithyChoice.id;
	assert.equal(game.smithy.pending, 29);
	assert.equal(sounds.length, 29);
	room.resync(1);
	assert.equal(sounds.length, 29);
	assert.equal(game.smithy.choice.id, pending);
	assert.match(get('smithy-phase').textContent, /28/);
	for (let i = 0; i < 29; i++) {
		const index = i === 0 ? 1 : i % 3;
		const selected = game.smithy.choice.options[index];
		assert.ok(get('smithy-options').children[index].textContent.includes(getName(selected, h.hero)));
		if (game.smithy.choice.options.some(id => evolutionCards[id])) {
			closed++;
			key('Digit' + (index + 1));
			assert.equal(game.smithy.pending, 29 - i);
			clock.tick(COVER.open);
		}
		key('Digit' + (index + 1));
		key('Digit' + (index + 1), { repeat: true });
		assert.equal(game.smithy.pending, 28 - i);
		assert.equal(game.smithy.picks.at(-1), selected);
		assert.equal(game.smithy.stage, i + 1);
		if (i === 0) {
			game.onSnapshot(room.snapshot());
			hud.sync();
			assert.deepEqual(game.myRow()[P.arsenal], [0, 0, 0, 0, 0]);
			assert.match(get('smithy-head').textContent, /Заряд 0\/2/);
		}
	}
	assert.ok(closed >= 4);
	assert.equal(hud.panel.hidden, true);
	assert.equal(game.smithy.choice, null);
	assert.deepEqual(game.smithy.items, h.smithy.items);
	assert.equal(other.smithyChoice.id, untouched);
	assert.equal(other.smithy.stage, 0);
	assert.equal(room.frozen, false);
});

test('#685 Weapon names, passives, attack cadence and targeting reach match this ruleset alone', () => {
	const facts = id => heroFacts(id, true, false, true, true).join(' ');
	assert.match(facts('smith'), /Молот на цепи.*вся цепь до руки/);
	assert.match(facts('knight'), /Первый шаг толкнёт/);
	assert.match(facts('herald'), /край каждой волны/);
	assert.doesNotMatch(facts('smith') + facts('herald'), /Хоровод|Ореол|кружат/);
	assert.match(heroFacts('smith', true, false, true, false).join(' '), /Хоровод/);
	assert.match(cardInfo('knight', {}, 'ratchet').note, /1,76 → 1,92/);
	assert.match(cardInfo('smith', {}, 'grip').note, /251 → 263/);
	assert.match(cardInfo('herald', { teeth: 1 }, 'grip').note, /228 → 240/);
});

test('#685 A fresh client recovers existing flask colours on a key without replaying splash effects', t => {
	const { game } = scene(t, { ...start, players: [{ pid: 1, hero: 'alchemist' }] });
	const decoder = new SnapshotDecoder();
	let msg;
	const room = new Room('DROP', (_pid, data, raw) => {
		if (data.t === 's') msg = JSON.parse(raw);
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Алхимик', 'alchemist');
	assert(room.start());
	const h = room.heroes.get(1);
	const ids = [5, 6, 7].map(zk => room.addPatch(h, h.x, h.y, 52, 1.65, 20, .43, room.srcOf('flask'), 0, 'mixture', 15, { zk }).id);
	room.snapshot();
	room.time = 1;
	room.snapshot();
	assert(!msg.zLooks);
	room.needKey.add(1);
	room.time = 1.1;
	room.snapshot();
	assert(msg.K);
	const decoded = decoder.decode(msg);
	assert(!decoded.fx.some(f => f[0] === 'zk'));
	assert.equal(game.zk.size, 0);
	game.onSnapshot(decoded);
	assert.deepEqual(ids.map(id => game.zk.get(id)), [5, 6, 7]);
});

test('#687 The states of a weapon come and go in any order, every hero keeps rendering', t => {
	const { game, hud } = scene(t);
	const row = [];
	row[P.st] = 0;
	game.myRow = () => row;
	for (const hero of ['smith', ...Object.keys(HEROES).filter(id => id !== 'smith')]) {
		const items = Object.keys(evolutionCards).filter(id => evolutionCards[id][1] === EVOLUTION && evolutionCards[id][7] === hero);
		game.begin({ ...start, players: [{ pid: 1, hero }] });
		hud.start();
		const idleRow = [0, 0, 0, 0, 0];
		row[P.arsenal] = idleRow;
		hud.receive({ ...idle, items, stage: items.length, level: items.length + 1 });
		const extraOnly = [...idleRow, 0, 0, 0, 0, 0];
		for (const state of [extraOnly, idleRow, [...idleRow, 0, 0, 0, 0], extraOnly]) {
			row[P.arsenal] = state;
			hud.sync();
			assert.equal(hud.badges.length, 3);
			assert(hud.badges.every(b => !b.value.textContent.match(/undefined|NaN/)));
		}
	}
});

test('#685 The small ready indicators follow only equipped moves and the local snapshot', t => {
	const { game, hud } = scene(t);
	const row = [];
	game.myRow = () => row;
	const scenes = [
		['ranger', ['focus'], [1, 21, 0], 'в цель'],
		['witch', ['sabbath', 'cackle'], [0, 0, 100, 1, 1, [1, 0], [1, 0]], 'копий 2/3'],
		['spearmaiden', ['ranks', 'spearmaidenFull'], [0, 100, [7, 0, 8], [], 0, 1], 'встань'],
		['spearmaiden', ['spearmaidenSweep', 'spearmaidenSecond'], [0, 0, [], [], 100, 0], 'развернись!'],
		['alchemist', ['quicksilver', 'gild'], [0, 2, [], [], []], 'золото'],
	];
	for (const [hero, items, state, expected] of scenes) {
		game.begin({ ...start, players: [{ pid: 1, hero }] });
		hud.start();
		row[P.x] = row[P.y] = 0;
		row[P.arsenal] = [0, 0, 0, 0, 0, 0, 0, 0, state];
		hud.receive({ ...idle, items, stage: items.length, level: items.length + 1 });
		hud.sync();
		assert.equal(hud.badges.length, 1);
		assert(hud.badges.some(b => b.value.textContent === expected), hero);
		row[P.arsenal] = [0, 0, 0, 0, 0];
		hud.sync();
		assert(hud.badges.every(b => b.value.textContent === ''));
	}
	hud.start();
	assert.deepEqual(hud.badges, []);
});

const evolved = { ...first, items: Array(7).fill('edge'), stage: 7, level: 12, pending: 4, reward: null, choice: { id: 'e', options: ['edge', 'ranks', 'spearmaidenSweep'] } };

test('#692: a burst of keys stops at the hand with an evolution, the first press after a silence picks it', t => {
	const { hud, sent, key, clock } = scene(t);
	hud.receive({ ...evolved, stage: 6, items: Array(6).fill('edge'), choice: { id: 'd', options: ['edge', 'width', 'grip'] } });
	key('Digit2');
	assert.deepEqual(sent.splice(0), [{ t: 'smithy', id: 'd', i: 1 }]);
	hud.receive(evolved);
	// The longest burst seen in live runs: 16 presses in 3.2 s, longer than any fixed lock.
	for (let i = 0; i < 16; i++) {
		clock.tick(200);
		key(['Digit2', 'Digit1', 'KeyT'][i % 3]);
	}
	assert.deepEqual(sent, []);
	// Holding the key neither picks nor prolongs the lock.
	clock.tick(COVER.quiet - 10);
	key('Digit2', { repeat: true });
	key('Digit2');
	assert.deepEqual(sent, []);
	clock.tick(COVER.quiet - 10);
	key('Digit2', { repeat: true });
	clock.tick(10);
	key('Digit2');
	key('Digit2');
	assert.deepEqual(sent, [{ t: 'smithy', id: 'e', i: 1 }]);
});

test('#692: a reconnect does not close the same evolution hand again', t => {
	const { hud, sent, key, clock } = scene(t);
	hud.receive(evolved);
	clock.tick(COVER.open + 50);
	hud.stop();
	hud.start();
	hud.receive(evolved);
	key('Digit2');
	assert.deepEqual(sent, [{ t: 'smithy', id: 'e', i: 1 }]);
});

test('#692: keys pressed while the page was frozen do not pick an evolution', t => {
	const { hud, sent, key, clock } = scene(t);
	hud.receive(evolved);
	// The browser delivers input before overdue timers.
	clock.now += 1500;
	for (let i = 0; i < 3; i++) key('Digit2');
	t.mock.timers.tick(50);
	key('Digit2');
	assert.deepEqual(sent, []);
	clock.tick(COVER.open);
	key('Digit2');
	assert.deepEqual(sent, [{ t: 'smithy', id: 'e', i: 1 }]);
});

test('#692: an evolution opens after 900 ms, a pause works at once and does not lock the same hand again', t => {
	const { hud, game, get, sent, key, clock } = scene(t);
	hud.receive(evolved);
	clock.tick(COVER.open - 1);
	get('smithy-options').children[1].click();
	assert.deepEqual(sent, []);
	key('KeyR');
	assert.deepEqual(sent.splice(0), [{ t: 'smithy-open', id: 'e', v: true }]);
	clock.tick(COVER.quiet);
	game.setPause(true, false, true);
	hud.pause();
	hud.receive({ ...evolved, level: 13, pending: 5 });
	get('smithy-options').children[1].click();
	assert.deepEqual(sent, [{ t: 'smithy', id: 'e', i: 1 }]);
});

test('#692: a hand without evolutions takes a key at once', t => {
	const { hud, sent, key } = scene(t);
	hud.receive({ ...evolved, choice: { id: 'p', options: ['edge', 'heart', 'width'] } });
	key('Digit1');
	assert.deepEqual(sent, [{ t: 'smithy', id: 'p', i: 0 }]);
});

test('#692: an evolution shows its movement and one line, after the pick the line stays for six seconds', t => {
	const { hud, get } = scene(t);
	hud.receive(evolved);
	const [plain, run, turn] = get('smithy-options').children;
	const find = (node, cls) => node.children.find(n => n.className === cls);
	assert.equal(find(plain, 'card-move'), undefined);
	assert.match(find(run, 'card-move').textContent, /Бег/);
	assert.match(find(turn, 'card-move').textContent, /Поворот/);
	assert.equal(find(run, 'card-brief').textContent, evolutionBriefs.ranks[1]);
	// The full text is in the same card for the pause and in the tooltip.
	const { body, note } = cardInfo('spearmaiden', {}, 'ranks');
	assert.equal(find(run, 'smithy-effect').textContent, body);
	assert.ok(run.title.includes(body) && run.title.includes(note));
	assert.match(get('smithy-live').textContent, /2 Эволюция Прорыв \(бег\)/);
	const taken = { ...evolved, tm: 20, items: [...evolved.items, 'ranks'], stage: 8, pending: 0, choice: null, reward: 'pick' };
	hud.receive(taken);
	assert.equal(hud.learn.hidden, false);
	assert.ok(hud.learn.textContent.includes(evolutionBriefs.ranks[1]));
	hud.receive({ ...taken, tm: 26, reward: null });
	assert.equal(hud.learn.hidden, true);
});

test('Пути оружия: настоящая тройка комнаты, повтор клавиши, старый ответ и история', t => {
	const { hud, game, get, sent, key, clock } = scene(t, { ...start, weaponPaths: true, players:[{pid:1,hero:'stormcaller'}] });
	const room = new Room('GRZA', (pid,m) => {
		if (pid === 1 && m.t === 'smithy') hud.receive(structuredClone(m));
	}, {smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1, 'Гроза', 'stormcaller');
	room.handle(1,{t:'weapon-paths',enabled:true});
	assert(room.start());
	const h = room.heroes.get(1);
	room.addXp(h,room.xpNeed(h));
	const old = structuredClone(game.smithy), options = get('smithy-options');
	assert.equal(options.children.length, 3);
	assert.equal(options.children[0].children[2].textContent, 'Цепная гроза');
	assert.match(options.children[0]['aria-label'], /Цепная гроза I/);
	assert.match(options.children[1]['aria-label'], /Раскат I/);
	assert(get('smithy-skip').hidden);
	game.bossHand = { id: 'boss' };
	hud.sync();
	assert(hud.panel.hidden);
	options.children[0].click();
	assert.equal(sent.length, 0);
	game.bossHand = null;
	hud.sync();
	assert.equal(hud.panel.hidden, false);
	key('Digit1',{repeat:true}); key('KeyT'); assert.equal(sent.length,0);
	key('Numpad1'); assert.equal(sent.length,1);
	h.hp = 5;
	room.handle(1,sent[0]);
	assert.equal(options.children[0].dataset.chosen, 'true');
	assert.equal(hud.panel.hidden, false);
	clock.tick(180);
	assert(hud.panel.hidden);
	assert.match(get('smithy-gain').textContent,/Цепная гроза I.*ОЗ/);
	hud.receive(old); assert(hud.panel.hidden);
	room.time += 2;
	while (h.level < 4) room.addXp(h,room.xpNeed(h));
	const next = h.smithyChoice;
	assert.notEqual(next.id, old.choice.id);
	options.children[2].click();
	key('Digit3');
	assert.equal(sent.length, 2);
	assert.deepEqual(sent[1], { t: 'smithy', id: next.id, i: 2 });
	room.handle(1, sent[1]);
	assert.equal(h.smithy.picks.at(-1), next.options[2]);
	clock.tick(180);
	assert(hud.panel.hidden);
	room.finish(false);
	assert.match(resultsText(room.overMsg.card),/Цепная гроза I/);
});

for (const hero of ['stormcaller','smith','herald']) test('Восемнадцать рисунков и подписей следующей ступени у ' + hero, t => {
	const warm = t.mock.method(sprites, 'warm');
	const { hud } = scene(t, { ...start, weaponPaths: true, players: [{pid:1,hero}] });
	assert.ok(warm.mock.calls.some(call => call.arguments[0] === 'cards:' + hero));
	const frames = new Set();
	for (const path of weaponPaths[hero]) for (const [i, [line]] of path.steps.entries()) {
		const option = hud.option({choice:{id:'card'}}, path.id + ':' + (i+1), 0);
		const art = option.children.find(n => n.className === 'path-card-art');
		assert.equal(art.style.backgroundImage, 'var(--path_cards_' + hero + ', none)');
		assert.equal(art.children[0].style.visibility, 'var(--path_cards_' + hero + '-icon, visible)');
		frames.add(art.style.backgroundPosition);
		assert.equal(option.title,line);
		const dots = option.children.find(n => n.className === 'path-rank');
		assert.deepEqual(dots.children.map(n => n.className), [0,1,2].map(n => n < i ? 'owned' : n === i ? 'next' : ''));
		assert([...line].length <= 40);
	}
	assert.equal(frames.size,18);
});

// Сообщения идут от настоящей комнаты к настоящей панели и обратно.
function duel(t) {
	const box = [], room = new Room('GIFT', (pid, msg) => { if (pid === 1) box.push(structuredClone(msg)); },
		{ smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Герой', 'spearmaiden');
	assert.ok(room.start());
	const view = scene(t), h = room.heroes.get(1);
	const deliver = () => { for (const msg of box.splice(0)) if (msg.t === 'smithy') view.hud.receive(msg); };
	const answer = () => { for (const msg of view.sent.splice(0)) room.handle(1, msg); deliver(); };
	room.addXp(h, 400);
	sendSmithy(room, h);
	deliver();
	return { ...view, room, h, box, deliver, answer };
}

test('Подаренный переброс доходит до панели, выбор и эволюция идут дальше', t => {
	const { room, h, hud, game, key, deliver, answer } = duel(t);
	room.handle(1, { t: 'evolution-ready' });
	deliver();
	room.eventSlots = new EventSlots(room);
	room.eventSlots.route = { id: 'seals', at: 0, done: 2, points: [] };
	room.eventSlots.finishRoute(true);
	assert.equal(h.rerolls, 4);
	deliver();
	assert.equal(game.smithy.rerolls, 4);
	const taken = h.smithy.picks.length;
	key('Digit2');
	answer();
	assert.equal(h.smithy.picks.length, taken + 1);
	assert.equal(hud.pending, null);
	assert.deepEqual(game.smithy.picks, h.smithy.picks);
	room.time = nextMoment(room, h);
	assert.equal(stepMoment(room, h), true);
	sendSmithy(room, h);
	deliver();
	assert.equal(game.smithy.flight.id, h.flight.id);
});

for (const lost of ['запрос', 'ответ']) test('Рука открывается без новых пакетов, карта берётся один раз, потерян ' + lost, t => {
	const { room, h, hud, game, key, sent, clock, deliver, box } = duel(t);
	const taken = h.smithy.picks.length;
	key('Digit1');
	const [first] = sent.splice(0);
	if (lost === 'ответ') {
		room.handle(1, first);
		assert.equal(h.smithy.picks.length, taken + 1);
		box.length = 0;
	}
	clock.tick(2900);
	key('Digit1');
	assert.deepEqual(sent, []);
	clock.tick(200);
	assert.equal(hud.pending, null);
	key('Digit1');
	const [again] = sent.splice(0);
	assert.deepEqual(again, first);
	room.handle(1, again);
	deliver();
	assert.equal(h.smithy.picks.length, taken + 1);
	assert.deepEqual(game.smithy.picks, h.smithy.picks);
	assert.equal(game.smithy.choice?.id, h.smithyChoice?.id);
	assert.equal(hud.pending, null);
});

test('Потерянный ответ на паузу в соло: повтор R приводит панель к паузе комнаты', t => {
	const { room, game, hud, key, sent, clock, box } = duel(t);
	key('KeyR');
	room.handle(1, sent.pop());
	assert.equal(room.frozen, true);
	box.length = 0;
	clock.tick(3100);
	key('KeyR');
	assert.equal(sent.length, 1);
	room.handle(1, sent.pop());
	const answer = box.findLast(m => m.t === 'pause');
	assert.equal(answer.on, true);
	game.setPause(answer.on, answer.menu, answer.smithy);
	hud.pause();
	assert.equal(game.smithyOpen, true);
	assert.equal(hud.pending, null);
});

test('Потерянный ответ на эволюцию: повтор возвращает состояние и не берёт вторую', t => {
	const { room, h, game, box, deliver } = duel(t);
	room.handle(1, { t: 'evolution-ready' });
	room.time = nextMoment(room, h);
	stepMoment(room, h);
	sendSmithy(room, h);
	deliver();
	const pick = { t: 'evolution-pick', id: h.flight.id, i: 0 };
	room.handle(1, pick);
	box.length = 0;
	const items = [...h.smithy.items];
	room.handle(1, pick);
	deliver();
	assert.deepEqual(h.smithy.items, items);
	assert.equal(game.smithy.flight, null);
	assert.deepEqual(game.smithy.items, items);
});

test('Срок прежнего запроса не отпускает следующий и не переживает остановку панели', t => {
	const { hud, key, answer, clock } = duel(t);
	key('Digit1');
	answer();
	clock.tick(2000);
	key('Digit1');
	const second = hud.pending;
	assert.ok(second);
	clock.tick(1500);
	assert.equal(hud.pending, second);
	hud.stop();
	clock.tick(3000);
	assert.equal(hud.pending, null);
});

test('Карты двух путей Рыцаря · шесть рисунков и выбор второй карты клавишей', t => {
	const { hud, key, sent } = scene(t, { ...start, players: [{pid:1, hero:'knight'}] });
	const room = new Room('CARD', (pid, m) => {
		if (pid === 1 && m.t === 'smithy') hud.receive(structuredClone(m));
	}, {smithy:true, forgeItems:true, forgeLevels:true});
	room.addPlayer(1, 'Герой', 'knight');
	assert.ok(room.start());
	const h = room.heroes.get(1);
	for (const [y, path] of ['cleave', 'longBlade'].entries()) for (let rank = 1; rank <= 3; rank++) {
		const option = hud.option({choice:{id:'step'}}, path + ':' + rank, 1);
		const art = option.children.find(n => n.className === 'path-card-art');
		assert.equal(art.style.backgroundSize, '300% 200%');
		assert.equal(art.style.backgroundPosition, (rank-1)*50 + '% ' + y*100 + '%');
		assert.equal(option['aria-keyshortcuts'], '2');
	}
	initPaths(room,h);
	room.addXp(h,room.xpNeed(h));
	const index = h.smithyChoice.options.indexOf('cleave:1');
	assert.equal(index,1);
	key('Digit2');
	assert.equal(sent.length,1);
	room.handle(1,sent[0]);
	assert.equal(h.smithy.paths.cleave,1);
});

for (const mouse of [false, true]) test('Алхимик · шесть карт и выбор ' + (mouse ? 'мышью' : 'клавишей'), t => {
	const { hud, key, get, sent } = scene(t, { ...start, players: [{pid:1, hero:'alchemist'}] });
	const room = new Room('CARD', (pid, m) => {
		if (pid === 1 && m.t === 'smithy') hud.receive(structuredClone(m));
	}, {smithy:true, forgeItems:true, forgeLevels:true});
	room.addPlayer(1, 'Герой', 'alchemist');
	room.handle(1, {t:'weapon-paths', enabled:true});
	assert.ok(room.start());
	const h = room.heroes.get(1);
	assert.ok(!h.pathDraft);
	for (const [row, path] of ['splashes','boiling'].entries()) for (let rank=1; rank<=3; rank++) {
		const button = hud.option({choice:{id:'step'}}, path + ':' + rank, 0);
		const art = button.children.find(c => c.className === 'path-card-art');
		assert.equal(art.style.backgroundSize, '300% 200%');
		assert.equal(art.style.backgroundPosition, (rank-1)*50 + '% ' + row*100 + '%');
		assert.match(art.style.backgroundImage, /path_cards_alchemist/);
		assert.equal(art.children[0].style.visibility, 'var(--path_cards_alchemist-icon, visible)');
	}
	initPaths(room,h);
	room.addXp(h,room.xpNeed(h));
	const path = mouse ? 'splashes' : 'boiling';
	const index = h.smithyChoice.options.indexOf(path+':1');
	assert.ok(index>=0);
	if (mouse) get('smithy-options').children[index].click();
	else key('Digit'+(index+1));
	assert.equal(sent.length,1);
	room.handle(1,sent[0]);
	assert.equal(h.smithy.paths[path],1);
});

for (const mouse of [false, true]) test('Следопыт · три карты Отскока и выбор ' + (mouse ? 'мышью' : 'клавишей'), t => {
	const { hud, key, get, sent } = scene(t, { ...start, players: [{pid:1, hero:'ranger'}] });
	const room = new Room('CARD', (pid, m) => {
		if (pid === 1 && m.t === 'smithy') hud.receive(structuredClone(m));
	}, {smithy:true, forgeItems:true, forgeLevels:true});
	room.addPlayer(1, 'Герой', 'ranger');
	room.handle(1, {t:'weapon-paths', enabled:true});
	assert.ok(room.start());
	const h = room.heroes.get(1);
	assert.ok(!h.pathDraft);
	const path='ricochet';
	for (let rank=1; rank<=3; rank++) {
		const button = hud.option({choice:{id:'step'}}, path + ':' + rank, 0);
		const art = button.children.find(c => c.className === 'path-card-art');
		assert.equal(art.style.backgroundSize, '300% 100%');
		assert.equal(art.style.backgroundPosition, (rank-1)*50 + '% 0%');
		assert.match(art.style.backgroundImage, /path_cards_ranger/);
		assert.equal(art.children[0].style.visibility, 'var(--path_cards_ranger-icon, visible)');
	}
	initPaths(room,h);
	room.addXp(h,room.xpNeed(h));
	const index = h.smithyChoice.options.indexOf(path+':1');
	assert.ok(index>=0);
	if (mouse) get('smithy-options').children[index].click();
	else key('Digit'+(index+1));
	assert.equal(sent.length,1);
	room.handle(1,sent[0]);
	assert.equal(h.smithy.paths[path],1);
});
