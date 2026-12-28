// #139/#432 «Лавка Свечника» in the browser, on a small DOM stub: the counter (bundles, seals, «Свёрток за 150 🕯» in two
// presses, the odds), the shelf (only what came from bundles is worn), the journal, the opening scene, the guest wallet
// (once per runId, the daily cap, the weekday board from `bf`), the portal wallet from `prog` (the client sends only
// `open`/`buyCase`), the player's line and the «Огарки»/«Будники» block of the results.
// node server/shop-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { SHOP_ITEMS, utcDay, OG_DAY_CAP } from '../public/shared/shop.js';
import { boardForDay } from '../public/shared/budniki.js';
import { Circle } from './circle.js';
import { ProgressStore, emptyRecord, playerKey, recordJson, progressMsg } from './storage.js';
import { BUNDLE_PRICE, itemsOf } from '../public/shared/bundles.js';

class Node {
	constructor(tag) {
		this.tag = tag; this.children = []; this.parent = null; this.style = {}; this.dataset = {}; this.attributes = {}; this.listeners = {};
		this.className = ''; this.hidden = false; this.text = '';
		const self = this;
		this.classList = {
			add: (...c) => { const s = new Set(self.className.split(' ').filter(Boolean)); c.forEach((x) => s.add(x)); self.className = [...s].join(' '); },
			contains: (c) => self.className.split(' ').includes(c),
			remove: (...c) => { self.className = self.className.split(' ').filter((x) => x && !c.includes(x)).join(' '); },
			toggle: (c, on) => (on ? self.classList.add(c) : self.classList.remove(c)),
		};
	}
	adopt(list) { for (const n of list) if (n instanceof Node) { n.parent = this; } return list; }
	append(...c) { this.children.push(...this.adopt(c)); }
	appendChild(c) { this.append(c); return c; }
	replaceChildren(...c) { this.text = ''; this.children = this.adopt(c); }
	before(n) { const i = this.parent.children.indexOf(this); this.parent.children.splice(i, 0, n); n.parent = this.parent; }
	after(n) { const i = this.parent.children.indexOf(this); this.parent.children.splice(i + 1, 0, n); n.parent = this.parent; }
	set textContent(v) { this.text = String(v); this.children = []; }
	get textContent() { return this.text + this.children.map((n) => n.textContent).join(''); }
	setAttribute(k, v) { this.attributes[k] = String(v); }
	getAttribute(k) { return this.attributes[k] ?? null; }
	addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); }
	click() { for (const fn of this.listeners.click ?? []) fn({ preventDefault() {} }); }
	scrollIntoView() {}
	querySelectorAll(sel) { return this.filter(n => n.has(sel.slice(1))); }
	insertBefore(node, next) {
		this.children.splice(next ? this.children.indexOf(next) : this.children.length, 0, ...this.adopt([node]));
	}
	focus() {}
	showModal() { this.open = true; }
	close() { this.open = false; }
	get parentElement() { return this.parent; }
	has(cls) { return this.className.split(' ').includes(cls); }
	querySelector(sel) { return this.all().slice(1).find((n) => n.has?.(sel.slice(1))) ?? null; }
	all() { return [this, ...this.children.flatMap((c) => (c instanceof Node ? c.all() : []))]; }
	find(fn) { return this.all().find(fn); }
	filter(fn) { return this.all().filter(fn); }
}
const textNode = (t) => Object.assign(new Node('#text'), { text: t });

function setupDom() {
	const nodes = new Map();
	const byId = (id) => { if (!nodes.has(id)) { const n = new Node('div'); n.id = id; nodes.set(id, n); } return nodes.get(id); };
	const menuButton = new Node('button');
	menuButton.dataset.openShop = '';
	const balance = new Node('span');
	const casesBox = new Node('span'), cases = new Node('span');
	casesBox.append(cases);
	const doc = {
		createElement: (tag) => new Node(tag), createTextNode: textNode, getElementById: byId,
		querySelectorAll: (sel) => (sel === '[data-shop-balance]' ? [balance] : sel === '[data-shop-cases]' ? [cases] : sel === '[data-open-shop]' ? [menuButton] : []),
		querySelector: (sel) => byId('shop-panel').querySelector(sel),
	};
	return { doc, byId, menuButton, balance, cases };
}

async function load(root = new URL('../public/', import.meta.url)) {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-client-'));
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const source = fs.readFileSync(new URL('js/shop.js', root), 'utf8').replace(/'\/shared\/([^']+)'/g,
		(_, file) => JSON.stringify(new URL('shared/' + file, root).href));
	const art = fs.readFileSync(new URL('js/ogranka.js', root), 'utf8')
		.replaceAll("'/shared/", "'" + new URL('shared/', root).href);
	fs.writeFileSync(path.join(tmp, 'ogranka.js'), art);
	fs.writeFileSync(path.join(tmp, 'shop.js'), source);
	return import(pathToFileURL(path.join(tmp, 'shop.js')));
}

const memStore = (init = {}) => { const m = new Map(Object.entries(init)); return { m, get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, String(v)) }; };
const fakeTimers = () => { const q = []; return { q, set: (fn, ms) => { q.push({ fn, ms }); return q.length; }, clear: () => {}, run() { for (const t of q.splice(0).sort((a, b) => a.ms - b.ms)) t.fn(); } }; };
const win = { navigator: { locks: { request: (_, commit) => { commit(); } } }, matchMedia: () => ({ matches: false }) };
const buttonOf = (byId, id) => byId('shop-panel').find((n) => n.dataset.item === id).find((n) => n.className.includes('shop-buy'));
const cls = (root, c) => root.find((n) => n.has?.(c));
// A run that closes a whole board: three seals → one bundle.
const huge = { present: 900, mode: 'lunch', hero: 'witch', kills: 5000, bosses: 9, weapons: 8, lvl: 40, duos: 3, awards: 6, revives: 9, knifeKills: 900, startLvl: 9, daily: true, squad: true };
const MON = Date.parse('2026-12-14T12:00:00Z');

function assertLocked(byId, id) {
	const card = byId('shop-panel').find((n) => n.dataset.item === id);
	assert.equal(card.has('locked'), true, id);
	assert.equal(buttonOf(byId, id), undefined, id + ' cannot be worn');
}

test('#662: an open counter follows the room rules without replacing the weekday progress', async () => {
	const { setupShop } = await load();
	const { doc, byId, menuButton } = setupDom();
	const net = { smithy: true, send() {} };
	const shop = setupShop({ net, store: memStore(), now: () => MON, doc, win, timers: fakeTimers() });
	const board = shop.bag().bud;
	board.slots[0] = { k: 'arsenal', thr: { lunch: 4, night: 5 }, prog: 2 };
	menuButton.click();
	const panel = byId('shop-panel');
	assert.match(panel.textContent, /IV ступени ковки/);
	shop.setSmithy(false);
	assert.match(panel.textContent, /Собери 4 оружия/);
	assert.doesNotMatch(panel.textContent, /ступени ковки/);
	shop.setSmithy(true);
	assert.match(panel.textContent, /IV ступени ковки/);
	assert.equal(shop.bag().bud, board);
	assert.equal(board.slots[0].prog, 2);
});

test('гость: прилавок, будники дают свёрток, покупка за огарки в два нажатия, вскрытие, полка и журнал', async () => {
	const { setupShop } = await load();
	const { doc, byId, menuButton, balance, cases } = setupDom();
	const sent = [], toasts = [], sounds = [];
	const store = memStore({ 'nh.og': JSON.stringify({ og: 170, own: ['__proto__', 's_owl'], wear: { sign: 's_raven' } }) });
	const timers = fakeTimers();
	const shop = setupShop({
		net: { send: (m) => sent.push(m) }, store, now: () => MON,
		sound: { ogBuy: () => sounds.push('buy'), ogDeny: () => sounds.push('deny'), bundleOpen: (r) => sounds.push('open:' + r.join()) },
		toast: (t) => toasts.push(t), getName: () => 'Алан', doc, win, timers,
	});
	assert.equal(balance.textContent, '170');
	assert.equal(cases.textContent, '0');
	assert.deepEqual(shop.wallet().own, ['s_owl'], 'junk dropped');
	assert.equal(shop.wear().sign, null, 'a sign that is not owned is not worn');
	assert.equal(shop.bag().bud.day, '2026-12-14', 'a guest gets today\'s board in the browser');
	assert.ok(store.get('nh.gid'), 'a guest seed for the personal tasks');
	menuButton.click();
	assert.equal(byId('shop').open, true);
	const tabs = byId('shop-tabs').children;
	assert.deepEqual(tabs.map((t) => t.textContent), ['Прилавок', 'Полка', 'Журнал']);
	assert.deepEqual(tabs.map((t) => t.attributes.role), ['tab', 'tab', 'tab']);
	const panel = byId('shop-panel');
	assert.match(panel.textContent, /0 свёртков/);
	assert.match(panel.textContent, /Копоть58 %/);
	// Guarantees are a number at the rarity, the rules are behind «?» (DESIGN.md «Интерфейс без пояснений»).
	const star = panel.find((n) => n.has?.('r-star'));
	assert.equal(cls(star, 'odds-pity').textContent, '≤25');
	assert.match(cls(star, 'odds-pity').title, /Звезда — не позже чем через 25 свёртков/);
	assert.equal(cls(panel.find((n) => n.has?.('r-flame')), 'odds-have').textContent, '0/6', 'Пламя starts with six weapon looks');
	assert.equal(cls(panel, 'counter-seals').textContent, '', 'seals are pictures only');
	assert.match(cls(panel, 'counter-seals').attributes['aria-label'], /Печати 0 из 3/);
	assert.equal(panel.filter((n) => n.has?.('bud-where')).length, 3, 'portal / personal as icons');
	assert.equal(panel.filter((n) => n.has?.('bud-row')).length, 3, 'three tasks on the board');
	assert.equal(byId('shop-deal').textContent, `0/${OG_DAY_CAP} `);
	assert.equal(byId('shop-note').textContent, '⚠ гость');
	assert.match(byId('shop-note').title, /в этом браузере/);
	// The open button waits for a bundle.
	assert.equal(panel.find((n) => n.textContent === 'Вскрыть свёрток').disabled, true);
	// Buy: the first press asks, the second buys at the shared price.
	let buy = cls(panel, 'counter-buy');
	assert.equal(buy.textContent, `Свёрток за ${BUNDLE_PRICE} `);
	buy.click();
	buy = cls(byId('shop-panel'), 'counter-buy');
	assert.equal(buy.textContent, `Точно? ${BUNDLE_PRICE} `);
	buy.click();
	assert.deepEqual([shop.wallet().og, shop.wallet().cases], [20, 1]);
	assert.equal(cases.textContent, '1');
	assert.equal(cases.parent.has('has-cases'), true);
	assert.equal(JSON.parse(store.get('nh.og')).cases, 1, 'kept in the browser');
	buy = cls(byId('shop-panel'), 'counter-buy');
	assert.equal(buy.attributes['aria-disabled'], 'true');
	assert.match(buy.textContent, /не хватает 130/);
	buy.click();
	assert.equal(shop.wallet().cases, 1, 'nothing bought');
	assert.deepEqual(sounds, ['buy', 'deny']);
	// The results of a big run: the board closes, 3 seals make a bundle.
	const over = (runId, n, bf = null) => ({ runId, stats: [{ pid: 7, og: { n, lines: [{ k: 'life', label: 'Дожили до 08:00', v: n }] }, bf }] });
	const r = shop.over(over('r1', 50, huge), 7);
	assert.deepEqual(r.bud.done, [0, 1, 2]);
	assert.equal(r.bud.cases, 1);
	assert.equal(shop.wallet().cases, 2);
	assert.equal(shop.over(over('r1', 50, huge), 7).bud.cases, 1, 'the resent `over` of a reconnect does not count twice');
	assert.equal(shop.wallet().cases, 2);
	const capped = shop.over(over('r2', 30), 7);
	assert.equal(capped.og.n, 10, 'the daily cap: 50 + 10');
	assert.equal(capped.og.lines.at(-1).k, 'dayCap');
	assert.equal(shop.wallet().og, 80);
	shop.open('shelf');
	assertLocked(byId, 's_raven');
	// Open: the scene plays the content; the item lands on the shelf, not worn; the journal has a row.
	shop.open('counter');
	byId('shop-panel').find((n) => n.textContent === 'Вскрыть свёрток').click();
	const scene = byId('bundle-scene');
	assert.equal(scene.open, true);
	assert.equal(scene.hidden, false);
	const got = shop.wallet().jr.at(-1);
	assert.ok(got?.id && shop.wallet().own.includes(got.id));
	assert.equal(shop.wallet().cases, 1);
	timers.run();
	assert.ok(sounds.some((x) => x.startsWith('open:')));
	assert.equal(scene.filter((n) => n.has?.('shown')).length, 1);
	cls(scene, 'bscene-close').click();
	assert.equal(scene.open, false);
	shop.open('shelf');
	const card = byId('shop-panel').find((n) => n.dataset.item === got.id);
	assert.equal(card.has('owned'), true);
	assert.equal(buttonOf(byId, got.id).textContent, 'Надеть');
	buttonOf(byId, 's_owl').click();
	assert.equal(shop.wear().sign, 's_owl');
	assert.deepEqual(sent.at(-1), { t: 'wear', wear: { title: null, sign: 's_owl', plate: null, weapon: null } }, 'the room sees it');
	assertLocked(byId, got.id === 's_raven' ? 's_lantern' : 's_raven');
	shop.open('journal');
	assert.equal(byId('shop-panel').filter((n) => n.has?.('jr-row')).length, 1);
	assert.equal(shop.over({ runId: 'x', stats: [] }, 7), null, 'a director or spectator has no block');
});

for (const [id, r, roll] of [['s_raven', 'star', 0.99], ['s_lantern', 'candle', 0.6]]) {
	test('гость: знак из свёртка можно надеть только после выдачи — ' + id, async (t) => {
		const { setupShop } = await load();
		const { doc, byId } = setupDom();
		const timers = fakeTimers(), sent = [];
		const store = memStore({ 'nh.og': JSON.stringify({ cases: 1, own: ['s_owl'] }) });
		const shop = setupShop({ net: { send: (m) => sent.push(m) }, store, now: () => MON, doc, win, timers });
		shop.open('shelf');
		assertLocked(byId, 's_raven');
		assertLocked(byId, 's_lantern');
		shop.open('counter');
		// Force only the rarity and the item within it for this opening.
		const pool = itemsOf(r).filter((it) => it.id !== 's_owl');
		const index = pool.findIndex((it) => it.id === id);
		assert.ok(index >= 0);
		const draws = [roll, (index + 0.5) / pool.length];
		t.mock.method(Math, 'random', () => draws.shift(), { times: 2 });
		byId('shop-panel').find((n) => n.textContent === 'Вскрыть свёрток').click();
		timers.run();
		cls(byId('bundle-scene'), 'bscene-close').click();
		const saved = JSON.parse(store.get('nh.og'));
		assert.equal(saved.cases, 0);
		assert.deepEqual(saved.jr, [{ d: '2026-12-14', r, id }]);
		assert.deepEqual(saved.own, ['s_owl', id]);
		assert.equal(shop.wear().sign, null);
		shop.open('shelf');
		assertLocked(byId, id === 's_raven' ? 's_lantern' : 's_raven');
		const card = byId('shop-panel').find((n) => n.dataset.item === id);
		assert.equal(card.has('owned'), true);
		assert.equal(card.has('locked'), false);
		assert.equal(buttonOf(byId, id).textContent, 'Надеть');
		buttonOf(byId, id).click();
		const wear = { title: null, sign: id, plate: null, weapon: null };
		assert.deepEqual(shop.wear(), wear);
		assert.deepEqual(JSON.parse(store.get('nh.og')).wear, wear);
		assert.deepEqual(sent.at(-1), { t: 'wear', wear });
	});
}

test('гость: испытание дня платит раз в сутки UTC, в т.ч. во вкладке через полночь', async () => {
	const { setupShop } = await load();
	const { doc } = setupDom();
	let now = Date.parse('2026-12-10T23:50:00Z');
	const store = memStore({ 'nh.og': JSON.stringify({ og: 0 }) });
	const shop = setupShop({ net: { send() {} }, store, now: () => now, doc, win, timers: fakeTimers() });
	const over = (runId, n) => ({ runId, daily: { day: 'x' }, stats: [{ pid: 7, og: { n, lines: [{ k: 'life', label: 'Дожили', v: n }] } }] });
	assert.equal(shop.over(over('a', 20), 7).balance, 20, 'day 1 pays');
	now = Date.parse('2026-12-11T00:20:00Z');
	const next = shop.over(over('b', 30), 7);
	assert.equal(next.og.n, 30, 'the first daily result of the new UTC day is not marked as paid');
	assert.equal(next.balance, 50, 'day 2 pays in the same tab');
	assert.equal(shop.over(over('b', 30), 7).balance, 50, 'the same result again pays nothing');
	const third = shop.over(over('c', 30), 7);
	assert.equal(third.og.lines[0].k, 'dailyPaid');
	assert.equal(third.balance, 50);
	assert.equal(shop.day(), '2026-12-11');
});

test('welcome → over → prog: F5 портала не меняет кошелёк гостя и маркер его забега', async () => {
	const { setupShop } = await load();
	const store = memStore({ 'nh.gid': 'g:test' });
	const connect = (portal) => setupShop({ net: { portal }, store, now: () => MON, doc: setupDom().doc, win });
	const guest = { runId: 'A', daily: true, stats: [{ pid: 7, og: { n: 11, lines: [] }, bf: huge }] };
	const first = connect(false).over(guest, 7);
	assert.equal(first.balance, 11);
	assert.equal(first.bud.cases, 1);
	const saved = new Map(store.m);
	store.set = (key) => assert.fail('unexpected write: ' + key);
	for (const bal of [36, 0]) {
		const og = { n: bal, bal, lines: [{ k: 'life', v: bal }] };
		const bud = { done: [1], cases: 0 };
		const msg = { runId: 'B', stats: [{ pid: 7, og, bud, bf: huge }] };
		const shop = connect(true);
		for (let i = 0; i < 2; i++) {
			assert.deepEqual(shop.over(msg, 7), { og, balance: bal, bud });
			assert.deepEqual(store.m, saved);
		}
		shop.prog({ board: true, srv: true, og: bal });
		assert.equal(shop.wallet().og, bal);
		assert.equal(shop.over(msg, 7).balance, bal);
		assert.deepEqual(store.m, saved);
	}
	assert.deepEqual(connect(false).over(guest, 7), first);
	assert.deepEqual(store.m, saved);
});

test('портал без bal: задержка чтения прогресса не превращает игрока в гостя', async () => {
	const { setupShop } = await load();
	const store = memStore();
	const shop = setupShop({ net: { portal: true }, store, now: () => MON, doc: setupDom().doc, win });
	const msg = { runId: 'r', stats: [{ pid: 7, og: { n: 12, lines: [] }, bf: huge }] };
	assert.equal(shop.over(msg, 7).balance, null);
	shop.prog({ board: true, srv: false });
	assert.equal(shop.over(msg, 7).balance, null);
	shop.prog({ board: true, srv: true, og: 42 });
	assert.equal(shop.wallet().og, 42);
	assert.equal(store.m.size, 0);
});

test('портал с отключённым хранилищем: локальная выплата один раз при обоих порядках сообщений', async () => {
	const { setupShop, renderOgBlock } = await load();
	for (const early of [false, true]) {
		const store = memStore();
		const { doc } = setupDom();
		const shop = setupShop({ net: { portal: true }, store, now: () => MON, doc, win });
		const msg = { runId: 'r', stats: [{ pid: 7, og: { n: 12, lines: [] }, bf: huge }] };
		const prog = { board: false, srv: false };
		if (!early) shop.prog(prog);
		const view = shop.over(msg, 7);
		const root = new Node('section');
		renderOgBlock(root, view.og, { ...view, day: shop.day(), win, doc, timers: fakeTimers() });
		if (early) {
			shop.over(msg, 7); // reconnect again before the wallet decision
			shop.prog(prog);
		}
		assert.match(root.textContent, /Всего: 12/);
		assert.ok(cls(root, 'bud-res'));
		assert.equal(shop.wallet().og, 12);
		assert.equal(shop.over(msg, 7).balance, 12);
		assert.equal(shop.wallet().cases, 1);
	}
});

test('игрок портала: состояние с сервера, вскрытие и покупка шлют только команду, подарок ветерану', async () => {
	const { setupShop } = await load();
	const { doc, byId } = setupDom();
	const sent = [], toasts = [], sounds = [];
	const timers = fakeTimers();
	const shop = setupShop({ net: { send: (m) => sent.push(m) }, store: memStore(), now: () => MON, sound: { ogBuy: () => sounds.push('buy'), ogDeny: () => sounds.push('deny') }, toast: (t) => toasts.push(t), doc, win, timers });
	shop.prog({ t: 'prog', srv: true, og: 300, own: [], wear: {}, day: '2026-12-14', cases: 2, seals: 1, pity: { f: 0, s: 3 }, jr: [], gift: { n: 250, runs: 47 } });
	assert.equal(shop.srv, true);
	assert.match(toasts.at(-1), /За 47 прошлых ночей Свечник отложил вам 250/);
	shop.open();
	const panel = () => byId('shop-panel');
	assert.match(panel().textContent, /2 свёртка/);
	assert.match(cls(panel(), 'counter-seals').attributes['aria-label'], /Печати 1 из 3/);
	assert.equal(cls(panel().find((n) => n.has?.('r-star')), 'odds-pity').textContent, '≤22');
	panel().find((n) => n.textContent === 'Вскрыть свёрток').click();
	assert.deepEqual(sent.at(-1), { t: 'open' }, 'the server rolls');
	assert.equal(panel().find((n) => n.textContent === 'Вскрываем…').disabled, true);
	shop.opened({ t: 'opened', content: { r: 'candle', id: 's_owl' } });
	assert.equal(byId('bundle-scene').open, true);
	assert.match(byId('bundle-scene').textContent, /Сова/);
	assert.match(panel().textContent, /Обновляем шансы/);
	shop.prog({ srv: true, og: 300, cases: 1, own: ['s_owl'], wear: {}, day: '2026-12-14' });
	cls(panel(), 'counter-buy').click();
	cls(panel(), 'counter-buy').click();
	assert.deepEqual(sent.at(-1), { t: 'buyCase' }, 'no price, no balance');
	cls(byId('shop-panel'), 'bud-swap')?.click();
	// A refusal brings the open button back.
	panel().find((n) => n.textContent === 'Вскрыть свёрток').click();
	shop.denied();
	assert.equal(panel().find((n) => n.textContent === 'Вскрыть свёрток').disabled, false);
	// Results: the server balance and board, nothing added in the browser.
	const view = shop.over({ runId: 'r9', stats: [{ pid: 3, og: { n: 18, lines: [], bal: 999 }, bud: { done: [0], cases: 0 } }] }, 3);
	assert.equal(view.balance, 999);
	assert.deepEqual(view.bud, { done: [0], cases: 0 });
	assert.equal(shop.wallet().og, 999);
	// In a run the shop does not open bundles.
	const inRun = setupShop({ net: { send: (m) => sent.push(m) }, store: memStore({ 'nh.og': JSON.stringify({ cases: 1 }) }), now: () => MON, toast: (t) => toasts.push(t), inRun: () => true, doc, win, timers });
	inRun.open('counter');
	panel().find((n) => n.textContent === 'Вскрыть свёрток').click();
	assert.equal(inRun.wallet().cases, 1);
	assert.match(toasts.at(-1), /забег/i);
});

test('строка игрока и блок «Огарки» в итогах', async () => {
	const { decorateName, renderOgBlock } = await load();
	const { doc } = setupDom();
	const line = new Node('li');
	const name = new Node('span');
	name.textContent = 'Вика';
	line.append(name);
	decorateName(name, { sign: 's_mug', title: 't_coffee', plate: 'p_dawn' }, line, doc);
	assert.deepEqual(line.children.map((n) => n.className), ['shop-ico shop-ico-16', '', 'shop-title']);
	assert.equal(line.children[0].title, 'Знак Лавки · Кружка · Родной вид');
	assert.equal(line.children[2].textContent, 'Кофе и клинок');
	assert.ok(line.classList.contains('plate-p_dawn'));
	const plain = new Node('li');
	const n2 = new Node('span');
	plain.append(n2);
	decorateName(n2, { sign: '<img>', plate: 'nope' }, plain, doc);
	assert.equal(plain.children.length, 1, 'junk draws nothing');

	const root = new Node('section');
	const og = { n: 18, lines: [{ k: 'life', label: 'Дожили до 08:00', v: 11 }, { k: 'boss', label: 'Боссы ×2', v: 4 }, { k: 'revive', label: 'Подъёмы ×1', v: 1 }, { k: 'award', label: 'Награда итогов', v: 2 }] };
	const timers = fakeTimers(), sounds = [];
	const slots = [
		{ k: 'kills', where: 'portal', thr: { lunch: 600, night: 1000 }, need: 600, prog: 600, done: true },
		{ k: 'survive', where: 'personal', thr: { lunch: 300, night: 420 }, need: 300, prog: 200, done: false },
		{ k: 'bosses', where: 'personal', thr: { lunch: 2, night: 3 }, need: 2, prog: 2, done: true },
	];
	const bud = { done: [0, 2], seals: 2, cases: 1, closed: false, rested: false, slots, hist: [] };
	renderOgBlock(root, og, { balance: 120, bud, day: '2026-12-14', onShop: () => sounds.push('shop'), sound: { ogLine: (i) => sounds.push('line' + i), ogTotal: () => sounds.push('total'), budSeal: () => sounds.push('seal') }, win, doc, timers });
	assert.equal(root.hidden, false);
	assert.equal(root.find((n) => n.className === 'og-total').textContent, '+0', 'counts up from zero');
	timers.run();
	assert.equal(root.find((n) => n.className === 'og-total').textContent, '+18');
	assert.equal(root.filter((n) => n.tag === 'li').length, 4 + 2);
	assert.deepEqual(sounds, ['line0', 'line1', 'line2', 'line3', 'total', 'seal']);
	assert.match(root.textContent, /✓ Набей 600 врагов за день/);
	assert.match(cls(root, 'seal-row').attributes['aria-label'], /Печати 2 из 3/);
	assert.match(root.textContent, /2\/3/);
	assert.equal(cls(root, 'bud-res-ready').textContent, '+1');
	root.find((n) => n.textContent === 'В лавку').click();
	assert.equal(sounds.at(-1), 'shop');
	// prefers-reduced-motion: the numbers at once, no timers.
	const t2 = fakeTimers();
	renderOgBlock(root, og, { win: { matchMedia: () => ({ matches: true }) }, doc, timers: t2 });
	assert.equal(t2.q.length, 0);
	assert.equal(root.find((n) => n.className === 'og-total').textContent, '+18');
	renderOgBlock(root, null, { doc, win });
	assert.equal(root.hidden, true);
});

test('стили лавки и свёртков: телефон во весь экран, 2 колонки, пиксели и reduced-motion', () => {
	const css = fs.readFileSync(new URL('../public/shop.css', import.meta.url), 'utf8');
	for (const s of ['@media (max-width: 480px)', 'repeat(2, minmax(0, 1fr))', '100dvh', 'prefers-reduced-motion', 'image-rendering: pixelated']) assert.ok(css.includes(s), s);
	const bcss = fs.readFileSync(new URL('../public/bundles.css', import.meta.url), 'utf8');
	for (const s of ['@media (max-width: 480px)', 'prefers-reduced-motion', 'image-rendering: pixelated', '.bundle-scene::backdrop', 'steps(4)']) assert.ok(bcss.includes(s), s);
	assert.ok(fs.existsSync(new URL('../public/sprites/bundles432.png', import.meta.url)), 'the Codex atlas');
	const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
	assert.ok(html.includes('href="/shop.css"'));
	assert.ok(html.includes('href="/bundles.css"'));
	assert.match(html, /<dialog id="bundle-scene"/, 'the scene is a modal dialog above the shop and the lobby');
	for (const id of ['lobby-circle', 'circle-board', 'circle-fire', 'circle-laid', 'circle-put', 'circle-open']) assert.ok(html.includes(`id="${id}"`), id);
	assert.equal((html.match(/data-shop-cases/g) ?? []).length, 2);
	assert.equal((html.match(/data-open-shop/g) ?? []).length, 2, 'menu and lobby');
	for (const id of ['shop', 'shop-tabs', 'shop-panel', 'shop-balance', 'over-og']) assert.ok(html.includes(`id="${id}"`), id);
	assert.match(html, /id="shop-tabs"[^>]*role="tablist"/);
	assert.match(html, /id="shop-balance"[^>]*role="status"/);
});

test('#484 сцена Круга: свёртки разом, над каждым имя хозяина, без шага выбора и таймера', async () => {
	const { renderScene } = await load();
	const { doc } = setupDom();
	const root = new Node('dialog');
	const timers = fakeTimers();
	const [star, candle] = [itemsOf('star')[0], itemsOf('candle')[0]];
	renderScene(root, {
		title: 'Круг у костра (2)',
		bundles: [{ name: 'Алан', content: { r: 'star', id: star.id }, mine: true }, { name: 'Вика', content: { r: 'candle', id: candle.id }, mine: false }],
		onClose: () => {}, getName: () => 'Алан', doc, win, timers,
	});
	const cards = root.filter((n) => n.has?.('bscene-card'));
	assert.equal(cards.length, 2);
	assert.deepEqual(cards.map((c) => cls(c, 'bscene-owner')?.textContent), ['ваш', 'Вика']);
	cards.forEach((c) => assert.equal(c.children[0].has('bscene-owner'), true, 'the name is over the bundle'));
	for (const gone of ['bscene-pick', 'bscene-time', 'bscene-hint', 'bscene-taken', 'rules-tip']) assert.equal(cls(root, gone), undefined, gone);
	assert.ok(cls(root, 'bscene-close'));
	timers.run();
	assert.match(root.textContent, new RegExp(star.name));
	assert.match(cards[1].textContent, /Вика/, 'another\'s thing is previewed with its owner\'s name');
	assert.doesNotMatch(cards[1].textContent, /Алан/);
	assert.doesNotMatch(root.textContent, /выбер|выбор|Взять|копи/i);
	const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
	const rules = html.match(/id="circle-rules">[\s\S]*?<\/details>/)[0];
	assert.doesNotMatch(rules, /выбор|выбира|копи|15 с/i, 'the lobby rules say nothing of a choice or a copy');
});

test('К9, К12: подтверждаем только записанное, повтор обеих фаз и пропущенный opened', async () => {
	const { setupShop } = await load();
	const own = itemsOf('candle').map(i => i.id);
	const store = memStore({ 'nh.og': JSON.stringify({ cases: 2, own, wear: { sign: 's_owl' } }) });
	const sent = [];
	const loadGuest = () => setupShop({ net: { send: m => sent.push(m) }, store, doc: setupDom().doc, win, timers: fakeTimers(), now: () => MON });
	let shop = loadGuest();
	const send = (op, id, facet) => shop.guestBundle({ op, id, content: { id: 's_owl', r: 'candle', facet } });
	shop.reserve(7);
	shop.checkReserve(7, 'a');
	sent.length = 0;
	const save = store.set;
	store.set = () => false;
	send('opened', 'a', 'copper');
	assert.equal(shop.wallet().cases, 2);
	assert.equal(sent.length, 0);
	store.set = save;
	for (let i = 0; i < 2; i++) {
		send('opened', 'a', 'copper');
		send('got', 'a', 'copper');
		shop = loadGuest();
	}
	assert.equal(shop.wallet().cases, 1);
	shop.reserve(7);
	shop.checkReserve(7, 'b');
	send('got', 'b', 'lunar');
	send('opened', 'b');
	assert.equal(shop.wallet().cases, 0);
	assert.equal(shop.wallet().jr.length, 2);
	assert.equal(shop.wallet().fac.s_owl, 6);
	assert.equal(sent.filter(m => m.t === 'bundleAck').length, 6);
});

test('К9, К12: две вкладки, истёкший резерв не участвует в броске и раскрытии', async () => {
	const { setupShop } = await load();
	for (const cases of [1, 2]) {
		let clock = MON;
		const now = () => clock, timers = fakeTimers(), sent = [], shown = [];
		const store = memStore({ 'nh.og': JSON.stringify({
			cases, own: SHOP_ITEMS.map(i => i.id), fac: Object.fromEntries(SHOP_ITEMS.map(i => [i.id, i.id === 's_owl' ? 15 : 31])),
		}) });
		const a = setupShop({ net: { send: msg => sent.push(msg) }, store, doc: setupDom().doc, win, timers, now });
		const { doc, byId } = setupDom();
		const b = setupShop({ net: { send() {} }, store, doc, win, timers, now });
		const m = { pid: 7, name: 'Алан' };
		const room = { members: new Map([[7, m]]), broadcast: msg => shown.push(msg), send: (_, msg) => a.checkReserve(7, msg.id) };
		const circle = new Circle(room, {
			verifyGuest: true, cases: (_, w) => w.cases, state: (_, w) => w,
			opened() { assert.fail('устаревший бросок'); },
		}, { now, timers });
		a.reserve(7);
		circle.handle(7, sent.shift(), m);
		b.open('counter');
		const solo = () => byId('shop-panel').find(n => n.textContent === 'Вскрыть свёрток').click();
		solo();
		assert.equal(JSON.parse(store.get('nh.og')).cases, cases, 'действующий резерв блокирует соло');
		clock += 61000;
		solo();
		const saved = JSON.parse(store.get('nh.og'));
		assert.equal(saved.cases, cases - 1);
		assert.equal(saved.jr[0].facet, 'dawn');
		circle.handle(7, { op: 'open' }, m);
		circle.handle(7, sent.shift(), m);
		assert.equal(shown.some(x => x.phase === 'open'), false);
		assert.equal(circle.laid.size, 0);
		assert.deepEqual(JSON.parse(store.get('nh.og')), saved);
	}
});

test('К9: сохранённый opened завершает выдачу после истечения сессии даже без got', async () => {
	const { setupShop } = await load();
	const store = memStore({ 'nh.og': JSON.stringify({ cases: 1, own: itemsOf('candle').map(i => i.id) }) });
	let clock = MON;
	const tab = () => setupShop({ net: { send() {} }, store, doc: setupDom().doc, win, timers: fakeTimers(), now: () => clock });
	const msg = { op: 'opened', id: 'expired', content: { id: 's_owl', r: 'candle', facet: 'copper' }, day: utcDay(clock) };
	const a = tab();
	a.reserve(7);
	a.checkReserve(7, msg.id);
	a.guestBundle(msg);
	assert.equal(a.wallet().jr.length, 0);
	clock += 61000;
	const b = tab();
	assert.equal(b.wallet().jr.length, 1);
	assert.equal(b.wallet().cases, 0);
	b.guestBundle({ ...msg, op: 'got' });
	assert.equal(tab().wallet().jr.length, 1);
	assert.equal(JSON.parse(store.get('nh.og')).receipts[0].got, true);
});

test('#428 К7. Конкурентный выбор, итоги, сверка и недоставка в двух вкладках', async () => {
	const { setupShop } = await load();
	const own = SHOP_ITEMS.map(i => i.id);
	const owl = { id: 's_owl', facet: 'dawn' }, knife = { id: 'w_knife_feather', facet: 'blued' };
	const store = memStore({ 'nh.og': JSON.stringify({ cases: 2, own, pity: { f: 5, s: 24 } }) });
	const sent = [], queue = [];
	let clock = MON;
	const locks = { request(key, commit) { assert.equal(key, 'nh.og'); queue.push(commit); } };
	const drain = () => { while (queue.length) queue.shift()(); };
	const tab = () => setupShop({ net: { send: msg => sent.push(msg) }, store, doc: setupDom().doc,
		win: { ...win, navigator: { locks } }, timers: fakeTimers(), now: () => clock });
	const read = () => JSON.parse(store.get('nh.og'));
	const a = tab(), b = tab();
	a.setVow(owl);
	b.setVow(knife);
	const result = { runId: 'one', stats: [{ pid: 7, og: { n: 9, lines: [] } }] };
	b.over(result, 7);
	a.over(result, 7);
	drain();
	assert.deepEqual(read().vow, owl);
	assert.equal(read().og, 9);
	a.reserve(7);
	a.checkReserve(7, 'check');
	drain();
	assert.deepEqual(sent.at(-1).w.vow, owl);
	const opened = { op: 'opened', id: 'check', day: utcDay(clock), content: { ...owl, r: 'star', fulfilled: true } };
	const before = read();
	b.guestBundle({ ...opened, id: 'wrong' });
	b.setVow(knife);
	drain();
	assert.deepEqual(read(), before);
	a.guestBundle(opened);
	drain();
	assert.equal(read().cases, 1);
	b.setVow(knife);
	drain();
	assert.deepEqual(read().vow, knife);
	clock += 5100;
	const c = tab();
	drain();
	assert.equal(read().jr.length, 1);
	assert.ok(read().jr[0].fulfilled);
	assert.deepEqual(read().vow, knife);
	assert.deepEqual(read().pity, { f: 0, s: 0 });
	const after = read();
	c.guestBundle({ ...opened, op: 'got' });
	a.guestBundle(opened);
	b.guestBundle({ ...opened, op: 'got', id: 'unknown' });
	drain();
	assert.deepEqual(read(), after);
});

test('#428 К7. Без блокировки отказ сохраняет прежнюю цель и запас', async () => {
	const { setupShop } = await load();
	const raw = JSON.stringify({ own: ['s_owl'], cases: 1, vow: { id: 's_owl', facet: 'lunar' } });
	const store = memStore({ 'nh.og': raw });
	const { doc, byId } = setupDom();
	const shop = setupShop({ net: { send() {} }, store, doc, win: { ...win, navigator: {} }, timers: fakeTimers(), now: () => MON });
	shop.open('counter');
	shop.setVow(null);
	assert.match(byId('shop-vow').textContent, /только для чтения.*Повторить/);
	byId('shop-panel').find(n => n.textContent === 'Вскрыть свёрток').click();
	shop.over({ runId: 'offline', stats: [{ pid: 7, og: { n: 15, lines: [] } }] }, 7);
	assert.equal(store.get('nh.og'), raw);
});

test('#428 К7. Запись v75, «Надеть» и повтор одних итогов в обоих порядках', async () => {
	const { setupShop } = await load();
	const vow = { id: 's_owl', facet: 'dawn' };
	const msg = { runId: 'mixed', stats: [{ pid: 7, og: { n: 11, lines: [] }, bf: huge }] };
	for (const first of ['v75', 'current']) {
		const store = memStore({ 'nh.og': JSON.stringify({ cases: 2, own: ['s_owl','s_raven'], pity: { f: 3, s: 8 },
			jr: [{ d: '2026-12-14', id: 's_owl', r: 'candle', facet: 'lunar', fulfilled: true }], fac: { s_owl: 4 } }) });
		const tab = () => setupShop({ net: { send() {} }, store, doc: setupDom().doc, win, timers: fakeTimers(), now: () => MON });
		const shop = tab();
		shop.setVow(vow);
		shop.reserve(7);
		shop.checkReserve(7, 'mixed-check');
		shop.release(7);
		// v75 reconstructs nh.og from known fields, including its own journal format.
		const legacyWrite = edit => {
			const w = JSON.parse(store.get('nh.og'));
			for (const key of ['vow','vowRev','paid','dailyPaid','checkedId']) delete w[key];
			for (const row of w.jr) delete row.fulfilled;
			edit(w);
			store.set('nh.og', JSON.stringify(w));
		};
		const legacyOver = () => {
			if (store.get('nh.ogRun') === msg.runId) return;
			store.set('nh.ogRun', msg.runId);
			legacyWrite(w => { w.og += 11; });
		};
		if (first === 'v75') legacyOver();
		else shop.over(msg, 7);
		legacyWrite(w => { w.wear.sign = 's_raven'; });
		const restored = tab();
		assert.deepEqual(restored.wallet().vow, vow);
		if (first === 'v75') restored.over(msg, 7);
		else legacyOver();
		const w = tab().wallet();
		assert.equal(w.og, 11);
		assert.deepEqual(w.paid.map(p => p.runId), ['mixed']);
		assert.deepEqual(w.vow, vow);
		assert.equal(w.vowRev, 1);
		assert.equal(w.checkedId, 'mixed-check');
		assert.equal(w.wear.sign, 's_raven');
		assert.equal(w.jr.length, 1);
		assert.ok(w.jr[0].fulfilled);
		assert.deepEqual(w.pity, { f: 3, s: 8 });
		if (first === 'current') {
			assert.equal(w.cases, 3);
			assert.deepEqual(JSON.parse(store.get('nh.ogBud')), w.paid[0].bud);
		}
	}
});

test('#428 К7. Сбой записи не оставляет ложную квитанцию v75, повтор оплачивает один раз', async () => {
	const { setupShop } = await load();
	const store = memStore({ 'nh.og': JSON.stringify({ own: ['s_owl'] }), 'nh.ogRun': 'before',
		'nh.ogBud': 'null', 'nh.ogDly': '2026-12-13', 'nh.ogPending': '' });
	const tab = () => setupShop({ net: { send() {} }, store, doc: setupDom().doc, win, timers: fakeTimers(), now: () => MON });
	const vow = { id: 's_owl', facet: 'dawn' };
	tab().setVow(vow);
	const msg = { runId: 'after', daily: true, stats: [{ pid: 7, og: { n: 9, lines: [] }, bf: huge }] };
	const saved = new Map(store.m);
	const set = store.set;
	for (const fail of ['nh.ogPending', 'nh.ogCompat', 'nh.ogDly', 'nh.ogBud', 'nh.ogRun', 'nh.og']) {
		store.set = (key, value) => key === fail ? false : set(key, value);
		assert.equal(tab().over(msg, 7).balance, null);
		assert.deepEqual(store.m, saved);
	}
	store.set = set;
	assert.equal(tab().over(msg, 7).balance, 9);
	assert.equal(tab().over(msg, 7).balance, 9);
	assert.equal(store.get('nh.ogDly'), utcDay(MON));
	assert.equal(store.get('nh.ogRun'), 'after');
	assert.deepEqual(tab().wallet().paid.map(p => p.runId), ['before','after']);
	assert.equal(tab().over({ ...msg, runId: 'before', daily: false }, 7).balance, 9);
	assert.deepEqual(tab().wallet().vow, vow);
});

test('#428 К7. Остановка без отката после каждой записи и повтор в новой вкладке', async () => {
	const { setupShop } = await load();
	const vow = { id: 's_owl', facet: 'dawn' };
	const msg = { runId: 'interrupted', stats: [{ pid: 7, og: { n: 11, lines: [] }, bf: huge }] };
	const tab = store => setupShop({ net: { send() {} }, store, doc: setupDom().doc, win, timers: fakeTimers(), now: () => MON });
	const lost = [];
	for (const daily of [false, true]) {
		const over = { ...msg, daily };
		const store = memStore({ 'nh.og': JSON.stringify({ own: ['s_owl'], og: 7, cases: 1 }), 'nh.ogRun': 'prior', 'nh.ogBud': 'null' });
		tab(store).setVow(vow);
		const cuts = [['start', new Map(store.m)]];
		const set = store.set;
		// Freeze each durable prefix. No exception handler or rollback can touch the frozen copy.
		store.set = (key, value) => {
			set(key, value);
			cuts.push([key, new Map(store.m)]);
			return true;
		};
		tab(store).over(over, 7);
		assert.ok(cuts.some(([key]) => key === 'nh.ogRun'));
		assert.ok(cuts.some(([key]) => key === 'nh.og'));
		for (const [cut, saved] of cuts) {
			for (const legacy of [false, true]) {
				const next = memStore(Object.fromEntries(saved));
				if (legacy) {
					const w = JSON.parse(next.get('nh.og'));
					for (const k of ['vow','vowRev','paid','dailyPaid','checkedId']) delete w[k];
					w.wear.sign = 's_owl';
					next.set('nh.og', JSON.stringify(w));
				}
				tab(next).over(over, 7);
				tab(next).over(over, 7);
				const w = tab(next).wallet();
				if (w.og !== 18 || w.cases !== 2 || w.paid.filter(p => p.runId === msg.runId).length !== 1) {
					lost.push({ daily, cut, legacy, balance: w.og, cases: w.cases });
				}
				assert.deepEqual(w.vow, vow);
				assert.equal(w.vowRev, 1);
				if (legacy) assert.equal(w.wear.sign, 's_owl');
			}
		}
	}
	assert.deepEqual(lost, []);
});

test('#629. После потери ответа сверяем кошелёк портала без повторной записи Зарока', async () => {
	const { setupShop } = await load();
	const { doc, byId } = setupDom(), sent = [], timers = fakeTimers();
	const net = { portal: true, connected: true, send: m => sent.push(m) };
	const shop = setupShop({ net, doc, win, store: memStore(), timers });
	const wallet = { srv: true, board: true, og: 0, own: ['s_owl'], vowRev: 0 };
	shop.prog(wallet);
	shop.open('shelf');
	const vow = { id: 's_owl', facet: 'lunar' };
	shop.setVow(vow);
	shop.setVow(vow);
	assert.deepEqual(sent, [{ t: 'vow', vow, rev: 0 }]);
	timers.run();
	assert.deepEqual(sent.map(m => m.t), ['vow', 'shopSync']);
	shop.prog(wallet);
	shop.setVow(vow);
	assert.equal(sent.length, 2, 'unrelated progress cannot unlock a retry');
	shop.prog({ ...wallet, vow, vowRev: 1, shopSync: sent[1].seq });
	assert.deepEqual(shop.wallet().vow, vow);
	assert.doesNotMatch(byId('shop-vow').textContent, /Повторить|Сохраняем/);
});

test('#629. Примерка до записи, поздний отказ по Зароку не подменяет действие другой ячейки', async () => {
	const { setupShop } = await load();
	const { doc, byId } = setupDom(), sent = [], handlers = {};
	const net = { portal: true, connected: true, send: m => sent.push(m), on: (key, fn) => { handlers[key] = fn; } };
	const panel = byId('shop-panel');
	const item = () => panel.find(n => n.dataset.item === 's_owl');
	byId('shop').querySelector = sel => sel === '[data-item="s_owl"]' ? item() : null;
	const shop = setupShop({ net, doc, store: memStore(), timers: fakeTimers(),
		win: { ...win, getComputedStyle: () => ({ gridTemplateColumns: '1fr 1fr 1fr 1fr' }) } });
	const wallet = { srv: true, board: true, og: 0, own: ['s_owl'], fac: { s_owl: 2 }, vowRev: 0 };
	shop.prog(wallet);
	shop.open('shelf');
	const choice = key => panel.find(n => n.dataset.choice === key);
	const apply = () => panel.find(n => n.dataset.apply);
	item().find(n => n.dataset.trigger).click();
	assert.deepEqual(panel.filter(n => n.dataset.choice).map(n => n.dataset.choice), ['native','copper','lunar','dawn']);
	choice('lunar').click();
	assert.deepEqual(sent, []);
	apply().click();
	choice('copper').click();
	apply().click();
	assert.deepEqual(sent, [{ t: 'vow', vow: { id: 's_owl', facet: 'lunar' }, rev: 0 }]);
	handlers.err({ shop: 'funds', shopAction: 'buyCase' });
	assert.match(byId('shop-status').textContent, /Сохраняем/);
	handlers.err({ shop: 'stale' });
	assert.equal(apply().textContent, 'Надеть');
	assert.doesNotMatch(byId('shop-status').textContent, /Сохраняем/);
	apply().click();
	assert.deepEqual(sent[1], { t: 'wear', slot: 'sign', id: 's_owl', facet: 'copper', equip: true });
	assert.equal(shop.wear().sign, null);
	shop.prog({ ...wallet, wear: { sign: 's_owl' }, pick: { s_owl: 'copper' } });
	handlers.worn();
	assert.equal(shop.wear().facets.sign, 'copper');
	assert.match(byId('shop-status').textContent, /Надето/);
});

test('#629. Поздняя сверка не отменяет более свежий ответ кошелька', async () => {
	const { setupShop } = await load();
	const { doc } = setupDom(), sent = [], timers = fakeTimers();
	const net = { portal: true, connected: true, send: m => sent.push(m) };
	const shop = setupShop({ net, doc, win, store: memStore(), timers });
	const wallet = { srv: true, board: true, og: 0, own: ['s_owl'], vowRev: 0 };
	const vow = { id: 's_owl', facet: 'lunar' };
	shop.prog(wallet);
	shop.setVow(vow);
	timers.run();
	const seq = sent.at(-1).seq;
	shop.prog({ ...wallet, vow, vowRev: 1, shopSync: seq });
	shop.prog({ ...wallet, shopSync: seq });
	assert.deepEqual(shop.wallet().vow, vow);
});

test('#629. Недоступное чтение после ошибки записи сохраняет подтверждённый наряд до сверки', async () => {
	const { setupShop } = await load();
	const { doc, byId } = setupDom();
	const source = memStore({ 'nh.og': JSON.stringify({ own: ['s_owl'], wear: { sign: 's_owl' } }) });
	let offline = false, writes = 0;
	const store = {
		get: k => offline && k === 'nh.og' ? null : source.get(k),
		set(k, v) {
			if (k !== 'nh.og') return source.set(k, v);
			writes++;
			offline = true;
			return false;
		},
	};
	const shop = setupShop({ net: { send() {} }, store, doc, win, timers: fakeTimers() });
	shop.open('shelf');
	buttonOf(byId, 's_owl').click();
	assert.equal(shop.wear().sign, 's_owl');
	buttonOf(byId, 's_owl').click();
	assert.equal(writes, 1);
	shop.prog({ srv: false, board: false });
	assert.equal(shop.wear().sign, 's_owl', 'reconnect during an unreadable guest commit');
	offline = false;
	byId('shop-vow').find(n => n.dataset.vowAction === 'sync').click();
	assert.equal(shop.wear().sign, 's_owl');
	assert.equal(writes, 1);
	assert.match(byId('shop-panel').textContent, /Повторить/);
});

test('#632 К5. Повтор с карточки и из панели проверяет вещь внутри блокировки гостя', async () => {
	const { setupShop } = await load();
	for (const via of ['card', 'bar']) {
		const { doc, byId } = setupDom(), queue = [];
		const wallet = { own: ['s_owl', 's_key'], wear: { sign: 's_owl' } };
		const store = memStore({ 'nh.og': JSON.stringify(wallet) });
		const locks = { request: (_, commit) => { queue.push(commit); } };
		const shop = setupShop({ net: { send() {} }, store, doc, win: { ...win, navigator: { locks } }, timers: fakeTimers() });
		shop.open('shelf');
		const set = store.set;
		store.set = (k, v) => k === 'nh.og' ? false : set(k, v);
		buttonOf(byId, 's_owl').click();
		queue.shift()();
		store.set = set;
		const retry = via === 'card' ? buttonOf(byId, 's_owl') : byId('shop-vow').find(n => n.dataset.vowAction === 'retry');
		assert.equal(retry.textContent, 'Повторить');
		retry.click();
		const replacement = JSON.stringify({ ...wallet, wear: { sign: 's_key' } });
		set('nh.og', replacement);
		queue.shift()();
		assert.equal(store.get('nh.og'), replacement, via);
		assert.equal(shop.wear().sign, 's_key');
		assert.equal(buttonOf(byId, 's_key').textContent, 'Снять');
		assert.doesNotMatch(byId('shop-vow').textContent, /Повторить/);
		buttonOf(byId, 's_key').click();
		queue.shift()();
		assert.equal(shop.wear().sign, null);
	}
});

test('#632 К6. Объявление после сворачивания полки называет подтверждённую или отклонённую пару', async () => {
	const { setupShop } = await load();
	for (const ok of [false, true]) {
		const { doc, byId } = setupDom(), handlers = {};
		const net = { portal: true, connected: true, send() {}, on: (key, fn) => { handlers[key] = fn; } };
		const panel = byId('shop-panel');
		const item = () => panel.find(n => n.dataset.item === 's_owl');
		byId('shop').querySelector = sel => sel === '[data-item="s_owl"]' ? item() : null;
		const shop = setupShop({ net, doc, store: memStore(), timers: fakeTimers(),
			win: { ...win, getComputedStyle: () => ({ gridTemplateColumns: '1fr 1fr 1fr 1fr' }) } });
		const wallet = { srv: true, board: true, og: 0, own: ['s_owl'], fac: { s_owl: 2 } };
		shop.prog(wallet);
		shop.open('shelf');
		item().find(n => n.dataset.trigger).click();
		panel.find(n => n.dataset.choice === 'copper').click();
		panel.find(n => n.dataset.apply).click();
		panel.find(n => n.dataset.back).click();
		if (ok) {
			shop.prog({ ...wallet, wear: { sign: 's_owl' }, pick: { s_owl: 'copper' } });
			handlers.worn();
		} else handlers.err({ shop: 'wear' });
		const status = byId('shop-status');
		assert.match(status.textContent, /Сова · Медная/);
		assert.match(status.textContent, ok ? /Надето/ : /не сохранён/);
		if (!ok) assert.match(byId('shop-vow').textContent, /Сова · Медная/);
		item().find(n => n.dataset.trigger).click();
		panel.find(n => n.dataset.choice === 'lunar').click();
		assert.doesNotMatch(status.textContent, /Медная/);
	}
});

test('старая вкладка обновляется до зачёта забега и сохраняет закрытый будник и замену', async t => {
	const { setupShop } = await load();
	const { Hub } = await import('./game.js');
	const codec = new URL('../public/js/snapshot-codec.js', import.meta.url).href;
	const source = fs.readFileSync(new URL('../public/js/net.js', import.meta.url), 'utf8')
		.replace('import { PROTO, ', 'const PROTO = 59;\nimport { ')
		.replace("'./snapshot-codec.js'", JSON.stringify(codec));
	const { Net: OldNet } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
	const storage = new Map();
	let reloads = 0;
	for (const [key, value] of Object.entries({
		sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
		location: { reload: () => reloads++ },
	})) {
		const before = Object.getOwnPropertyDescriptor(globalThis, key);
		Object.defineProperty(globalThis, key, { configurable: true, value });
		t.after(() => { if (before) Object.defineProperty(globalThis, key, before); else delete globalThis[key]; });
	}
	const day = utcDay(MON);
	const store = memStore({ 'nh.gid': 'g:two-tabs', 'nh.og': JSON.stringify({ seals: 1,
		hist: Array(3).fill({ h: 'witch', m: 'lunch', sq: 0 }),
		bud: { day, swap: 1, slots: [
			{ k: 'survive', where: 'portal', done: true, prog: 300, src: 'run' },
			{ k: 'bosses', where: 'personal', prog: 1 },
			{ k: 'h_weapon', where: 'mine', hero: 'witch' },
		] } }) });
	const tab = net => setupShop({ net, store, now: () => MON, doc: setupDom().doc, win, timers: fakeTimers() });
	const over = (id, smithy) => ({ runId: id, stats: [{ pid: 7, og: { n: 1, lines: [] },
		bf: { mode: 'lunch', hero: 'witch', smithy } }] });
	const oldNet = Object.create(OldNet.prototype);
	oldNet.handlers = new Map();
	const stale = tab(oldNet);
	tab({}).over(over('first', 4), 7);
	const saved = store.get('nh.og');
	const stored = JSON.parse(saved).bud.slots[2];
	assert.deepEqual([stored.k, stored.thr.lunch, stored.thr.night, stored.done, stored.prog], ['h_weapon', 5, 5, false, 4]);
	const card = tab({}).wallet().bud.slots[2];
	assert.deepEqual([card.k, card.done, card.prog], ['h_cards', false, 4]);

	const hub = new Hub((pid, msg) => oldNet.dispatch(msg));
	hub.addPlayer(7, 'Игрок');
	hub.welcome(7);
	assert.equal(reloads, 1);
	hub.welcome(7);
	assert.equal(reloads, 1);
	assert.equal(oldNet.incompatible, true);
	stale.over(over('next', 5), 7);
	assert.equal(store.get('nh.og'), saved);

	const fresh = tab({});
	fresh.over(over('next', 5), 7);
	const { bud, seals, og } = fresh.wallet();
	assert.deepEqual(bud.slots.map(s => [s.k, s.done, s.prog]), [
		['survive', true, 300], ['bosses', false, 1], ['h_cards', true, 5],
	]);
	assert.deepEqual([bud.swap, seals, og], [1, 2, 2]);
});

// Лавка и все её импорты из базы PR #809. Снимок git archive работает и в неглубоком checkout CI.
async function loadPreviousShop(t) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'previous-shop-'));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const archive = new URL('./fixtures/shop-796dd6e.tgz', import.meta.url);
	execFileSync('tar', ['-xzf', fileURLToPath(archive), '-C', dir]);
	return (await load(pathToFileURL(path.join(dir, 'app/public') + '/'))).setupShop;
}

function openGuestShop(setupShop, store, now, connected, window = win) {
	const dom = setupDom();
	const net = { connected, portal: false, send() { assert.fail('Локальная покупка обратилась к серверу'); } };
	const shop = setupShop({ net, store, now, doc: dom.doc, win: window, timers: fakeTimers() });
	dom.menuButton.click();
	function buy() {
		for (let press = 0; press < 2; press++) cls(dom.byId('shop-panel'), 'counter-buy').click();
	}
	return { shop, buy, panel: dom.byId('shop-panel') };
}

test('покупка в отключённой старой вкладке сохраняет доску гостя после покупки в новой', async t => {
	const { setupShop } = await load();
	const day = utcDay(MON);
	const store = memStore({ 'nh.gid': 'g:1', 'nh.og': JSON.stringify({
		og: 300, cases: 2, seals: 1, rest: 1, hist: Array(3).fill({ h: 'witch', m: 'lunch', sq: 0 }),
		past: [['2026-12-11', ['level', 'h_cards', 'gain', 'h_weapon', 'daily']], [day, ['daily', 'h_weapon']]],
		bud: { day, swap: 1, slots: [
			{ k: 'survive', where: 'portal', prog: 300, done: true, src: 'run' },
			{ k: 'daily', where: 'personal' }, { k: 'h_weapon', where: 'mine', hero: 'witch' },
		] },
	}) });
	const stale = openGuestShop(await loadPreviousShop(t), store, () => MON, false);
	const fresh = () => openGuestShop(setupShop, store, () => MON, true);
	const current = fresh();
	current.shop.over({ runId: 'progress', stats: [{ pid: 1, og: { n: 0, lines: [] },
		bf: { hero: 'witch', mode: 'lunch', lvl: 4, smithy: 4 } }] }, 1);
	current.buy();
	const before = current.shop.wallet();
	assert.deepEqual(before.bud.slots.map(s => [s.k, s.done, s.prog]), [
		['survive', true, 300], ['gain', false, 3], ['h_cards', false, 4],
	]);
	assert.deepEqual([before.og, before.cases, before.seals, before.bud.swap], [150, 3, 1, 1]);
	assert.deepEqual(JSON.parse(store.get('nh.og')).bud.slots.map(s => s.k), ['survive', 'level', 'h_weapon']);

	stale.buy();
	const after = fresh().shop.wallet();
	assert.deepEqual([after.og, after.cases, after.seals, after.rest], [0, 4, 1, 1]);
	assert.deepEqual(after.bud, before.bud);
	const history = w => w.past.map(([d, keys]) => [d, new Set(keys)]);
	assert.deepEqual(history(after), history(before));
});

for (const oldFirst of [false, true]) {
	test('неделя между испытаниями, во вторник первой покупает ' + (oldFirst ? 'старая вкладка' : 'новая вкладка'), async t => {
		const { setupShop } = await load();
		const store = memStore({ 'nh.gid': 'g:87', 'nh.og': JSON.stringify({ og: 300 }) });
		let day = 2;
		const now = () => Date.UTC(2026, 0, day, 12);
		const old = openGuestShop(await loadPreviousShop(t), store, now, false);
		const fresh = () => openGuestShop(setupShop, store, now, true);
		const friday = fresh().shop;
		for (let i = 0; i < 3; i++) friday.over({ runId: 'friday-' + i, stats: [
			{ pid: 1, og: { n: 0, lines: [] }, bf: { hero: 'witch', mode: 'lunch', lvl: 1 } },
		] }, 1);
		day = 5;
		const monday = fresh().shop.wallet();
		assert.equal(monday.hist.length, 3);
		assert.equal(monday.bud.slots[1].k, 'daily');
		day = 6;
		if (oldFirst) {
			old.buy();
			const { og, cases } = JSON.parse(store.get('nh.og'));
			assert.deepEqual([og, cases], [150, 1]);
		}
		const tuesday = fresh();
		assert.equal(tuesday.shop.wallet().bud.slots[1].k, 'awards', 'первое чтение вторника');
		tuesday.buy();
		if (!oldFirst) {
			const w = tuesday.shop.wallet();
			assert.deepEqual([w.og, w.cases, w.bud.slots[1].k], [150, 1, 'awards']);
			old.buy();
		}
		const reopened = fresh().shop.wallet();
		assert.deepEqual([reopened.og, reopened.cases, reopened.seals], [0, 2, monday.seals]);
		assert.equal(reopened.bud.slots[1].k, 'awards', 'повторное открытие вторника');
		for (day = 7; day <= 11; day++) {
			const board = fresh().shop.wallet().bud;
			assert.ok(!board?.slots.some(s => s.k === 'daily'));
		}
	});
}

// У прежней Лавки одна вкладка остаётся открытой и получает изменения общего кошелька.
test('замена второй карточки в старой вкладке до покупки следующего дня', async t => {
	const previous = await loadPreviousShop(t);
	const { setupShop } = await load();
	let paths = 0;
	for (const monday of actionOrders(['просмотр', 'покупка', 'замена'])) {
		for (const readFirst of [false, true]) {
			const trace = monday.join(', ') + (readFirst ? ' / сначала просмотр' : ' / сначала покупка');
			let day = 2;
			const now = () => Date.UTC(2026, 0, day, 12);
			const store = memStore({ 'nh.gid': 'g:1', 'nh.og': JSON.stringify({ og: 300, seals: 2 }) });
			const current = () => openGuestShop(setupShop, store, now, true);
			const friday = current().shop;
			for (let i = 0; i < 3; i++) friday.over({ runId: 'friday-' + i, stats: [
				{ pid: 1, og: { n: 0, lines: [] }, bf: lunchFacts },
			] }, 1);
			day = 5;
			let sync;
			const old = openGuestShop(previous, store, now, false, { ...win,
				addEventListener(key, fn) { if (key === 'storage') sync = fn; },
			});
			const saved = () => JSON.parse(store.get('nh.og'));
			for (const action of monday) {
				if (action === 'покупка') {
					current().buy();
					sync({ key: 'nh.og' });
				} else if (action === 'замена') {
					old.shop.open('counter');
					const before = structuredClone(old.shop.wallet().bud.slots);
					assert.equal(before[1].k, 'level', trace);
					cls(old.panel.filter(n => n.has('bud-row'))[1], 'bud-swap').click();
					assert.match(old.panel.textContent, /Испытание дня/, trace);
					assert.equal(saved().bud.slots[1].k, 'daily', trace);
					assert.deepEqual([saved().bud.slots[0], saved().bud.slots[2]], [before[0], before[2]], trace);
				} else current();
			}
			const mon = saved();
			assert.deepEqual([mon.og, mon.cases, mon.seals, mon.bud.swap], [150, 1, 2, 1], trace);
			day = 6;
			function check(tab) {
				assert.doesNotMatch(tab.panel.textContent, /Испытание дня/, trace);
				const w = tab.shop.wallet();
				assert.equal(w.bud.day, '2026-01-06', trace);
				assert.ok(w.bud.slots.every(s => s.k !== 'daily'), trace);
				return w;
			}
			if (readFirst) check(current());
			old.shop.open('counter');
			old.buy();
			const tue = saved();
			const hero = tue.bud.slots[2];
			const expectedHero = hero.k === 'h_weapon' ? { ...hero, k: 'h_cards', need: 5, thr: { lunch: 5, night: 5 } } : hero;
			const first = check(current());
			const reopened = check(current());
			for (const w of [first, reopened]) {
				assert.deepEqual([w.og, w.cases, w.seals, w.hist], [0, 2, 2, mon.hist], trace);
				assert.deepEqual([w.bud.swap, w.bud.slots[0], w.bud.slots[2]],
					[0, tue.bud.slots[0], expectedHero], trace);
			}
			assert.deepEqual(first.bud, reopened.bud, trace);
			const next = current();
			cls(next.panel.filter(n => n.has('bud-row'))[1], 'bud-swap').click();
			assert.equal(check(next).bud.swap, 1, trace);
			assert.deepEqual(check(current()).bud, next.shop.wallet().bud, trace);
			paths++;
		}
	}
	assert.equal(paths, 12);
	t.diagnostic(`Проверено порядков покупки, личной замены и просмотра: ${paths}`);
});

function* actionOrders(actions) {
	if (!actions.length) yield [];
	for (const action of actions) {
		for (const rest of actionOrders(actions.filter(a => a !== action))) yield [action, ...rest];
	}
}

function* mixedShopOrders() {
	for (const order of actionOrders(['купить', 'заменить', 'Орда', 'Обед', 'прочитать', 'переоткрыть'])) {
		if (order.indexOf('прочитать') > order.indexOf('переоткрыть')) continue;
		// Каждая граница между действиями может быть полуночью UTC.
		for (let split = 0; split <= order.length; split++) {
			for (const oldBuy of [false, true]) {
				for (const oldSwap of [false, true]) yield { order, split, oldBuy, oldSwap };
			}
		}
	}
}

test('две Лавки за два дня: покупка, замена, Орда, Обед, просмотр и повторный вход', async t => {
	const { setupShop } = await load();
	const previous = await loadPreviousShop(t);
	let day = 2;
	const now = () => Date.UTC(2026, 0, day, 12);
	const friday = memStore({ 'nh.gid': 'g:87', 'nh.og': JSON.stringify({ og: 300, seals: 2 }) });
	const start = openGuestShop(setupShop, friday, now, true);
	function run(shop, runId, n, bf) {
		return shop.over({ runId, stats: [{ pid: 1, og: { n, lines: [] }, bf }] }, 1);
	}
	for (let i = 0; i < 3; i++) run(start.shop, 'friday-' + i, 0, lunchFacts);

	let paths = 0;
	for (const { order, split, oldBuy, oldSwap } of mixedShopOrders()) {
		const trace = JSON.stringify({ order, split, oldBuy, oldSwap });
		const store = memStore(Object.fromEntries(friday.m));
		const old = () => openGuestShop(previous, store, now, false);
		const fresh = () => openGuestShop(setupShop, store, now, true);
		let lastIssue = null, bought = 0, paid = 0, earnedSeals = 0;
		for (day = 5; day <= 6; day++) {
			let swapped = 0;
			let progressSlots = [];
			const checked = tab => {
				const w = tab.shop.wallet();
				assert.equal(w.bud.day, utcDay(now()), trace);
				if (w.bud.slots.some(s => s.k === 'daily')) {
					assert.ok(lastIssue === null || day === lastIssue || day - lastIssue >= 7, trace);
					lastIssue = day;
				}
				assert.deepEqual([w.og, w.cases, w.seals, w.bud.swap],
					[300 + paid - bought * BUNDLE_PRICE, bought + Math.floor((2 + earnedSeals) / 3),
						(2 + earnedSeals) % 3, swapped], trace);
				for (const [i, slot] of progressSlots.entries()) {
					if (slot) assert.deepEqual(w.bud.slots[i], slot, trace);
				}
				return w.bud;
			};
			for (const action of day === 5 ? order.slice(0, split) : order.slice(split)) {
				if (action === 'купить' || action === 'заменить') {
					const stale = action === 'купить' ? oldBuy : oldSwap;
					const tab = stale ? old() : fresh();
					if (!stale) checked(tab);
					if (action === 'купить') {
						tab.buy();
						bought++;
					} else {
						const before = structuredClone(tab.shop.wallet().bud);
						const i = before.slots[2].done ? 1 : 2;
						const row = tab.panel.filter(n => n.has('bud-row'))[i];
						cls(row, 'bud-swap').click();
						const after = tab.shop.wallet().bud;
						swapped = Number(after.slots[i].k !== before.slots[i].k);
						assert.equal(after.swap, swapped, trace);
						if (swapped) {
							// У старого оружейного условия после обновления другая карточка.
							const expected = stale ? boardForDay({ ...tab.shop.wallet(),
								lastDailyIssue: lastIssue && utcDay(Date.UTC(2026, 0, lastIssue)) }, utcDay(now()), 'g:87').bud : after;
							progressSlots[i] = structuredClone(expected.slots[i]);
							assert.equal(after.slots[i].prog, 0, trace);
							for (const j of [0, 1, 2].filter(j => j !== i)) {
								assert.deepEqual(after.slots[j], before.slots[j], trace);
							}
						}
					}
					if (!stale) checked(tab);
				} else {
					const tab = fresh();
					const before = checked(tab);
					if (action === 'Орда') {
						run(tab.shop, 'horde', 0, { horde: true });
						assert.deepEqual(checked(tab), before, trace);
					}
					if (action === 'Обед') {
						run(tab.shop, 'lunch', 7, { ...lunchFacts, bosses: 2, weapons: 4, awards: 1, present: 11, kills: 13 });
						paid += 7;
						const progress = { arsenal: 4, bosses: 2, awards: 1, h_survive: 11,
							h_kills: 13, h_cards: 4, h_boss: 2, kills: 13, survive: 11, level: 1 };
						for (const s of tab.shop.wallet().bud.slots) {
							assert.equal(s.prog, progress[s.k] ?? 0, trace);
							assert.equal(s.done, s.prog >= s.need, trace);
							if (s.done) earnedSeals++;
						}
						progressSlots = structuredClone(tab.shop.wallet().bud.slots);
						checked(tab);
					}
				}
			}
			const board = checked(fresh());
			assert.deepEqual(checked(fresh()), board, trace);
		}
		paths++;
	}
	assert.equal(paths, 10080);
	t.diagnostic(`Проверено порядков с учётом дня и версии вкладки: ${paths}`);
});

test('показ испытания сохраняет дату отдельно от кошелька гостя на семь суток', async () => {
	const { setupShop } = await load();
	for (const gap of [0, 1, 6, 7, 8]) {
		let now = Date.UTC(2025, 11, 30, 12);
		const store = memStore({ 'nh.gid': 'g:87' });
		function saveOldBoard() {
			store.set('nh.og', JSON.stringify({ hist: Array(3).fill({ h: 'witch', m: 'lunch' }),
				bud: { day: utcDay(now), slots: [
					{ k: 'bosses', where: 'portal' }, { k: 'daily', where: 'personal' },
					{ k: 'h_kills', where: 'mine', hero: 'witch', prog: 13 },
				] } }));
		}
		saveOldBoard();
		const wallet = store.get('nh.og');
		const dom = setupDom();
		const shop = setupShop({ net: {}, store, now: () => now, doc: dom.doc, win, timers: fakeTimers() });
		shop.open('shelf');
		assert.equal(store.get('nh.ogDailyIssued.g:87'), null);
		shop.open('counter');
		assert.match(dom.byId('shop-panel').textContent, /Испытание дня/);
		assert.equal(store.get('nh.ogDailyIssued.g:87'), '2025-12-30');
		assert.equal(store.get('nh.og'), wallet);

		now += gap * dayMs;
		saveOldBoard();
		const next = openGuestShop(setupShop, store, () => now, true);
		const offered = gap === 0 || gap >= 7;
		assert.equal(next.shop.wallet().bud.slots[1].k === 'daily', offered);
		assert.equal(next.shop.wallet().bud.slots[2].prog, 13);
		assert.equal(store.get('nh.ogDailyIssued.g:87'), offered ? utcDay(now) : '2025-12-30');
	}
});

test('семь суток после утраты старой доски и доска с известным результатом', async () => {
	const { setupShop } = await load();
	const start = Date.UTC(2025, 11, 31, 12);
	const oldBoard = (day, personal) => ({ day, swap: 0, slots: [
		{ k: 'bosses', where: 'portal', prog: 1 }, { k: personal, where: 'personal' },
		{ k: 'h_kills', where: 'mine', hero: 'witch', prog: 13 },
	] });
	const prior = utcDay(start);
	for (const gap of [1, 6, 7]) for (const savedInTime of [false, true]) {
		const now = () => start + gap * dayMs;
		const raw = { og: 300, hist: Array(3).fill({ h: 'witch', m: 'lunch' }),
			past: [[prior, ['level', 'h_kills']]], bud: oldBoard(prior, 'level') };
		const store = memStore({ 'nh.gid': 'g:1', 'nh.og': JSON.stringify(raw) });
		const fresh = () => openGuestShop(setupShop, store, now, true);
		// Покупка после полуночи ещё видит вчерашние карточки, если старая вкладка их не затёрла.
		if (savedInTime) fresh().buy();
		const wallet = JSON.parse(store.get('nh.og'));
		wallet.bud = oldBoard(utcDay(now()), 'daily');
		wallet.past.push([wallet.bud.day, ['daily', 'h_kills']]);
		store.set('nh.og', JSON.stringify(wallet));
		const offered = savedInTime || gap === 7;
		for (let visit = 0; visit < 2; visit++) {
			const w = fresh().shop.wallet();
			assert.equal(w.bud.slots[1].k === 'daily', offered);
			assert.deepEqual([w.bud.slots[0].prog, w.bud.slots[2].prog], [1, 13]);
		}
	}
});

const calendarStart = Date.UTC(2025, 11, 8, 12);
const dayMs = 86_400_000;
const lunchFacts = { hero: 'witch', mode: 'lunch', lvl: 1 };

// Каждый вход заново читает кошелёк. На портале между входами выгружаем игрока из кеша.
function guestCalendar(setupShop, id) {
	const store = memStore({ 'nh.gid': 'g:' + id, 'nh.og': JSON.stringify({ og: 10000 }) });
	return async now => {
		const dom = setupDom();
		const shop = setupShop({ net: {}, store, now: () => now, doc: dom.doc, win, timers: fakeTimers() });
		const panel = dom.byId('shop-panel');
		return {
			board: () => shop.bag().bud,
			open: () => shop.open('counter'),
			swap: () => cls(panel, 'bud-swap').click(),
			buy: () => { for (let i = 0; i < 2; i++) cls(panel, 'counter-buy').click(); },
			run: runId => shop.over({ runId, stats: [{ pid: 1, og: { n: 1, lines: [] }, bf: lunchFacts }] }, 1),
			saved: () => JSON.parse(store.get('nh.og')),
			leave() {},
		};
	};
}

function portalCalendar(id) {
	const uid = String(id);
	const saved = new Map([[playerKey(uid), recordJson({ ...emptyRecord(uid), og: 10000 })]]);
	let time;
	const store = new ProgressStore({ now: () => time, backend: {
		get: async k => saved.get(k) ?? null, put: async (k, v) => saved.set(k, v),
	} });
	return async now => {
		time = now;
		const rec = await store.retain(uid);
		return {
			board: () => progressMsg(store, rec, now).bud,
			open: () => progressMsg(store, rec, now),
			swap: () => assert.ok(store.shop(uid, { t: 'swap', i: 1 }).ok),
			buy: () => assert.ok(store.shop(uid, { t: 'buyCase' }).ok),
			run: runId => store.payRun(uid, { runId, n: 1, bf: lunchFacts }),
			saved: () => JSON.parse(saved.get(playerKey(uid))),
			async leave() {
				store.release(uid);
				await Promise.all(store.tick());
				await Promise.all(store.tick());
				assert.equal(store.record(uid), null);
			},
		};
	};
}

for (const portal of [false, true]) {
	const kind = portal ? 'портал' : 'гость';
	test(kind + ': просмотр 5 января без действий и повторный вход 6 января', async () => {
		const visit = portal ? portalCalendar(45) : guestCalendar((await load()).setupShop, 87);
		const friday = await visit(Date.UTC(2026, 0, 2, 12));
		for (let i = 0; i < 3; i++) friday.run('friday-' + i);
		await friday.leave();
		const issued = [];
		for (const day of [5, 6]) {
			const session = await visit(Date.UTC(2026, 0, day, 12));
			session.open();
			issued.push(session.board().slots.some(s => s.k === 'daily'));
			await session.leave();
			assert.equal(session.saved().bud.day, '2026-01-02');
		}
		assert.notDeepEqual(issued, [true, true]);
	});

	test(kind + ': 200 номеров × 60 суток через Новый год, пропуски, покупки и замены', async t => {
		const setup = portal ? null : (await load()).setupShop;
		const calendar = id => portal ? portalCalendar(id) : guestCalendar(setup, id);
		let initialDaily = 0, swappedDaily = 0;
		for (let id = 1; id <= 200; id++) {
			// Идентичные действия. Первый кошелёк видит доску каждый день, второй пропускает дни без действий.
			const visits = [calendar(id), calendar(id)];
			for (const visit of visits) {
				const start = await visit(calendarStart - 3 * dayMs);
				for (let i = 0; i < 3; i++) start.run('start-' + i);
				await start.leave();
			}
			let previousDaily = -7, previousVisitDaily = false;
			for (let d = 0; d < 60; d++) {
				const now = calendarStart + d * dayMs;
				const weekday = ![0, 6].includes(new Date(now).getUTCDay());
				const action = weekday && ['buy', 'swap', 'run'][(id + d) % 9];
				const first = await visits[0](now);
				first.open();
				const board = first.board();
				if (weekday) assert.equal(board.day, utcDay(now));
				else assert.equal(board, null);
				let daily = weekday && board.slots.some(s => s.k === 'daily');
				if (daily) initialDaily++;
				if (action) {
					const savedBefore = first.saved();
					const second = await visits[1](now);
					second.open();
					assert.deepEqual(second.board(), board, kind + ' ' + id + ' ' + utcDay(now));
					for (const session of [first, second]) {
						if (action === 'buy') session.buy();
						if (action === 'swap') session.swap();
						if (action === 'run') session.run('run-' + d);
					}
					const after = first.board();
					assert.deepEqual(second.board(), after);
					if (action === 'swap') {
						assert.equal(after.swap, 1);
						if (after.slots.some(s => s.k === 'daily')) { swappedDaily++; daily = true; }
					}
					assert.ok(!(previousVisitDaily && daily), 'повтор при пропуске дней ' + kind + ' ' + id + ' ' + utcDay(now));
					previousVisitDaily = daily;
					await second.leave();
					const savedAfter = second.saved();
					if (action === 'buy') {
						assert.equal(savedAfter.cases, savedBefore.cases + 1);
						assert.equal(savedAfter.og, savedBefore.og - BUNDLE_PRICE);
						assert.deepEqual(savedAfter.bud, savedBefore.bud);
						assert.deepEqual(savedAfter.past, savedBefore.past);
					} else {
						assert.equal(savedAfter.bud.day, utcDay(now));
					}
				}
				await first.leave();
				if (daily) {
					assert.ok(d - previousDaily >= 7, kind + ' ' + id + ' ' + utcDay(now));
					previousDaily = d;
				}
			}
		}
		assert.ok(initialDaily > 0 && swappedDaily > 0);
		t.diagnostic(`Испытание на утренней доске: ${initialDaily}, получено заменой: ${swappedDaily}`);
	});
}

test('та же вкладка после полуночи UTC показывает новую доску при открытии Лавки', async () => {
	const { setupShop } = await load();
	for (const portal of [false, true]) {
		const sent = [], dom = setupDom();
		let now = Date.UTC(2026, 0, 5, 23, 59);
		const shop = setupShop({ net: { portal, connected: true, send: m => sent.push(m) },
			store: memStore(), now: () => now, doc: dom.doc, win, timers: fakeTimers() });
		const rec = emptyRecord('45');
		const prog = () => progressMsg({ enabled: true }, rec, now);
		if (portal) shop.prog(prog());
		shop.open();
		assert.equal(shop.bag().bud.day, '2026-01-05');
		now += 60000;
		shop.open();
		if (portal) {
			assert.equal(shop.bag().bud, null);
			assert.equal(sent.at(-1).t, 'shopSync');
			shop.prog({ ...prog(), shopSync: sent.at(-1).seq });
		}
		assert.equal(shop.bag().bud.day, '2026-01-06');
		assert.equal(dom.byId('shop-panel').filter(n => n.has('bud-row')).length, 3);
	}
});
