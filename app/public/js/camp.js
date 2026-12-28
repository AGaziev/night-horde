// #453 «Ночной лагерь»: the lobby as a camp. Eight places around the fire (the server's `seat`), a closeup of one player
// with every thing they wear on a shelf of five sockets, the room's conditions as icons, «В ночь N/8», live chat notes
// at their authors. No explanation on screen (DESIGN.md «Интерфейс без пояснений»): words live in title and
// aria-label. Heroes, hats and signs are the atlas sprites; plates, the closeup and «В ночь» are Codex's 9-slices
// (camp-art.js); sitting poses of #452 come by key and replace the standing ones without code.
import { HEROES, MODES, LIVING_SEATS, livingModeLabel } from '/shared/content.js';
import { MAPS, DEFAULT_MAP } from '/shared/maps.js';

import { shopItem } from '/shared/shop.js';
import {
	SEATS, SEAT_SPOTS, SEAT_GEOMETRY, SEAT_K, PHONE_CELLS, CAMP_FIRE, CAMP_FRAME, SHELF_NAMES, arrivals, nextSeated, plateOf,
	SANDBOX_LABEL, readyCount, seatLabel, seatTable, shelfOf, socketRule, swipeDir,
} from '/shared/camp.js';
import { sanitizeHat } from '/shared/hats.js';
import { hatPic } from './hats.js';
import { sprites, blit, campAssets } from './sprites.js';
import { artwork, gem, plateArt, accent } from './ogranka.js';
import { facetName } from '/shared/ogranka.js';
import { campReplies } from './camp-replies.js';

const HORDE = 'horde';
const ARRIVE_MS = 900;
const SOCKET_CAPTIONS = { hat: 'Знак героя', sign: 'Знак Лавки', weapon: 'Оружие', plate: 'Табличка', set: 'Набор' };

function mk(doc, tag, cls, text) {
	const n = doc.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

// Cache the tinted hero alone. The animated sign is a separate layer on the halo point.
const figures = new Map();
export function heroFigure(hero, color, sit, doc = document) {
	const id = sit?.has(hero) ? 'sit_' + hero : hero;
	const k = id === hero ? 0 : (sit.get?.(hero) ?? 0);
	const key = `${id}|${k}|${color}`;
	if (figures.has(key)) return figures.get(key);
	const s = sprites.tinted(id, color);
	if (!s) return null;
	const pad = 64;
	const c = mk(doc, 'canvas');
	c.width = s.cw + pad * 2;
	c.height = s.ch + pad;
	const ctx = c.getContext('2d', { willReadFrequently: true });
	ctx.imageSmoothingEnabled = false;
	const x = pad + s.ax, y = pad + s.ay;
	blit(ctx, s, k, x, y, 1, false);
	const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
	let x0 = width, y0 = height, x1 = -1, y1 = -1;
	for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
		if (data[(j * width + i) * 4 + 3] < 8) continue;
		if (i < x0) x0 = i;
		if (i > x1) x1 = i;
		if (j < y0) y0 = j;
		if (j > y1) y1 = j;
	}
	if (x1 < 0) return null;
	// The sitting atlas bakes a flat support (#16120f) into the five ground rows.
	// Erase only the leading run before the boots, never matching colours inside the hero.
	if (id !== hero) {
		for (let j = y - 4; j <= y; j++) {
			let i = x0;
			while (i < x && !data[(j * width + i) * 4 + 3]) i++;
			const start = i;
			for (; i < x; i++) {
				const k = (j * width + i) * 4;
				if (data[k] !== 22 || data[k + 1] !== 18 || data[k + 2] !== 15) break;
			}
			if (i > start) ctx.clearRect(start, j, i - start, 1);
		}
	}
	// Keep the figure centred on its feet, so the ring and the plate stay under the body, not under the weapon.
	const half = Math.max(x - x0, x1 + 1 - x);
	const w = half * 2, h = y1 + 1 - y0;
	const out = mk(doc, 'canvas');
	out.width = w;
	out.height = h;
	out.getContext('2d').drawImage(c, x - half, y0, w, h, 0, 0, w, h);
	// The head line for the strip of heads: the body's hat point (not the halo's, which floats above), else the upper third.
	const hp = s.hat?.[k] ?? s.hat?.[0];
	// ax, ay — the ground point (the sheet's anchor) in the cropped figure: CSS stands it on the place.
	const fig = { url: out.toDataURL(), w, h, ax: half, ay: y - y0, head: Math.min(h, Math.round(hp ? y + hp[1] - s.ay - y0 + 12 : h * 0.35)),
		halo: s.hatHalo?.[k] && [s.hatHalo[k][0] - s.ax, s.hatHalo[k][1] - s.ay],
		body: hp ? s.ay - hp[1] : h };
	figures.set(key, fig);
	return fig;
}

// Whole multiples only, the same for every hero (A-Lobby): ×2 at the fire, ×1 on a phone, ×3 / ×2 in the closeup.
// The figure is placed by its ground point (the anchor of the sheet), so a hat never moves the hero.
function setScales(img, fig) {
	img.style.setProperty('--k-seat', SEAT_K.wide);
	img.style.setProperty('--k-phone', SEAT_K.phone);
	img.style.setProperty('--k-cu', SEAT_K.closeup);
	img.style.setProperty('--k-cu-phone', SEAT_K.closeupPhone);
	img.style.setProperty('--fax', fig.ax ?? fig.w / 2);
	img.style.setProperty('--fay', fig.ay ?? fig.h);
}

function figureImg(doc, fig, cls) {
	const img = mk(doc, 'img', cls);
	img.alt = '';
	img.draggable = false;
	if (fig) {
		img.src = fig.url;
		img.style.setProperty('--fw', fig.w);
		img.style.setProperty('--fh', fig.h);
		img.style.setProperty('--fhead', fig.head);
		img.dataset.body = String(fig.body || fig.h);
		setScales(img, fig);
	} else img.hidden = true;
	return img;
}

// The name plate: Codex's plate (own — the brighter edge), or the plate bought in the shop.
function plateNode(doc, p, mine, cls = '') {
	const info = plateOf(p);
	const plate = mk(doc, 'span', `camp-plate ${cls}`.trim());
	if (info.plate) plateArt(plate, shopItem(info.plate), p.wear.facets?.plate);
	else plate.classList.add(mine ? 'camp-plate-own' : 'camp-plate-dark');
	if (info.set) plate.classList.add('camp-plate-set');
	plate.append(mk(doc, 'b', 'camp-name', info.name));
	if (!cls && p.wear?.sign) plate.append(artwork(doc, shopItem(p.wear.sign), p.wear.facets?.sign, 16, campAssets?.images));
	if (info.title) {
		const t = mk(doc, 'small', 'camp-title' + (info.legend ? ' legend' : ''), info.title);
		accent(t, p.wear.facets?.title, doc);
		plate.append(t);
	}
	return plate;
}

// The room mode is always visible. Other conditions also appear in the accessible name.
export function conditionChips(lobby) {
	const chips = [];
	if (lobby?.ruleset === HORDE) chips.push({ icon: 'horde', text: '', title: 'Орда против героев' });
	else {
		const mode = MODES[lobby?.mode] ?? MODES.night;
		chips.push({ icon: 'time', text: String(Math.round(mode.seconds / 60)), title: lobby?.ruleset === 'living' ? livingModeLabel(lobby) : `${mode.name} · ${Math.round(mode.seconds / 60)} мин` });
		const map = MAPS[lobby?.map] ?? MAPS[DEFAULT_MAP];
		if (map) chips.push({ icon: 'map', text: '', title: map.name });
		if (lobby?.dailySelected) chips.push({ icon: 'daily', text: '', title: lobby.daily?.name ? `Испытание дня: ${lobby.daily.name}` : 'Испытание дня' });
	}
	if (lobby?.open === false) chips.push({ icon: 'lock', text: '', title: 'Закрытая комната' });
	return chips;
}

export function setupCamp({ doc = document, win = window, onShop = () => {}, onPickToggle = null, onPickClose = null, art = null } = {}) {
	const $ = (id) => doc.getElementById(id);
	const root = $('screen-lobby');
	const scene = $('camp-scene');
	const seatsBox = $('camp-seats');
	const closeup = $('camp-closeup');
	const conds = $('camp-conds');
	if (!root || !scene || !seatsBox || !closeup) return { render() {}, chat() {}, clearChat() {}, reset() {} };
	const phone = win.matchMedia?.('(max-width: 560px), (max-height: 500px)');
	const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)');
	let sit = new Map();
	let last = null, me = null, selected = null, known = null, focus = false;
	// The scene is the 1280×800 frame of A-Lobby; a narrower window shrinks it whole, a wider one centres it.
	const fit = () => root?.style?.setProperty?.('--frame-k', Math.min(1, (win.innerWidth || CAMP_FRAME.w) / CAMP_FRAME.w));
	win.addEventListener?.('resize', fit);
	fit();
	// The campfire of the frame A-Lobby: a 96×96 box at a fixed spot, the strip of 4 frames ×2.
	const fire = doc.querySelector?.('#camp-scene .camp-fire');
	fire?.style.setProperty('--fire-left', `${CAMP_FIRE.left}px`);
	fire?.style.setProperty('--fire-top', `${CAMP_FIRE.top}px`);
	const seatNodes = [];
	for (let i = 0; i < SEATS; i++) {
		const n = mk(doc, 'button', 'camp-seat');
		n.type = 'button';
		n.dataset.campSeat = String(i);
		const g = SEAT_GEOMETRY[i];
		n.style.setProperty('--x', `${g.x}px`);
		n.style.setProperty('--y', `${g.y}px`);
		n.style.setProperty('--z', Math.round(g.y / 50)); // lower on the screen — in front (under the plates, z 30)
		n.style.setProperty('--face', g.face);
		n.style.setProperty('--pr', PHONE_CELLS[i][0]);
		n.style.setProperty('--pc', PHONE_CELLS[i][1]);
		n.addEventListener('click', () => {
			const pid = n.dataset.pid ? +n.dataset.pid : null;
			if (pid === null) return;
			select(pid, true);
		});
		seatNodes.push(n);
	}
	seatsBox.replaceChildren(...seatNodes);
	const replies = campReplies(doc, win, seatNodes);

	// The closeup's fixed parts.
	closeup.replaceChildren();
	const cuClose = mk(doc, 'button', 'camp-icon camp-cu-close');
	cuClose.type = 'button';
	cuClose.dataset.uiIcon = 'close';
	cuClose.title = 'Закрыть';
	cuClose.setAttribute('aria-label', 'Закрыть');
	cuClose.addEventListener('click', () => setFocus(false));
	const cuPrev = mk(doc, 'button', 'camp-icon camp-cu-step');
	cuPrev.type = 'button';
	cuPrev.dataset.uiIcon = 'back';
	cuPrev.title = 'Предыдущий игрок';
	cuPrev.setAttribute('aria-label', 'Предыдущий игрок');
	cuPrev.addEventListener('click', () => step(-1));
	const cuNext = mk(doc, 'button', 'camp-icon camp-cu-step camp-cu-next');
	cuNext.type = 'button';
	cuNext.dataset.uiIcon = 'back'; // turned by CSS
	cuNext.title = 'Следующий игрок';
	cuNext.setAttribute('aria-label', 'Следующий игрок');
	cuNext.addEventListener('click', () => step(1));
	const stage = mk(doc, 'div', 'camp-cu-stage');
	const cuHero = figureImg(doc, null, 'camp-cu-hero');
	stage.append(cuHero);
	const cuPlate = mk(doc, 'div', 'camp-cu-platebox');
	// #709: evolution-reels.js opens its window from here.
	const evolutions = mk(doc, 'button', 'camp-cu-evolutions', 'Посмотреть эволюции');
	evolutions.id = 'evolutions-open';
	evolutions.type = 'button';
	evolutions.setAttribute('aria-haspopup', 'dialog');
	const shelf = mk(doc, 'ol', 'camp-shelf');
	shelf.setAttribute('aria-label', 'Вещи');
	const shopBtn = root.querySelector('.camp-cu-shop');
	const story = root.querySelector('.camp-cu-story');
	shopBtn.addEventListener('click', () => onShop());
	closeup.append(cuClose, cuPrev, cuNext, stage, cuPlate, evolutions, shelf);

	const settings = $('lobby-settings');
	function closeSettings(back) {
		if (!settings.open) return;
		settings.open = false;
		const button = conds.querySelector('button');
		button.setAttribute('aria-expanded', 'false');
		if (back) button.focus({ preventScroll: true });
	}
	doc.addEventListener('pointerdown', e => {
		if (!settings.contains(e.target) && !conds.contains(e.target)) closeSettings(false);
	});
	for (const dropdown of root.querySelectorAll('.camp-dropdown')) {
		const trigger = dropdown.querySelector('button');
		const panel = dropdown.querySelector('.camp-flyout');
		function setOpen(open, back = false) {
			panel.hidden = !open;
			trigger.setAttribute('aria-expanded', String(open));
			if (back) trigger.focus({ preventScroll: true });
		}
		trigger.addEventListener('click', () => {
			closeSettings(false);
			hideRule(false);
			onPickClose?.(false);
			setOpen(panel.hidden);
		});
		// Диалог запомнит кнопку в шапке на случай, если пункт исчезнет при смене режима.
		panel.addEventListener('click', e => {
			if (e.target.closest('button')) setOpen(false, true);
		}, true);
		for (const item of panel.querySelectorAll('[aria-controls="camp-circle-dialog"], [aria-controls="camp-role-dialog"]')) {
			const dialog = $(item.getAttribute('aria-controls'));
			dialog.addEventListener('cancel', e => {
				e.preventDefault();
				dialog.close();
				setOpen(true);
				item.focus({ preventScroll: true });
			});
		}
		dropdown.addEventListener('keydown', e => {
			if (e.key === 'Escape' && !panel.hidden) {
				e.preventDefault();
				e.stopPropagation();
				setOpen(false, true);
			}
		});
		const outside = e => {
			if (!panel.hidden && !dropdown.contains(e.target)) setOpen(false);
		};
		doc.addEventListener('pointerdown', outside);
		doc.addEventListener('focusin', outside);
	}

	// Phone: swipe the closeup sideways to browse, down to close.
	let touch = null;
	closeup.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') touch = { x: e.clientX, y: e.clientY }; });
	closeup.addEventListener('pointerup', (e) => {
		if (!touch) return;
		const dir = swipeDir(e.clientX - touch.x, e.clientY - touch.y);
		touch = null;
		if (dir === 'left') step(1);
		else if (dir === 'right') step(-1);
		else if (dir === 'down' && focus) setFocus(false);
	});
	closeup.addEventListener('pointercancel', () => { touch = null; });
	doc.addEventListener('keydown', (e) => {
		if (e.key !== 'Escape' || root.hidden || doc.querySelector('dialog[open]')) return;
		if (rule && !rule.hidden) hideRule(true);
		else if (settings.open) closeSettings(true);
		else if (focus) setFocus(false);
	});

	// The note with a rule (components.md: «записка с правилом»): the explanation of a room condition, a thing or a
	// closed hero on request — a tap or Enter on the element. It closes by its ×, Esc or a tap outside; the focus goes
	// back to the element, nothing is chosen or changed.
	const rule = root ? mk(doc, 'div', 'camp-rule') : null;
	const ruleText = mk(doc, 'p', 'camp-rule-text');
	const ruleClose = mk(doc, 'button', 'camp-icon camp-rule-close');
	let ruleFrom = null;
	if (rule) {
		rule.setAttribute('role', 'dialog');
		rule.tabIndex = -1;
		rule.hidden = true;
		ruleClose.type = 'button';
		ruleClose.dataset.uiIcon = 'close';
		ruleClose.title = 'Закрыть';
		ruleClose.setAttribute('aria-label', 'Закрыть');
		ruleClose.addEventListener('click', () => hideRule(true));
		rule.append(ruleText, ruleClose);
		root.append(rule);
		doc.addEventListener('pointerdown', (e) => {
			if (!rule.hidden && !rule.contains(e.target) && e.target !== ruleFrom && !ruleFrom?.contains?.(e.target)) hideRule(false);
		});
	}
	function setRuleText(lines) {
		const text = lines.filter(Boolean);
		ruleText.replaceChildren(...text.map((t) => mk(doc, 'span', 'camp-rule-line', t)));
		rule.setAttribute('aria-label', text[0] ?? '');
	}
	function showRule(anchor, lines) {
		if (!rule) return;
		setRuleText(lines);
		ruleFrom = anchor;
		anchor?.setAttribute?.('aria-expanded', 'true');
		rule.hidden = false;
		// Next to the element, inside the window.
		const r = anchor?.getBoundingClientRect?.();
		const vw = win.innerWidth || 1280, vh = win.innerHeight || 800;
		const w = Math.min(320, vw - 16);
		const left = r ? Math.max(8, Math.min(vw - w - 8, r.left + r.width / 2 - w / 2)) : 8;
		rule.style.setProperty('--rule-w', `${w}px`);
		rule.style.setProperty('--rule-left', `${left}px`);
		const below = r ? r.bottom + 8 : 64;
		rule.style.setProperty('--rule-top', `${below + 140 > vh && r ? Math.max(8, r.top - 8 - 140) : below}px`);
		rule.focus?.({ preventScroll: true });
	}
	function hideRule(back) {
		if (!rule || rule.hidden) return;
		rule.hidden = true;
		ruleFrom?.setAttribute?.('aria-expanded', 'false');
		if (back) {
			// The lobby may have been redrawn meanwhile: back to the same element by its key.
			const key = ruleFrom?.dataset?.ruleKey;
			const to = ruleFrom?.isConnected === false && key ? doc.querySelector?.(`[data-rule-key="${key}"]`) : ruleFrom;
			to?.focus?.({ preventScroll: true });
		}
		ruleFrom = null;
	}

	let focusScroll = 0;
	function setFocus(on) {
		const was = focus;
		focus = !!on;
		if (focus && !was) focusScroll = root.scrollTop;
		root.classList.toggle('camp-focus', focus);
		if (was && !focus) {
			root.scrollTop = focusScroll;
			const n = seatNodes.find((s) => s.dataset.pid === String(selected));
			n?.focus({ preventScroll: true });
		}
	}

	function select(pid, byHand = false) {
		selected = pid;
		if (byHand && phone?.matches) setFocus(true);
		if (last) draw();
		if (byHand && focus && closeup.classList.contains('has-float')) {
			// On short phones the extra headroom can put the sign socket behind the sticky start bar.
			const bottom = root.querySelector('.camp-bottom').getBoundingClientRect().top;
			const shift = shelf.getBoundingClientRect().bottom + 4 - bottom;
			if (shift > 0 && shift <= scene.getBoundingClientRect().top) root.scrollTop += shift;
		}
	}

	function step(dir) {
		if (!last) return;
		selected = nextSeated(seatTable(last.players), selected ?? me, dir);
		draw();
	}

	function figureFor(p, seated) {
		if (p.role === 'director' || !HEROES[p.hero]) return null;
		return heroFigure(p.hero, p.color, seated ? sit : null, doc)
			?? heroFigure(p.hero, p.color, seated ? null : sit, doc);
	}

	function floatingSign(fig, p) {
		if (!sanitizeHat(p.hat) || !fig?.halo) return null;
		const sign = hatPic(p.hat, 'float');
		sign.style.setProperty('--dx', fig.halo[0]);
		sign.style.setProperty('--dy', fig.halo[1]);
		return sign;
	}

	function drawSeat(n, p, isNew) {
		n.replaceChildren();
		n.className = 'camp-seat';
		delete n.dataset.pid;
		delete n.dataset.name;
		n.style.removeProperty('--seat-color');
		if (!p) {
			n.classList.add('camp-seat-empty');
			n.disabled = true;
			n.title = 'Свободное место';
			n.setAttribute('aria-label', 'Свободное место');
			n.removeAttribute('aria-pressed');
			return;
		}
		const mine = p.pid === me;
		n.disabled = false;
		n.dataset.pid = String(p.pid);
		n.dataset.name = p.name;
		n.style.setProperty('--seat-color', p.color);
		n.classList.toggle('mine', mine);
		n.classList.toggle('ready', !!(p.ready || p.sandbox));
		n.classList.toggle('selected', p.pid === (selected ?? me));
		n.classList.toggle('camp-director', p.role === 'director');
		if (isNew && !reduced?.matches) {
			n.classList.add('camp-arrive');
			win.setTimeout(() => n.classList.remove('camp-arrive'), ARRIVE_MS);
		}
		const worn = p.role === 'director' ? [] : shelfOf(p).filter(it => it.name).map(it => it.name + (it.facet ? ' · ' + facetName(it.facet) : ''));
		const label = [seatLabel(p), ...worn].filter(Boolean).join(' · ');
		n.title = label;
		n.setAttribute('aria-label', label);
		n.setAttribute('aria-pressed', String(p.pid === (selected ?? me)));
		const hero = figureFor(p, true);
		const fig = figureImg(doc, hero, 'camp-hero');
		const body = mk(doc, 'span', 'camp-body');
		if (hero && sit.has(p.hero)) body.classList.add('seated');
		const sign = floatingSign(hero, p);
		if (sign) body.append(sign);
		body.append(fig);
		if (fig.hidden) body.append(mk(doc, 'span', 'camp-shadow', p.role === 'director' ? '☠' : '?'));
		const plateRow = mk(doc, 'span', 'camp-plate-row');
		plateRow.append(plateNode(doc, p, mine));
		// The sign hangs above the top of the figure (a tall hat lifts it), never lower than its row of the frame.
		const fay = fig.style?.getPropertyValue?.('--fay');
		if (fay) n.style.setProperty('--fay', sign ? Math.max(+fay, 17 - hero.halo[1]) : fay);
		else n.style.removeProperty?.('--fay');
		if (p.sandbox) plateRow.append(mk(doc, 'span', 'camp-away', SANDBOX_LABEL));
		n.append(body, mk(doc, 'span', 'camp-ring'), plateRow);
	}

	function socket(slot, item, p, mine) {
		const li = mk(doc, 'li', 'camp-socket-cell');
		const caption = last?.ruleset === 'living' && slot === 'weapon' ? 'Облик' : SOCKET_CAPTIONS[slot];
		const name = mine && slot === 'hat' ? 'Выбрать знак достижения' : SHELF_NAMES[slot];
		const label = [caption, name !== caption && name, item.id ? item.name || 'надета' : 'пусто', item.facet && facetName(item.facet)].filter(Boolean).join(' · ');
		const action = mine && (slot === 'hat' || slot === 'sign' || slot === 'plate' || slot === 'weapon');
		const s = mk(doc, 'button', 'camp-socket');
		s.type = 'button';
		if (action) s.addEventListener('click', () => (slot === 'hat' && onPickToggle ? onPickToggle(s) : onShop(item.id)));
		else {
			s.setAttribute('aria-haspopup', 'dialog');
			s.addEventListener('click', () => {
				showRule(s, [label, ...socketRule(slot, item)]);
				if (item.facet) ruleText.firstChild.prepend(gem(doc, item.facet));
			});
		}
		s.dataset.slot = slot;
		s.dataset.ruleKey = 'socket-' + p.pid + '-' + slot;
		if (mine && slot === 'hat') {
			s.setAttribute('aria-haspopup', 'dialog');
			s.setAttribute('aria-controls', 'camp-pick');
			s.setAttribute('aria-expanded', String(!$('camp-pick').hidden));
		}
		s.setAttribute('aria-label', label);
		s.setAttribute('aria-description', socketRule(slot, item).join(' '));
		s.classList.toggle('empty', !item.id);
		if (slot === 'hat' && item.id) s.append(hatPic(item.id));
		else if ((slot === 'sign' || slot === 'weapon') && shopItem(item.id)) s.append(artwork(doc, shopItem(item.id), item.facet, 32, campAssets?.images));
		else if (slot === 'plate' && item.id) {
			const swatch = mk(doc, 'span', 'camp-swatch');
			plateArt(swatch, shopItem(item.id), item.facet);
			s.append(swatch);
		}
		else if (item.id) s.append(mk(doc, 'span', 'camp-thing'));
		s.append(mk(doc, 'span', 'camp-caption', caption));
		if (item.facet) {
			const f = gem(doc, item.facet);
			f.dataset.facet = item.facet;
			s.append(f);
		}
		for (const n of s.querySelectorAll('.shop-ico, .hat-pic')) n.setAttribute('aria-hidden', 'true');
		// #486: the socket speaks for its whole content.
		for (const n of s.querySelectorAll('[title]')) n.removeAttribute('title');
		s.title = label;
		li.append(s);
		return li;
	}

	function drawCloseup(p) {
		closeup.hidden = !p;
		if (!p) return;
		const mine = p.pid === me;
		closeup.classList.toggle('mine', mine);
		closeup.style.setProperty('--seat-color', p.color);
		closeup.setAttribute('aria-label', seatLabel(p));
		const fig = figureFor(p, false);
		const float = floatingSign(fig, p);
		stage.querySelector('.hat-pic-float')?.remove();
		if (float) stage.insertBefore(float, cuHero);
		closeup.classList.toggle('has-float', !!float);
		cuHero.hidden = !fig;
		if (fig) {
			cuHero.src = fig.url;
			cuHero.style.setProperty('--fw', fig.w);
			cuHero.style.setProperty('--fh', fig.h);
			setScales(cuHero, fig);
		}
		cuPlate.textContent = p.role === 'director' ? 'За орду' : HEROES[p.hero]?.name ?? p.name;
		const active = doc.activeElement;
		const picking = $('camp-pick');
		const director = p.role === 'director';
		const closing = (!mine || director) && !picking.hidden;
		const returnFocus = closing && (picking.contains(active) || rule?.contains(active));
		if (closing) {
			hideRule(false);
			onPickClose?.(false);
		}
		const items = shelfOf(p).filter(it => !director || it.slot !== 'hat');
		shelf.replaceChildren(...items.map(it => socket(it.slot, it, p, mine)));
		const previous = active?.dataset?.ruleKey;
		if (previous?.startsWith('socket-') || returnFocus) {
			const target = shelf.querySelector(`[data-rule-key="${previous}"]`) ?? seatNodes.find(n => n.dataset.pid === String(p.pid));
			target?.focus({ preventScroll: true });
		}
		shopBtn.hidden = !mine;
		story.hidden = !mine || director || !HEROES[p.hero];
		evolutions.hidden = story.hidden || last.ruleset === 'living'; // no evolutions there
		if (mine && !director && HEROES[p.hero]) {
			story.dataset.heroStory = p.hero;
			story.title = `История героя: ${HEROES[p.hero].name}`;
			story.setAttribute('aria-label', story.title);
		}
		// The beam over the chosen place on a wide screen: the closeup points at it.
		const at = seatTable(last.players).findIndex((x) => x?.pid === p.pid);
		root.style.setProperty('--beam-x', at >= 0 ? SEAT_SPOTS[at][0] : 50);
	}

	function drawConds() {
		if (!conds || !last) return;
		const isHost = last.host === me;
		const readingConditions = ruleFrom?.dataset.ruleKey === 'conds';
		const hadFocus = conds.contains(doc.activeElement) || (isHost && readingConditions && rule.contains(doc.activeElement));
		conds.replaceChildren();
		const box = mk(doc, 'button', 'camp-conds-row');
		box.type = 'button';
		box.dataset.ruleKey = 'conds';
		const chips = conditionChips(last);
		const words = chips.map(c => c.title);
		if (!isHost) {
			box.setAttribute('aria-haspopup', 'dialog');
			box.setAttribute('aria-expanded', String(readingConditions));
			box.addEventListener('click', () => showRule(box, ['Условия комнаты', ...words]));
		} else {
			if (readingConditions) hideRule(false);
			box.setAttribute('aria-expanded', String(!!settings?.open));
			box.setAttribute('aria-controls', 'lobby-settings');
			box.addEventListener('click', () => {
				if (!settings || last.startsAt != null) return;
				settings.open = !settings.open;
				box.setAttribute('aria-expanded', String(settings.open));
				if (settings.open) settings.querySelector('button:enabled, input:enabled')?.focus();
			});
		}
		box.textContent = last.ruleset === HORDE ? 'Орда против героев · 15 мин' : words[0];
		for (const chip of chips) {
			if (chip.icon === 'time' || chip.icon === 'horde' || (chip.icon === 'map' && (last.map ?? DEFAULT_MAP) === DEFAULT_MAP)) continue;
			const ico = mk(doc, 'span', 'camp-ico');
			ico.dataset.uiIcon = chip.icon;
			ico.title = chip.title;
			box.append(ico);
		}
		const title = isHost ? 'Настройки комнаты' : 'Условия комнаты';
		box.title = [title, ...words].join('\n');
		box.setAttribute('aria-label', title + ': ' + words.join(' · '));
		if (readingConditions && !isHost) {
			if (ruleFrom.getAttribute('aria-label') !== box.getAttribute('aria-label')) setRuleText([title, ...words]);
			ruleFrom = box;
		}
		conds.append(box);
		if (hadFocus) box.focus({ preventScroll: true });
	}

	function drawNight() {
		const start = $('lobby-start');
		const count = $('lobby-ready-count');
		if (!start || !count || !last) return;
		const { ready, total } = readyCount(last.players);
		count.textContent = `${ready}/${total}`;
		const isHost = last.host === me;
		// Guests see the button too, dim: the host starts the night.
		if (!isHost) {
			start.hidden = false;
			start.disabled = true;
			start.title = 'Ночь начинает хост';
		} else start.title = `В ночь: готовы ${ready} из ${total}`;
		start.setAttribute('aria-label', `В ночь, готовы ${ready} из ${total}`);
	}

	function draw() {
		const table = seatTable(last.players);
		const fresh = arrivals(known, last.players);
		known = new Set(last.players.map((p) => p.pid));
		if (selected !== null && !known.has(selected)) {
			selected = null;
			setFocus(false);
		}
		table.forEach((p, i) => {
			seatNodes[i].hidden = !p && last.ruleset === 'living' && !LIVING_SEATS.includes(i);
			drawSeat(seatNodes[i], p, p && fresh.has(p.pid));
		});
		replies.sync(last.code);
		const pick = selected ?? me;
		drawCloseup(table.find((p) => p?.pid === pick) ?? table.find((p) => p?.pid === me) ?? null);
		drawConds();
		drawNight();
		root.classList.toggle('camp-horde', last.ruleset === HORDE);
	}

	const api = {
		render(lobby, myPid) {
			if (!lobby) return;
			const players = Array.isArray(lobby.players) ? lobby.players : [];
			if (last?.code !== lobby.code) {
				known = null;
				selected = null;
				setFocus(false);
			}
			last = { ...lobby, players };
			me = myPid;
			draw();
		},
		chat(msg) {
			if (last && !root.hidden) replies.receive(msg);
		},
		clearChat: replies.clear,
		reset() {
			last = null;
			known = null;
			selected = null;
			replies.clear();
			setFocus(false);
		},
		get selected() { return selected ?? me; },
		// The note with a rule next to an element of the lobby (a closed or taken hero in the row, main.js).
		rule(anchor, lines) {
			// A hero can be both taken and locked. Enter still explains the unlock, plus the full holder name.
			const holder = anchor.dataset.takenBy;
			showRule(anchor, holder && anchor.classList.contains('locked') ? [...lines, 'Занят: ' + holder] : lines);
		},
	};
	sprites.whenReady(() => { if (last) draw(); });
	sprites.heroListeners.add(() => { if (last && !root.hidden) draw(); });
	Promise.resolve(art).then((a) => {
		if (a?.sit?.size) {
			sit = a.sit;
			figures.clear();
			if (last) draw();
		}
	});
	return api;
}

