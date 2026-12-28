// Issue #143, client side: «Настройки сессии». The host gets the folded panel with every room setting, guests get one
// line of the room conditions and no picker; a changed line flashes once for guests; the lobby opens folded.
// Production modules run with browser-root imports and a minimal DOM, like map-client-test.js.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lobby-settings-client-'));
const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const oldObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, file) => JSON.stringify(new URL('../public/shared/' + file, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	class Node {
		constructor() {
			this.children = []; this.style = { setProperty() {}, removeProperty() {} }; this.dataset = {}; this.attributes = {}; this.listeners = {}; this.classes = new Set(); this.writes = 0;
			const classes = this.classes;
			this.classList = { add: c => classes.add(c), toggle(c, on = !classes.has(c)) { if (on) classes.add(c); else classes.delete(c); return on; }, contains: (c) => classes.has(c) };
		}
		set textContent(value) { this.text = value; this.children = []; this.writes++; }
		get textContent() { return (this.text ?? '') + this.children.map((n) => n.textContent).join(' '); }
		get childElementCount() { return this.children.length; }
		appendChild(child) { this.children.push(child); return child; }
		append(...children) { this.children.push(...children); }
		replaceChildren(...children) { this.text = ''; this.children = children; }
		setAttribute(key, value) { this.attributes[key] = value; }
		getAttribute(key) { return this.attributes[key] ?? null; }
		removeAttribute(key) { delete this.attributes[key]; }
		focus() { document.activeElement = this; }
		querySelectorAll() { return []; }
		querySelector() { return null; }
		contains(other) { return other === this || this.children.some((c) => c.contains?.(other)); }
		addEventListener(type, f) { this.listeners[type] = f; }
	}
	const nodes = new Map();
	const node = (id) => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: node, createElement: () => new Node(), addEventListener() {}, activeElement: null } });
	Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: class { observe() {} disconnect() {} } });
	const { UI, lobbyConditions } = await import(pathToFileURL(path.join(tmp, 'ui.js')));

	// The real lobby markup: every setting sits inside the panel, the personal picks stay outside.
	const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
	const panel = html.slice(html.indexOf('<details id="lobby-settings"'), html.indexOf('</details>'));
	for (const id of ['lobby-ruleset', 'lobby-pve-mode', 'lobby-mode', 'lobby-map', 'lobby-daily', 'lobby-open', 'lobby-late']) assert.ok(panel.includes(`id="${id}"`), `${id} is inside «Настройки сессии»`);
	for (const id of ['lobby-role-box', 'lobby-hero-box', 'lobby-players', 'lobby-ready']) assert.ok(!panel.includes(`id="${id}"`), `${id} stays outside the panel`);
	assert.match(panel, /<summary>[\s\S]*Настройки сессии/);
	assert.ok(!/<details id="lobby-settings"[^>]*\sopen/.test(html), 'the panel is folded in the markup');

	const ui = Object.create(UI.prototype);
	ui.selectHero = () => {}; ui.renderDuoBook = () => {}; ui.renderRole = () => {};
	const lobby = { code: 'ABCDEF', mode: 'night', map: 'mire', host: 1, dailySelected: false, daily: { name: 'Стеклянная ночь', description: 'Враги хрупкие, но быстрые.' },
		players: [{ pid: 1, name: 'Host', hero: 'witch' }, { pid: 2, name: 'Guest', hero: 'ranger' }] };
	const settings = node('lobby-settings'), line = node('lobby-conditions'), box = node('lobby-conditions-box'), note = node('lobby-conditions-note');
	const pickers = () => ['lobby-ruleset', 'lobby-mode', 'lobby-map'].flatMap((id) => node(id).children);

	// Host: the panel, folded until opened; its summary carries the same line.
	ui.renderLobby(lobby, 1);
	assert.equal(settings.hidden, false, 'the host sees «Настройки сессии»');
	assert.ok(!settings.open, 'folded by default');
	assert.equal(box.hidden, true, 'no separate line for the host');
	assert.equal(node('lobby-settings-conditions').textContent, 'Вместе против ночи · Полная ночь · 15 мин · Гиблая топь');
	assert.ok(pickers().length >= 6 && pickers().every((b) => !b.disabled), 'the host can still pick everything inside');
	settings.open = true;
	ui.renderLobby({ ...lobby, mode: 'lunch' }, 1);
	assert.equal(settings.open, true, 'a lobby update does not fold the panel under the host');
	ui.renderLobby({ ...lobby, startsAt: Date.now() + 60000 }, 1);
	assert.equal(settings.open, false, 'the countdown folds it');
	assert.ok(pickers().every((b) => b.disabled), 'and locks the choice');

	// Guest: one line, no picker on screen.
	ui.lastConditions = null;
	ui.renderLobby(lobby, 2);
	assert.equal(settings.hidden, true, 'a guest has no settings panel (and so no picker)');
	assert.equal(box.hidden, false);
	assert.equal(line.textContent, 'Вместе против ночи · Полная ночь · 15 мин · Гиблая топь');
	assert.equal(note.hidden, true, 'nothing else to read in a plain run');
	assert.ok(!line.classList.contains('lobby-conditions-changed'), 'the first line does not flash');
	const writes = line.writes;
	ui.renderLobby({ ...lobby, players: [...lobby.players, { pid: 3, name: 'Late', hero: 'knight' }] }, 2);
	assert.equal(line.writes, writes, 'a lobby update with the same conditions does not rewrite the live line');
	ui.renderLobby({ ...lobby, map: 'field' }, 2);
	assert.match(line.textContent, /Ночное поле$/, 'the host change reaches the guest line');
	assert.ok(line.classList.contains('lobby-conditions-changed'), 'and flashes it');

	// The Daily: its name in the line and its rule under it; the Daily always runs on the field.
	ui.renderLobby({ ...lobby, dailySelected: true }, 2);
	assert.equal(line.textContent, 'Вместе против ночи · Полная ночь · 15 мин · Ночное поле · Испытание дня: Стеклянная ночь');
	assert.equal(note.hidden, false);
	assert.ok(note.textContent.startsWith('Враги хрупкие, но быстрые. '), 'the Daily modifier first');
	// CEO review of PR #171: a guest must know before the start that the Daily gives no usual progress.
	assert.match(note.textContent, /обычный прогресс не начисляется/, 'the guest summary keeps the reward rule of the Daily');
	assert.match(note.textContent, /Отдельные рекорды и отметка за победу/);
	assert.equal(settings.hidden, true, 'still without the settings panel');
	assert.ok(pickers().every((b) => b.disabled), 'and without a usable picker');
	assert.equal(node('lobby-daily').disabled, true);
	ui.renderLobby({ ...lobby, dailySelected: false }, 2);
	assert.equal(note.hidden, true, 'the rule goes away with the Daily');

	// Horde: rules and length, then the boss and the win rule.
	const horde = { ...lobby, ruleset: 'horde', map: null, bossSchedule: { type: 'boss', at: 720 }, players: lobby.players.map((p, i) => ({ ...p, role: i ? 'hero' : 'director' })) };
	ui.renderLobby(horde, 2);
	assert.equal(line.textContent, 'Орда против героев · 15 мин');
	assert.match(note.textContent, /^Босс: Владыка ночи · 12:00 · герои побеждают/);
	assert.equal(lobbyConditions(horde), 'Орда против героев · 15 мин');

	// Host handover: the guest who became host gets the folded panel; the former host loses it.
	ui.renderLobby({ ...lobby, host: 2 }, 2);
	assert.equal(settings.hidden, false);
	assert.equal(box.hidden, true);
	ui.renderLobby({ ...lobby, host: 2 }, 1);
	assert.equal(settings.hidden, true);
	assert.equal(settings.open, false);

	// Entering the lobby folds the panel, re-rendering the lobby screen does not.
	ui.screens = { lobby: new Node(), game: new Node() };
	ui.hud = new Node();
	ui.resetCaravan = () => {}; ui.hideOffer = () => {};
	ui.screen = 'game';
	settings.open = true;
	ui.show('lobby');
	assert.equal(settings.open, false, 'back in the lobby — folded');
	settings.open = true;
	ui.show('lobby');
	assert.equal(settings.open, true, 'show() of the open lobby keeps the host where they are');
	// #133: open or closed room. The host toggles it in the panel; guests read it in the conditions line;
	// the menu list keeps a closed room visible but without a «Войти» button to press.
	ui.lastConditions = null;
	const open = node('lobby-open');
	ui.renderLobby(lobby, 1);
	assert.equal(open.checked, true, 'open by default, also for a server that sends no flag');
	assert.equal(open.disabled, false, 'the host can close it');
	assert.match(node('lobby-open-hint').textContent, /Войти может любой/);
	ui.renderLobby({ ...lobby, open: false }, 1);
	assert.equal(open.checked, false);
	assert.match(node('lobby-open-hint').textContent, /не войдут ни в лобби, ни в забег/);
	assert.equal(node('lobby-settings-conditions').textContent, 'Вместе против ночи · Полная ночь · 15 мин · Гиблая топь · Закрытая комната');
	ui.renderLobby(lobby, 2);
	ui.renderLobby({ ...lobby, open: false }, 2);
	assert.equal(line.textContent, 'Вместе против ночи · Полная ночь · 15 мин · Гиблая топь · Закрытая комната', 'the guest reads it');
	assert.ok(line.classList.contains('lobby-conditions-changed'), 'and the change flashes');
	assert.equal(open.disabled, true, 'a guest cannot toggle it');
	assert.equal(lobbyConditions({ ...horde, open: false }), 'Орда против героев · 15 мин · Закрытая комната');
	const living = { ...lobby, ruleset: 'living' };
	assert.equal(lobbyConditions(living), 'Орда 2.0 · 15 мин');
	ui.renderRooms([living], () => {});
	assert.match(node('menu-rooms').children[0].textContent, /Орда 2\.0 · 15 мин/);
	const joined = [];
	ui.renderRooms([{ code: 'OPEN', host: 'A', players: 1, mode: 'night', map: 'field' }, { code: 'SHUT', host: 'B', players: 1, mode: 'night', map: 'field', open: false }], (c) => joined.push(c));
	const [openRow, shutRow] = node('menu-rooms').children;
	const button = (row) => row.children.at(-1);
	assert.equal(button(openRow).disabled, false, 'an open room (or an old server without the flag) keeps «Войти»');
	assert.equal(button(shutRow).disabled, true, 'a closed room cannot be entered from the list');
	assert.equal(button(shutRow).textContent, 'Закрыта');
	assert.ok(shutRow.textContent.includes('Закрытая комната'), 'and says why');
	button(openRow).listeners.click();
	assert.deepEqual(joined, ['OPEN']);

	// #134: joining the running game. The host toggles it; guests read only a forbidden entry in the line;
	// the Horde never takes latecomers, so the toggle is hidden there.
	ui.lastConditions = null;
	const late = node('lobby-late'), lateBox = node('lobby-late-box'), lateHint = node('lobby-late-hint');
	ui.renderLobby(lobby, 1);
	assert.equal(late.checked, true, 'allowed by default, also for a server that sends no flag');
	assert.equal(late.disabled, false);
	assert.equal(lateBox.hidden, false);
	assert.match(lateHint.textContent, /до последней трети забега/);
	assert.equal(node('lobby-settings-conditions').textContent, 'Вместе против ночи · Полная ночь · 15 мин · Гиблая топь', 'the default line is unchanged');
	const openHint = lateHint.textContent;
	assert.match(openHint, /^Опоздавшие входят /);
	ui.renderLobby({ ...lobby, open: false, lateJoin: true }, 1);
	assert.match(lateHint.textContent, /только приглашённые к этому старту/i);
	assert.match(lateHint.textContent, /до последней трети забега/);
	assert.equal(late.disabled, false);
	ui.renderLobby({ ...lobby, open: true }, 1);
	assert.equal(lateHint.textContent, openHint);
	ui.renderLobby({ ...lobby, open: false, lateJoin: false }, 1);
	assert.match(lateHint.textContent, /После старта новые игроки не войдут/);
	ui.renderLobby({ ...lobby, open: false, dailySelected: true }, 1);
	assert.match(lateHint.textContent, /В испытание дня после старта не войти/);
	ui.renderLobby({ ...lobby, lateJoin: false }, 1);
	assert.equal(late.checked, false);
	assert.match(lateHint.textContent, /В лобби заходят как обычно/);
	ui.renderLobby({ ...lobby, dailySelected: true }, 1);
	assert.match(lateHint.textContent, /В испытание дня после старта не войти/);
	ui.renderLobby(lobby, 2);
	ui.renderLobby({ ...lobby, lateJoin: false }, 2);
	assert.equal(line.textContent, 'Вместе против ночи · Полная ночь · 15 мин · Гиблая топь · Вход после старта закрыт', 'the guest reads it');
	assert.ok(line.classList.contains('lobby-conditions-changed'), 'and the change flashes');
	assert.equal(late.disabled, true, 'a guest cannot toggle it');
	ui.renderLobby({ ...horde, lateJoin: false }, 1);
	assert.equal(lateBox.hidden, true, 'no toggle in the Horde');
	assert.equal(lobbyConditions({ ...horde, lateJoin: false }), 'Орда против героев · 15 мин', 'the Horde line stays as it is');

	// Both doors shut: the line names the closed room first, then the closed run.
	assert.equal(lobbyConditions({ ...lobby, open: false, lateJoin: false }), 'Вместе против ночи · Полная ночь · 15 мин · Гиблая топь · Закрытая комната · Вход после старта закрыт');

	// #531. Один раз открываем условия у гостя и применяем снимки лобби от хоста.
	const { setupCamp } = await import(pathToFileURL(path.join(tmp, 'camp.js')));
	const root = node('screen-lobby'), conds = node('camp-conds');
	root.querySelector = s => ['.camp-cu-shop', '.camp-cu-story'].includes(s) ? node(s) : null;
	node('camp-pick').hidden = true;
	const camp = setupCamp({ doc: document, win: {
		innerWidth: 1280, innerHeight: 720, performance, matchMedia: q => ({ matches: q.includes('reduced-motion') }),
	} });
	function render(map, mode) {
		const snapshot = { ...lobby, map, mode };
		ui.renderLobby(snapshot, 2);
		camp.render(snapshot, 2);
	}
	const trigger = () => conds.children[0];
	render('field', 'night');
	trigger().listeners.click();
	const dialog = root.children.find(n => n.attributes.role === 'dialog');
	const [content, close] = dialog.children;
	const night = 'Полная ночь · 15 мин', lunch = 'Обед · 10 мин';
	function check(mode, map) {
		assert.equal(dialog.hidden, false);
		assert.equal(line.textContent, 'Вместе против ночи · ' + mode + ' · ' + map);
		assert.deepEqual(trigger().title.split('\n'), ['Условия комнаты', mode, map]);
		assert.deepEqual(content.children.map(n => n.textContent), trigger().title.split('\n'));
	}
	check(night, 'Ночное поле');
	assert.equal(document.activeElement, dialog);
	close.focus();
	for (const [map, mode, mapName, modeName] of [
		['mire', 'night', 'Гиблая топь', night], ['mire', 'lunch', 'Гиблая топь', lunch],
		['field', 'lunch', 'Ночное поле', lunch], ['field', 'night', 'Ночное поле', night],
	]) {
		render(map, mode);
		check(modeName, mapName);
		assert.equal(document.activeElement, close);
		assert.equal(trigger().attributes['aria-expanded'], 'true');
	}
	close.listeners.click();
	assert.equal(dialog.hidden, true);
	assert.equal(document.activeElement, trigger());
	assert.equal(trigger().attributes['aria-expanded'], 'false');

	trigger().listeners.click();
	camp.render({ ...lobby, host: 2 }, 2);
	assert.equal(dialog.hidden, true);
	assert.equal(document.activeElement, trigger());
	assert.equal(trigger().getAttribute('aria-controls'), 'lobby-settings');

	// #179. При отсчёте кнопка карты исчезает, а кнопка настроек перерисовывается.
	settings.append(node('lobby-map'));
	conds.querySelector = selector => selector === 'button' ? trigger() : null;
	function renderHost(snapshot) {
		ui.renderLobby(snapshot, 1);
		camp.render(snapshot, 1);
	}
	const countdown = { ...lobby, startsAt: Date.now() + 60000 };
	renderHost(lobby);
	trigger().listeners.click();
	assert.equal(settings.open, true);
	node('lobby-map').children[0].focus();
	renderHost(countdown);
	assert.equal(settings.open, false);
	assert.equal(trigger().getAttribute('aria-expanded'), 'false');
	assert.ok(document.activeElement === trigger(), 'после отсчёта фокус переходит с карты на кнопку настроек');

	renderHost(lobby);
	trigger().listeners.click();
	assert.equal(settings.open, true);
	const menu = node('camp-menu');
	menu.focus();
	renderHost(countdown);
	assert.equal(settings.open, false);
	assert.ok(document.activeElement === menu, 'при сворачивании фокус вне панели остаётся на месте');

	console.log('lobby settings client: open/closed room (#133), late join toggle (#134) and both, host panel folded/kept open/folded by countdown and entry, guest line without pickers, live line only on change with a flash, Daily, Horde, host handover: OK');
} finally {
	if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument); else delete globalThis.document;
	if (oldObserver) Object.defineProperty(globalThis, 'ResizeObserver', oldObserver); else delete globalThis.ResizeObserver;
	fs.rmSync(tmp, { recursive: true, force: true });
}
