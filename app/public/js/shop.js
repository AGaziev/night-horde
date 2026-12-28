// #139/#432 «Лавка Свечника»: the wallet of огарки (🕯), the Candler's bundles and the weekday board («будники»), the
// shop dialog (counter, shelf, journal), the opening scene, the player's line (sign, nickname, plate) in the lobby, the
// chat and the results, and the «Огарки»/«Будники» block of the results. A portal user's state is kept by the server
// (prog); a guest's lives in this browser (nh.og) with the same rules (shared/bundles.js, shared/budniki.js).
// Interface layer only: bundles, seals, tablets, the candle and signs are Codex pixel art from the atlases.
import {
	SHOP_ITEMS, SHOP_SLOTS, SLOT_NAMES, shopItem, collection, sanitizeWear, emptyWear, utcDay, ogWord, wearItem,
	shopError, payDay, sanitizeOgDay, OG_DAY_CAP,
} from '/shared/shop.js';
import { facetBit, facetName } from '/shared/ogranka.js';
import { artwork, gem, plateArt, accent } from './ogranka.js';
import { SHOP_BOARD_FILE, shopCellStyle } from '/shared/shop-atlas.js';
import { bundleCellStyle } from '/shared/bundles-atlas.js';
import {
	RARITY, RARITY_ORDER, BUNDLE_PRICE, oddsFor, openBundle, buyBundle, receive, sanitizePity, sanitizeJournal, shelfCount,
	caseWord, emptyPity, vowFields, changeVow, rewardLists,
} from '/shared/bundles.js';
import {
	boardForDay, ensureBoard, applyRun, swapToday, budText, budProgress, sanitizeBudState, mainMode, isWeekday, SEALS_PER_CASE,
} from '/shared/budniki.js';

const CONFIRM_MS = 3000;
const TABS = [['counter', 'Прилавок'], ['shelf', 'Полка'], ['journal', 'Журнал']];
const WHERE = { title: 'лобби · чат · итоги', sign: 'лобби · чат · итоги', plate: 'лобби · итоги', weapon: 'лобби · бой' };
const DOW = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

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

// A pixel picture from the bundles atlas (bundle, seal, flame, tablet, candle), size 16, 32 or 64.
export function bundleIcon(key, size = 32, doc = document) {
	const n = mk(doc, 'span', `bnd-ico bnd-ico-${size}`);
	Object.assign(n.style, bundleCellStyle(key));
	n.setAttribute('aria-hidden', 'true');
	n.dataset.cell = key;
	return n;
}

// One seal of the three towards a bundle: an earned one in wax, a missing one as a faint imprint.
function sealIcon(earned, doc) {
	const n = bundleIcon('seal:candle', 16, doc);
	if (!earned) n.classList.add('off');
	return n;
}

// The player's line in the lobby, the chat and the results: a sign before the name, a nickname after it, a plate behind.
// nameEl is the element holding the name; line gets the plate class (null — no plate, e.g. the chat).
export function decorateName(nameEl, wear, line = null, doc = document) {
	const w = sanitizeWear(wear);
	const sign = shopItem(w.sign), title = shopItem(w.title), plate = shopItem(w.plate);
	if (sign) {
		const ico = artwork(doc, sign, w.facets?.sign, 16);
		ico.title = 'Знак Лавки · ' + ico.title;
		nameEl.before(ico);
	}
	if (title) {
		const t = mk(doc, 'span', 'shop-title' + (title.legend ? ' legend' : ''), title.name);
		t.title = 'Прозвище из свёртка Свечника';
		accent(t, w.facets?.title, doc);
		nameEl.after(t);
	}
	if (line && plate) {
		plateArt(line, plate, w.facets?.plate);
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

export function dayTitle(day) {
	const d = new Date(day + 'T00:00:00Z');
	return Number.isNaN(+d) ? '' : `${DOW[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// How a thing of a bundle looks: a sign as itself, a nickname or a plate on a line with the player's name.
export function itemPreview(it, name, doc = document, size = 32, facet) {
	const box = mk(doc, 'div', 'shop-prev');
	if (!it) return box;
	if (it.slot === 'sign' || it.slot === 'weapon') {
		box.append(artwork(doc, it, facet, size));
		return box;
	}
	const line = mk(doc, 'div', 'shop-line');
	const n = mk(doc, 'span', 'shop-line-name', name || 'Вы');
	line.append(n);
	box.append(line);
	decorateName(n, { [it.slot]: it.id, facets: { [it.slot]: facet } }, line, doc);
	return box;
}

// The weekday board as tablets: used by the shop counter, the lobby and the results. Icons, numbers and states
// instead of sentences (DESIGN.md «Интерфейс без пояснений»): the explanation is in the title on hover/long press.
const WHERE_ICON = { portal: ['👥', 'Общий для всего портала сегодня'], personal: ['👤', 'Личный'], mine: ['👤', 'Про вашего героя'] };
export function renderBoard(root, bag, { day, compact = false, onSwap = null, doc = document, smithy = false, forgeItems = false } = {}) {
	root.replaceChildren();
	const b = bag?.bud;
	const mode = mainMode(bag?.hist);
	const head = mk(doc, 'div', 'bud-head');
	const allDone = !!b && b.slots.every((s) => s.done);
	const candle = bundleIcon(allDone || !b ? 'candle:off' : 'candle:on', 32, doc);
	head.append(candle);
	const title = mk(doc, 'div', 'bud-title');
	title.append(mk(doc, 'b', '', 'Будники'), mk(doc, 'span', 'muted small', ' · ' + dayTitle(day)));
	head.append(title);
	if (b?.rested && !allDone) {
		const rest = mk(doc, 'span', 'bud-rest', '×2');
		rest.title = 'Отдых у костра: сегодня каждый будник даёт 2 печати';
		head.append(rest);
	}
	root.append(head);
	root.classList.toggle('bud-done', allDone);
	if (!isWeekday(day)) {
		const off = mk(doc, 'p', 'bud-note', 'Выходной');
		off.title = 'В выходные будников нет. Огарки начисляются как обычно.';
		root.append(off);
		return;
	}
	if (!b) {
		root.append(mk(doc, 'p', 'bud-note muted', '…'));
		return;
	}
	const ul = mk(doc, 'ul', 'bud-list');
	b.slots.forEach((s, i) => {
		const li = mk(doc, 'li', 'bud-row' + (s.done ? ' done' : ''));
		li.append(bundleIcon(s.done ? 'tablet:done' : 'tablet:open', 32, doc));
		const txt = mk(doc, 'span', 'bud-text');
		txt.append(mk(doc, 'span', '', budText(s, mode, smithy, forgeItems)));
		const pr = budProgress(s, mode);
		if (pr && !s.done) txt.append(mk(doc, 'span', 'bud-prog small', pr));
		li.append(txt);
		if (!compact) {
			const [ico, tip] = WHERE_ICON[s.where] ?? WHERE_ICON.personal;
			const w = mk(doc, 'span', 'bud-where', ico);
			w.title = tip;
			w.setAttribute('aria-label', tip);
			li.append(w);
		}
		if (s.done) li.append(mk(doc, 'span', 'bud-ok', '✓'));
		else if (onSwap && i > 0 && !b.swap && !allDone) {
			const sw = mk(doc, 'button', 'btn btn-ghost btn-small bud-swap', '↻');
			sw.type = 'button';
			sw.title = 'Заменить (одна бесплатная замена в день)';
			sw.setAttribute('aria-label', 'Заменить будник');
			sw.addEventListener('click', () => onSwap(i));
			li.append(sw);
		}
		ul.append(li);
	});
	root.append(ul);
	if (allDone) root.append(mk(doc, 'p', 'bud-closed', 'На сегодня всё'));
}

// Three seals towards a bundle as pictures only; the count is for screen readers and the tooltip.
function sealRow(n, cls, doc) {
	const row = mk(doc, 'div', cls);
	for (let k = 0; k < SEALS_PER_CASE; k++) row.append(sealIcon(k < n, doc));
	const label = `Печати ${n} из ${SEALS_PER_CASE}: три печати — свёрток`;
	row.title = label;
	row.setAttribute('role', 'img');
	row.setAttribute('aria-label', label);
	return row;
}

// An over without a server balance can arrive just before the first prog.
// Wait for the wallet decision before starting the results animation and sound.
const waitingForProgress = new WeakMap();

// The «Огарки» block of the results, and under it what the run did to the weekday board.
export function renderOgBlock(root, og, { balance = null, bud = null, day = utcDay(), smithy = false, forgeItems = false, onShop = null, sound = null, win = window, doc = document, timers = { set: (fn, ms) => setTimeout(fn, ms) } } = {}) {
	root.replaceChildren();
	root.hidden = !og || !Array.isArray(og.lines);
	if (root.hidden) return;
	const pending = waitingForProgress.get(og);
	if (pending) {
		const run = root.dataset.run;
		pending.render = () => {
			if (root.dataset.run === run) renderOgBlock(root, pending.view.og, { ...pending.view, day, smithy, forgeItems, onShop, sound, win, doc, timers });
		};
		return;
	}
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
	const budBox = bud ? budResults(bud, day, doc, smithy, forgeItems) : null;
	const foot = mk(doc, 'div', 'og-foot');
	if (balance !== null) foot.append(coinText(mk(doc, 'span', 'og-bal'), `Всего: ${balance} 🕯`, doc));
	if (onShop) {
		const b = mk(doc, 'button', 'btn btn-small', 'В лавку');
		b.type = 'button';
		b.addEventListener('click', () => onShop());
		foot.append(b);
	}
	if (budBox) root.append(budBox);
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
				if (bud?.done?.length) sound?.budSeal?.();
			}
		}, start + s * 50);
	}
}

// «Будники» on the results: the closed tasks of this run, seals and a bundle.
function budResults(bud, day, doc, smithy, forgeItems) {
	const box = mk(doc, 'div', 'bud-res');
	const head = mk(doc, 'div', 'bud-res-head');
	head.append(bundleIcon('tablet:done', 32, doc), mk(doc, 'b', '', 'Будники'));
	box.append(head);
	const mode = mainMode(bud.hist);
	const ul = mk(doc, 'ul', 'og-lines');
	for (const i of bud.done ?? []) {
		const s = bud.slots?.[i];
		if (!s) continue;
		const li = mk(doc, 'li', 'bud-res-row');
		const val = mk(doc, 'b', '');
		for (let k = 0; k < (bud.rested ? 2 : 1); k++) val.append(sealIcon(true, doc));
		val.title = bud.rested ? '2 печати (отдых)' : 'Печать';
		li.append(mk(doc, 'span', '', '✓ ' + budText(s, mode, smithy, forgeItems)), val);
		ul.append(li);
	}
	if (!bud.done?.length) {
		const open = (bud.slots ?? []).filter((s) => !s.done);
		if (open.length) {
			const li = mk(doc, 'li', 'og-zero');
			li.append(mk(doc, 'span', '', budText(open[0], mode, smithy, forgeItems)), mk(doc, 'b', '', budProgress(open[0], mode)));
			ul.append(li);
		}
	}
	box.append(ul);
	const foot = mk(doc, 'div', 'bud-res-seals');
	foot.append(sealRow(bud.seals ?? 0, 'seal-row', doc));
	const done = (bud.slots ?? []).filter((s) => s.done).length;
	const tally = mk(doc, 'span', 'small', `${done}/3`);
	tally.title = 'Будники дня';
	foot.append(tally);
	box.append(foot);
	if (bud.cases > 0) {
		const ready = mk(doc, 'p', 'bud-res-ready');
		ready.append(bundleIcon('bundle:0', 32, doc), mk(doc, 'b', '', `+${bud.cases}`));
		ready.title = 'Новый свёрток: вскройте у костра в лобби или в лавке';
		if (bud.closed) ready.append(mk(doc, 'span', 'muted small', 'На сегодня всё'));
		box.append(ready);
	} else if (bud.closed) box.append(mk(doc, 'p', 'bud-res-ready', 'На сегодня всё'));
	return box;
}

// «?» with the rules: a <details> opens by touch, by Tab + Enter/Space and closes the same way. The scene is redrawn on
// every circle update, so the open state and the focus of each tip survive the redraw.
const tipState = new Map(); // key -> {open, focus}
export function rulesTip(doc, key, label, text) {
	const st = tipState.get(key) ?? { open: false, focus: false };
	const d = mk(doc, 'details', 'rules-tip');
	if (st.open) d.open = true;
	const sum = mk(doc, 'summary', '', '?');
	sum.setAttribute('aria-label', label);
	d.append(sum, mk(doc, 'p', 'small', text));
	d.addEventListener('toggle', () => tipState.set(key, { ...(tipState.get(key) ?? {}), open: d.open }));
	sum.addEventListener('focus', () => tipState.set(key, { open: d.open, focus: true }));
	sum.addEventListener('blur', () => tipState.set(key, { open: d.open, focus: false }));
	if (st.focus) queueMicrotask(() => sum.isConnected && sum.focus());
	return d;
}

// The opening scene: one bundle (alone) or the circle's bundles. Each bundle opens at once into its rarity — no drum,
// no slow-down before a rare one (calm.md rule 6); prefers-reduced-motion shows the result at once.
// bundles: [{name, content: {r, id|og}, mine}]; name — the owner, shown over the bundle in the circle.
export function renderScene(root, { title, bundles, elapsed = 0, getName = () => '', onClose = null, sound = null, win = window, doc = document, timers = { set: (fn, ms) => setTimeout(fn, ms) }, now = () => Date.now() }) {
	root.replaceChildren();
	root.hidden = false;
	root.classList.remove('shake');
	// A modal <dialog>: the scene stays above the shop and the lobby, which are modal dialogs themselves.
	if (typeof root.showModal === 'function' && !root.open) root.showModal();
	const instant = reducedMotion(win);
	const panel = mk(doc, 'div', 'bscene-panel');
	panel.setAttribute('role', 'dialog');
	panel.setAttribute('aria-label', title);
	panel.append(mk(doc, 'h2', 'bscene-title', title));
	const row = mk(doc, 'div', 'bscene-row');
	const cards = bundles.map((b) => {
		const c = mk(doc, 'div', `bscene-card r-${b.content.r}` + (instant ? ' shown' : ''));
		const stage = mk(doc, 'div', 'bscene-stage');
		const flame = bundleIcon('flame:' + b.content.r, 64, doc);
		flame.classList.add('bscene-flame');
		const pack = bundleIcon('bundle:0', 64, doc);
		pack.classList.add('bscene-pack');
		stage.append(flame, pack);
		if (b.name) c.append(mk(doc, 'span', 'bscene-owner small', b.mine ? 'ваш' : b.name));
		c.append(stage);
		const r = RARITY[b.content.r];
		const lab = mk(doc, 'span', 'bscene-rarity');
		lab.append(bundleIcon('seal:' + b.content.r, 16, doc), doc.createTextNode(' ' + r.name));
		c.append(lab);
		const it = shopItem(b.content.id);
		const what = mk(doc, 'div', 'bscene-what');
		// #484: another's thing is theirs — its preview carries the owner's name, not the viewer's.
		if (it) what.append(itemPreview(it, b.name && !b.mine ? b.name : getName(), doc, 32, b.content.facet), mk(doc, 'b', 'bscene-name', it.name), mk(doc, 'span', 'muted small', b.content.facet ? facetName(b.content.facet) : SLOT_NAMES[it.slot]));
		else what.append(coinText(mk(doc, 'b', 'bscene-name'), `+${b.content.og} 🕯`, doc), mk(doc, 'span', 'muted small', 'Всё собрано'));
		if (b.mine && b.content.fulfilled) what.append(mk(doc, 'b', 'vow-hit', 'Зарок исполнен'));
		c.append(what);
		row.append(c);
		return c;
	});
	panel.append(row);
	if (onClose) {
		const close = mk(doc, 'button', 'btn btn-primary bscene-close', 'Готово');
		close.type = 'button';
		close.addEventListener('click', () => onClose());
		panel.append(close);
	}
	root.append(panel);
	if (instant) return;
	const at = (fn, ms) => ms <= elapsed ? fn() : timers.set(fn, ms - elapsed);
	// 0–0.3 s the twine burns (frames 1–2), 0.3 s the flame of the rarity shows at once on every bundle, 1.0 s the thing.
	const frame = (k) => cards.forEach((c) => {
		const p = c.querySelector('.bscene-pack');
		if (p) Object.assign(p.style, bundleCellStyle('bundle:' + k));
	});
	at(() => frame(1), 120);
	at(() => frame(2), 260);
	at(() => {
		frame(3);
		cards.forEach((c) => c.classList.add('lit'));
	}, 340);
	at(() => cards.forEach((c) => c.classList.add('shown')), 1000);
	if (bundles.some((b) => ['flame', 'star'].includes(b.content.r))) at(() => root.classList.add('shake'), 1600);
	at(() => root.classList.remove('shake'), 1800);
	if (elapsed < 340) sound?.bundleOpen?.(bundles.map((b) => b.content.r));
}

export function closeScene(root) {
	if (!root) return;
	root.hidden = true;
	if (root.open && typeof root.close === 'function') root.close();
	root.replaceChildren();
}

// На диске гостя старые вкладки должны узнавать каждое место. Они сохраняют
// оба порога без изменений. У старых h_weapon и level это 4/5 и 16/16.
function storedSlotKey(s) {
	if (s.k === 'h_cards') return 'h_weapon';
	if (s.k === 'gain') return 'level';
	return s.k;
}

function restoredSlotKey(s) {
	if (s.k === 'h_weapon' && s.thr?.lunch === 5 && s.thr.night === 5) return 'h_cards';
	if (s.k === 'level' && s.thr?.lunch === 12 && s.thr.night === 12) return 'gain';
	return s.k;
}

function mapGuestSlotKeys(raw, keyOf) {
	const b = raw.bud;
	if (!Array.isArray(b?.slots)) return raw;
	const slots = b.slots.map(s => s && { ...s, k: keyOf(s) });
	return { ...raw, bud: { ...b, slots } };
}

// The wallet, the bundles, the board and the shop dialog. store: localStorage-like {get, set}; sound: Sound; toast(text).
export function setupShop({ net, store, sound = null, toast = () => {}, getName = () => '', inRun = () => false, inCircle = () => false, now = () => Date.now(), doc = document, win = window, timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) } }) {
	const $ = (id) => doc.getElementById(id);
	const dialog = $('shop');
	const scene = $('bundle-scene');
	const guestId = () => {
		let id = store.get('nh.gid');
		if (!id) {
			id = 'g:' + Math.random().toString(36).slice(2, 12);
			store.set('nh.gid', id);
		}
		return id;
	};
	const today = () => utcDay(now());
	// Старая вкладка переписывает nh.og целиком. День выдачи принадлежит гостю отдельно от кошелька.
	const dailyIssueKey = gid => 'nh.ogDailyIssued.' + gid;
	// v75 copies receipt objects verbatim even when it strips paid and vowRev.
	// Keep the commit witness in that part of nh.og, alongside the actual payout.
	const pendingKey = 'nh.ogPending';
	const mirrors = ['nh.ogCompat', 'nh.ogDly', 'nh.ogBud', 'nh.ogRun'];
	function pendingPayment(raw) {
		const tx = JSON.parse(store.get(pendingKey) || 'null');
		if (!tx || tx.gid !== store.get('nh.gid')) return null;
		if (raw.receipts?.some(r => r?.payment === tx.runId)) return null;
		return tx;
	}

	// Only the wallet writer repairs an interrupted update. Repeating the repair
	// after another interruption is safe because the intent is cleared last.
	function repairPayment() {
		if (!store.get(pendingKey)) return true;
		try {
			const tx = pendingPayment(JSON.parse(store.get('nh.og') || '{}'));
			if (tx) {
				for (const key of mirrors) {
					if (store.set(key, tx.before[key] ?? '') === false) return false;
				}
			}
			return store.set(pendingKey, '') !== false;
		} catch { return false; }
	}

	const readGuest = (requireExisting = false) => {
		try {
			const text = store.get('nh.og');
			// The storage adapter returns null for an unavailable read as well as a new wallet.
			if (requireExisting && !text) return { unreadable: true };
			const raw = JSON.parse(text || '{}') || {};
			const items = collection(raw);
			const pending = pendingPayment(raw);
			const marker = key => pending ? pending.before[key] : store.get(key);
			// A tab left open on v75 rewrites only the fields it knows. Never restore
			// balances, wear, inventory or a cleared vow from the compatibility copy.
			const legacy = text && !Object.hasOwn(raw, 'vowRev');
			const extra = legacy ? JSON.parse(marker('nh.ogCompat') || 'null') : null;
			const meta = extra?.gid && extra.gid === store.get('nh.gid') ? extra : raw;
			const jr = sanitizeJournal(raw.jr);
			if (meta !== raw && Array.isArray(meta.hits)) {
				// Lifetime pairs occur at most once. Restore flags only on existing rows.
				for (const row of jr) {
					if (row.facet && meta.hits.includes(row.id + ':' + row.facet)) row.fulfilled = true;
				}
			}
			const oldDay = marker('nh.ogDly');
			const board = sanitizeBudState(mapGuestSlotKeys(raw, restoredSlotKey));
			// Старый клиент оставляет в past только знакомые ему условия.
			let archive;
			try { archive = JSON.parse(store.get('nh.ogPast')); } catch { /* Основная история остаётся в кошельке. */ }
			const sameGuest = archive && archive.gid === store.get('nh.gid') && Array.isArray(archive.past);
			if (sameGuest) {
				const previous = new Map(sanitizeBudState({ past: archive.past }).past);
				board.past = board.past.map(([day, ks]) => [day, [...new Set([...ks, ...(previous.get(day) ?? [])])]]);
			}
			// После смены дня в старой Лавке остаётся лишь утренняя пара. Если мы
			// не видели окончательную доску, испытание могло прийти заменой.
			const finalDays = new Set(sameGuest && Array.isArray(archive.finalDays) ? archive.finalDays : []);
			const b = board.bud;
			if (b && (b.day < today() || b.swap)) finalDays.add(b.day);
			const lost = board.past.findLast(([day]) => day < b?.day && !finalDays.has(day));
			return {
				og: Math.max(0, Math.floor(+raw.og || 0)), ...items, ...vowFields(items, meta),
				paid: Array.isArray(meta.paid) ? meta.paid.slice(-32) : [],
				checkedId: typeof meta.checkedId === 'string' ? meta.checkedId : null,
				dailyPaid: oldDay === today() ? oldDay : meta.dailyPaid ?? oldDay,
				receipts: Array.isArray(raw.receipts) ? raw.receipts.slice(-24).filter(r => r?.id) : [],
				...(raw.circlePut && { circlePut: raw.circlePut }),
				reserve: raw.reserve?.id || raw.reserve?.until > now() ? raw.reserve : null,
				cases: Math.max(0, Math.min(999, Math.floor(+raw.cases || 0))), pity: sanitizePity(raw.pity), jr,
				ogDay: sanitizeOgDay(raw.ogDay), ...board, finalDays, possibleDailyIssue: lost?.[0],
			};
		} catch {
			return { unreadable: true, og: 0, ...collection({}), cases: 0, pity: emptyPity(), jr: [], ogDay: null, ...sanitizeBudState(null) };
		}
	};
	const st = { srv: false, w: readGuest(), tab: 'counter', confirm: null, confirmTimer: null, pending: null };
	let boardSmithy = !!net.smithy;
	let boardItems = !!net.forgeItems;
	const listeners = new Set();
	// On reconnect welcome → over can precede prog. Only an explicit board:false enables
	// local payouts for a portal session. srv:false alone can mean a pending server read.
	let storageEnabled = null;
	let pendingOver = null;
	const localWallet = () => !st.srv && (!net.portal || storageEnabled === false);
	// nh.og remains the commit point for both the payment and its receipt.
	// Publish v75's replay markers under the same lock and undo them on write failure.
	function saveGuest(w, payout, issued) {
		if (!localWallet()) return false;
		const undo = [];
		const mirror = (key, value) => {
			const before = store.get(key);
			if (before === value) return;
			if (store.set(key, value) === false) throw Error('storage');
			undo.push([key, before]);
		};
		try {
			const { vow, vowRev, checkedId, paid, dailyPaid } = w;
			const gid = guestId();
			const { lastDailyIssue, possibleDailyIssue, finalDays, ...wallet } = w;
			const archive = past => JSON.stringify({
				gid, past, finalDays: past.map(([day]) => day).filter(day => finalDays.has(day)),
			});
			if (payout?.runId) {
				const before = Object.fromEntries(mirrors.map(key => [key, store.get(key)]));
				mirror(pendingKey, JSON.stringify({ gid, runId: payout.runId, before }));
				const receipts = [...w.receipts];
				const last = Math.max(0, receipts.length - 1);
				receipts[last] = { ...receipts[last], payment: payout.runId };
				wallet.receipts = receipts;
			}
			const hits = w.jr.filter(row => row.fulfilled).map(row => row.id + ':' + row.facet);
			mirror('nh.ogCompat', JSON.stringify({ gid, vow, vowRev, checkedId, paid, dailyPaid, hits }));
			if (payout) {
				if (payout.daily) mirror('nh.ogDly', dailyPaid);
				if (payout.runId) {
					mirror('nh.ogBud', JSON.stringify(payout.bud));
					mirror('nh.ogRun', payout.runId);
				}
			}
			// Архивируем уже выданные условия до действия игрока. Сбой записи
			// покупки или замены не добавит в историю неподтверждённую замену.
			mirror('nh.ogPast', archive(issued));
			if (store.set('nh.og', JSON.stringify(mapGuestSlotKeys(wallet, storedSlotKey))) === false) throw Error('storage');
			// Итоги показывают карточки только после зачёта забега. К этому моменту
			// и день, и испытание уже подтверждены в истории самого кошелька.
			if (payout?.bud && lastDailyIssue !== w.bud.day && w.bud.slots.some((s, i) =>
				s.k === 'daily' && (!s.done || payout.bud.done.includes(i)))) {
				try { store.set(dailyIssueKey(gid), w.bud.day); } catch { /* История уже записана в nh.og. */ }
			}
			// После подтверждения включаем в архив и новую замену на случай,
			// если следующую доску первым откроет прежний клиент.
			if (issued !== w.past) {
				if (w.bud?.swap) finalDays.add(w.bud.day);
				try { store.set('nh.ogPast', archive(w.past)); } catch { /* История уже записана в nh.og. */ }
			}
		} catch {
			for (const [key, before] of undo.reverse()) {
				try {
					if (store.set(key, before ?? '') === false) break;
				} catch { break; } // Leave the intent for the next writer.
			}
			return false;
		}
		// Once nh.og is committed, even failed cleanup cannot undo this payment.
		if (payout?.runId) {
			try { store.set(pendingKey, ''); } catch { /* repaired on the next write */ }
		}
		return true;
	}
	// The receipt survives the session. Normally got settles it after the reveal.
	// If that packet never arrives, recover the same result on this page or the next visit.
	function settle(w, receipt, content, day) {
		if (!content || !receive(w, content, day || today())) return false;
		receipt.got = true;
		if (w.reserve?.id === receipt.id) w.reserve = null;
		return true;
	}
	function recover(w) {
		const r = w.reserve;
		if (!r?.id || r.until > now()) return;
		const receipt = w.receipts.find(x => x.id === r.id);
		if (receipt && !receipt.got && r.content && settle(w, receipt, r.content, r.day)) return true;
		w.reserve = null;
	}
	function scheduleRecovery() {
		timers.clear(st.recovery);
		const r = st.w.reserve;
		if (!r || !localWallet()) return;
		// После закрытия другой вкладки запись об истечении аренды никто не пришлёт.
		const refresh = () => editGuest(() => r.id ? undefined : { replay: true }, scheduleRecovery);
		if (r.until <= now()) refresh();
		else st.recovery = timers.set(() => {
			if (localWallet() && st.w.reserve?.id === r.id) refresh();
		}, r.until - now() + 1);
	}
	// Read inside the cross-tab lock. Only publish the new appearance or acknowledge delivery after commit.
	function editGuest(edit, done, failed = () => toast('Не сохранено. Повторите попытку', 'info')) {
		const commit = () => {
			if (!localWallet()) return failed();
			if (!repairPayment()) return failed('storage');
			const w = readGuest();
			if (w.unreadable) return failed('storage');
			w.lastDailyIssue = store.get(dailyIssueKey(guestId()));
			const recovered = recover(w);
			if (w.bud?.day === today()) ensureBoard(w, w.bud.day, guestId());
			const issued = w.past;
			const result = edit(w);
			if (result?.code) return failed(result.code);
			if ((!result?.replay || recovered) && !saveGuest(w, result?.payout, issued)) {
				st.storageError = true;
				if (dialog?.open) render();
				return failed('storage');
			}
			st.storageError = false;
			st.w = w;
			changed();
			done?.(result);
		};
		if (net.incompatible) return failed('version');
		if (!win.navigator?.locks) return failed('locks');
		return win.navigator.locks.request('nh.og', commit)?.catch(() => failed('locks'));
	}
	win.addEventListener?.('storage', e => {
		if (e.key !== 'nh.og' || !localWallet()) return;
		const old = JSON.stringify(st.w.wear);
		const wallet = readGuest(!!st.sync);
		if (wallet.unreadable) return;
		st.w = wallet;
		if (old !== JSON.stringify(st.w.wear) && !inRun()) net.send({ t: 'wear', wear: st.w.wear });
		changed();
		scheduleRecovery();
	});
	// Keep a live tab's lease. A suspended tab may renew only while it still owns a valid lease.
	function renew(pid, owner) {
		timers.clear(st.renewal);
		st.renewal = timers.set(() => {
			if (!localWallet() || st.w.reserve?.pid !== pid || st.w.reserve.owner !== owner) return;
			editGuest(w => {
				if (w.reserve?.pid === pid && w.reserve.owner !== owner) return { code: 'replaced' };
				if (w.reserve?.pid !== pid || w.reserve.id) return { code: 'circle' };
				w.reserve.until = now() + 60000;
			}, () => renew(pid, owner), code => {
				if (code !== 'replaced' && st.w.reserve?.owner === owner) net.send({ t: 'circle', op: 'take' });
			});
		}, 20000);
	}
	// Держим показанную доску до смены дня или кошелька. Запись под блокировкой
	// заново читает подтверждённое состояние, включая изменения другой вкладки.
	let shownWallet, shownDay, shownIssue, shownBag;
	let portalDay, boardRequest;
	function bag(showBoard = false) {
		const day = today();
		if (st.srv && portalDay !== day) return { ...st.w, bud: null };
		if (!localWallet()) return st.w;
		const gid = guestId();
		const key = dailyIssueKey(gid);
		const lastDailyIssue = store.get(key);
		if (shownWallet !== st.w || shownDay !== day || shownIssue !== lastDailyIssue) {
			shownBag = boardForDay({ ...st.w, lastDailyIssue }, day, gid);
			shownIssue = lastDailyIssue;
			shownWallet = st.w;
			shownDay = day;
		}
		if (showBoard && shownIssue !== day && shownBag.bud?.slots.some(s => s.k === 'daily' && !s.done)) {
			if (store.set(key, day) === false) return { ...shownBag, bud: null };
			shownIssue = day;
		}
		return shownBag;
	}

	function changed() {
		for (const b of doc.querySelectorAll('[data-shop-balance]')) b.textContent = String(st.w.og);
		for (const b of doc.querySelectorAll('[data-shop-cases]')) {
			b.textContent = String(st.w.cases);
			b.parentElement?.classList.toggle('has-cases', st.w.cases > 0);
		}
		for (const b of doc.querySelectorAll('[data-open-shop]')) b.setAttribute('aria-label', `Лавка Свечника: ${st.w.og} ${ogWord(st.w.og)}, ${st.w.cases} ${caseWord(st.w.cases)}`);
		if (dialog?.open) render();
		for (const fn of listeners) fn(api.wear(), bag());
	}

	function vowInfo(v = st.w.vow) {
		if (!v || !(localWallet() || st.srv)) return null;
		const it = shopItem(v.id);
		const r = v.facet === 'dawn' ? 'star' : it.rarity;
		const ready = rewardLists(st.w)[r].some(c => c.id === v.id && c.facet === v.facet);
		const count = shelfCount(st.w.own);
		const missing = [...new Set([it.rarity, r])].filter(k => count[k].have < count[k].of)
			.map(k => RARITY[k].name + ' ' + count[k].have + '/' + count[k].of);
		const when = { soot: 'При первой Копоти', candle: 'При первой Свече', star: 'При первой Звезде', flame: 'При первом Пламени' };
		return { it, r, ready, name: it.name + ' · ' + facetName(v.facet),
			condition: ready ? when[r] : RARITY[r].name + ' · Ждёт · ' + missing.join(' · ') };
	}

	const samePair = (a, b) => a?.id === b?.id && a?.facet === b?.facet;
	function matches(request) {
		if (request.t === 'vow') return samePair(st.w.vow, request.vow);
		return st.w.wear[request.slot] === request.id &&
			(!request.equip || (st.w.pick[request.id] ?? 'native') === request.facet);
	}

	function setVow(vow) {
		write({ t: 'vow', vow, rev: st.w.vowRev });
	}

	function wear(slot, id, facet) {
		write({ t: 'wear', slot, id, ...(facet ? { facet, equip: true } : {}) });
	}

	const pairName = request => shopItem(request.id).name + ' · ' + facetName(request.facet);

	function clearResult() {
		st.failure = null;
		st.wearNotice = null;
	}

	// Serialize the two shelf actions. Keep the confirmed wallet until commit or readback.
	function write(request) {
		if (st.request) return;
		if (request.expectedId && st.w.wear[request.slot] !== request.expectedId) return;
		st.request = request;
		clearResult();
		if (inRun()) return finishWrite('run');
		if (st.srv) {
			if (!net.connected || net.incompatible) return finishWrite('wait');
			st.writeTimer = timers.set(syncWallet, 12000);
			if (dialog?.open) render();
			net.send(request);
			return;
		}
		if (!localWallet()) return finishWrite('wait');
		if (dialog?.open) render();
		const { slot, id, facet, equip, expectedId, vow, rev } = request;
		editGuest(w => request.t === 'wear' ? wearItem(w, slot, id, facet, equip, expectedId)
			: w.reserve?.check ? { code: 'circle' } : changeVow(w, vow, rev),
			() => finishWrite(), code => {
				if (code === 'storage' || code === 'stale' || code === 'wearChanged') return syncWallet(code);
				finishWrite(code || 'wait');
			});
	}

	function finishWrite(code) {
		const request = st.request;
		if (!request) return;
		timers.clear(st.writeTimer);
		st.request = null;
		st.sync = null;
		st.failure = code ? { request, code } : null;
		if (request.equip) st.wearNotice = code ? writeStatus() : pairName(request) + ' · Надето';
		if (!code && request.t === 'wear') {
			if (localWallet()) net.send({ t: 'wear', wear: st.w.wear });
			sound?.ogBuy?.();
		}
		changed();
	}

	// An ACK alone cannot confirm the selected pair. A timed-out read can be
	// repeated, but must never turn into another write without a fresh wallet.
	let sequence = 0;
	function syncWallet(code = localWallet() ? 'storage' : 'wait') {
		if (!st.request) return;
		timers.clear(st.writeTimer);
		st.sync = { seq: ++sequence };
		if (localWallet()) {
			const w = readGuest(true);
			if (!w.unreadable) {
				st.w = w;
				const confirmed = matches(st.request);
				st.storageError = !confirmed && code === 'storage';
				return finishWrite(confirmed ? null : code);
			}
		} else if (st.srv && net.connected && !net.incompatible) {
			st.writeTimer = timers.set(syncUnavailable, 12000);
			if (dialog?.open) render();
			net.send({ t: 'shopSync', seq: st.sync.seq });
			return;
		}
		syncUnavailable();
	}

	function syncUnavailable() {
		if (!st.sync) return;
		st.sync.unavailable = true;
		if (dialog?.open) render();
	}

	function acknowledged(type) {
		if (st.request?.t !== type || st.sync) return;
		if (matches(st.request)) finishWrite();
		else syncWallet();
	}
	net.on?.('worn', () => acknowledged('wear'));
	net.on?.('vowed', () => acknowledged('vow'));
	net.on?.('err', m => {
		if (!st.srv || !st.request || st.sync || !m.shop) return;
		if (!m.shopAction || m.shopAction === st.request.t) finishWrite(m.shop);
	});
	net.on?.('status', m => {
		if (st.srv && st.request && (!m.connected || st.sync?.unavailable)) syncWallet();
		if (!m.connected) api.denied();
	});
	net.on?.('send-error', ({ messages }) => {
		if (messages.some(m => m.t === 'open')) api.denied();
		if (st.srv && messages.includes(st.request)) syncWallet();
		if (messages.some(m => m.t === 'shopSync' && m.seq === st.sync?.seq)) syncUnavailable();
	});

	function writeStatus() {
		if (st.sync) return st.sync.unavailable ? 'Ответ не получен. Проверьте кошелёк' : 'Ответ не получен. Сверяем кошелёк…';
		if (st.failure) {
			const { request, code } = st.failure;
			const subject = request.equip ? pairName(request) + ' · ' : '';
			return subject + (request.t === 'vow' ? 'Зарок не сохранён. ' : 'Наряд не сохранён. ') + shopError(code);
		}
		if (st.request?.equip) return pairName(st.request) + ' · Сохраняем наряд…';
		if (st.request?.t === 'wear') return 'Сохраняем наряд…';
		if (st.vowSave === 'retry') return 'Сервер не сохранил Зарок. Повторяем…';
		if (st.request) return 'Сохраняем Зарок…';
		return st.vowSave ? 'Запись на сервере…' : '';
	}

	function retryable() {
		const request = st.failure?.request;
		if (!request || matches(request)) return false;
		if (request.expectedId) return st.w.wear[request.slot] === request.expectedId;
		// After another tab changes the goal, require a new explicit decision.
		return request.t !== 'vow' || request.rev === st.w.vowRev;
	}

	function retryHere(pair) {
		if (!retryable()) return false;
		const { request } = st.failure;
		return samePair(pair, request.t === 'vow' ? request.vow ?? st.w.vow : request);
	}

	function vowBar() {
		const bar = $('shop-vow');
		if (!bar) return;
		const info = vowInfo();
		bar.replaceChildren();
		const action = (label, fn, key) => {
			const b = mk(doc, 'button', 'btn btn-small', label);
			b.type = 'button';
			b.dataset.vowAction = key;
			if (key === 'clear') b.setAttribute('aria-disabled', String(!!st.request));
			b.addEventListener('click', fn);
			bar.append(b);
		};
		if (info) {
			bar.append(gem(doc, st.w.vow.facet), mk(doc, 'b', '', 'Зарок · ' + info.name),
				mk(doc, 'span', '', info.condition));
			action('Сменить', () => expand(info.it, st.w.vow.facet), 'change');
			action('Снять Зарок', () => setVow(null), 'clear');
		} else if (st.tab === 'counter' && st.w.own.length && (localWallet() || st.srv)) {
			action('Дать Зарок на полке', () => open('shelf'), 'shelf');
		}
		const status = writeStatus();
		if (status) bar.append(mk(doc, 'span', st.failure ? 'vow-error' : '', status));
		if (retryable()) {
			const { request } = st.failure;
			action('Повторить', () => write(request), 'retry');
		}
		if (st.sync?.unavailable) action('Сверить кошелёк', () => syncWallet(), 'sync');
		bar.hidden = !bar.children.length;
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
		b.addEventListener('click', () => { clearResult(); st.tab = id; render(); $('shop-tab-' + id)?.focus(); });
		b.addEventListener('keydown', (e) => {
			const i = TABS.findIndex(([t]) => t === id);
			const next = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i + TABS.length - 1) % TABS.length] : null;
			if (!next) return;
			e.preventDefault();
			clearResult();
			st.tab = next[0];
			render();
			$('shop-tab-' + next[0])?.focus();
		});
		return b;
	}

	// The counter: the stack of bundles, the seals, a bundle for огарки, the board and the odds of the next bundle.
	function counter() {
		const box = mk(doc, 'div', 'shop-counter');
		const stack = mk(doc, 'div', 'counter-stack');
		const pile = mk(doc, 'div', 'counter-pile' + (st.w.cases > 0 ? '' : ' empty'));
		for (let k = 0; k < Math.min(3, Math.max(1, st.w.cases)); k++) pile.append(bundleIcon('bundle:0', 64, doc));
		stack.append(pile);
		const info = mk(doc, 'div', 'counter-info');
		info.append(mk(doc, 'b', 'counter-count', `${st.w.cases} ${caseWord(st.w.cases)}`));
		info.append(sealRow(st.w.seals, 'counter-seals', doc));
		const acts = mk(doc, 'div', 'counter-acts');
		const open = mk(doc, 'button', 'btn btn-primary', st.pending === 'open' ? 'Вскрываем…' : 'Вскрыть свёрток');
		open.type = 'button';
		open.disabled = !(st.w.cases > 0) || !!st.w.reserve?.id || st.pending === 'open';
		open.addEventListener('click', () => openOne());
		const buy = mk(doc, 'button', 'btn btn-small counter-buy');
		buy.type = 'button';
		const short = Math.max(0, BUNDLE_PRICE - st.w.og);
		coinText(buy, st.confirm === 'buy' ? `Точно? ${BUNDLE_PRICE} 🕯` : short > 0 ? `Свёрток за ${BUNDLE_PRICE} 🕯 · не хватает ${short}` : `Свёрток за ${BUNDLE_PRICE} 🕯`, doc);
		buy.setAttribute('aria-label', `Свёрток за ${BUNDLE_PRICE} ${ogWord(BUNDLE_PRICE)}${short > 0 ? `, не хватает ${short}` : ''}`);
		if (short > 0) buy.setAttribute('aria-disabled', 'true');
		buy.addEventListener('click', () => pressBuy(short));
		acts.append(open, buy);
		info.append(acts);
		if (inCircle()) {
			const fire = mk(doc, 'p', 'muted small', '🔥 у костра');
			fire.title = 'Ваш свёрток лежит у костра в лобби';
			info.append(fire);
		}
		stack.append(info);
		box.append(stack);
		const board = mk(doc, 'div', 'shop-bud');
		const day = today();
		renderBoard(board, bag(true), { day, onSwap: i => swap(i, day), doc, smithy: boardSmithy, forgeItems: boardItems });
		box.append(board, st.pending === 'open' || st.w.reserve?.id ? mk(doc, 'p', 'muted', 'Обновляем шансы…') : odds());
		return box;
	}

	// The odds: one row per rarity with its guarantee as a number («≤4»); the rules are behind «?».
	function odds() {
		const box = mk(doc, 'div', 'shop-odds');
		box.append(mk(doc, 'h3', 'shop-odds-title', 'Шансы'));
		const o = oddsFor(st.w);
		const count = shelfCount(st.w.own);
		const tbl = mk(doc, 'ul', 'odds-list');
		const pity = { flame: o.flameIn, star: o.starIn };
		for (const r of RARITY_ORDER) {
			const c = count[r];
			const li = mk(doc, 'li', 'odds-row r-' + r + (o.odds[r] ? '' : ' off'));
			li.append(bundleIcon('seal:' + r, 16, doc), mk(doc, 'span', 'odds-name', RARITY[r].name));
			if (pity[r] !== undefined && pity[r] !== null) {
				const g = mk(doc, 'span', 'odds-pity', `≤${pity[r]}`);
				if (r === 'flame') g.textContent += ' или Звезда';
				g.title = `${RARITY[r].name}${r === 'flame' ? ' или выше' : ''} — не позже чем через ${pity[r]} ${caseWord(pity[r])}`;
				li.append(g);
			}
			li.append(mk(doc, 'b', 'odds-pct', `${String(o.odds[r]).replace('.', ',')} %`));
			const have = mk(doc, 'span', 'odds-have muted small');
			if (c.have === c.of) {
				have.append(gem(doc, r === 'star' ? 'dawn' : 'ashen'), doc.createTextNode(String(o.lists[r].length)));
				have.title = 'Доступно огранок: ' + o.lists[r].length;
				have.setAttribute('aria-label', have.title);
			} else {
				have.textContent = `${c.have}/${c.of}`;
				have.title = 'Собрано на полке';
			}
			li.append(have);
			tbl.append(li);
		}
		box.append(tbl);
		const info = vowInfo();
		if (info) box.append(mk(doc, 'p', 'vow-odds', 'Зарок · ' + info.condition));
		const more = mk(doc, 'details', 'odds-more');
		const sum = mk(doc, 'summary', 'small', '?');
		sum.setAttribute('aria-label', 'Как устроены шансы');
		more.append(sum);
		const g = mk(doc, 'ul', 'odds-notes small');
		const add = (t) => g.append(mk(doc, 'li', '', t));
		add('Сначала выпадают все вещи редкости, затем их огранки. Камень показывает, сколько огранок сейчас доступно. Шанс пустой редкости переходит к соседней.');
		add('Рассветная выпадает из Звезды, когда собраны все вещи её родной редкости и все три вещи Звезды.');
		add('≤N — гарантия за N свёртков. Для Пламени это Пламя или Звезда. Зарок выбирает огранку внутри выпавшей редкости.');
		add('Всё собрано — свёрток возвращает огарки (+15 / 30 / 60 / 150).');
		add('Свёртки и печати не сгорают. Будники — в будни; пропущенный день копит отдых (×2 печати).');
		more.append(g);
		box.append(more);
		return box;
	}

	function shelf() {
		const box = mk(doc, 'div', 'shop-shelf');
		const mine = mk(doc, 'div', 'shop-mine');
		const line = mk(doc, 'div', 'shop-line');
		const name = mk(doc, 'span', 'shop-line-name', getName() || 'Вы');
		line.append(name);
		decorateName(name, st.w.wear, line, doc);
		line.title = 'Так вас видят в лобби, чате и итогах';
		mine.append(line);
		box.append(mine);
		for (const slot of SHOP_SLOTS) {
			const h = mk(doc, 'h3', 'shelf-slot', SLOT_NAMES[slot]);
			h.title = 'Видно: ' + WHERE[slot];
			box.append(h);
			const grid = mk(doc, 'div', 'shop-grid');
			for (const it of SHOP_ITEMS.filter((i) => i.slot === slot)) grid.append(card(it));
			box.append(grid);
		}
		return box;
	}

	function card(it) {
		const owned = st.w.own.includes(it.id), worn = st.w.wear[it.slot] === it.id;
		const c = mk(doc, 'div', `shop-card r-${it.rarity}` + (owned ? ' owned' : ' locked') + (it.legend ? ' legend' : ''));
		c.dataset.item = it.id;
		c.title = it.text;
		c.append(itemPreview(it, getName(), doc, 32, worn ? st.w.pick[it.id] : null), mk(doc, 'b', 'shop-name', it.name));
		const r = mk(doc, 'span', 'shop-where');
		r.append(bundleIcon('seal:' + it.rarity, 16, doc), doc.createTextNode(' ' + RARITY[it.rarity].name));
		c.append(r);
		if (owned) {
			if (it.attack) c.append(mk(doc, 'small', 'shop-target', it.text));
			if (worn) c.classList.add('worn');
			const request = st.request ?? st.failure?.request;
			const direct = request?.t === 'wear' && !request.equip && request.slot === it.slot &&
				(request.id === it.id || (request.expectedId === it.id && worn));
			const sync = direct && st.sync?.unavailable;
			const label = sync ? 'Сверить кошелёк' : direct && retryable() ? 'Повторить' : worn ? 'Снять' : 'Надеть';
			const b = mk(doc, 'button', 'btn btn-small shop-buy', label);
			b.dataset.action = it.id;
			b.setAttribute('aria-disabled', String(!!st.request && !sync));
			b.type = 'button';
			b.dataset.state = worn ? 'worn' : 'owned';
			b.setAttribute('aria-label', it.name + ' · ' + label);
			b.addEventListener('click', () => {
				if (sync) return syncWallet();
				if (worn) write({ t: 'wear', slot: it.slot, id: null, expectedId: it.id });
				else wear(it.slot, it.id);
			});
			c.append(b);
			if (direct) c.append(mk(doc, 'span', 'facet-message', writeStatus()));
			if (it.facets.length && (localWallet() || st.srv)) {
				const toggle = mk(doc, 'button', 'facet-toggle');
				const key = worn && st.w.pick[it.id];
				const count = it.facets.filter(k => obtained(it, k)).length;
				if (st.w.vow?.id === it.id) toggle.textContent = 'Ваш Зарок';
				else if (key) toggle.append(gem(doc, key), doc.createTextNode(facetName(key)));
				else toggle.textContent = `Огранки ${count}/${it.facets.length}`;
				toggle.type = 'button';
				toggle.dataset.trigger = it.id;
				toggle.setAttribute('aria-label', it.name + ' · ' + toggle.textContent);
				toggle.setAttribute('aria-expanded', String(st.expanded === it.id));
				toggle.addEventListener('click', () => st.expanded === it.id ? collapse() : expand(it));
				c.append(toggle);
			}
		} else {
			const lock = mk(doc, 'span', 'shop-lock muted', '🔒');
			lock.setAttribute('aria-label', 'Ещё не выпала');
			c.append(lock);
		}
		return c;
	}

	function reveal(id) {
		const card = dialog.querySelector('[data-item="' + id + '"]');
		if (!card) return;
		card.scrollIntoView({ block: 'start' });
	}

	const obtained = (it, key) => key === 'native' || !!(st.w.fac[it.id] & facetBit(key));
	const equipped = (it, key) => st.w.wear[it.slot] === it.id && (st.w.pick[it.id] ?? 'native') === key;

	function expand(it, key = st.w.pick[it.id] ?? 'native') {
		st.tab = 'shelf';
		st.expanded = it.id;
		st.preview = key;
		clearResult();
		render();
		dialog.querySelector('.facet-option[aria-pressed=true]')?.focus({ preventScroll: true });
		reveal(it.id);
	}

	function collapse() {
		const id = st.expanded;
		st.expanded = st.preview = null;
		clearResult();
		render();
		dialog.querySelector('[data-trigger="' + id + '"]')?.focus();
	}
	dialog?.addEventListener('cancel', e => {
		if (!st.expanded) return;
		e.preventDefault();
		collapse();
	});

	function announce(text) {
		// A late result belongs to the submitted pair, even if the player moved on.
		const message = st.wearNotice ?? (st.request?.equip ? writeStatus() : text);
		const status = $('shop-status');
		if (status.textContent !== message) status.textContent = message;
	}

	function socket(it, key) {
		const have = obtained(it, key), worn = equipped(it, key);
		const target = samePair(st.w.vow, { id: it.id, facet: key });
		const b = mk(doc, 'button', 'facet-option' + (have ? '' : ' missing'));
		b.type = 'button';
		b.dataset.choice = key;
		const icon = mk(doc, 'span', 'facet-socket');
		if (it.slot === 'title') {
			const initial = mk(doc, 'strong', 'facet-letter', it.name[0]);
			accent(initial, key, doc);
			icon.append(initial);
		} else icon.append(itemPreview(it, getName(), doc, 64, key));
		if (key !== 'native') icon.append(gem(doc, key));
		if (worn) icon.append(mk(doc, 'b', 'facet-tick', '✓'));
		let state = worn ? 'Надето' : 'Получено';
		if (!have) {
			const info = vowInfo({ id: it.id, facet: key });
			if (target) {
				icon.append(bundleIcon(info.ready ? 'candle:on' : 'candle:off', 64, doc));
				state = 'Зарок · ' + info.condition;
			} else {
				icon.append(bundleIcon('seal:' + info.r, 32, doc));
				state = 'Нет в коллекции · ' + RARITY[info.r].name;
			}
		}
		b.title = it.name + ' · ' + facetName(key) + ' · ' + state;
		b.setAttribute('aria-label', b.title);
		b.append(icon, mk(doc, 'span', 'facet-label', facetName(key)));
		return b;
	}

	function fitting(it, key) {
		const have = obtained(it, key), worn = equipped(it, key);
		const pair = { id: it.id, facet: key }, target = samePair(st.w.vow, pair);
		const name = it.name + ' · ' + facetName(key);
		const sample = mk(doc, 'div', 'facet-sample');
		if (it.slot === 'sign' || it.slot === 'weapon') sample.append(itemPreview(it, getName(), doc, 64, key));
		const who = mk(doc, 'div', 'facet-who');
		const line = mk(doc, 'div', 'shop-line');
		const player = mk(doc, 'span', 'shop-line-name', getName() || 'Вы');
		line.append(player);
		const outfit = st.w.wear;
		decorateName(player, { ...outfit, [it.slot]: it.id, facets: { ...outfit.facets, [it.slot]: key } }, line, doc);
		who.append(mk(doc, 'b', 'facet-pair', name), line);
		sample.append(who);
		const controls = mk(doc, 'div', 'facet-controls');
		const action = have ? 'Надеть' : target ? 'Снять Зарок' : st.w.vow ? 'Сменить Зарок' : 'Дать Зарок';
		if (worn && !st.request) controls.append(mk(doc, 'b', '', '✓ Надето'));
		else {
			const label = st.sync ? 'Сверить кошелёк' : st.request ? 'Сохраняем…' : retryHere(pair) ? 'Повторить' : action;
			const apply = mk(doc, 'button', '', label);
			apply.type = 'button';
			apply.dataset.apply = it.id;
			apply.setAttribute('aria-label', label + ' · ' + name);
			apply.setAttribute('aria-disabled', String(!!st.request && !st.sync?.unavailable));
			apply.addEventListener('click', () => {
				if (st.sync?.unavailable) return syncWallet();
				if (st.request) return;
				if (have) wear(it.slot, it.id, key);
				else setVow(target ? null : pair);
			});
			controls.append(apply);
		}
		const back = mk(doc, 'button', '', worn || target ? 'Свернуть' : 'Отмена');
		back.type = 'button';
		back.dataset.back = it.id;
		back.addEventListener('click', collapse);
		controls.append(back);
		sample.append(controls);
		const foot = mk(doc, 'div', 'facet-foot');
		const status = writeStatus();
		if (status) foot.append(mk(doc, 'span', 'facet-message', status));
		const info = !have && vowInfo(pair);
		if (info) foot.append(bundleIcon('seal:' + info.r, 16, doc), mk(doc, 'span', '', info.condition));
		const current = vowInfo();
		if (current && !target) {
			const old = mk(doc, 'button', 'facet-current');
			old.type = 'button';
			old.dataset.current = current.it.id;
			old.append(bundleIcon(current.ready ? 'candle:on' : 'candle:off', 32, doc),
				doc.createTextNode('Зарок · ' + current.name + ' · ' + current.condition));
			old.addEventListener('click', () => expand(current.it, st.w.vow.facet));
			foot.append(old);
		}
		announce([status, name, worn ? 'Надето' : 'Примерка', have ? 'Получено' : 'Нет в коллекции',
			info?.condition, current && 'Зарок · ' + current.name].filter(Boolean).join(' · '));
		return [sample, foot];
	}

	function variants(it) {
		const box = mk(doc, 'section', 'facet-strip');
		box.setAttribute('aria-label', 'Огранки · ' + it.name);
		const list = mk(doc, 'div', 'facet-options');
		const details = mk(doc, 'div', 'facet-details');
		const keys = ['native', ...it.facets];
		function select(key, focus) {
			st.preview = key;
			if (focus) {
				const hadFailure = !!st.failure;
				clearResult();
				if (hadFailure) vowBar();
			}
			for (const b of list.children) {
				const selected = b.dataset.choice === key;
				b.tabIndex = selected ? 0 : -1;
				b.setAttribute('aria-pressed', String(selected));
				if (focus && selected) b.focus({ preventScroll: true });
			}
			details.replaceChildren(...fitting(it, key));
			if (focus) box.scrollIntoView({ block: 'nearest' });
		}
		keys.forEach((key, index) => {
			const b = socket(it, key);
			b.addEventListener('click', () => select(key, true));
			b.addEventListener('keydown', e => {
				const step = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -1, ArrowDown: 1 }[e.key];
				if (!step) return;
				e.preventDefault();
				select(keys[(index + step + keys.length) % keys.length], true);
			});
			list.append(b);
		});
		box.append(list, details);
		select(st.preview, false);
		return box;
	}

	function placeVariants() {
		const it = shopItem(st.expanded);
		if (!it) return;
		const card = dialog.querySelector('[data-item="' + it.id + '"]');
		if (!card) return;
		const grid = card.parentElement;
		const strip = grid.querySelector('.facet-strip') ?? variants(it);
		const cols = win.getComputedStyle(grid).gridTemplateColumns.split(' ').length;
		const cards = [...grid.querySelectorAll('.shop-card')];
		const next = cards[(Math.floor(cards.indexOf(card) / cols) + 1) * cols] ?? null;
		if (strip.parentElement !== grid || strip.nextSibling !== next) grid.insertBefore(strip, next);
	}
	win.addEventListener?.('resize', () => {
		if (!dialog?.open || !st.expanded) return;
		placeVariants();
		reveal(st.expanded);
	});

	function journal() {
		const box = mk(doc, 'div', 'shop-journal');
		if (!st.w.jr.length) {
			box.append(mk(doc, 'p', 'muted center', '—'));
			return box;
		}
		const ul = mk(doc, 'ul', 'jr-list');
		for (const e of [...st.w.jr].reverse()) {
			const li = mk(doc, 'li', 'jr-row');
			const it = shopItem(e.id);
			li.append(mk(doc, 'span', 'jr-day muted small', dayTitle(e.d)), bundleIcon('seal:' + e.r, 16, doc), mk(doc, 'span', 'jr-r', RARITY[e.r].name));
			if (it) {
				const label = mk(doc, 'b', '', it.name);
				if (it.slot === 'title') accent(label, e.facet, doc);
				if (e.fulfilled) label.append(doc.createTextNode(' · Зарок исполнен'));
				if (e.facet) label.append(doc.createTextNode(' · ' + facetName(e.facet)));
				li.append(label);
			} else li.append(coinText(mk(doc, 'b', ''), `+${e.og} 🕯`, doc));
			if (e.by) {
				const by = mk(doc, 'span', 'muted small', `🔥 ${e.by}`);
				by.title = `Из свёртка: ${e.by} (Круг у костра)`;
				li.append(by);
			}
			ul.append(li);
		}
		box.append(ul);
		return box;
	}

	function render() {
		const active = doc.activeElement?.dataset;
		const tabFocused = doc.activeElement?.id === 'shop-tab-' + st.tab;
		if (st.tab !== 'shelf' || !st.w.own.includes(st.expanded) || !(localWallet() || st.srv)) {
			st.expanded = st.preview = null;
		}
		const tabs = $('shop-tabs');
		tabs.replaceChildren(...TABS.map(([id, label]) => tabButton(id, label)));
		$('shop-panel').setAttribute('aria-labelledby', 'shop-tab-' + st.tab);
		const total = `${st.w.og} 🕯 · ${st.w.cases} ${caseWord(st.w.cases)}`;
		if (total !== st.total) {
			coinText($('shop-total'), total, doc);
			st.total = total;
		}
		const used = st.w.ogDay?.day === today() ? st.w.ogDay.n : 0;
		coinText($('shop-deal'), `${used}/${OG_DAY_CAP} 🕯`, doc);
		$('shop-deal').title = `Огарков сегодня: ${used} из ${OG_DAY_CAP}`;
		const note = $('shop-note');
		note.textContent = st.srv ? '' : !localWallet() ? 'Ждём кошелёк портала' :
			st.storageError || st.w.unreadable ? 'Хранилище недоступно · изменения не сохраняются' :
			!win.navigator?.locks ? 'Кошелёк только для чтения' : '⚠ гость';
		note.title = st.srv ? '' : 'Свёртки гостя хранятся только в этом браузере. Игроки портала хранят их на сервере.';
		note.hidden = st.srv;
		$('shop-mine')?.replaceChildren();
		const panel = $('shop-panel');
		vowBar();
		if (tabFocused) $('shop-tab-' + st.tab)?.focus({ preventScroll: true });
		if (!st.expanded) announce(writeStatus() || vowInfo()?.name || '');
		if (active?.vowAction) {
			const action = dialog.querySelector('[data-vow-action="' + active.vowAction + '"]');
			(action ?? $('shop-tab-' + st.tab))?.focus({ preventScroll: true });
		}
		panel.replaceChildren(st.tab === 'shelf' ? shelf() : st.tab === 'journal' ? journal() : counter());
		if (st.tab === 'shelf') {
			placeVariants();
			for (const key of ['choice','trigger','action','apply','back','current']) {
				if (!active?.[key]) continue;
				const focus = panel.querySelector('[data-' + key + '="' + active[key] + '"]');
				(focus ?? panel.querySelector('.facet-option[aria-pressed=true]') ?? $('shop-tab-shelf'))?.focus({ preventScroll: true });
			}
		}
	}

	function open(tab, itemId) {
		if (!dialog) return;
		if (tab) st.tab = tab;
		if (st.srv && portalDay !== today() && net.connected) {
			boardRequest = ++sequence;
			net.send({ t: 'shopSync', seq: boardRequest });
		}
		clearResult();
		st.confirm = null;
		render();
		if (!dialog.open) dialog.showModal();
		placeVariants();
		if (itemId) {
			const card = dialog.querySelector('[data-item="' + itemId + '"]');
			card?.querySelector('button')?.focus({ preventScroll: true });
			reveal(itemId);
		}
	}

	// --- actions ---

	function openOne() {
		if (!(st.w.cases > 0) || st.pending) return;
		if (inRun()) { toast(shopError('run'), 'info'); return; }
		if (inCircle()) { toast(shopError('circle'), 'info'); return; }
		if (st.srv) {
			if (net.connected === false) return toast(shopError('wait'), 'info');
			st.pending = 'open';
			st.openFrom = st.w.cases;
			render();
			net.send({ t: 'open' });
			return;
		}
		editGuest(w => w.reserve ? { code: 'circle' } : openBundle(w, today()),
			r => showOpened(r.content), code => toast(code ? shopError(code) : 'Не сохранено', 'info'));
	}

	function showOpened(content) {
		if (!scene) return;
		renderScene(scene, {
			title: 'Свёрток Свечника', bundles: [{ name: null, content, mine: true }], getName, sound, win, doc, timers, now,
			onClose: () => closeScene(scene),
		});
		scene.querySelector('.bscene-close')?.focus();
	}

	function pressBuy(short) {
		if (short > 0) { sound?.ogDeny?.(); return; }
		if (inRun()) { toast(shopError('run'), 'info'); return; }
		if (st.confirm !== 'buy') {
			st.confirm = 'buy';
			timers.clear(st.confirmTimer);
			st.confirmTimer = timers.set(() => { if (st.confirm === 'buy') { st.confirm = null; render(); } }, CONFIRM_MS);
			render();
			doc.querySelector('.counter-buy')?.focus();
			return;
		}
		st.confirm = null;
		timers.clear(st.confirmTimer);
		if (st.srv) {
			net.send({ t: 'buyCase' });
			sound?.ogBuy?.();
			return;
		}
		editGuest(buyBundle, () => sound?.ogBuy?.());
	}

	function swap(i, day) {
		if (day !== today()) return open('counter');
		if (st.srv) {
			net.send({ t: 'swap', i });
			return;
		}
		editGuest(w => day === today() ? swapToday(w, i, day, guestId()) : { code: 'swap' });
	}

	const api = {
		open,
		// The host can switch to a daily challenge while a guest is looking at the board.
		setSmithy(enabled, items) {
			if (boardSmithy === !!enabled && boardItems === !!items) return;
			boardSmithy = !!enabled;
			boardItems = !!items;
			if (dialog?.open && st.tab === 'counter') render();
		},
		get srv() { return st.srv; },
		vowInfo, setVow,
		wallet: bag,
		bag: () => bag(true),
		wear: () => ({ ...st.w.wear }),
		day: today,
		guestId,
		onWear(fn) { listeners.add(fn); },
		// `prog` from the server: a portal user's state replaces the guest one; the veteran gift is announced once.
		prog(msg) {
			if (msg.shopSync !== undefined && msg.shopSync === boardRequest) {
				boardRequest = undefined;
				if (msg.srv && msg.day === today() && typeof msg.og === 'number') {
					Object.assign(st.w, sanitizeBudState(msg));
					portalDay = msg.day;
					changed();
				}
				return;
			}
			if (msg.shopSync !== undefined && msg.shopSync !== st.sync?.seq) return;
			storageEnabled = msg.board;
			const replay = pendingOver;
			pendingOver = null;
			if (replay) {
				waitingForProgress.delete(replay.view.og);
				if (!msg.srv && localWallet()) {
					const payout = api.over(replay.msg, replay.me);
					Object.assign(replay.view, payout);
					const saving = waitingForProgress.get(payout.og);
					if (saving) saving.render = () => { Object.assign(replay.view, payout); replay.render?.(); };
				}
				else if (msg.srv && typeof msg.og === 'number') replay.view.balance = msg.og;
				if (!waitingForProgress.has(replay.view.og)) replay.render?.();
			}
			if (!msg.srv) {
				if (msg.shopSync !== undefined) return syncUnavailable();
				if (localWallet() && !st.sync) { st.w = readGuest(); scheduleRecovery(); }
				changed();
				return;
			}
			if (typeof msg.og !== 'number') return;
			st.srv = true;
			boardRequest = undefined;
			portalDay = msg.day ?? today();
			st.vowSave = msg.vowSave;
			const items = collection(msg);
			st.w = {
				og: Math.max(0, msg.og | 0), ...items, ...vowFields(items, msg), reserve: msg.bundlePending ? { id: true } : null, cases: Math.max(0, msg.cases | 0),
				pity: sanitizePity(msg.pity), jr: sanitizeJournal(msg.jr), ogDay: sanitizeOgDay(msg.ogDay), ...sanitizeBudState(msg),
			};
			if (st.pending === 'open' && msg.cases < st.openFrom) st.pending = null;
			if (msg.gift?.n > 0) toast(`За ${msg.gift.runs} прошлых ${msg.gift.runs % 10 === 1 && msg.gift.runs % 100 !== 11 ? 'ночь' : 'ночей'} Свечник отложил вам ${msg.gift.n} 🕯`, 'info');
			if (msg.shopSync !== undefined) return finishWrite(matches(st.request) ? null : 'wait');
			changed();
		},
		// The server rolled a bundle opened alone: play exactly that content.
		opened(msg) {
			if (msg?.content) showOpened(msg.content);
			changed();
		},
		// A guest's bundle in the circle: the server rolled it (opened) and the guest received a thing (got).
		canReserve() {
			const writable = st.srv || (localWallet() && !!win.navigator?.locks);
			return writable && !st.pending && !st.w.reserve && st.w.cases > 0;
		},
		reserve(pid, { room, putKey, restore = false, current = () => true, send = message => net.send(message), failed = () => {} } = {}) {
			const put = { t: 'circle', op: 'put', ...(putKey && { putKey }) };
			if (st.srv) return send(put);
			editGuest(w => {
				if (!current()) return { code: 'cancelled' };
				if (!w.cases || (w.reserve && !(restore && w.reserve.pid === pid))) return { code: 'circle' };
				// После потери POST квитанция команды разрешает принять поздний снимок.
				// Сама по себе она не занимает свёрток и погашается первым подтверждением.
				if (restore && !w.reserve && !(w.circlePut?.pid === pid && w.circlePut.room === room)) return { code: 'circle' };
				w.reserve ??= { pid, owner: crypto.getRandomValues(new Uint32Array(4)).join('-') };
				w.reserve.until = now() + 60000;
				if (restore) delete w.circlePut;
				else w.circlePut = { pid, room, owner: w.reserve.owner, putKey };
			}, () => {
				const { own, fac, pity, cases } = st.w;
				renew(pid, st.w.reserve.owner);
				if (!restore) send({ ...put, w: { own, fac, pity, cases } });
			}, code => {
				if (!restore && code !== 'cancelled') toast(shopError('circle'), 'info');
				failed();
			});
		},
		confirmReserve(pid, room, current) {
			if (st.srv) return;
			this.reserve(pid, { room, restore: true, current, failed: () => {
				if (current() && localWallet()) net.send({ t: 'circle', op: 'take' });
			} });
		},
		checkReserve(pid, id) {
			const reply = w => net.send({ t: 'circle', op: 'checked', id, w });
			editGuest(w => {
				if (!w.cases || w.reserve?.pid !== pid || w.reserve.id) return { code: 'circle' };
				w.reserve.until = now() + 60000;
				// circleCheck and its roll share one id. Keep it across disconnects
				// even if the guest lease expires before the delivery is replayed.
				w.checkedId = id;
				w.reserve.check = id;
				const { own, fac, pity, cases, vow } = w;
				return { own, fac, pity, cases, vow };
			}, reply, () => reply(null));
		},
		release(pid, forget = false, putKey) {
			if (!localWallet() || pid == null) return;
			const lease = st.w.reserve?.pid === pid ? st.w.reserve : null;
			const lastPut = st.w.circlePut;
			// F5 мог прервать запись возврата. Новый ключ в лобби подтверждает,
			// что сервер уже принял команду из старой квитанции.
			const superseded = putKey && lastPut?.putKey && lastPut.putKey !== putKey;
			const ticket = (forget || superseded) && lastPut?.pid === pid ? lastPut : null;
			if (!lease && !ticket) return;
			timers.clear(st.renewal);
			editGuest(w => {
				if (ticket && w.circlePut?.owner === ticket.owner) delete w.circlePut;
				if (lease && w.reserve?.pid === pid && w.reserve.owner === lease.owner && !w.reserve.id) w.reserve = null;
			});
		},
		guestBundle(msg) {
			if (!localWallet() || !msg?.id || !['opened', 'got'].includes(msg.op)) return;
			const { id, op } = msg;
			editGuest(w => {
				w.receipts ??= [];
				let receipt = w.receipts.find(x => x.id === id);
				if (!receipt) {
					if (w.reserve?.id || w.checkedId !== id) return { code: 'circle' };
					if (!w.cases) return { code: 'cases' };
					w.checkedId = null;
					w.cases--;
					w.receipts.push(receipt = { id });
					w.receipts = w.receipts.slice(-24);
					w.reserve = { id, content: msg.content, day: msg.day, until: now() + 5000 };
				}
				if (op === 'got' && !receipt.got) {
					const fixed = w.reserve;
					if (fixed?.id !== id || !settle(w, receipt, fixed.content, fixed.day)) return { code: 'item' };
				}
			}, () => {
				net.send({ t: 'bundleAck', id, op });
				if (op === 'opened') scheduleRecovery();
			});
		},
		// A shop refusal (`err`) while an opening waits: the button comes back.
		denied() {
			if (!st.pending) return;
			st.pending = null;
			sound?.ogDeny?.();
			changed();
		},
		// `over`: this player's огарки and board for the results. A guest counts them once per runId (the server resends
		// `over` on reconnect), with the daily cap and the daily challenge once per UTC day; a portal user's come from
		// the server (og.bal, bud).
		over(msg, me) {
			const mine = (Array.isArray(msg.stats) ? msg.stats : []).find((s) => s.pid === me);
			let og = mine?.og && Array.isArray(mine.og.lines) ? { ...mine.og, lines: [...mine.og.lines] } : null;
			if (!og) return null;
			const hasBalance = typeof og.bal === 'number';
			if (hasBalance || !localWallet()) {
				// Until prog, st.w still belongs to the guest. Show the result without touching it.
				if (st.srv && hasBalance && og.bal !== st.w.og) { st.w.og = og.bal; changed(); }
				const balance = hasBalance ? og.bal : (st.srv ? st.w.og : null);
				const view = { og, balance, bud: mine.bud ?? null };
				if (!st.srv && storageEnabled === null && !hasBalance) {
					if (pendingOver && pendingOver.msg.runId === msg.runId) return pendingOver.view;
					pendingOver = { msg, me, view };
					waitingForProgress.set(og, pendingOver);
				}
				return view;
			}
			// The receipt and the payout commit together, under the same lock as the vow.
			const view = { og, balance: null, bud: null };
			const pending = { view };
			waitingForProgress.set(og, pending);
			const finish = result => {
				waitingForProgress.delete(view.og);
				Object.assign(view, result);
				pending.render?.();
			};
			const runId = msg.runId != null ? String(msg.runId) : null;
			editGuest(w => {
				const previous = runId && w.paid.find(p => p?.runId === runId);
				if (previous) return { replay: true, og: previous.og ?? og, bud: previous.bud };
				const legacyId = store.get('nh.ogRun');
				let bud = null;
				if (legacyId && !w.paid.some(p => p?.runId === legacyId)) {
					let last = null;
					try { last = JSON.parse(store.get('nh.ogBud') || 'null'); } catch {}
					// Import the old receipt before replacing its single run marker.
					w.paid = [...w.paid, { runId: legacyId, bud: last }].slice(-32);
					if (runId === legacyId) return { og, bud: last };
				}
				const day = today();
				if (msg.daily && og.n > 0 && w.dailyPaid === day) {
					og = { n: 0, lines: [{ k: 'dailyPaid', label: 'Огарки за испытание сегодня уже получены', v: 0 }] };
				}
				const paid = payDay(w, og.n, day);
				if (paid < og.n) {
					og.lines.push({ k: 'dayCap', label: `Больше ${OG_DAY_CAP} 🕯 за день Свечник не берёт — отдыхай`, v: paid - og.n });
					og.n = paid;
				}
				if (og.n > 0) {
					if (msg.daily) w.dailyPaid = day;
					w.og += og.n;
				}
				if (mine.bf) {
					const r = applyRun(w, mine.bf, day, guestId());
					if (r) bud = { ...r, slots: w.bud?.slots ?? [], seals: w.seals, hist: w.hist };
				}
				if (runId) w.paid = [...w.paid, { runId, og, bud }].slice(-32);
				return { og, bud, payout: { runId, bud, daily: msg.daily && og.n > 0 } };
			}, result => finish({ og: result.og, bud: result.bud, balance: st.w.og }), () => {
				finish({ og: { n: 0, lines: [{ k: 'storage', label: 'Не удалось сохранить награду в браузере', v: 0 }] } });
			});
			return view;
		},
	};

	for (const b of doc.querySelectorAll('[data-open-shop]')) b.addEventListener('click', () => open());
	dialog?.addEventListener('close', () => { clearResult(); st.expanded = null; st.preview = null; st.confirm = null; timers.clear(st.confirmTimer); });
	const board = $('shop-board');
	if (board) board.style.backgroundImage = `url(${SHOP_BOARD_FILE})`;
	changed();
	scheduleRecovery();
	return api;
}

export { SHOP_SLOTS };
