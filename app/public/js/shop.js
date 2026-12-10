// #139 «Лавка Свечника»: the wallet of огарки (🕯), the shop dialog, the player's line (sign, title, plate) in the lobby,
// the chat and the results, and the «Огарки» block of the results. A portal user's wallet is kept by the server (prog);
// a guest's lives in this browser (nh.og), with the same shop rules (shared/shop.js). Interface layer only: the signs
// and the coin are Codex pixel art from the shop atlas.
import {
	SHOP_ITEMS, SHOP_SOON, SHOP_SLOTS, SLOT_NAMES, shopItem, sanitizeOwned, sanitizeWear, sanitizeShopId, emptyWear,
	priceOf, dealFor, utcDay, ogWord, buyItem, wearItem, setGoalItem, shopError, DEAL_OFF,
} from '/shared/shop.js';
import { SHOP_BOARD_FILE, shopCellStyle } from '/shared/shop-atlas.js';

const CONFIRM_MS = 3000;
const TABS = [['title', 'Титулы'], ['sign', 'Знаки'], ['plate', 'Таблички'], ['soon', 'Скоро']];
const WHERE = { title: 'лобби · чат · итоги', sign: 'лобби · чат · итоги', plate: 'лобби · итоги' };

function mk(doc, tag, cls, text) {
	const n = doc.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

// A pixel picture from the shop atlas (the coin or a sign), size 16 or 32.
export function shopIcon(key, size = 16, doc = document) {
	const n = mk(doc, 'span', `shop-ico shop-ico-${size}`);
	Object.assign(n.style, shopCellStyle(key));
	n.setAttribute('aria-hidden', 'true');
	if (key === 'coin:0') n.classList.add('shop-coin');
	if (key === 'sign:raven0') n.classList.add('shop-raven');
	return n;
}

// The player's line in the lobby, the chat and the results: a sign before the name, a title after it, a plate behind.
// nameEl is the element holding the name; line gets the plate class (null — no plate, e.g. the chat).
export function decorateName(nameEl, wear, line = null, doc = document) {
	const w = sanitizeWear(wear);
	const sign = shopItem(w.sign), title = shopItem(w.title), plate = shopItem(w.plate);
	if (sign) {
		const ico = shopIcon(sign.cell, 16, doc);
		ico.title = 'Знак: ' + sign.name;
		nameEl.before(ico);
	}
	if (title) {
		const t = mk(doc, 'span', 'shop-title' + (title.legend ? ' legend' : ''), title.name);
		t.title = 'Титул из Лавки Свечника';
		nameEl.after(t);
	}
	if (line && plate) {
		line.classList.add('shop-plate', 'plate-' + plate.id);
		line.title = 'Табличка: ' + plate.name;
	}
}

// Text with the pixel coin in place of «🕯» (the label stays readable for screen readers through aria-label).
function coinText(node, text, doc) {
	const parts = String(text).split('🕯');
	node.replaceChildren();
	parts.forEach((part, i) => {
		if (part) node.append(doc.createTextNode(part));
		if (i < parts.length - 1) node.append(shopIcon('coin:0', 16, doc));
	});
	return node;
}

const reducedMotion = (win) => !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The «Огарки» block of the results: the earned lines one by one, the total counting up, the goal and «В лавку».
export function renderOgBlock(root, og, { balance = null, goal = null, day = utcDay(), onShop = null, sound = null, win = window, doc = document, timers = { set: (fn, ms) => setTimeout(fn, ms) } } = {}) {
	root.replaceChildren();
	root.hidden = !og || !Array.isArray(og.lines);
	if (root.hidden) return;
	const head = mk(doc, 'div', 'og-head');
	const total = mk(doc, 'b', 'og-total', '+0');
	head.append(shopIcon('coin:0', 32, doc), mk(doc, 'span', 'og-title', 'Огарки'), total);
	root.append(head);
	const ul = mk(doc, 'ul', 'og-lines');
	root.append(ul);
	const n = Math.max(0, og.n | 0);
	const instant = reducedMotion(win);
	const rows = og.lines.map((l) => {
		const li = mk(doc, 'li', l.v > 0 ? '' : 'og-zero');
		li.append(mk(doc, 'span', '', l.label), mk(doc, 'b', '', l.v > 0 ? `+${l.v}` : l.v < 0 ? String(l.v) : ''));
		return li;
	});
	const foot = mk(doc, 'div', 'og-foot');
	const it = shopItem(goal);
	if (balance !== null) foot.append(coinText(mk(doc, 'span', 'og-bal'), `Всего: ${balance} 🕯`, doc));
	if (it && balance !== null) {
		const price = priceOf(it.id, day);
		const bar = mk(doc, 'div', 'og-goal');
		const lbl = mk(doc, 'span', '', balance >= price ? `Хватает на «${it.name}»!` : `Цель: ${it.name} · ${balance}/${price}`);
		const track = mk(doc, 'span', 'og-track');
		const fill = mk(doc, 'span', 'og-fill');
		fill.style.width = `${Math.min(100, Math.round((balance / price) * 100))}%`;
		track.append(fill);
		track.setAttribute('role', 'progressbar');
		track.setAttribute('aria-valuemin', '0');
		track.setAttribute('aria-valuemax', String(price));
		track.setAttribute('aria-valuenow', String(Math.min(balance, price)));
		track.setAttribute('aria-label', `Цель: ${it.name}`);
		bar.append(lbl, track);
		if (balance >= price) bar.classList.add('ready');
		foot.append(bar);
	}
	if (onShop) {
		const b = mk(doc, 'button', 'btn btn-small', 'В лавку');
		b.type = 'button';
		b.addEventListener('click', () => onShop());
		foot.append(b);
	}
	root.append(foot);
	if (instant) {
		ul.append(...rows);
		total.textContent = `+${n}`;
		return;
	}
	// 0.4 s after the results, a line every 180 ms with a rising «тинь», then the total counts up in 0.8 s.
	rows.forEach((li, i) => timers.set(() => {
		ul.append(li);
		li.classList.add('og-in');
		if (og.lines[i].v > 0) sound?.ogLine?.(i);
	}, 400 + i * 180));
	const start = 400 + rows.length * 180;
	const steps = 16;
	for (let s = 1; s <= steps; s++) {
		timers.set(() => {
			total.textContent = `+${Math.round((n * s) / steps)}`;
			if (s === steps && n > 0) {
				sound?.ogTotal?.();
				head.classList.add('og-done');
			}
		}, start + s * 50);
	}
}

// The wallet, the shop dialog and its buttons. store: localStorage-like {get, set}; sound: Sound; toast(text, kind).
export function setupShop({ net, store, sound = null, toast = () => {}, getName = () => '', inRun = () => false, now = () => Date.now(), doc = document, win = window, timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) } }) {
	const $ = (id) => doc.getElementById(id);
	const dialog = $('shop');
	const readGuest = () => {
		try {
			const raw = JSON.parse(store.get('nh.og') || '{}') || {};
			const own = sanitizeOwned(raw.own);
			return { og: Math.max(0, Math.floor(+raw.og || 0)), own, wear: sanitizeWear(raw.wear, own), goal: sanitizeShopId(raw.goal) };
		} catch {
			return { og: 0, own: [], wear: emptyWear(), goal: null };
		}
	};
	const st = { srv: false, w: readGuest(), day: null, deal: null, tab: 'title', confirm: null, confirmTimer: null, pendingBuy: null };
	const listeners = new Set();
	// #139: the day comes from the clock on every use: a tab left open past UTC midnight moves to the new day.
	// The server's day and deal count only while they are today's.
	const today = () => utcDay(now());
	const deal = () => (st.deal && st.day === today() ? st.deal : dealFor(today()));
	const saveGuest = () => { if (!st.srv) store.set('nh.og', JSON.stringify(st.w)); };

	function changed() {
		for (const b of doc.querySelectorAll('[data-shop-balance]')) b.textContent = String(st.w.og);
		for (const b of doc.querySelectorAll('[data-open-shop]')) b.setAttribute('aria-label', `Лавка Свечника: ${st.w.og} ${ogWord(st.w.og)}`);
		if (dialog?.open) render();
		for (const fn of listeners) fn(api.wear());
	}

	// --- dialog ---

	function tabButton(id, label) {
		const b = mk(doc, 'button', 'shop-tab', label);
		b.type = 'button';
		b.id = 'shop-tab-' + id;
		b.setAttribute('role', 'tab');
		b.setAttribute('aria-controls', 'shop-panel');
		b.setAttribute('aria-selected', String(st.tab === id));
		b.tabIndex = st.tab === id ? 0 : -1;
		b.addEventListener('click', () => { st.tab = id; render(); $('shop-tab-' + id)?.focus(); });
		b.addEventListener('keydown', (e) => {
			const i = TABS.findIndex(([t]) => t === id);
			const next = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i + TABS.length - 1) % TABS.length] : null;
			if (!next) return;
			e.preventDefault();
			st.tab = next[0];
			render();
			$('shop-tab-' + next[0])?.focus();
		});
		return b;
	}

	// How the item looks on the player's own line.
	function preview(it) {
		const box = mk(doc, 'div', 'shop-prev');
		if (it.slot === 'sign') {
			box.append(shopIcon(it.cell, 32, doc));
			return box;
		}
		const line = mk(doc, 'div', 'shop-line');
		const name = mk(doc, 'span', 'shop-line-name', getName() || 'Вы');
		line.append(name);
		box.append(line);
		decorateName(name, { [it.slot]: it.id }, line, doc);
		return box;
	}

	function card(it) {
		const owned = st.w.own.includes(it.id), worn = st.w.wear[it.slot] === it.id;
		const price = priceOf(it.id, today()), isDeal = it.id === deal();
		const short = Math.max(0, price - st.w.og);
		const c = mk(doc, 'div', 'shop-card' + (it.legend ? ' legend' : '') + (owned ? ' owned' : '') + (isDeal && !owned ? ' deal' : ''));
		c.dataset.item = it.id;
		if (isDeal && !owned) c.append(mk(doc, 'span', 'shop-deal-tag', `Товар дня −${Math.round(DEAL_OFF * 100)}%`));
		c.append(preview(it), mk(doc, 'b', 'shop-name', it.name), mk(doc, 'span', 'shop-text', it.text));
		const where = mk(doc, 'span', 'shop-where', WHERE[it.slot]);
		c.append(where);
		const b = mk(doc, 'button', 'btn btn-small shop-buy');
		b.type = 'button';
		let label, state;
		if (worn) { label = 'Надето ✓'; state = 'worn'; }
		else if (owned) { label = 'Надеть'; state = 'owned'; }
		else if (st.pendingBuy === it.id) { label = 'Покупаем…'; state = 'wait'; }
		else if (st.confirm === it.id) { label = `Точно? ${price} 🕯`; state = 'confirm'; }
		else if (short > 0) { label = `Не хватает ${short} 🕯`; state = 'short'; }
		else { label = `Купить · ${price} 🕯`; state = 'buy'; }
		coinText(b, label, doc);
		b.dataset.state = state;
		const priceText = `${price} ${ogWord(price)}${isDeal ? ', товар дня' : ''}`;
		b.setAttribute('aria-label', `${it.name}, ${SLOT_NAMES[it.slot].toLowerCase()}, ${priceText}: ${state === 'short' ? `не хватает ${short}` : label}`);
		if (state === 'short' || state === 'wait') b.setAttribute('aria-disabled', 'true');
		b.addEventListener('click', () => press(it, state));
		c.append(b);
		if (state === 'short') {
			const track = mk(doc, 'span', 'og-track');
			const fill = mk(doc, 'span', 'og-fill');
			fill.style.width = `${Math.round((st.w.og / price) * 100)}%`;
			track.append(fill);
			track.setAttribute('role', 'progressbar');
			track.setAttribute('aria-valuemin', '0');
			track.setAttribute('aria-valuemax', String(price));
			track.setAttribute('aria-valuenow', String(st.w.og));
			track.setAttribute('aria-label', `Накоплено на «${it.name}»`);
			c.append(track);
		}
		if (!owned) {
			const g = mk(doc, 'button', 'shop-goal', st.w.goal === it.id ? '★ Цель' : '☆ Сделать целью');
			g.type = 'button';
			g.setAttribute('aria-pressed', String(st.w.goal === it.id));
			g.addEventListener('click', () => setGoal(st.w.goal === it.id ? null : it.id));
			c.append(g);
		}
		return c;
	}

	function soonCard(s) {
		const c = mk(doc, 'div', 'shop-card soon');
		const box = mk(doc, 'div', 'shop-prev');
		box.append(mk(doc, 'span', 'shop-soon-mark', '?'));
		c.append(box, mk(doc, 'b', 'shop-name', s.name), mk(doc, 'span', 'shop-text', s.text), coinText(mk(doc, 'span', 'shop-where'), `≈ ${s.price} 🕯`, doc));
		const b = mk(doc, 'button', 'btn btn-small shop-buy', 'Скоро');
		b.type = 'button';
		b.disabled = true;
		c.append(b);
		return c;
	}

	function render() {
		const tabs = $('shop-tabs');
		tabs.replaceChildren(...TABS.map(([id, label]) => tabButton(id, label)));
		$('shop-panel').setAttribute('aria-labelledby', 'shop-tab-' + st.tab);
		$('shop-balance').textContent = `${st.w.og} ${ogWord(st.w.og)}`;
		const d = shopItem(deal());
		coinText($('shop-deal'), d ? `Товар дня: ${d.name} за ${priceOf(d.id, today())} 🕯` : '', doc);
		$('shop-note').textContent = st.srv ? '' : 'Огарки гостя хранятся в этом браузере. Войдите через портал, чтобы они не потерялись.';
		$('shop-note').hidden = st.srv;
		const mine = $('shop-mine');
		const line = mk(doc, 'div', 'shop-line');
		const name = mk(doc, 'span', 'shop-line-name', getName() || 'Вы');
		line.append(name);
		decorateName(name, st.w.wear, line, doc);
		mine.replaceChildren(mk(doc, 'span', 'muted small', 'Вас видят так:'), line);
		const panel = $('shop-panel');
		const grid = mk(doc, 'div', 'shop-grid');
		if (st.tab === 'soon') {
			grid.append(...SHOP_SOON.map(soonCard));
			panel.replaceChildren(mk(doc, 'p', 'muted small', 'Скины оружия и героев придут на эту полку. Цена — ориентир, предзаказа нет.'), grid);
		} else {
			grid.append(...SHOP_ITEMS.filter((i) => i.slot === st.tab).map(card));
			panel.replaceChildren(mk(doc, 'p', 'muted small', 'Только внешний вид: на силу, баланс и цвет игрока не влияет.'), grid);
		}
	}

	function open(tab) {
		if (!dialog) return;
		if (tab) st.tab = tab;
		st.confirm = null;
		render();
		if (!dialog.open) dialog.showModal();
	}

	// --- actions ---

	function press(it, state) {
		if (state === 'worn') return wear(it.slot, null);
		if (state === 'owned') return wear(it.slot, it.id);
		if (state === 'short') { sound?.ogDeny?.(); return; }
		if (state === 'wait') return;
		if (inRun()) { toast(shopError('run'), 'info'); return; }
		if (state === 'buy') {
			st.confirm = it.id;
			timers.clear(st.confirmTimer);
			st.confirmTimer = timers.set(() => { if (st.confirm === it.id) { st.confirm = null; render(); } }, CONFIRM_MS);
			render();
			doc.querySelector(`.shop-card[data-item="${it.id}"] .shop-buy`)?.focus();
			return;
		}
		// confirm → buy
		st.confirm = null;
		timers.clear(st.confirmTimer);
		if (st.srv) {
			st.pendingBuy = it.id;
			render();
			net.send({ t: 'buy', id: it.id });
			return;
		}
		const r = buyItem(st.w, it.id, today());
		if (!r.ok) { toast(shopError(r.code, r.need), 'info'); sound?.ogDeny?.(); render(); return; }
		saveGuest();
		bought(it.id);
		net.send({ t: 'wear', wear: st.w.wear });
		changed();
	}

	function bought(id) {
		sound?.ogBuy?.();
		const it = shopItem(id);
		toast(`Куплено и надето: ${it?.name ?? ''}`, 'info');
		timers.set(() => doc.querySelector(`.shop-card[data-item="${id}"]`)?.classList.add('stamp'), 0);
	}

	function wear(slot, id) {
		if (st.srv) {
			net.send({ t: 'wear', slot, id });
			return;
		}
		if (!wearItem(st.w, slot, id).ok) return;
		saveGuest();
		net.send({ t: 'wear', wear: st.w.wear });
		changed();
	}

	function setGoal(id) {
		if (st.srv) {
			net.send({ t: 'goal', id });
			return;
		}
		if (!setGoalItem(st.w, id).ok) return;
		saveGuest();
		changed();
	}

	const api = {
		open,
		get srv() { return st.srv; },
		wallet: () => st.w,
		wear: () => ({ ...st.w.wear }),
		day: today,
		onWear(fn) { listeners.add(fn); },
		// `prog` from the server: a portal user's wallet replaces the guest one; the veteran gift is announced once.
		prog(msg) {
			if (msg.day) st.day = msg.day;
			if (msg.deal) st.deal = msg.deal;
			if (!msg.srv || typeof msg.og !== 'number') return;
			st.srv = true;
			const own = sanitizeOwned(msg.own);
			const before = st.pendingBuy;
			st.w = { og: Math.max(0, msg.og | 0), own, wear: sanitizeWear(msg.wear, own), goal: sanitizeShopId(msg.goal) };
			st.dly = msg.dly ?? null;
			if (before && own.includes(before)) bought(before);
			st.pendingBuy = null;
			if (msg.gift?.n > 0) toast(`За ${msg.gift.runs} прошлых ${msg.gift.runs % 10 === 1 && msg.gift.runs % 100 !== 11 ? 'ночь' : 'ночей'} Свечник отложил вам ${msg.gift.n} 🕯`, 'info');
			changed();
		},
		// A shop refusal (`err`) while a purchase waits: the button comes back.
		denied() {
			if (!st.pendingBuy) return;
			st.pendingBuy = null;
			sound?.ogDeny?.();
			changed();
		},
		// `over`: this player's огарки for the results. A guest adds them to the browser wallet once per runId (the server
		// resends `over` on reconnect) and the daily challenge once per UTC day; a portal user's balance comes in og.bal.
		over(msg, me) {
			const mine = (Array.isArray(msg.stats) ? msg.stats : []).find((s) => s.pid === me);
			let og = mine?.og && Array.isArray(mine.og.lines) ? { ...mine.og } : null;
			if (!og) return null;
			if (st.srv) {
				if (typeof og.bal === 'number' && og.bal !== st.w.og) { st.w.og = og.bal; changed(); }
				return { og, balance: typeof og.bal === 'number' ? og.bal : st.w.og };
			}
			const runId = msg.runId != null ? String(msg.runId) : null;
			const counted = runId && store.get('nh.ogRun') === runId;
			if (!counted) {
				if (msg.daily && og.n > 0 && store.get('nh.ogDly') === today()) {
					og = { n: 0, lines: [{ k: 'dailyPaid', label: 'Огарки за испытание сегодня уже получены', v: 0 }] };
				}
				if (runId) store.set('nh.ogRun', runId);
				if (og.n > 0) {
					if (msg.daily) store.set('nh.ogDly', today());
					st.w.og += og.n;
					saveGuest();
					changed();
				}
			}
			return { og, balance: st.w.og };
		},
		goal: () => st.w.goal,
	};

	for (const b of doc.querySelectorAll('[data-open-shop]')) b.addEventListener('click', () => open());
	dialog?.addEventListener('close', () => { st.confirm = null; timers.clear(st.confirmTimer); });
	const board = $('shop-board');
	if (board) board.style.backgroundImage = `url(${SHOP_BOARD_FILE})`;
	changed();
	return api;
}

export { SHOP_SLOTS };
