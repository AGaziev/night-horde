import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { itemButtonState } from '../public/js/item-button.js';
import { RELICS } from '../public/shared/content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { UI } = await import('../public/js/ui.js');
hooks.deregister();

const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const bindRel = new Function('net', 'game', 'RELICS', main.slice(main.indexOf("net.on('rel',"), main.indexOf('\n});', main.indexOf("net.on('rel',")) + 4));
const buttonCode = main.slice(main.indexOf('function updateItemButton()'), main.indexOf('\nlet last = performance.now()'));
const bindButton = new Function('game', 'ui', '$', 'RELICS', 'itemButtonState', 'atlasIcon', 'touchOnly', 'shortPortrait', 'shortLandscape',
	buttonCode + '\nreturn updateItemButton;');

function scene(t) {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const button = {
		dataset: {}, style: {}, replaceChildren(icon, text) { this.icon = icon; this.lastChild = text; },
		get textContent() { return this.icon.textContent + this.lastChild.data; },
		setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; },
	};
	const notices = [];
	const elements = {
		'hud-item': button, 'hud-dash': { getBoundingClientRect: () => ({ width: 0 }) },
		toasts: { children: notices, appendChild: n => notices.push(n) },
	};
	const $ = id => elements[id];
	globalThis.document = { getElementById: $, createElement: () => ({ setAttribute() {} }), createTextNode: data => ({ data }) };
	t.after(() => { delete globalThis.document; });
	const sent = [];
	const game = new Game({ send: msg => sent.push(msg) });
	const start = (mobilityRun = 'round') => game.begin({ mobilityRun });
	start();
	let receive;
	bindRel({ on: (_, handler) => { receive = handler; } }, game, RELICS);
	const desktop = { matches: false };
	const frame = bindButton(game, Object.create(UI.prototype), $, RELICS, itemButtonState, icon => icon, desktop, desktop, desktop);
	return {
		button, notices, sent, game, start, frame,
		rel(time, ready) { receive({ ids: ['horn'], ready: { horn: ready }, time }); },
		snap(tm) { game.snaps.push({ tm, pMap: new Map() }); },
	};
}

const message = RELICS.horn.icon + ' Боевой рог: можно применить';

test('Одна перезарядка — один видимый тост в live-регионе, предмет снова применяется', t => {
	const s = scene(t);
	assert.match(html, /<div\b(?=[^>]*\bid="toasts")(?=[^>]*\baria-live="polite")[^>]*>/);
	s.snap(20); s.rel(20, 20); s.frame();
	assert.equal(s.notices.length, 0);
	assert.equal(s.game.useRelic(), true);
	s.rel(20, 20 + RELICS.horn.cd); s.frame();
	assert.equal(s.button.disabled, true);
	assert.equal(s.game.useRelic(), false);
	s.snap(20 + RELICS.horn.cd);
	s.frame(); s.frame();
	assert.deepEqual(s.notices.map(n => n.textContent), [message]);
	assert.equal(s.button.textContent, RELICS.horn.icon + ' Боевой рог · F');
	assert.equal(s.button['aria-label'], 'Боевой рог: можно применить, клавиша F');
	assert.equal(s.game.useRelic(), true);
	assert.deepEqual(s.sent, [{ t: 'use' }, { t: 'use' }]);
});

test('Повторная выдача уже готового пояса до первого снимка не повторяет объявление', t => {
	const s = scene(t);
	s.snap(20); s.rel(20, 40); s.frame();
	s.snap(40); s.frame();
	assert.equal(s.notices.length, 1);
	s.start(); s.rel(45, 40); s.frame(); // resync: start, rel, кадр HUD, затем первый снимок.
	s.snap(45); s.frame();
	assert.deepEqual(s.notices.map(n => n.textContent), [message]);
});

test('Возврат за секунду до конца перезарядки объявляет готовность один раз', t => {
	const s = scene(t);
	s.rel(39, 40); s.snap(39); s.frame();
	assert.equal(s.notices.length, 0);
	s.snap(40); s.frame(); s.frame();
	assert.deepEqual(s.notices.map(n => n.textContent), [message]);
});

test('После получения готового предмета округление времени пояса не создаёт перезарядку', t => {
	const s = scene(t);
	s.rel(45.123, 45.1234); s.frame();
	assert.equal(s.button.disabled, false);
	s.snap(45.2); s.frame();
	assert.deepEqual(s.notices, []);
});

test('Перезарядка между кадрами HUD всё равно объявляется', t => {
	const s = scene(t);
	s.snap(20); s.rel(20, 40);
	s.snap(42); s.rel(42, 40); s.frame(); s.frame();
	assert.deepEqual(s.notices.map(n => n.textContent), [message]);
});

test('Готовность во время разрыва связи объявляется при возврате в тот же забег', t => {
	const s = scene(t);
	s.snap(20); s.rel(20, 40); s.frame();
	s.start(); s.rel(45, 40); s.snap(45); s.frame(); s.frame();
	assert.deepEqual(s.notices.map(n => n.textContent), [message]);
});

test('Новый забег не наследует ожидание объявления для такого же предмета', t => {
	const s = scene(t);
	s.snap(20); s.rel(20, 40); s.frame();
	s.start('next'); s.rel(0, 0); s.snap(0); s.frame();
	assert.deepEqual(s.notices, []);
});

test('Ответ на применение потерян: новый срок в том же забеге даёт одно объявление', t => {
	const s = scene(t);
	s.snap(12); s.rel(12, 12); s.frame();
	assert.equal(s.game.useRelic(), true);
	const ready = 12 + RELICS.horn.cd;
	s.start(); s.rel(ready + 1, ready); s.frame();
	assert.equal(s.button.disabled, false);
	s.snap(ready + 1); s.frame();
	s.start(); s.rel(ready + 2, ready); s.frame();
	assert.deepEqual(s.notices.map(n => n.textContent), [message]);
});

test('Если срок после команды не изменился, возврат не объявляет готовность', t => {
	const s = scene(t);
	s.snap(12); s.rel(12, 12); s.frame();
	assert.equal(s.game.useRelic(), true);
	s.start(); s.rel(43, 12); s.frame();
	assert.equal(s.button.disabled, false);
	assert.deepEqual(s.notices, []);
});
