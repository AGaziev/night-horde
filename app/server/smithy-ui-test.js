import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { HEROES } from '../public/shared/content.js';
import { smithyEffect } from '../public/shared/smithy-weapons.js';
import { applySmithy, createSmithy, smithyOptions, SMITHY_NAMES, SMITHY_GEAR } from '../public/shared/smithy.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { UI } = await import('../public/js/ui.js');
const { heroFacts } = await import('../public/js/hero-stories.js');
const { renderBoard, renderOgBlock } = await import('../public/js/shop.js');
const { SmithyUI } = await import('../public/js/smithy.js');
const { renderResults, resultsText, resultsCanvas } = await import('../public/js/results.js');
hooks.deregister();

class Element {
	children = [];
	dataset = {};
	classList = { toggle() {}, add() {} };
	style = { setProperty() {} };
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

function fixture(t, hero = 'spearmaiden') {
	const old = globalThis.document;
	const nodes = {};
	const get = id => nodes[id] ??= new Element();
	globalThis.document = { getElementById: get, createElement: () => new Element() };
	t.after(() => { globalThis.document = old; });
	const sent = [], sounds = [];
	const net = { connected: true, send: m => sent.push(m) }, sound = { smithy: kind => sounds.push(kind) };
	const game = new Game(net);
	game.me = 1;
	const start = { smithy: true, players: [{ pid: 1, hero }] };
	game.begin(start);
	const hud = new SmithyUI({ game, net, sound });
	hud.start();
	const packet = (stage, index = 0, build = game.smithy) => {
		const options = smithyOptions(build, stage);
		const update = structuredClone(build);
		applySmithy(update, stage, options[index]);
		return { ...update, tm: 20 * stage, next: 20 * stage + 15, reward: 'forge', level: stage * 3,
			choice: { id: 'step-' + stage, options, index, until: 20 * stage + 12 } };
	};
	return { hud, game, net, get, sent, sounds, start, packet };
}

test('#662: all heroes see the applied property and each alternative in order without losing focus to the HUD', (t) => {
	for (const id of Object.keys(HEROES)) {
		const { hud, get, packet } = fixture(t, id);
		for (let stage = 1; stage <= 5; stage++) {
			const msg = packet(stage, 1);
			hud.receive(msg);
			const buttons = get('smithy-options').children;
			assert.equal(buttons.length, [4, 3, 2, 2, 2][stage - 1]);
			buttons.forEach((b, i) => {
				assert.equal(b['aria-pressed'], String(i === 1));
				assert.ok(b.textContent.includes(SMITHY_NAMES[msg.choice.options[i]]), b.textContent);
				assert.ok(b.textContent.length > SMITHY_NAMES[msg.choice.options[i]].length + 6);
			});
			assert.equal(document.activeElement, undefined);
			hud.receive({ ...msg, reward: 'level', tm: msg.tm + 1, level: msg.level + 1 });
			assert.equal(get('smithy-options').children[0], buttons[0], 'level-up keeps the button under the pointer');
		}
	}
});

test('#662: private choice has a single pending request, a failed POST permits retry and old actions cannot jump stages', t => {
	const { hud, get, sent, game, sounds, packet } = fixture(t);
	const m = packet(1);
	hud.receive(m);
	const old = get('smithy-options').children[1];
	for (const i of [-1, 4, NaN, 0.1, '1']) hud.act(i);
	hud.act(3);
	hud.act(2);
	assert.deepEqual(sent, [{ t: 'smithy', id: 'step-1', i: 3 }]);
	hud.failed([{}]);
	hud.act(3);
	assert.equal(sent.length, 1);
	hud.failed(sent);
	hud.act(1);
	assert.equal(sent.length, 2);
	const confirmed = { ...m, pair: ['sickle'], reward: 'pick', choice: null };
	hud.receive(confirmed);
	assert.equal(get('smithy-choices').hidden, true);
	hud.receive(m);
	assert.deepEqual(game.smithy.pair, ['sickle']);
	const next = packet(2);
	hud.receive(next);
	old.click({ detail: 1 });
	assert.equal(sent.length, 2);
	assert.match(get('smithy-options').textContent, /возврат/i);
	const now = next.choice.until;
	game.latest = () => ({ tm: now, p: [1] });
	hud.sync();
	hud.act(1);
	assert.equal(sent.length, 2);
	assert.equal(get('smithy-choices').hidden, true);
	assert.deepEqual(sounds, ['forge', 'pick', 'forge']);
});

test('#662: the live status reports a failed choice and stops offering keys when its window closes', t => {
	const { hud, game, get, sent, packet } = fixture(t);
	const live = get('smithy-live'), first = packet(1);
	hud.receive(first);
	assert.match(live.textContent, /Заменить цифрой/);
	hud.act(1);
	hud.failed(sent);
	assert.match(live.textContent, /Не отправлено.*повторите/i);
	hud.act(1);
	hud.receive({ ...first, pair: ['sickle'], reward: 'pick', choice: null });
	assert.match(live.textContent, /Серп —/);
	assert.doesNotMatch(live.textContent, /повторите|Заменить цифрой|истекло/i);
	const second = packet(2);
	hud.receive(second);
	hud.act(1);
	game.latest = () => ({ tm: second.choice.until, p: [1] });
	hud.failed(sent);
	assert.match(live.textContent, /Время выбора истекло.*Призма/);
	assert.doesNotMatch(live.textContent, /повторите|Заменить цифрой/i);
	const third = packet(3);
	hud.receive(third);
	hud.receive({ ...third, choice: null, reward: null, tm: third.choice.until });
	assert.match(live.textContent, /Время выбора истекло.*Охота/);
});

test('#662: solo reading pauses only on acknowledgement, the menu preserves the choice, reconnection is silent', t => {
	const { game, get, net, start, hud, sent, sounds, packet } = fixture(t);
	const msg = packet(1);
	hud.receive(msg);
	hud.act('read');
	assert.equal(game.frozen, false);
	assert.deepEqual(sent, [{ t: 'smithy-open', id: msg.choice.id, v: true }]);
	game.setPause(true, false, true);
	hud.pause();
	assert.match(get('smithy-read').textContent, /продолжить/i);
	game.begin({ ...start, paused: true, smithyOpen: true });
	hud.start();
	hud.receive({ ...msg, reward: null });
	assert.deepEqual(sounds, ['forge']);
	hud.act('read');
	assert.equal(sent[1].v, false);
	game.setPause(true, true);
	hud.pause();
	assert.equal(get('smithy-choices').parentNode, get('pause-smithy'));
	net.connected = false;
	hud.act(1);
	assert.equal(sent.length, 2);
	net.connected = true;
	hud.act(1);
	assert.equal(sent[2].i, 1);
	hud.receive({ ...msg, reward: 'pick', pair: ['sickle'], choice: null });
	assert.ok(game.menuPause);
	game.begin({ ...start, players: [...start.players, { pid: 2, hero: 'witch' }] });
	hud.start();
	hud.receive({ ...msg, reward: null });
	hud.act('read');
	assert.equal(sent.length, 3, 'no pause command from coop');
	assert.equal(get('smithy-read').hidden, true);
});

test('#664: подсказки после восстановления первого выбора оставляют рывок видимым', t => {
	const { game, get, start, hud, packet } = fixture(t);
	const first = packet(1, 1);
	game.begin({ ...start, paused: true, smithyOpen: true });
	hud.start();
	hud.receive({ ...first, reward: null });
	assert.equal(hud.panel.hidden, false);
	assert.equal(hud.panel.parentNode, get('hud-smithy'));

	const media = globalThis.matchMedia;
	globalThis.matchMedia = () => ({ matches: true });
	t.after(() => { globalThis.matchMedia = media; });
	document.querySelector = get;
	document.documentElement = get('root');
	// Геометрия раскрытого выбора при 1280×720 из #664.
	for (const [selector, bottom] of [['.hud-top', 501.5], ['.hud-center', 129], ['.hud-right', 89], ['hud-boss', 0]]) {
		Object.assign(get(selector), { closest: () => null, getClientRects: () => [{}], getBoundingClientRect: () => ({ bottom }) });
	}
	const ui = Object.assign(Object.create(UI.prototype), { smithy: hud, railObserver: {} });
	ui.placeRail();
	for (const height of [39, 56]) {
		const bottom = ui.railTop + 8 + height;
		assert.ok(bottom <= 518, `низ подсказки ${bottom} px, верх кнопки 518 px`);
	}
});

test('#662: finds, a late damage burst and the next step are visible without a card or key', t => {
	const { game, get, hud } = fixture(t);
	const initial = { ...createSmithy(), tm: 0, level: 1, choice: null, next: 20 };
	hud.receive(initial);
	assert.match(get('smithy-head').textContent, /00:20/);
	const build = { ...initial, stage: 5, pair: ['prism', 'sickle'], temper: 'prism',
		technique: 'hunt', mastery: 'reverse', gear: Object.keys(SMITHY_GEAR), next: null, tm: 400 };
	hud.receive({ ...build, reward: 'gear' });
	assert.match(get('smithy-head').textContent, /Призма.*→.*Серп/);
	assert.match(get('smithy-gain').textContent, /Удар/);
	hud.receive({ ...build, reward: 'burst', burstUntil: 409, heal: 21, level: 45, tm: 404 });
	assert.match(get('smithy-gain').textContent, /Точило/);
	assert.match(get('smithy-burst').textContent, /×1,5/);
	assert.match(get('smithy-burst').textContent, /\+21/);
	assert.equal(get('smithy-choices').hidden, true);
	game.stop();
	hud.stop();
	assert.equal(get('hud-smithy').hidden, true);
	assert.equal(get('smithy-gain').hidden, true);
	assert.equal(get('smithy-burst').hidden, true);
});

test('#662: boots remain readable for five active seconds across a burst, in either order, solo or together', t => {
	for (const coop of [false, true]) for (const gearFirst of [true, false]) {
		const { game, get, hud, start } = fixture(t);
		if (coop) {
			game.begin({ ...start, players: [...start.players, { pid: 2, hero: 'herald' }] });
			hud.start();
		}
		const burstAt = gearFirst ? 40.4 : 39.6;
		const msg = (tm, reward) => ({
			...createSmithy(), stage: 1, pair: ['prism'], choice: null, tm, reward,
			gear: tm >= 40 ? ['path'] : [], burstUntil: tm >= burstAt ? burstAt + 5 : 0,
			level: tm < burstAt ? 4 : reward === 'level' ? 6 : 5, next: tm < burstAt ? 77 : 74,
		});
		const advance = tm => { game.latest = () => ({ tm }); hud.sync(); };
		const note = get('smithy-gain'), timer = get('smithy-burst');
		const boots = () => get('smithy-head').children[0].children.find(n => n.className === 'smithy-gear').children[0];
		const rewards = [msg(40, 'gear'), msg(burstAt, 'burst')];
		if (!gearFirst) rewards.reverse();
		for (const m of rewards) hud.receive(m);
		for (const reward of [null, 'level', 'chest', 'caravan']) {
			if (reward) hud.receive(msg(40.7, reward));
			assert.equal(note.hidden, false);
			assert.match(note.textContent, /Сапоги.*10%/);
			assert.match(boots().title, /Сапоги/);
			assert.equal(timer.hidden, false);
			assert.match(timer.textContent, /×1,5.*[45] с/);
		}
		advance(44.3);
		assert.equal(note.hidden, false);
		assert.match(timer.textContent, gearFirst ? /2 с/ : /1 с/);
		advance(44.8);
		assert.equal(note.hidden, false);
		assert.equal(timer.hidden, !gearFirst);
		advance(45);
		assert.equal(note.hidden, true);
		assert.equal(timer.hidden, !gearFirst);
		advance(45.5);
		assert.equal(timer.hidden, true);
		assert.equal(note.hidden, true, 'no late reward replay');
		assert.match(boots().title, /Сапоги/);
	}
});

test('#662: reconnect recovers the remaining multiplier, with no second heal, sound or gear message', t => {
	const { game, get, hud, sounds } = fixture(t);
	hud.receive({ ...createSmithy(), tm: 43.1, reward: null, level: 5, burstUntil: 45, gear: ['path'] });
	assert.equal(get('smithy-gain').hidden, true);
	assert.equal(get('smithy-burst').textContent, 'Урон ×1,5 · 2 с');
	assert.deepEqual(sounds, []);
	game.latest = () => ({ tm: 45 });
	hud.sync();
	assert.equal(get('smithy-burst').hidden, true);
});

test('#662: a partner joining during the pause request leaves the number keys available', t => {
	const { game, get, hud, sent, packet } = fixture(t);
	hud.receive(packet(1));
	hud.act('read');
	game.solo = () => false;
	hud.sync();
	assert.equal(get('smithy-read').hidden, true);
	hud.act(2);
	assert.equal(sent[1]?.i, 2);
});

test('#662: the run itself determines the build on screen, in share text and in PNG, including after rollback', t => {
	fixture(t);
	const old = globalThis.ResizeObserver;
	globalThis.ResizeObserver = class { observe() {} disconnect() {} };
	t.after(() => { globalThis.ResizeObserver = old; });
	document.createTextNode = String;
	const drawn = [];
	const context = new Proxy({
		createLinearGradient: () => ({ addColorStop() {} }),
		fillText: text => drawn.push(text),
	}, { get: (o, prop) => o[prop] ?? (() => {}) });
	document.createElement = () => Object.assign(new Element(), { getContext: () => context });
	const root = new Element();
	const player = { pid: 1, hero: 'spearmaiden', name: 'Лиса', heroName: 'Копейщица', level: 38,
		weapons: [['Копьё', 3100, 100]], smithy: createSmithy() };
	const card = { id: 'archive', mode: 'night', players: [player] };
	const read = () => {
		renderResults(root, card, 1);
		drawn.length = 0;
		resultsCanvas(card, () => '#fed');
		return [root.textContent, resultsText(card), drawn.join(' ')];
	};
	for (const text of read()) {
		assert.match(text, /Копьё/);
		assert.doesNotMatch(text, /эволюци|артефакт/i);
	}
	player.smithy = { stage: 5, pair: ['sickle', 'prism'], technique: 'hunt', temper: 'prism', mastery: 'reverse', gear: ['path', 'guard', 'strike'] };
	for (const text of read()) {
		assert.match(text, /Серп → Призма/);
		assert.match(text, /Охота.*[Зз]акалка.*Призма.*Смена порядка/);
		assert.match(text, /Сапоги.*Кольчуга.*Точило/);
		assert.doesNotMatch(text, /эволюци|артефакт/i);
	}
	assert.match(root.textContent, /На возврате — три острия.*Три острия → к рукам/);
	player.smithy = { ...player.smithy, pair: ['prism', 'sickle'], temper: 'sickle', mastery: 'double' };
	assert.match(read()[0], /Три острия → к рукам/);
	player.smithy = { ...player.smithy, mastery: 'reverse' };
	assert.match(read()[0], /Два острия → к рукам.*На возврате — два острия/);
	delete player.smithy;
	player.weapons.push(['Клинок', 331, 10]);
	player.fused = [[60, 'Старый шар', 'evo'], [180, 'Буря', 'duo']];
	const [legacy] = read();
	assert.match(legacy, /Эволюции за забег.*Старый шар.*Клинок.*Связка.*Буря/);
	assert.doesNotMatch(legacy, /Кузня|Серп/);
});

test('#662: a tempered Prism has three branches in either position for every hero, including the delayed explosions', () => {
	for (const hero of Object.keys(HEROES)) {
		for (const other of ['sickle', 'frost', 'bomb']) {
			for (const pair of [['prism', other], [other, 'prism']]) {
				assert.match(smithyEffect(hero, pair), /дв[ае] /i);
				const hot = smithyEffect(hero, pair, true);
				assert.match(hot, /три /i);
				assert.doesNotMatch(hot, /дв[ае] /i);
				if (pair[1] === 'bomb') assert.match(hot, /три взрыва/);
			}
		}
	}
});

test('#662: changing the lobby rules changes the ranger hint and restores the old hero families on return', t => {
	fixture(t);
	const ui = Object.create(UI.prototype);
	ui.heroCards = new Map();
	ui.selectHero = () => {};
	ui.buildHeroCards('knight');
	for (const smithy of [true, false]) {
		ui.lastLobby = [{ smithy, players: [] }, 1];
		ui.setUnlocks(new Set(['knight', 'witch']), { knifeKills: 71 });
		const { card, cond } = ui.heroCards.get('ranger');
		assert.match(cond.textContent, /71\/600/);
		assert.match(cond.textContent, smithy ? /двумя свойствами/ : /ножами/);
		assert.match(card.title, smithy ? /двумя свойствами/ : /ножами/);
		const smith = heroFacts('smith', smithy).join(' ');
		assert.match(smith, smithy ? /следующий оборот/ : /карточка/);
		assert.match(smith, smithy ? /Молоты кружат/ : /Клинки кружат/);
		if (smithy) {
			assert.doesNotMatch(heroFacts('stormcaller', true).join(' '), /случайных/);
			assert.match(heroFacts('alchemist', true).join(' '), /в гущу/);
		}
		for (const id of Object.keys(HEROES)) {
			const facts = heroFacts(id, smithy).join(' ');
			assert.equal(facts.includes('Родное оружие:'), !smithy);
			if (smithy) assert.doesNotMatch(facts, /Кадила|карточк|перековк/);
		}
	}
});

test('#662: the optional book shows the current hero and both orders, then gives the matrix back to classic', t => {
	const { hud, get } = fixture(t);
	hud.lobby(true, 'spearmaiden');
	assert.equal(get('classic-book').hidden, true);
	assert.match(get('smithy-book').textContent, /Копьё.*Призма → Серп.*Серп → Призма.*На возврате — два острия/);
	hud.lobby(true, 'herald');
	assert.match(get('smithy-book').textContent, /Ореол.*волны/);
	hud.lobby(false, 'herald');
	assert.equal(get('classic-book').hidden, false);
	assert.equal(get('duo-book-count').hidden, false);
	assert.equal(get('smithy-book').hidden, true);
});

test('#666: при смене книги Кузня сохраняет фокус гостя с кнопкой «Закрыть» без id', t => {
	const { hud, get } = fixture(t);
	const classic = get('classic-book'), matrixButton = new Element();
	const close = new Element(), menu = get('camp-menu');
	document.getElementById = id => id === 'camp-book-close' ? null : get(id);
	get('camp-book-dialog').querySelector = selector => selector === 'form[method="dialog"] button' ? close : null;
	classic.append(matrixButton);
	// При скрытии предка браузер снимает фокус с его кнопки.
	Object.defineProperty(classic, 'hidden', { set(hidden) {
		if (hidden && classic.contains(document.activeElement)) document.activeElement = get('body');
	} });

	// После close() матрицы фокус вернулся на её кнопку внутри книги.
	for (const [before, after] of [[matrixButton, close], [close, close], [menu, menu]]) {
		hud.lobby(false, 'herald');
		before.focus();
		hud.lobby(true, 'herald', true, true);
		assert.ok(document.activeElement === after, 'Фокус после смены правил');
		assert.equal(get('smithy-book').hidden, false);
	}
});

test('#662: the shop, campfire and results describe weekday tasks under the same rules as the run', t => {
	fixture(t);
	const root = new Element();
	const slots = ['arsenal', 'duo', 'h_knives'].map((k, i) => ({ k, thr: { lunch: [4, 1, 150][i] }, prog: 0 }));
	const day = '2026-12-21';
	for (const smithy of [true, false]) {
		for (const compact of [false, true]) {
			renderBoard(root, { bud: { slots } }, { day, compact, smithy });
			assert.match(root.textContent, smithy ? /IV ступени ковки.*Соедини два свойства.*двумя свойствами/ : /связку/);
		}
		const win = { matchMedia: () => ({ matches: true }) };
		renderOgBlock(root, { n: 1, lines: [] }, { bud: { slots, done: [1] }, day, win, smithy });
		assert.match(root.textContent, smithy ? /Соедини два свойства/ : /связку/);
	}
});
