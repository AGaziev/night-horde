import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { placeTip, setupTips } from '../public/js/camp-tips.js';

// #486: every icon of the lobby is Codex's art and has one caption; the look is checked by pm/lobby-icons-browser.mjs.
const read = (p) => fs.readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
const html = read('index.html'), css = read('camp.css') + read('camp-tips.css');
const key = JSON.parse(read('sprites/ui_key.json'));
const keys = [...key.ui_icons.keys, ...key.ui_icons_lobby.keys];
const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });

test('no icon of the lobby is drawn by code, each one has a cell in a sheet', () => {
	assert.doesNotMatch(css, /--tmp-|data:image\/svg/);
	for (const name of ['ui_icons', 'ui_icons_lobby']) assert.equal(key[name].keys.length, key[name].frames, name);
	assert.equal(new Set(keys).size, keys.length);
	const used = [...css.matchAll(/var\(--ui-icon-([a-z-]+)/g)].map((m) => m[1].replace(/-/g, '_'));
	assert.ok(used.length >= 12);
	for (const id of used) assert.ok(keys.includes(id), id);
	const shown = [html, read('js/camp.js'), read('js/ui.js')].join('\n').matchAll(/data-ui-icon="([a-z]+)"|dataset\.uiIcon = '([a-z]+)'/g);
	for (const [, a, b] of shown) assert.match(css, new RegExp(`\\[data-ui-icon='${a ?? b}'\\]`), a ?? b);
});

test('a button that is only an icon is named by its caption', () => {
	const buttons = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0])
		.filter((b) => /data-ui-icon|class="(snd-btn|chat-toggle|chat-close|chat-send)/.test(b));
	assert.equal(buttons.length, 7);
	for (const b of buttons) {
		const title = / title="([^"]+)"/.exec(b)?.[1];
		assert.ok(title, b);
		assert.equal(/aria-label="([^"]+)"/.exec(b)?.[1], title);
	}
});

test('the caption stays in the window and off the neighbours', () => {
	const at = (o, w, h, blocks, host) => { const { left, top } = placeTip(o, w, h, 1280, 720, blocks, host); return { left, top }; };
	assert.deepEqual(at(box(600, 400, 40, 40), 100, 30), { left: 570, top: 362 }, 'above');
	assert.deepEqual(at(box(600, 10, 40, 40), 100, 30), { left: 570, top: 58 }, 'below at the top edge');
	assert.deepEqual(at(box(600, 400, 40, 40), 100, 30, [box(560, 350, 120, 40)]), { left: 570, top: 448 }, 'below a neighbour');
	assert.deepEqual(at(box(6, 300, 40, 40), 100, 30, [box(6, 256, 40, 40), box(6, 344, 40, 40)]), { left: 54, top: 305 }, 'beside a column');
	assert.equal(at(box(1240, 400, 40, 40), 200, 30).left, 1072, 'not past the right edge');
	assert.deepEqual(at(box(750, 610, 90, 98), 320, 50, [box(652, 610, 90, 98), box(850, 200, 380, 510)]), { left: 520, top: 552 }, 'away from an open panel');
});

test('the caption makes way for the players at the fire (1280×720)', () => {
	const settings = box(264, 4, 278, 52), above = box(455, 66, 110, 163), left = box(248, 54, 128, 193);
	const put = (blocks, o = settings, w = 280, h = 104) => placeTip(o, w, h, 1280, 720, blocks, settings);
	assert.deepEqual(put([]), { left: 263, top: 64, far: 0 }, 'an empty camp: under the button');
	const { left: x, top: y } = put([above, left]);
	assert.ok(x >= 565 && x <= 580 && y === 8, `beside the button and past the player of the upper place: ${x} ${y}`);
	const lock = put([above, left], box(502, 14, 32, 32), 161, 26);
	assert.ok(lock.left >= settings.right, 'an icon inside a button leaves the whole button seen');
	const plate = box(214, 528, 172, 53), card = box(263, 610, 92, 98);
	assert.equal(placeTip(card, 471, 28, 1280, 720, [plate, box(165, 610, 92, 98), box(361, 610, 92, 98)]).top, 581, 'one line stands between a plate and the hero cards');
	assert.equal(placeTip(box(600, 300, 40, 40), 100, 30, 1280, 720, [box(0, 0, 1280, 720)]).far, Infinity, 'no free ground is told');
	const source = read('js/camp-tips.js');
	assert.match(source, /\.camp-seat:not\(\.camp-seat-empty\) :is\(\.camp-body > \*, \.camp-ring, \.camp-plate, \.camp-note\)/);
});

// A lobby of three nested elements: just enough DOM for the events of the captions.
function stand() {
	const listeners = {}, timers = new Map();
	let id = 0, now = 0;
	const node = (parent, attrs = {}) => ({
		attrs: { ...attrs }, parentElement: parent, isConnected: true, seen: true, style: {}, offsetWidth: 80, offsetHeight: 30, open: false,
		classList: { contains: () => false },
		getAttribute(n) { return this.attrs[n] ?? null; }, setAttribute(n, v) { this.attrs[n] = v; },
		hasAttribute(n) { return n in this.attrs; }, removeAttribute(n) { delete this.attrs[n]; },
		contains(n) { for (; n; n = n.parentElement) if (n === this) return true; return false; },
		closest(sel) { return sel.startsWith('#screen-lobby') && root.contains(this) ? root : null; },
		matches(sel) { return sel === ':popover-open' ? this.open : sel === ':focus-visible'; },
		checkVisibility() { return this.seen; }, showPopover() { this.open = true; }, hidePopover() { this.open = false; },
		getBoundingClientRect: () => box(600, 400, 40, 40), append(n) { n.parentElement = this; this.child = n; },
	});
	const root = node(null);
	root.hidden = false;
	const row = node(root, { title: 'Настройки комнаты: Закрытая комната' }), lock = node(row, { title: 'Закрытая комната' }), ground = node(root);
	const doc = {
		documentElement: { addEventListener() {} }, getElementById: () => root, createElement: () => node(null), querySelectorAll: () => [],
		addEventListener: (t, f) => (listeners[t] ??= []).push(f),
	};
	const add = (fn, ms, every) => { timers.set(++id, { fn, at: now + ms, every: every && ms }); return id; };
	const win = {
		innerWidth: 1280, innerHeight: 720, performance: { now: () => now }, setTimeout: (f, ms) => add(f, ms), setInterval: (f, ms) => add(f, ms, true),
		clearTimeout: (i) => timers.delete(i), clearInterval: (i) => timers.delete(i),
	};
	setupTips({ doc, win });
	return {
		root, row, lock, ground, tip: root.child,
		fire: (type, target, more = {}) => { for (const f of listeners[type]) f({ target, pointerType: 'mouse', ...more }); },
		pass(ms) {
			for (const end = now + ms; now < end; now += 50) for (const [i, t] of [...timers]) {
				if (!timers.has(i) || t.at > now + 50) continue;
				if (t.every) t.at += t.every; else timers.delete(i);
				t.fn();
			}
		},
	};
}

test('hover: one caption after a pause, the title of the browser is borrowed and given back', () => {
	const s = stand();
	s.fire('pointerover', s.lock);
	assert.ok(!s.tip.open && !('title' in s.lock.attrs) && !('title' in s.row.attrs), 'neither the icon nor its button speaks twice');
	s.pass(450);
	assert.ok(s.tip.open);
	assert.equal(s.tip.textContent, 'Закрытая комната');
	s.fire('pointerover', s.row);
	assert.equal(s.tip.textContent, 'Настройки комнаты: Закрытая комната', 'the next one answers at once');
	assert.ok(s.tip.open);
	s.fire('pointerover', s.ground);
	assert.ok(!s.tip.open);
	assert.deepEqual([s.row.attrs.title, s.lock.attrs.title], ['Настройки комнаты: Закрытая комната', 'Закрытая комната']);
});

test('focus shows the caption at once, Esc and a press put it away', () => {
	const s = stand();
	s.fire('focusin', s.row);
	assert.ok(s.tip.open);
	s.fire('pointerover', s.ground);
	assert.ok(s.tip.open, 'the pointer on empty ground does not take it');
	s.fire('keydown', s.row, { key: 'Escape' });
	assert.ok(!s.tip.open);
	s.fire('focusout', s.row);
	s.fire('focusin', s.row);
	s.fire('pointerdown', s.row);
	assert.ok(!s.tip.open);
});

test('a redraw under a still pointer: new words are taken, a gone element is let go', () => {
	const s = stand();
	s.fire('pointerover', s.lock);
	s.pass(450);
	s.lock.attrs.title = 'Открытая комната';
	s.pass(250);
	assert.equal(s.tip.textContent, 'Открытая комната');
	assert.ok(!('title' in s.lock.attrs));
	s.lock.isConnected = false;
	s.pass(250);
	assert.ok(!s.tip.open);
	// Out of the lobby (in the fight) the page keeps the browser's captions.
	s.root.hidden = true;
	s.fire('pointerover', s.row);
	assert.equal(s.row.attrs.title, 'Настройки комнаты: Закрытая комната');
});
