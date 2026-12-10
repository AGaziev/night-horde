// #139 «Лавка Свечника» in the browser, on a small DOM stub: the shop dialog (tabs, «Купить → Точно? → Надето ✓»,
// «Не хватает N» with progress, goal), the guest wallet (once per runId, the daily challenge once per UTC day), the
// portal wallet from `prog` (the client sends only the item id), the player's line and the «Огарки» block of the results.
// node server/shop-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { SHOP_ITEMS, dealFor, priceOf, utcDay } from '../public/shared/shop.js';

class Node {
	constructor(tag) {
		this.tag = tag; this.children = []; this.parent = null; this.style = {}; this.dataset = {}; this.attributes = {}; this.listeners = {};
		this.className = ''; this.hidden = false; this.text = '';
		const self = this;
		this.classList = {
			add: (...c) => { const s = new Set(self.className.split(' ').filter(Boolean)); c.forEach((x) => s.add(x)); self.className = [...s].join(' '); },
			contains: (c) => self.className.split(' ').includes(c),
			toggle() {},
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
	focus() {}
	showModal() { this.open = true; }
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
	const doc = {
		createElement: (tag) => new Node(tag), createTextNode: textNode, getElementById: byId,
		querySelectorAll: (sel) => (sel === '[data-shop-balance]' ? [balance] : sel === '[data-open-shop]' ? [menuButton] : []),
		querySelector: (sel) => {
			const m = /data-item="([^"]+)"\]( \.shop-buy)?/.exec(sel);
			if (!m) return null;
			const card = byId('shop-panel').find((n) => n.dataset.item === m[1]);
			return m[2] ? card?.find((n) => n.className.includes('shop-buy')) : card;
		},
	};
	return { doc, byId, menuButton, balance };
}

async function load() {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-client-'));
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const source = fs.readFileSync(new URL('../public/js/shop.js', import.meta.url), 'utf8').replace(/'\/shared\/([^']+)'/g,
		(_, file) => JSON.stringify(new URL('../public/shared/' + file, import.meta.url).href));
	fs.writeFileSync(path.join(tmp, 'shop.js'), source);
	return import(pathToFileURL(path.join(tmp, 'shop.js')));
}

const memStore = (init = {}) => { const m = new Map(Object.entries(init)); return { m, get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, String(v)) }; };
const fakeTimers = () => { const q = []; return { q, set: (fn, ms) => { q.push({ fn, ms }); return q.length; }, clear: () => {}, run() { for (const t of q.splice(0).sort((a, b) => a.ms - b.ms)) t.fn(); } }; };
const win = { matchMedia: () => ({ matches: false }) };
const buttonOf = (byId, id) => byId('shop-panel').find((n) => n.dataset.item === id).find((n) => n.className.includes('shop-buy'));

test('гость: витрина, покупка в два нажатия, «не хватает», цель и огарки за забег один раз', async () => {
	const { setupShop } = await load();
	const { doc, byId, menuButton, balance } = setupDom();
	const sent = [], toasts = [], sounds = [];
	const day = utcDay();
	const cheap = SHOP_ITEMS.find((i) => i.slot === 'sign' && i.id !== dealFor(day) && i.price === 60);
	const store = memStore({ 'nh.og': JSON.stringify({ og: 70, own: ['__proto__', 's_owl'], wear: { sign: 's_raven' } }) });
	const timers = fakeTimers();
	const shop = setupShop({ net: { send: (m) => sent.push(m) }, store, sound: { ogBuy: () => sounds.push('buy'), ogDeny: () => sounds.push('deny') }, toast: (t) => toasts.push(t), getName: () => 'Алан', doc, win, timers });
	assert.equal(balance.textContent, '70');
	assert.deepEqual(shop.wallet().own, ['s_owl'], 'junk dropped');
	assert.equal(shop.wear().sign, null, 'a sign that is not owned is not worn');
	menuButton.click();
	assert.equal(byId('shop').open, true);
	const tabs = byId('shop-tabs').children;
	assert.deepEqual(tabs.map((t) => t.attributes.role), ['tab', 'tab', 'tab', 'tab']);
	assert.deepEqual(tabs.map((t) => t.textContent), ['Титулы', 'Знаки', 'Таблички', 'Скоро']);
	assert.equal(tabs[0].attributes['aria-selected'], 'true');
	assert.equal(byId('shop-panel').filter((n) => n.className.startsWith('shop-card')).length, 8);
	assert.match(byId('shop-note').textContent, /в этом браузере/);
	tabs[1].click();
	assert.equal(byId('shop-panel').filter((n) => n.className.startsWith('shop-card')).length, 7);
	// Buy: first press asks, the second buys; the price is the shared one.
	let b = buttonOf(byId, cheap.id);
	assert.equal(b.textContent, 'Купить · 60 ');
	assert.match(b.attributes['aria-label'], new RegExp(`${cheap.name}, знак, 60 огарков`));
	b.click();
	b = buttonOf(byId, cheap.id);
	assert.equal(b.dataset.state, 'confirm');
	assert.equal(b.textContent, 'Точно? 60 ');
	b.click();
	assert.equal(shop.wallet().og, 10);
	assert.equal(shop.wear().sign, cheap.id, 'worn at once');
	assert.deepEqual(sent.at(-1), { t: 'wear', wear: { title: null, sign: cheap.id, plate: null } }, 'the room sees it');
	assert.equal(JSON.parse(store.get('nh.og')).og, 10, 'kept in the browser');
	assert.equal(buttonOf(byId, cheap.id).textContent, 'Надето ✓');
	assert.deepEqual(sounds, ['buy']);
	// Not enough: a disabled button with what is missing and a progress bar.
	const raven = buttonOf(byId, 's_raven');
	assert.equal(raven.dataset.state, 'short');
	assert.equal(raven.textContent, `Не хватает ${priceOf('s_raven', day) - 10} `);
	assert.equal(raven.attributes['aria-disabled'], 'true');
	const bar = byId('shop-panel').find((n) => n.dataset.item === 's_raven').find((n) => n.attributes.role === 'progressbar');
	assert.equal(bar.attributes['aria-valuenow'], '10');
	raven.click();
	assert.equal(shop.wallet().og, 10, 'nothing bought');
	// A confirm that waits too long goes back.
	const owl = buttonOf(byId, 's_owl');
	assert.equal(owl.textContent, 'Надеть');
	owl.click();
	assert.equal(shop.wear().sign, 's_owl');
	const goal = byId('shop-panel').find((n) => n.dataset.item === 's_raven').find((n) => n.className === 'shop-goal');
	goal.click();
	assert.equal(shop.goal(), 's_raven');
	// The results: огарки join the guest wallet once per runId; the daily challenge once a UTC day.
	const over = (runId, n, daily = null) => ({ runId, daily, stats: [{ pid: 7, og: { n, lines: [{ k: 'life', label: 'Дожили до 08:00', v: n }] } }] });
	assert.equal(shop.over(over('r1', 18), 7).balance, 28);
	assert.equal(shop.over(over('r1', 18), 7).balance, 28, 'the resent `over` of a reconnect does not pay twice');
	assert.equal(shop.over(over('d1', 40, { day }), 7).balance, 68);
	const again = shop.over(over('d2', 40, { day }), 7);
	assert.equal(again.balance, 68);
	assert.equal(again.og.lines[0].k, 'dailyPaid');
	assert.equal(shop.over({ runId: 'x', stats: [] }, 7), null, 'a director or spectator has no block');
});

test('гость: вкладка открыта через полночь UTC — испытание дня платит в каждый из двух дней, повтор нет', async () => {
	const { setupShop } = await load();
	const { doc } = setupDom();
	let now = Date.parse('2026-12-10T23:50:00Z');
	const store = memStore({ 'nh.og': JSON.stringify({ og: 0 }) });
	const shop = setupShop({ net: { send() {} }, store, now: () => now, doc, win, timers: fakeTimers() });
	shop.prog({ srv: false, day: '2026-12-10', deal: dealFor('2026-12-10') });
	const over = (runId, n) => ({ runId, daily: { day: 'x' }, stats: [{ pid: 7, og: { n, lines: [{ k: 'life', label: 'Дожили', v: n }] } }] });
	assert.equal(shop.over(over('a', 20), 7).balance, 20, 'day 1 pays');
	now = Date.parse('2026-12-11T00:20:00Z');
	const next = shop.over(over('b', 30), 7);
	assert.equal(next.og.n, 30, 'the first daily result of the new UTC day is not marked as paid');
	assert.equal(next.balance, 50, 'day 2 pays in the same tab');
	assert.equal(shop.over(over('b', 30), 7).balance, 50, 'the same result again pays nothing');
	const third = shop.over(over('c', 30), 7);
	assert.equal(third.og.lines[0].k, 'dailyPaid');
	assert.equal(third.balance, 50, 'a second attempt of day 2 pays nothing');
	assert.equal(shop.day(), '2026-12-11', 'the shop moved to the new day');
});

test('игрок портала: кошелёк с сервера, покупка шлёт только id, подарок ветерану', async () => {
	const { setupShop } = await load();
	const { doc, byId } = setupDom();
	const sent = [], toasts = [], sounds = [];
	const shop = setupShop({ net: { send: (m) => sent.push(m) }, store: memStore(), sound: { ogBuy: () => sounds.push('buy'), ogDeny: () => sounds.push('deny') }, toast: (t) => toasts.push(t), doc, win, timers: fakeTimers() });
	const day = '2026-12-10', deal = dealFor(day);
	shop.prog({ t: 'prog', srv: true, og: 300, own: [], wear: {}, goal: null, day, deal, gift: { n: 250, runs: 47 } });
	assert.equal(shop.srv, true);
	assert.match(toasts.at(-1), /За 47 прошлых ночей Свечник отложил вам 250/);
	shop.open('plate');
	const it = SHOP_ITEMS.find((i) => i.slot === 'plate' && i.id !== deal);
	buttonOf(byId, it.id).click();
	buttonOf(byId, it.id).click();
	assert.deepEqual(sent.at(-1), { t: 'buy', id: it.id }, 'no price, no balance');
	assert.equal(buttonOf(byId, it.id).dataset.state, 'wait');
	shop.prog({ t: 'prog', srv: true, og: 300 - it.price, own: [it.id], wear: { plate: it.id }, goal: null, day, deal });
	assert.equal(buttonOf(byId, it.id).textContent, 'Надето ✓');
	assert.deepEqual(sounds, ['buy']);
	assert.equal(byId('shop-balance').textContent, `${300 - it.price} огарков`);
	buttonOf(byId, it.id).click();
	assert.deepEqual(sent.at(-1), { t: 'wear', slot: 'plate', id: null }, 'taking off asks the server');
	// A refusal brings the button back.
	const other = SHOP_ITEMS.find((i) => i.slot === 'plate' && i.id !== deal && i.id !== it.id && i.price <= 300 - it.price);
	buttonOf(byId, other.id).click();
	buttonOf(byId, other.id).click();
	shop.denied();
	assert.equal(buttonOf(byId, other.id).dataset.state, 'buy');
	// Results: the server balance, nothing added in the browser.
	const view = shop.over({ runId: 'r9', stats: [{ pid: 3, og: { n: 18, lines: [], bal: 999 } }] }, 3);
	assert.equal(view.balance, 999);
	assert.equal(shop.wallet().og, 999);
	shop.open('soon');
	const soon = byId('shop-panel').filter((n) => n.className === 'shop-card soon');
	assert.equal(soon.length, 3);
	assert.ok(soon.every((c) => c.find((n) => n.className.includes('shop-buy')).disabled));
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
	assert.equal(line.children[0].title, 'Знак: Кружка');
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
	renderOgBlock(root, og, { balance: 120, goal: 't_master', day: '2026-12-10', onShop: () => sounds.push('shop'), sound: { ogLine: (i) => sounds.push('line' + i), ogTotal: () => sounds.push('total') }, win, doc, timers });
	assert.equal(root.hidden, false);
	assert.equal(root.find((n) => n.className === 'og-total').textContent, '+0', 'counts up from zero');
	timers.run();
	assert.equal(root.find((n) => n.className === 'og-total').textContent, '+18');
	assert.equal(root.filter((n) => n.tag === 'li').length, 4);
	assert.deepEqual(sounds, ['line0', 'line1', 'line2', 'line3', 'total']);
	const goalBar = root.find((n) => n.attributes.role === 'progressbar');
	assert.equal(goalBar.attributes['aria-valuenow'], '120');
	assert.match(root.textContent, /Цель: Хозяин ночи · 120\/300/);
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

test('стили лавки: телефон во весь экран, 2 колонки, пиксели и reduced-motion', () => {
	const css = fs.readFileSync(new URL('../public/shop.css', import.meta.url), 'utf8');
	for (const s of ['@media (max-width: 480px)', 'repeat(2, minmax(0, 1fr))', '100dvh', 'prefers-reduced-motion', 'image-rendering: pixelated']) assert.ok(css.includes(s), s);
	const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
	assert.ok(html.includes('href="/shop.css"'));
	assert.equal((html.match(/data-open-shop/g) ?? []).length, 2, 'menu and lobby');
	for (const id of ['shop', 'shop-tabs', 'shop-panel', 'shop-balance', 'over-og']) assert.ok(html.includes(`id="${id}"`), id);
	assert.match(html, /id="shop-tabs"[^>]*role="tablist"/);
	assert.match(html, /id="shop-balance"[^>]*role="status"/);
});
