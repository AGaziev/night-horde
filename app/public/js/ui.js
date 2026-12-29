import { SHORT_ROUTES, SLOT_HUNTS, SLOT_NOTICE } from '/shared/event-slots.js';
import { styles } from '/shared/arsenal.js';
import { dailyLabel } from '/shared/daily.js';
import { LIVING_STATS } from '/shared/living-stats.js';
import { BannerQueue, midnightBanner } from '/shared/banner-queue.js';
import { runClock, runEarly } from '/shared/run-clock.js';
// DOM screens, HUD, level-up panel, toasts.
import { ENEMIES, ENEMY_TYPES, HEROES, HERO_VERBS, WEAPONS, PASSIVES, MAX_PLAYERS, LIVING_MAX_PLAYERS, MAX_WEAPONS, MAX_PASSIVES, DUOS, DUO_BY_PAIR, duoKey, weaponDef, ROMAN, EVOS, EVO_BY_WEAPON, RARITIES, MODES, MODE_IDS, modeOf, modeLabel, livingModeLabel, UNLOCKS, unlockProgress, unlockText, ALTAR_DEALS, OVERCLOCKS, EMBERS, forgeRecipe, ROLES, AFFINITY, AFFINITY_IDS, affinityOf, RELICS, MAX_RELICS, partDef, FINALE } from '/shared/content.js';
import { MAPS, MAP_IDS, DEFAULT_MAP, mapOf } from '/shared/maps.js';
import { SANDBOX_LABEL } from '/shared/camp.js';
import { ICON_ATLAS_FILE, ICON_ORDER, iconCell, iconCellStyle } from '/shared/icon-atlas.js';
import { HORDE_RULESET, HORDE_MAX_HEROES, HORDE_BOSS_AT, HORDE_BOSS_TYPE, HORDE_SECONDS } from '/shared/horde-content.js';

export function heroVerbLine(id, smithy = false, levels = false) {
	const verb = HERO_VERBS[id];
	const line = smithy && levels && styles[id] ? styles[id].line : smithy && id === 'smith' ? 'Раскали горн — молоты ударят сильнее'
		: smithy && id === 'ranger' ? 'На полном гоне рывок оставляет капкан' : verb.line;
	return `★ ${verb.name}: ${line}`;
}

// Duos the player has ever opened (per browser): unknown ones show as «???» in card hints.
const DUO_STORE = 'nh.duos';
export function reforgeMessage(msg) {
	const r = msg.result, caravan = msg.source === 'caravan';
	const prefix = caravan ? '◆ Караван · ' : '⚒ ';
	const text = r ? `Легендарная перековка: ${r.name} ${r.from} → ${r.to} ур. · ${r.bonus}`
		: msg.fallback?.kind === 'ember_dmg' ? `${EMBERS.ember_dmg.name} · ${EMBERS.ember_dmg.desc}`
		: msg.fallback?.kind === 'reroll' ? 'Все подходящие предметы максимальны · +1 переброс'
			: 'Перековка: все подходящие предметы уже максимального уровня';
	return prefix + text + (caravan ? ' · опыт +25% уровня · лечение живым 20% HP' : '');
}
export function knownDuos() {
	try { return new Set(JSON.parse(localStorage.getItem(DUO_STORE) || '[]')); } catch { return new Set(); }
}
export function rememberDuo(id) {
	const set = knownDuos();
	const isNew = !set.has(id);
	set.add(id);
	try { localStorage.setItem(DUO_STORE, JSON.stringify([...set])); } catch { /* private mode */ }
	return isNew;
}
// v22: duos the server knows for a portal user join the browser's list.
export function rememberDuos(ids) {
	if (!Array.isArray(ids) || !ids.length) return;
	const set = knownDuos();
	for (const id of ids) if (DUOS[id]) set.add(id);
	try { localStorage.setItem(DUO_STORE, JSON.stringify([...set])); } catch { /* private mode */ }
}
const CHEST_REVEAL_MS = 600; // boss chest: one card every 0.6 s
// #81: the «Кузня удачи» result on the back of the picked card: the flip, then at least this long to read it.
const FORGE_FLIP_MS = 280;
const FORGE_READ_MS = 5000;
// #128: short phone screens, where a banner and the toasts share the strip above the hero and would cover each other.
const SHORT_PHONE = '(max-width: 560px) and (max-height: 700px), (max-height: 500px)';
// #190: phones where the offer panel is opaque and placed under the HUD (the same media as in style.css).
const PHONE_OFFER = '(max-width: 560px), (max-height: 500px)';
// #249: a very short landscape, where the banner stands under the HUD lines (the same media as in style.css).
// #266: also a short landscape phone (844×390) and a narrow portrait (320×568, 375×667); not 390×844 or desktop.
const LOW_BANNER = '(max-height: 360px), (orientation: landscape) and (min-width: 561px) and (max-width: 1000px) and (max-height: 430px), (orientation: portrait) and (max-width: 380px)';
// #191: desktop screens where the toasts stand in the right shelf (the same media as in style.css).
const DESKTOP_RAIL = '(min-width: 1000px) and (min-height: 501px)';
// #250: a portrait phone, where the sound buttons move under a long left column (the same media as in style.css).
const SOUND_PORTRAIT = '(max-width: 560px) and (min-height: 501px)';
const lvlText = (id, lvl) => (EVOS[id] ? '★' : DUOS[id] ? ROMAN[lvl - 1] || String(lvl) : String(lvl));
import { drawHeroPreview } from './render.js';
import { sprites } from './sprites.js';
import { P, displayHealth, canBan } from './game.js';
import { renderResults } from './results.js';

const $ = (id) => document.getElementById(id);

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

// #265: how much earlier than the dawn the Lord fell — never «на 00:00 раньше срока». #294: counted from the clock the
// tile shows (shared/run-clock.js), so the two add up to the run's length.
export function dawnEarly(time, len) {
	const early = runEarly(time, len);
	if (!(early > 0)) return 'рассвет наступил';
	if (early === 1) return 'рассвет наступил за секунду до срока';
	return `рассвет наступил на ${fmtTime(early)} раньше срока`;
}

// #292: the HUD line of «Рассветная метка» — stacks, the bonus to the Lord and the seconds left; `short` steps the name
// down where the line does not fit.
const DAWN_NAMES = ['Рассветная метка ', 'Рассв. метка ', ''];
export function dawnText(n, left, short = 0) {
	return `☀ ${DAWN_NAMES[short] ?? ''}×${n} · +${Math.round(n * FINALE.dawnMark.per * 100)}% · ${Math.max(1, Math.ceil(left || 0))} с`;
}

// #229: the same clock as the results tile and card (shared/run-clock.js).
export function fmtTime(sec) { return runClock(sec); }

// What a Daily run gives instead of the usual progress; the host reads it in the panel, a guest under the line (#143).
export const DAILY_REWARD_RULE = 'В испытании повторы без ограничений. Отдельные рекорды и отметка за победу; обычный прогресс не начисляется. Случайные находки могут отличаться.';

// #143: one line with the room conditions, the same for the host (panel summary) and the guests.
export const RULESET_NAMES = Object.freeze({ pve: 'Вместе против ночи', [HORDE_RULESET]: 'Орда против героев' });
export function lobbyConditions(lobby) {
	if (lobby.ruleset === 'living') return withAccess(livingModeLabel(lobby), lobby);
	if (lobby.ruleset === HORDE_RULESET) return withAccess(`${RULESET_NAMES[HORDE_RULESET]} · ${Math.round(HORDE_SECONDS / 60)} мин`, lobby);
	const daily = lobby.dailySelected === true;
	const parts = [RULESET_NAMES.pve, modeLabel(modeOf(lobby.mode).id), mapOf(daily ? DEFAULT_MAP : lobby.map).name];
	if (daily) parts.push(`Испытание дня${lobby.daily?.name ? `: ${lobby.daily.name}` : ''}`);
	if (lobby.weaponPaths) parts.push('Пути оружия');
	const line = withAccess(parts.join(' · '), lobby);
	// #134: only a forbidden late entry is named; the Horde never takes latecomers, so its line stays as it is.
	return lobby.lateJoin === false ? `${line} · ${LATE_JOIN_OFF}` : line;
}

// #133: a closed room is named in the same line, so guests see who may still come in; the default adds nothing.
export const ROOM_CLOSED = 'Закрытая комната';
function withAccess(line, lobby) {
	return lobby.open === false ? `${line} · ${ROOM_CLOSED}` : line;
}
export const LATE_JOIN_OFF = 'Вход после старта закрыт';

function scheduledBoss(schedule) {
	const type = schedule?.type || HORDE_BOSS_TYPE;
	const at = Number.isFinite(schedule?.at) ? schedule.at : HORDE_BOSS_AT;
	return `Босс: ${ENEMIES[type]?.name || ENEMIES[HORDE_BOSS_TYPE].name} · ${fmtTime(at)}`;
}

// HUD pill of the active Wave 4 event; the phase changes what the group should do now.
function eventLabel(ev) {
	switch (ev.def.id) {
		case 'star': return ev.phase ? 'Осколок звезды' : 'Звезда падает';
		case 'altar': return `Алтарь: ${ALTAR_DEALS[ev.a]?.name ?? ''}`;
		case 'cursed': return ev.phase ? 'Продержитесь' : 'Проклятый сундук';
		case 'streak': return `Серия ${ev.a}/${ev.b}`;
		default: return ev.def.name;
	}
}

// #234: what the running event gives, a short second line of its HUD pill (the fog doubles the xp of kills inside its circle).
const eventWhy = (ev) => (ev.def.id === 'fog' ? `Враг погиб в круге → опыт ×${ev.def.xpMul}` : '');

// #234: the source name in the genitive, the first visible effect and optional details.
// The swarm's volley size depends on bonuses, including the very Echo it keeps.
const evolutionSummary = {
	bolt: ['Искры', 'Искры дробятся при попадании', 'При попадании каждая искра распадается на две'],
	whip: ['Клинка', 'Убийства лечат'],
	knives: ['Ножей', 'Ножи по кругу'],
	orbit: ['Хоровода', 'Два кольца молотов'],
	aura: ['Ореола', 'Лечит союзников'],
	lightning: ['Грозы', 'Крит бьёт цепью'],
	sickle: ['Серпа', 'Серпы кружат'],
	bomb: ['Петарды', 'Взрыв собирает опыт'],
	frost: ['Инея', 'Метель морозит врагов рядом', 'Вокруг тебя постоянно бушует метель. Она наносит урон, замедляет врагов и периодически замораживает их'],
	traps: ['Капканов', 'Взрыв держит врагов'],
	trail: ['Пламенного следа', 'Горят и соседи'],
	spear: ['Копья', 'Усиливает отряд рядом'],
	flask: ['Зелья', 'Ледяные лужи'],
};

// A duo or imprint turns two parts into one weapon. Belt items are never consumed.
function weaponSlots(sl, weapons) {
	const [used, max] = sl ?? [];
	if (!Number.isInteger(used) || !Number.isInteger(max) || used < weapons || used > max) return null;
	const after = used + 1 - weapons;
	return after <= max ? { used, max, after } : null;
}

const slotShift = (slots) => slots ? `: ${slots.used}/${slots.max} → ${slots.after}/${slots.max}` : '';

// Only describe lingering effects for the recipe and direction that actually allow them.
const offerEffects = {
	rockets: 'Атаки 2→1. Взрыв и поджог. Старый огонь догорит.',
	spectral: 'Камертон в поясе. Лучи метят.',
	gravitybell: 'Оба в поясе. Воронка бьёт.',
	'sickle:frost': 'Замедляет на возврате. Волна Инея дойдёт.',
	'frost:sickle': 'Волна Инея выпускает три серпа.',
};

function cardSummary(card, c, pair, slots) {
	const effect = offerEffects[c.kind === 'imprint' ? `${c.id}:${c.donor}` : c.id];
	if (pair) card.appendChild(el('div', 'card-summary card-pair', pair));
	if (slots) card.appendChild(el('div', 'card-summary card-forecast', `Оружие ${slots.used}→${slots.after}`));
	if (effect) card.appendChild(el('div', 'card-summary', effect));
}

// #147: имена частей остаются отдельным элементом для компактной строки.
function duoNow(c) {
	const [a, b] = c.partNames ?? ['?', '?'];
	const row = el('div', 'card-now', 'Сейчас');
	row.appendChild(el('span', 'card-now-parts', ` ${a} + ${b}`));
	row.appendChild(document.createTextNode(`: ${fmtDps(c.now)} урона/с`));
	return row;
}

export class UI {
	constructor() {
		this.screen = null;
		this.screens = { menu: $('screen-menu'), lobby: $('screen-lobby'), late: $('screen-late'), over: $('screen-over') };
		this.hud = $('hud');
		this.levelup = $('levelup');
		this.cache = Object.create(null);
		this.heroCards = new Map();
		this.heroSel = null;
		this.walkTimer = 0;
		this.lastLobby = null;
		this.lastOver = null;
		// Portraits switch from vector icons to sprites once the atlas arrives.
		sprites.whenReady(() => {
			if (this.heroSel) this.selectHero(this.heroSel.id, this.heroSel.color);
			if (this.lastLobby) this.renderLobby(...this.lastLobby);
			if (this.lastOver) this.renderOver(...this.lastOver);
			this.cache.allies = '';
		});
		sprites.heroListeners.add(() => {
			if (this.screen === 'lobby' && this.heroSel) this.selectHero(this.heroSel.id, this.heroSel.color);
		});
		this.offerKey = '';
		this.onPick = null;
		this.onHero = null;
		this.onReroll = null;
		this.onSkip = null;
		$('levelup-reroll').addEventListener('click', () => this.onReroll && this.onReroll());
		$('levelup-skip').addEventListener('click', () => this.onSkip && this.onSkip());
		$('levelup-continue').addEventListener('click', () => this.closeForge());
		this.bindHudHints();
		// #190: a panel taller than the screen marks that it scrolls until its end is in view.
		this.levelup.addEventListener('scroll', () => this.levelupMore(), { passive: true });
		this.levelupResize = new ResizeObserver(() => this.levelupMore());
		this.levelupResize.observe(this.levelup);
		this.levelupResize.observe($('levelup-cards'));
		// #308: the slot row wraps on phones; a turn or a new free slot re-lays the duo marks out.
		this.weaponRow = null;
		this.weaponsResize = new ResizeObserver(() => { if (this.weaponRow) drawDuoLinks($('hud-weapons'), this.weaponRow); });
		this.weaponsResize.observe($('hud-weapons'));
		// In the Horde a phone can turn before there is a boss bar to watch.
		addEventListener('resize', () => {
			if (this.hordeDown) this.placeBannerIfShown();
		});
	}

	show(name) {
		const focused = document.activeElement;
		// #143: the session settings fold every time the lobby opens; while the host works in them they stay open.
		if (name === 'lobby' && this.screen !== 'lobby') {
			$('lobby-settings').open = false;
			this.heroRoom = null;
		}
		if (this.screen === 'game' && name !== 'game') this.bannerQueue?.reset();
		if (name !== 'game' && this.hordeDown) this.clearHordeDown();
		this.screen = name;
		for (const [k, node] of Object.entries(this.screens)) node.hidden = k !== name;
		this.hud.hidden = name !== 'game' && name !== 'over';
		this.closeHudTip();
		this.resetCaravan();
		if (name !== 'game' && name !== 'late') this.hideOffer();
		if (name !== 'late') clearInterval(this.lateTimer);
		$('connecting').hidden = true;
		if (focused && Object.values(this.screens).some(node => node.hidden && node.contains(focused))) this.focusScreen();
	}

	focusScreen() {
		const preferred = this.screen === 'late' ? $('levelup-cards').querySelector('button') ?? $('late-leave') : $({ game: 'game', over: 'over-again', lobby: 'lobby-start', menu: 'menu-create' }[this.screen]);
		const target = preferred && !preferred.hidden && !preferred.disabled ? preferred : this.screens[this.screen]?.querySelector('button:not([hidden]):not(:disabled)');
		if (target?.tagName === 'CANVAS') target.tabIndex = -1;
		target?.focus({ preventScroll: true });
	}

	resetCaravan() {
		if (this.caravanObserver) {
			this.caravanObserver.disconnect();
			this.caravanObserver = null;
		}
		const card = $('hud-caravan'), focused = card.contains(document.activeElement);
		card.open = false;
		this.set('hud-caravan', 'hidden', true);
		this.set('hud-caravan-status', 'text', '');
		if (focused) this.focusScreen();
	}

	setConnecting(on) {
		$('connecting').hidden = !on || this.screen !== null;
	}

	toast(msg, kind = 'error') {
		// #400: a deferred toast belongs to a single fall. Its detail stays readable on demand.
		const down = kind?.down;
		if (down && down !== this.hordeDown) return;
		// #567: the next fall can precede even a deferred confirmation of the lift.
		const revival = kind?.revival;
		if (revival && (revival !== this.revival || this.hordeDown)) return;
		// #128: on a short phone screen a toast that comes with a banner («Фаза 2» + «Теперь он бросается рывком…»)
		// shows right after the banner instead of under it. Desktop and tall phones show it at once.
		const wait = (this.bannerUntil ?? 0) - performance.now();
		if (wait > 0 && globalThis.matchMedia?.(SHORT_PHONE).matches) {
			setTimeout(() => this.toast(msg, kind), wait);
			return;
		}
		const box = $('toasts');
		const info = kind === 'info' || kind === 'hint' || revival || down || kind?.fallen != null;
		const n = el('div', 'toast' + (info ? ' info' : ''), msg);
		if (kind === 'hint') n.classList.add('tutorial');
		if (kind?.fallen != null) n.fallen = kind.fallen; // #731: who lies, for the news of the fall
		if (revival) revival.toast = n;
		if (down) {
			n.setAttribute('aria-live', 'off');
			down.toast = n;
		}
		box.appendChild(n);
		if (this.smithy?.evolution?.flight) {
			const visible = Array.from(box.children).filter(node => !node.classList.contains('tutorial'));
			for (const old of visible.slice(0, -4)) old.remove();
		} else {
			while (box.children.length > 4) box.firstChild.remove();
		}
		if (kind === 'hint') n.addEventListener('animationend', () => n.remove(), { once: true });
		else setTimeout(() => n.remove(), 3300);
		// #287: a long toast may need another band on a portrait phone.
		this.toastsDirty = true; this.placeToasts();
		return n;
	}

	// #570: effects run on the render clock. Only the latest bonus can keep
	// an instruction alive. A zero radius alone could also be the last waltz.
	showLordHint(game, kind, text) {
		this.clearLordHint();
		const heart = kind === 'heart';
		const duration = heart ? FINALE.open.bonus : FINALE.open.crash;
		this.lordHint = { heart, text, until: (game.fxTm ?? game.latest()?.tm ?? 0) + duration };
		this.syncLordHint(game);
	}

	syncLordHint(game) {
		const hint = this.lordHint;
		const snap = game.latest(), fin = game.finale();
		if (!game.running || (snap && (snap.tm >= hint.until || !fin?.open || (fin.openR > 0) !== hint.heart))) {
			return this.clearLordHint();
		}
		if (!game.isAlive()) {
			if (hint.toast) this.clearLordHint();
			return;
		}
		if (hint.toast) return;
		// Retry on the next frame, never through an unguarded toast timer.
		if (this.bannerUntil > performance.now() && globalThis.matchMedia?.(SHORT_PHONE).matches) return;
		hint.toast = this.toast(hint.text, 'info');
		if (hint.toast && hint.heart) this.heartTold = true;
	}

	clearLordHint() {
		this.lordHint?.toast?.remove();
		this.lordHint = null;
	}

	// #533: both instructions belong to this windup. Deferring the hint behind its
	// own banner would only show it after the strike. A reconnect replaces both.
	showMidnight(left, hitAt, hint, compact) {
		this.clearMidnight();
		if (left <= 0) return;
		const [text, cls, opts] = midnightBanner(left, performance.now());
		// On short phones a second box would cover the very island to run to.
		const short = globalThis.matchMedia?.(SHORT_PHONE).matches;
		this.banner(short && compact ? compact : text, cls, { ...opts, key: 'midnight' });
		const toast = short ? null : this.toast(hint, 'info');
		const timer = setTimeout(() => this.clearMidnight(), left * 1000);
		this.midnight = { hitAt, toast, timer, hint, compact };
	}

	// Solo pauses (including an offer) freeze server time, not DOM timers or
	// animations. Restart both messages for the time left in the frozen snapshot.
	syncMidnight(game) {
		const mid = this.midnight;
		if (!mid) return;
		const left = mid.hitAt - (game.latest()?.tm ?? 0);
		if (left <= 0) return this.clearMidnight();
		if (game.frozen && !mid.paused) {
			clearTimeout(mid.timer);
			mid.paused = true;
		} else if (!game.frozen && mid.paused) {
			this.showMidnight(left, mid.hitAt, mid.hint, mid.compact);
		}
	}

	clearMidnight() {
		if (!this.midnight) return;
		clearTimeout(this.midnight.timer);
		this.midnight.toast?.remove();
		$('toasts').hidden = false;
		this.midnight = null;
		this.dropBanner('midnight');
	}

	// #263: banners go through a queue — each is shown at least its hold, the finale's Midnight its whole windup.
	banner(text, cls = '', opts = {}) {
		this.bannerQueue ??= new BannerQueue({
			show: (t, c) => this.showBanner(t, c), hide: () => this.hideBanner(), now: () => performance.now(),
			later: (fn, ms) => setTimeout(fn, ms), cancel: (id) => clearTimeout(id),
		});
		return this.bannerQueue.push(text, cls, opts);
	}

	// #293: take a banner off once it is no longer true («Капкан!» after the hero is free).
	dropBanner(key) {
		return this.bannerQueue?.drop(key) ?? false;
	}

	hideBanner() {
		clearTimeout(this.bannerTimer);
		$('banner').hidden = true;
		this.bannerUntil = performance.now();
	}

	showBanner(text, cls = '') {
		const b = $('banner');
		b.hidden = true;
		b.textContent = text;
		b.className = cls ? `banner ${cls}` : 'banner';
		if (this.isPeakCountdown()) b.className += ' banner-countdown';
		b.hidden = false;
		this.placeBanner(b);
		b.hidden = true;
		void b.offsetWidth; // restart the CSS animation
		b.hidden = false;
		clearTimeout(this.bannerTimer);
		const ms = cls ? 3500 : 2700;
		this.bannerUntil = performance.now() + ms;
		this.bannerTimer = setTimeout(() => { b.hidden = true; }, ms);
		this.placeWarningToasts();
	}

	// #585: peak countdowns compute their text when dequeued and have no key.
	isPeakCountdown() {
		return typeof this.bannerQueue?.current?.text === 'function';
	}

	hasProtectedBanner() {
		if (this.bannerQueue?.current && globalThis.matchMedia?.(DESKTOP_RAIL).matches) return true;
		const key = this.bannerQueue?.current?.key;
		return key === 'lord-mark' || key === 'midnight' || (key === 'down' && !!this.hordeDown);
	}

	// A queued warning can appear over a toast already on screen. Recheck
	// whenever it moves, too (the dawn line can change the Lord's bar).
	placeWarningToasts() {
		if (!this.hasProtectedBanner()) return;
		// New phone notices already wait for the banner. Keep older ones off the
		// islands too, without extending their lifetime or replaying them.
		const list = $('toasts');
		list.hidden = this.bannerQueue.current.key === 'midnight' && globalThis.matchMedia?.(SHORT_PHONE).matches;
		if (list.hidden) return;
		this.railDirty = this.toastsDirty = true;
		this.placeRail();
		if (list.children.length) this.placeToasts();
	}

	setNet(transport, ping, connected) {
		const n = $('netinfo');
		n.textContent = connected ? `${transport || '…'} · ${ping === null ? '—' : ping + ' мс'}` : 'нет связи…';
		n.classList.toggle('bad', !connected || ping > 250);
	}

	// Menu

	renderRooms(rooms, onJoin) {
		const list = $('menu-rooms');
		list.textContent = '';
		const open = (Array.isArray(rooms) ? rooms : []).filter((r) => !r.state || r.state === 'lobby');
		if (!open.length) {
			list.appendChild(el('li', 'empty', 'Пока никого — создайте свою комнату'));
			return;
		}
		for (const r of open) {
			const li = el('li');
			li.appendChild(el('span', 'room-code-sm', r.code));
			li.appendChild(el('span', 'grow', r.host ? `хост: ${r.host}` : ''));
			if (r.ruleset === HORDE_RULESET) {
				li.appendChild(el('span', 'tag tag-mode', 'Орда · 15 мин'));
				li.appendChild(el('span', 'tag', `Герои ${r.heroCount ?? 0}/${HORDE_MAX_HEROES}`));
				li.appendChild(el('span', 'tag', r.directorPresent ? 'Орда занята' : 'Орда свободна'));
			} else {
				li.appendChild(el('span', 'tag tag-mode', r.ruleset === 'living' ? livingModeLabel(r) : modeOf(r.mode).short));
				if (MAPS[r.map] && r.map !== DEFAULT_MAP) li.appendChild(el('span', 'tag tag-mode', mapOf(r.map).short));
				li.appendChild(el('span', 'tag', `${r.players ?? '?'}/${r.ruleset === 'living' ? LIVING_MAX_PLAYERS : MAX_PLAYERS}`));
			}
			const closed = r.open === false;
			if (closed) li.appendChild(el('span', 'tag', ROOM_CLOSED));
			const btn = el('button', 'btn btn-small', closed ? 'Закрыта' : 'Войти');
			// #133: a closed room stays in the list, but only an invitation link lets its guests in.
			btn.disabled = closed;
			btn.addEventListener('click', () => onJoin(r.code));
			li.appendChild(btn);
			list.appendChild(li);
		}
	}

	// Lobby

	buildHeroCards(selected) {
		const grid = $('lobby-heroes');
		grid.textContent = '';
		for (const [id, h] of Object.entries(HEROES)) {
			const card = el('button', 'hero-card');
			card.type = 'button';
			card.dataset.ruleKey = 'hero-' + id; // #453: the note with its rule comes back to this card
			card.style.setProperty('--hero-color', h.color);
			const pic = el('div', 'hero-pic');
			const cv = document.createElement('canvas');
			const img = el('img', 'portrait');
			img.alt = '';
			img.hidden = true;
			pic.append(cv, img);
			card.appendChild(pic);
			const name = el('div', 'hero-name', h.name);
			if (id === 'stormcaller') {
				name.textContent = 'Буря';
				name.setAttribute('aria-hidden', 'true');
				card.appendChild(el('span', 'hero-sr', h.name));
			}
			card.appendChild(name);
			const desc = card.appendChild(el('div', 'hero-desc', h.desc));
			const w = WEAPONS[h.weapon];
			// #121: the weapon's atlas icon before its name.
			const wLine = el('div', 'hero-weapon');
			let weaponLabel;
			if (w) {
				wLine.appendChild(inlineIcon('weapon', h.weapon, w.icon));
				weaponLabel = wLine.appendChild(el('span', '', ` ${w.name}`));
			}
			card.appendChild(wLine);
			const stats = card.appendChild(el('div', 'hero-stats', `❤ ${h.hp} · ➜ ${h.speed}`));
			// #232: the hero's verb in one line and the three own weapons (their cards weigh ×2 and carry the hero's badge).
			const verb = HERO_VERBS[id];
			let ability, kin;
			if (verb) {
				ability = card.appendChild(el('div', 'hero-trait', heroVerbLine(id)));
				kin = el('div', 'hero-kin');
				kin.title = 'Родное оружие: заряжает механику героя';
				for (const wid of verb.family) if (WEAPONS[wid]) kin.appendChild(atlasIcon(el('span', 'px-inline', WEAPONS[wid].icon), 'weapon', wid));
				card.appendChild(kin);
			}
			if (h.traitDesc) card.appendChild(el('div', 'hero-trait', `★ ${h.traitDesc}`));
			// #453: the lock in words for the screen reader («Следопыт, закрыт»), the glyph for the eye.
			const lock = el('span', 'hero-lock');
			const glyph = el('span', 'camp-ico');
			glyph.dataset.uiIcon = 'lock';
			glyph.setAttribute('aria-hidden', 'true');
			lock.append(glyph, el('span', 'hero-sr', ', закрыт'));
			const cond = el('div', 'hero-cond');
			// #608: show the holder separately from the hero name.
			const taken = el('span', 'hero-taken');
			const holder = el('span', 'hero-taken-name');
			taken.appendChild(holder);
			taken.hidden = true;
			// #391 «Герой на одну ночь»: a locked free hero while every own one is held.
			const loan = el('div', 'hero-loan', 'На одну ночь');
			loan.hidden = true;
			card.append(lock, cond, taken, loan);
			card.addEventListener('click', () => this.onHero && this.onHero(id));
			// Issue #43: the story button sits next to the card (a button cannot hold another button).
			const story = el('button', 'btn btn-ghost btn-small hero-story-btn', 'История героя');
			story.type = 'button';
			story.dataset.heroStory = id;
			story.setAttribute('aria-haspopup', 'dialog');
			story.setAttribute('aria-label', `История героя: ${h.name}`);
			const slot = el('div', 'hero-slot');
			slot.append(card, story);
			grid.appendChild(slot);
			this.heroCards.set(id, { card, cv, img, lock, cond, taken, holder, loan, stats, ability, kin, desc, weaponLabel });
		}
		this.selectHero(selected, '#90a4ae');
	}

	// Locked heroes: padlock, the condition and the progress towards it.
	// v21: Lords slain so far (browser totals) — the crown next to the own name in the menu and the lobby.
	setLords(n) {
		this.lords = Math.max(0, n | 0);
		const c = $('menu-crown');
		c.hidden = !this.lords;
		c.textContent = this.lords ? `👑 ${this.lords}` : '';
		c.title = 'Владыка ночи повержен, раз: ' + this.lords;
		if (this.lastLobby) this.renderLobby(...this.lastLobby);
	}

	// v22: top 10 of the week (the server keeps everyone's best run); hidden while the storage is off.
	setBoard(on) {
		$('top').hidden = !on;
	}

	renderTop(msg) {
		const list = $('top-list');
		list.textContent = '';
		$('top-note').textContent = msg.week ? `Неделя ${msg.week.split('-W')[1]} · лучший забег каждого` : '';
		if (!Array.isArray(msg.rows)) {
			list.appendChild(el('li', 'empty', msg.off ? 'Рекорды недели сейчас недоступны' : 'Загрузка…'));
			return;
		}
		if (!msg.rows.length) {
			list.appendChild(el('li', 'empty', 'На этой неделе ещё никто не встретил рассвет — будьте первым'));
			return;
		}
		msg.rows.forEach((r, i) => {
			const li = el('li', r.me ? 'me' : '');
			li.appendChild(el('span', 'top-n', String(i + 1)));
			const mark = el('span', 'top-mark', r.lord ? '👑' : r.win ? '☀' : '✝');
			mark.title = r.lord ? 'Владыка повержен' : r.win ? 'Ночь пережита' : 'Отряд пал';
			li.appendChild(mark);
			const who = el('span', 'top-who');
			const name = el('span', 'top-name', r.name);
			who.appendChild(name);
			this.wearLine?.(name, r.wear, null);
			const info = el('span', 'top-info');
			const title = who.querySelector('.shop-title');
			if (title) info.appendChild(title);
			info.appendChild(el('small', '', `${HEROES[r.hero]?.name ?? ''}${r.players > 1 ? ` · отряд ${r.players}` : ''}`));
			who.appendChild(info);
			li.appendChild(who);
			li.appendChild(el('span', 'top-res', `${MODES[r.mode]?.short ?? ''} ${fmtTime(r.time)} · ${r.kills}`));
			list.appendChild(li);
		});
	}

	setUnlocks(unlocked, stats) {
		this.unlocked = unlocked;
		this.achStats = stats;
		const smithy = !!this.lastLobby?.[0].smithy;
		const levels = smithy && this.lastLobby?.[0].forgeLevels;
		for (const [id, { card, lock, cond, ability, kin, desc, weaponLabel }] of this.heroCards) {
			const style = levels && styles[id];
			if (styles[id]) {
				if (desc) desc.textContent = style?.desc ?? HEROES[id].desc;
				if (weaponLabel) weaponLabel.textContent = ' ' + (style?.name ?? WEAPONS[HEROES[id].weapon].name);
			}
			if (kin) kin.hidden = smithy;
			if (ability) ability.textContent = heroVerbLine(id, smithy, levels);
			const open = unlocked.has(id);
			card.classList.toggle('locked', !open);
			card.setAttribute('aria-disabled', String(!open));
			lock.hidden = open;
			cond.hidden = open;
			if (open || !UNLOCKS[id]) continue;
			const u = UNLOCKS[id];
			cond.textContent = unlockProgress(id, stats, smithy, this.lastLobby?.[0].forgeItems);
			const bar = el('span', 'hero-cond-bar');
			const fill = el('i');
			fill.style.width = `${Math.min(100, ((+stats?.[u.stat] || 0) / u.need) * 100).toFixed(0)}%`;
			bar.appendChild(fill);
			cond.appendChild(bar);
		}
		// Progress can arrive after the room snapshot.
		if (this.lastLobby) this.setTaken(this.lastLobby[0].players ?? [], this.lastLobby[1]);
	}

	// #391: a held hero cannot be selected. A free locked one may be borrowed for the night.
	setTaken(players, me) {
		this.takenBy = new Map();
		for (const p of players) if (p.pid !== me && p.role !== 'director' && HEROES[p.hero]) this.takenBy.set(p.hero, p);
		const mine = players.find((p) => p.pid === me);
		const open = this.unlocked ?? new Set(Object.keys(HEROES));
		const ownFree = [...open].filter((id) => !this.takenBy.has(id));
		this.loanOpen = !ownFree.length;
		let canSwitch = false;
		const living = this.lastLobby?.[0].ruleset === 'living';
		for (const [id, { card, taken, holder, loan, lock, stats }] of this.heroCards ?? []) {
			const p = this.takenBy.get(id);
			const own = mine?.hero === id;
			const loanable = !p && !open.has(id) && (this.loanOpen || (own && !!mine.loan));
			const locked = !open.has(id) && !loanable;
			if (!own && !p && !locked) canSwitch = true;
			card.classList.toggle('loanable', loanable);
			card.classList.toggle('taken', !!p);
			card.setAttribute('aria-disabled', String(!!p || locked));
			loan.hidden = !loanable;
			lock.hidden = !locked;
			taken.hidden = !p && !own;
			holder.textContent = p?.name ?? (own ? 'Вы' : '');
			card.style.setProperty('--seat-color', (own ? mine : p)?.color ?? '');
			if (p) card.dataset.takenBy = p.name;
			else card.removeAttribute('data-taken-by');

			const name = HEROES[id].name;
			const status = p ? 'Занят: ' + p.name : own ? 'Вы' : '';
			const rule = loanable ? 'На одну ночь' : locked && UNLOCKS[id] ? 'Закрыт: ' + unlockText(id, this.lastLobby?.[0].smithy, this.lastLobby?.[0].forgeItems).toLowerCase() : '';
			const { hp, speed } = living ? LIVING_STATS[id] : HEROES[id];
			const statLine = living ? `❤${hp}  ➜${speed}` : `❤ ${hp} · ➜ ${speed}`;
			if (stats.textContent !== statLine) stats.textContent = statLine;
			const details = living ? `Здоровье ${hp} · Скорость ${speed}` : '';
			card.title = [name, status, rule, details].filter(Boolean).join(' · ');
			if (p || loanable || locked || living) card.setAttribute('aria-label', card.title);
			else card.removeAttribute('aria-label');
		}
		const heading = $('lobby-hero-title');
		const title = canSwitch ? 'Выбери героя' : 'Твой герой';
		if (heading && heading.textContent !== title) heading.textContent = title;
		const hint = $('lobby-hero-hint');
		if (hint) {
			const back = mine?.loan && ownFree.length ? HEROES[ownFree[0]].name : '';
			let text = back ? `Герой «${back}» снова доступен` : '';
			if (this.loanOpen) text = canSwitch ? 'Твои герои заняты. Свободных можно взять на одну ночь' : 'На одну ночь';
			if (hint.textContent !== text) hint.textContent = text;
			hint.hidden = !text;
		}
	}

	heroTakenBy(id) {
		return this.takenBy?.get(id) ?? null;
	}

	heroLoanable(id) {
		return !!this.heroCards.get(id)?.card.classList.contains('loanable');
	}

	// #608. Only an explicit choice or readiness confirmed by the room folds the list.
	clearHeroRequests() {
		this.requestedHero = null;
		this.requestedReady = false;
	}

	setHeroRowOpen(open, focus = false) {
		const choices = $('lobby-hero-choices');
		const change = $('lobby-hero-change');
		const moveFocus = focus || (!open && choices.contains(document.activeElement));
		choices.hidden = !open;
		$('lobby-hero-summary').hidden = open;
		change.setAttribute('aria-expanded', String(open));
		if (moveFocus) {
			const target = open ? this.heroCards.get(this.heroSel.id).card : change;
			target.focus({ preventScroll: true });
		}
	}

	syncHeroRow(code, mine) {
		if (!mine || mine.role === 'director') {
			this.heroRoom = null;
			return;
		}
		if (this.heroRoom !== code) {
			this.heroRoom = code;
			this.clearHeroRequests();
			this.setHeroRowOpen(true);
		} else if (this.requestedHero === mine.hero || (this.requestedReady && mine.ready)) {
			this.clearHeroRequests();
			this.setHeroRowOpen(false);
		}
	}

	selectHero(id, color) {
		this.heroSel = { id, color };
		for (const [hid, { card, cv, img }] of this.heroCards) {
			const c = hid === id ? color : '#5c6378';
			card.classList.toggle('selected', hid === id);
			card.setAttribute('aria-pressed', String(hid === id));
			const url = sprites.portrait(hid, c);
			cv.hidden = !!url;
			img.hidden = !url;
			if (url) img.src = url;
			else drawHeroPreview(cv, hid, c);
		}
		const portrait = $('lobby-hero-portrait');
		const fallback = $('lobby-hero-preview');
		const url = sprites.portrait(id, color);
		portrait.hidden = !url;
		fallback.hidden = !!url;
		if (url) portrait.src = url;
		else drawHeroPreview(fallback, id, color);
		$('lobby-hero-name').textContent = HEROES[id].name;
		$('lobby-hero-summary').style.setProperty('--seat-color', color);
		this.animateSelected();
	}

	// Walk cycle on the selected card while the lobby is open.
	animateSelected() {
		clearInterval(this.walkTimer);
		this.walkTimer = 0;
		const sel = this.heroSel && this.heroCards.get(this.heroSel.id);
		const sheet = sel && sprites.get(this.heroSel.id);
		if (!sheet || sheet.walk < 2) return;
		let f = 0;
		this.walkTimer = setInterval(() => {
			if (this.screen !== 'lobby' || !sel.card.isConnected) {
				clearInterval(this.walkTimer);
				this.walkTimer = 0;
				return;
			}
			f = (f + 1) % sheet.walk;
			sel.img.src = sprites.portrait(this.heroSel.id, this.heroSel.color, f);
		}, 1000 / (sheet.fps || 8));
	}

	// v24 «Книга связок»: every duo, the known ones with names; the six affinity rules by roles.
	renderDuoBook() {
		const known = knownDuos();
		const key = [...known].sort().join(',');
		if (this.bookKey === key) return;
		this.bookKey = key;
		const ids = Object.keys(DUOS);
		$('duo-book-count').textContent = `${ids.filter((id) => known.has(id)).length} / ${ids.length}`;
		const grid = $('duo-book-grid');
		grid.textContent = '';
		for (const id of ids) {
			const D = DUOS[id], open = known.has(id);
			const cell = el('div', open ? 'duo-cell open' : 'duo-cell');
			const icon = el('div', 'duo-cell-icon', open ? D.icon : '?');
			cell.appendChild(open ? decorativeAtlasIcon(icon, 'duo', id) : icon);
			cell.appendChild(el('div', 'duo-cell-name', open ? D.name : 'не открыта'));
			const parts = el('div', 'duo-cell-parts');
			D.parts.forEach((p, k) => {
				if (k) parts.appendChild(el('span', '', ' + '));
				parts.appendChild(inlineIcon(WEAPONS[p] ? 'weapon' : RELICS[p] ? 'item' : 'passive', p, partDef(p).icon));
				parts.appendChild(el('span', '', ` ${partDef(p).name}${WEAPONS[p] ? '' : ' (предмет)'}`));
			});
			cell.appendChild(parts);
			cell.title = open ? D.desc : 'Ещё не открыта: возьмите оба оружия до 3-го уровня';
			grid.appendChild(cell);
		}
		const aff = $('duo-book-aff');
		aff.textContent = '';
		for (const id of AFFINITY_IDS) {
			const A = AFFINITY[id];
			const li = el('li');
			const recipe = el('b');
			A.roles.forEach((role, i) => {
				if (i) recipe.appendChild(el('span', '', ' + '));
				const icon = atlasIcon(el('span', 'px-inline', ROLES[role].icon), 'role', role);
				icon.title = ROLES[role].name;
				recipe.appendChild(icon);
			});
			recipe.appendChild(el('span', '', ' → '));
			recipe.appendChild(inlineIcon('affinity', id, A.icon));
			recipe.appendChild(el('span', '', ' ' + A.name));
			li.appendChild(recipe);
			li.appendChild(el('span', 'muted', ` — ${A.desc}`));
			aff.appendChild(li);
		}
		const roles = el('li', 'muted');
		for (const [id, R] of Object.entries(ROLES)) {
			if (roles.children.length) roles.appendChild(el('span', '', '; '));
			roles.appendChild(inlineIcon('role', id, R.icon));
			const weapons = Object.values(WEAPONS).filter(W => W.role === id);
			roles.appendChild(el('span', '', ` ${R.name}: ${weapons.map(W => W.name).join(', ')}`));
		}
		aff.appendChild(roles);
	}

	renderLobby(lobby, me) {
		const changedRules = !!this.lastLobby?.[0].smithy !== !!lobby.smithy || !!this.lastLobby?.[0].forgeItems !== !!lobby.forgeItems
			|| !!this.lastLobby?.[0].forgeLevels !== !!lobby.forgeLevels;
		this.lastLobby = [lobby, me];
		$('lobby-code').textContent = lobby.code || '—';
		const players = Array.isArray(lobby.players) ? lobby.players : [];
		const horde = lobby.ruleset === HORDE_RULESET;
		const heroes = players.filter((p) => p.role !== 'director');
		const director = players.find((p) => p.role === 'director');
		const mine = players.find((p) => p.pid === me);
		$('lobby-count').textContent = horde ? `${heroes.length}/${HORDE_MAX_HEROES} героев · ${director ? 1 : 0}/1 за орду` : `${players.length}/${lobby.ruleset === 'living' ? LIVING_MAX_PLAYERS : MAX_PLAYERS}`;
		const list = $('lobby-players');
		list.textContent = '';
		let myReady = false;
		for (const p of players) {
			const li = el('li');
			const isDirector = horde && p.role === 'director';
			li.appendChild(isDirector ? el('span', 'director-mark', '☠') : heroMark(p.hero, p.color));
			const name = el('span', '', p.name);
			li.appendChild(el('span', 'grow')).appendChild(name);
			// #139: sign, title and plate from «Лавка Свечника», drawn by main.js (shop.js) so ui.js keeps its imports.
			this.wearLine?.(name, p.wear, li);
			const hero = HEROES[p.hero];
			if (isDirector) li.appendChild(el('span', 'tag tag-mode', 'За орду'));
			else if (hero) li.appendChild(el('span', p.loan ? 'tag tag-loan' : 'tag', p.loan ? `${hero.name} · на одну ночь` : hero.name));
			const hat = !isDirector && this.hatTag?.(p.hat); // #138
			if (hat) li.appendChild(hat);
			if (p.pid === lobby.host) li.appendChild(el('span', 'tag tag-host', 'хост'));
			if (p.pid === me) li.appendChild(el('span', 'tag tag-me', 'вы'));
			if (p.pid === me && this.lords > 0) {
				const crown = el('span', 'tag tag-crown', `👑 ${this.lords}`);
				crown.title = 'Владыка ночи повержен, раз: ' + this.lords;
				li.appendChild(crown);
			}
			li.appendChild(el('span', p.ready || p.sandbox ? 'tag tag-ready' : 'tag', p.sandbox ? SANDBOX_LABEL : p.ready ? '✓ готов' : 'не готов'));
			list.appendChild(li);
			if (p.pid === me) {
				myReady = !!p.ready;
				if (!isDirector) this.selectHero(p.hero, p.color);
			}
		}
		if (changedRules && this.unlocked) this.setUnlocks(this.unlocked, this.achStats);
		else this.setTaken(players, me);
		this.syncHeroRow(lobby.code, mine);
		const isHost = lobby.host === me;
		this.renderConditions(lobby, isHost, horde);
		this.renderRuleset(horde, isHost && lobby.startsAt == null, lobby.bossSchedule);
		$('lobby-pve-mode').hidden = horde;
		$('lobby-role-box').hidden = !horde;
		$('lobby-hero-box').hidden = horde && mine?.role === 'director';
		$('duo-book').hidden = horde && mine?.role === 'director';
		if (horde) this.renderRole(mine?.role || 'hero', director, heroes.length, me);
		this.renderMode(lobby.mode, isHost && lobby.startsAt == null);
		this.renderMap(lobby.map, isHost && lobby.startsAt == null && !lobby.dailySelected, lobby.dailySelected === true);
		const toggle = $('lobby-daily');
		toggle.checked = lobby.dailySelected === true;
		toggle.disabled = horde || !isHost || lobby.startsAt != null;
		$('lobby-daily-title').textContent = lobby.daily ? dailyLabel(lobby.daily) : '';
		$('lobby-daily-description').textContent = lobby.daily?.description ?? '';
		const open = $('lobby-open');
		open.checked = lobby.open !== false;
		open.disabled = !isHost;
		$('lobby-open-hint').textContent = lobby.open !== false
			? 'Войти может любой: по коду, из списка комнат и по ссылке.'
			: 'Новые игроки не войдут ни в лобби, ни в забег. Пройдут только сотрудники, которых вы пригласили к этому старту.';
		$('lobby-paths-box').hidden = !lobby.forgeLevels;
		$('lobby-paths').checked = !!lobby.weaponPaths;
		$('lobby-paths').disabled = !isHost || lobby.startsAt != null;
		const late = $('lobby-late');
		$('lobby-late-box').hidden = horde;
		late.checked = lobby.lateJoin !== false;
		late.disabled = !isHost;
		const lateEntry = lobby.open === false ? 'Только приглашённые к этому старту могут войти' : 'Опоздавшие входят';
		$('lobby-late-hint').textContent = lobby.lateJoin === false
			? 'После старта новые игроки не войдут. В лобби заходят как обычно.'
			: lobby.dailySelected === true ? 'В испытание дня после старта не войти — настройка вступит в силу в обычном забеге.'
				: `${lateEntry} до последней трети забега и до финала с уровнем чуть ниже среднего. Огарки считаются с выхода на поле, если провести на нём хотя бы минуту. Достижения и рекорды недели не засчитываются.`;
		$('lobby-daily-hint').textContent = (lobby.startsAt != null ? 'Условия зафиксированы до старта. ' : isHost ? 'Выбирает хост. ' : 'Условия выбирает хост. ')
			+ DAILY_REWARD_RULE;
		this.renderDuoBook();
		const readyBtn = $('lobby-ready');
		readyBtn.setAttribute?.('aria-pressed', String(myReady));
		readyBtn.classList.toggle('btn-on', myReady);
		$('lobby-start').hidden = !isHost;
		const rolesReady = !horde || (!!director && heroes.length >= 1 && heroes.length <= HORDE_MAX_HEROES);
		$('lobby-start').disabled = !rolesReady || lobby.startsAt != null;
		const notReady = players.filter((p) => !p.ready && !p.sandbox).length;
		$('lobby-hint').textContent = !rolesReady ? 'Для начала нужен один игрок за орду и от 1 до 4 героев.' : isHost
			? (notReady ? `Не готовы: ${notReady}. Можно начать и так.` : 'Все готовы — начинайте!')
			: 'Игру запускает хост.';
		return myReady;
	}

	// #143: guests get only the line of conditions (and what the Daily or Horde asks of them); the host gets the
	// folded «Настройки сессии» with the same line in its summary. A changed line flashes once for the guests.
	renderConditions(lobby, isHost, horde) {
		const text = lobbyConditions(lobby);
		const settings = $('lobby-settings');
		settings.hidden = !isHost;
		if (isHost && lobby.startsAt != null && settings.open && settings.contains(document.activeElement)) {
			$('camp-conds').querySelector('button')?.focus({ preventScroll: true });
		}
		if (!isHost || lobby.startsAt != null) settings.open = false;
		$('lobby-settings-conditions').textContent = text;
		$('lobby-conditions-box').hidden = isHost;
		const line = $('lobby-conditions');
		if (line.textContent !== text) {
			const changed = !isHost && this.lastConditions != null && this.lastConditions !== text;
			line.textContent = text;
			if (changed) {
				line.classList.toggle('lobby-conditions-changed', false);
				void line.offsetWidth; // restart the flash
				line.classList.toggle('lobby-conditions-changed', true);
			}
		}
		this.lastConditions = text;
		const note = horde ? `${scheduledBoss(lobby.bossSchedule)} · герои побеждают, убив босса или продержавшись 15 минут`
			: lobby.dailySelected === true ? [lobby.daily?.description, DAILY_REWARD_RULE].filter(Boolean).join(' ') : '';
		const noteEl = $('lobby-conditions-note');
		if (noteEl.textContent !== note) noteEl.textContent = note;
		noteEl.hidden = !note;
	}

	renderRuleset(horde, isHost, bossSchedule) {
		const box = $('lobby-ruleset');
		if (!box.childElementCount) {
			for (const [id, name, desc] of [['pve', 'Вместе против ночи', 'Обычный забег против компьютерной орды'], [HORDE_RULESET, 'Орда против героев', 'Один игрок за орду против 1–4 героев · 15 минут']]) {
				const b = el('button', 'btn mode-btn');
				b.type = 'button'; b.dataset.ruleset = id; b.setAttribute('role', 'radio');
				b.append(el('b', '', name), el('span', '', desc));
				b.addEventListener('click', () => this.onRuleset?.(id));
				box.appendChild(b);
			}
		}
		for (const b of box.children) {
			const on = (b.dataset.ruleset === HORDE_RULESET) === horde;
			b.classList.toggle('selected', on); b.setAttribute('aria-checked', String(on)); b.disabled = !isHost;
		}
		$('lobby-ruleset-hint').textContent = horde ? `${scheduledBoss(bossSchedule)}. Герои побеждают, убив босса или продержавшись 15 минут. Орда побеждает, если все герои падут.` : (isHost ? 'Правила выбирает хост комнаты.' : 'Правила игры выбирает хост.');
	}

	renderRole(role, director, heroCount, me) {
		const box = $('lobby-role');
		if (!box.childElementCount) {
			for (const [id, name, desc] of [['hero', 'Герой', 'Двигайтесь, собирайте опыт и улучшайте оружие'], ['director', 'За орду', 'Выбирайте отряды, места атаки и улучшения']]) {
				const b = el('button', 'btn mode-btn');
				b.type = 'button'; b.dataset.role = id; b.setAttribute('role', 'radio');
				b.append(el('b', '', name), el('span', '', desc));
				b.addEventListener('click', () => this.onRole?.(id));
				box.appendChild(b);
			}
		}
		for (const b of box.children) {
			const on = b.dataset.role === role;
			b.classList.toggle('selected', on); b.setAttribute('aria-checked', String(on));
			// A director may temporarily become the fifth hero so a full lobby can transfer the vacant role.
			b.disabled = !on && b.dataset.role === 'director' && !!director && director.pid !== me;
		}
		$('lobby-role-hint').textContent = `${director ? `За орду: ${director.name}` : 'Место за орду свободно'} · героев ${heroCount}/${HORDE_MAX_HEROES}.`;
	}

	// Issue #34: the host picks the map; guests see it. The Daily always runs on the default field.
	renderMap(map, canPick, daily = false) {
		const box = $('lobby-map');
		if (!box) return;
		const cur = mapOf(map).id;
		if (!box.childElementCount) {
			for (const id of MAP_IDS) {
				const M = MAPS[id];
				const b = el('button', 'btn mode-btn');
				b.type = 'button';
				b.dataset.map = id;
				b.setAttribute('role', 'radio');
				b.appendChild(el('b', '', M.name));
				b.appendChild(el('span', '', M.desc));
				b.addEventListener('click', () => this.onMap && this.onMap(id));
				box.appendChild(b);
			}
		}
		for (const b of box.children) {
			const on = b.dataset.map === cur;
			b.classList.toggle('selected', on);
			b.setAttribute('aria-checked', String(on));
			b.disabled = !canPick;
		}
		$('lobby-map-hint').textContent = daily ? `Испытание дня идёт на карте «${MAPS[DEFAULT_MAP].name}»`
			: canPick ? 'Карту видят все в комнате' : `Карту выбирает хост: ${mapOf(cur).name}`;
	}

	renderMode(mode, isHost) {
		const box = $('lobby-mode');
		const cur = modeOf(mode).id;
		if (!box.childElementCount) {
			for (const id of MODE_IDS) {
				const M = MODES[id];
				const b = el('button', 'btn mode-btn');
				b.type = 'button';
				b.dataset.mode = id;
				b.setAttribute('role', 'radio');
				b.appendChild(el('b', '', `${M.name} · ${Math.round(M.seconds / 60)} мин`));
				b.appendChild(el('span', '', id === 'lunch' ? 'Короткий забег на перерыв' : 'Пять боссов и рассвет'));
				b.addEventListener('click', () => this.onMode && this.onMode(id));
				box.appendChild(b);
			}
		}
		for (const b of box.children) {
			const on = b.dataset.mode === cur;
			b.classList.toggle('selected', on);
			b.setAttribute('aria-checked', String(on));
			b.disabled = !isHost;
		}
		$('lobby-mode-hint').textContent = isHost ? 'Режим видят все в комнате' : `Режим выбирает хост: ${modeLabel(cur)}`;
	}

	// Solo pause overlay.
	showPause(on) {
		$('pause').hidden = !on;
		if (on) this.closeHudTip();
		if (on) {
			$('pause-sub').textContent = this.modeText || '';
			$('pause-resume').focus({ preventScroll: true });
		}
	}

	// #9: the catch-up draft of a latecomer. The shared clock goes on, so it ticks here from the server's time.
	renderLate(msg) {
		const hero = HEROES[msg.hero]?.name ?? '';
		this.lateLevel = msg.level | 0;
		this.setLatePicks(msg.picks | 0);
		const box = $('late-players');
		box.textContent = '';
		for (const p of msg.players ?? []) {
			const li = el('li');
			const dot = el('i');
			dot.style.background = p.color;
			li.append(dot, el('span', '', `${p.name} · ${HEROES[p.hero]?.name ?? ''} · ур. ${p.level}`));
			box.appendChild(li);
		}
		$('late-title').textContent = hero ? `Догоняете отряд: ${hero}${msg.loan ? ' · на одну ночь' : ''}` : 'Догоняете отряд';
		const len = +msg.len || 0, from = performance.now() - (+msg.time || 0) * 1000;
		const until = +msg.until || 0;
		const tick = () => {
			const now = (performance.now() - from) / 1000;
			$('late-clock').textContent = `Забег идёт: ${fmtTime(now)} из ${fmtTime(len)}`
				+ (until ? ` · выйти на поле можно до ${fmtTime(until)} (осталось ${fmtTime(Math.max(0, until - now))})` : '');
		};
		clearInterval(this.lateTimer);
		tick();
		this.lateTimer = setInterval(tick, 1000);
	}

	setLatePicks(left) {
		$('late-info').textContent = `Уровень ${this.lateLevel} · осталось выбрать: ${left}`;
	}

	// Level-up panel

	// Returns true when a new set of cards was drawn (for the legendary sound).
	showOffer(offer) {
		if (offer?.closed || !Array.isArray(offer?.choices) || !offer.choices.length) {
			this.hideOffer();
			return false;
		}
		const choices = offer.choices;
		const living = choices[0]?.kind === 'living';
		// The Altar swap list levels are part of the key: a reforge under an open swap must redraw the list.
		const key = choices.map((c) => `${c.kind}:${c.id}:${c.level}:${c.rar ?? ''}:${c.donor ?? ''}:${c.draft ?? ''}:${c.native ?? ''}`
			+ (Array.isArray(c.replace) ? `:${c.replace.map((r) => `${r.id}:${r.level}`).join(',')}` : '')
			+ (Array.isArray(c.swap) ? `:swap:${c.swap.map((x) => x.id).join(',')}` : '')).join('|') // #151 wave 2: the belt changed
			+ JSON.stringify(offer.slots) + JSON.stringify(offer.relicSlots) + (living ? offer.offerEpoch : '');
		const sl = Array.isArray(offer.slots) ? offer.slots : null;
		const pending = offer.pending | 0;
		$('levelup-pending').textContent = pending > 0 ? `(+${pending} в очереди)` : '';
		const rerolls = offer.rerolls | 0;
		$('levelup-rerolls').textContent = `(${rerolls})`;
		$('levelup-reroll').disabled = rerolls <= 0;
		$('levelup-skipxp').textContent = offer.skipXp ? `(+${offer.skipXp} опыта)` : '';
		const [wUsed, wMax, pUsed, pMax] = Array.isArray(offer.slots) ? offer.slots : [0, MAX_WEAPONS, 0, MAX_PASSIVES];
		// #40 / #151: the item slots are shown once an item card or an item is in play (old servers send no relicSlots).
		const [rUsed, rMax] = Array.isArray(offer.relicSlots) ? offer.relicSlots : [0, MAX_RELICS];
		const relicLine = rUsed > 0 || choices.some((c) => c.kind === 'relic') ? ` · Предметы ${rUsed}/${rMax}` : '';
		$('levelup-slots').textContent = `Оружие ${wUsed}/${wMax} · Артефакты ${pUsed}/${pMax}${relicLine}`;
		// v20 «Изгнать»: charges on every card button, also when the same cards are sent again (a feather was picked up).
		if (living) $('levelup-slots').textContent = this.liveUI?.subtitle() ?? 'Одно оружие · выберите находку';
		const bans = offer.bans | 0;
		if (this.bans !== bans) {
			this.bans = bans;
			for (const b of document.querySelectorAll('#levelup-cards .card-ban')) this.banLabel(b, false);
		}
		// A reroll the server accepted is a new draw even if the same cards came back; a rejected one changes nothing.
		const drawn = !!offer.rerolled;
		const box = $('levelup-cards');
		if (key === this.offerKey && !this.levelup.hidden && !drawn) {
			choices.forEach((c, i) => {
				if (c.kind !== 'duo') return;
				const card = box.children[i].firstElementChild;
				card.querySelector('.card-now')?.remove();
				if (Number.isFinite(c.now)) card.querySelector('.card-hint').before(duoNow(c));
			});
			return false;
		}
		this.offerKey = key;
		// The same cards sent again without the player's action (a reward changed a level or the epoch) are a refresh:
		// revealed chest cards stay open, hidden ones keep their reveal time, focus stays on the same control.
		const ids = choices.map((c) => `${c.kind}:${c.id}:${c.donor ?? ''}:${c.v ?? ''}:${c.rar ?? ''}`);
		const refresh = !drawn && !this.levelup.hidden && this.offerIds?.length === ids.length
			&& ids.every((id, i) => id === this.offerIds[i]);
		// A reward can change the epoch while the player is still reading the same cards.
		const scrollTop = refresh ? this.levelup.scrollTop : 0;
		const prevReady = refresh ? (this.readyAt ?? []) : [];
		const active = refresh ? document.activeElement : null;
		const focusCard = active && box.contains?.(active) ? [...box.children].findIndex((w) => w.contains(active)) : -1;
		const focusControl = focusCard >= 0 ? [...box.children[focusCard].querySelectorAll('button, select')].indexOf(active) : -1;
		this.offerIds = ids;
		if (!refresh) this.setBanMode(false);
		box.textContent = '';
		// Boss chest (`spin`): the cards are revealed one by one, CHEST_REVEAL_MS apart; a hidden card cannot be taken.
		for (const t of this.revealTimers ?? []) clearTimeout(t);
		this.revealTimers = [];
		const spin = !!offer.spin && choices.length > 0;
		const swap = choices[0]?.kind === 'swap';
		const forge = choices[0]?.kind === 'imprint';
		const now = performance.now();
		this.readyAt = choices.map((_, i) => (!spin ? 0 : prevReady[i] ?? now + CHEST_REVEAL_MS * (i + 1)));
		$('levelup-title-text').textContent = swap ? 'Алтарь: замена артефакта' : forge ? 'Кузня свойств' : spin ? 'Сундук босса!' : 'Новый уровень!';
		const known = knownDuos();
		const add = (card, c, i) => {
			const hidden = this.readyAt[i] > now;
			const wrap = el('div', hidden ? 'card-wrap card-veil' : 'card-wrap');
			wrap.appendChild(card);
			if (canBan(c)) {
				const b = el('button', 'card-ban');
				b.type = 'button';
				this.banLabel(b, false);
				b.addEventListener('click', () => {
					if (!this.cardReady(i) || !(this.bans > 0)) return;
					// Two taps: the first one arms the button, so a slip on a phone does not banish a card.
					if (!b.classList.contains('armed')) {
						for (const o of box.querySelectorAll('.card-ban.armed')) this.banLabel(o, false);
						this.banLabel(b, true);
						clearTimeout(this.banArmT);
						this.banArmT = setTimeout(() => this.banLabel(b, false), 3000);
						return;
					}
					this.onBan && this.onBan(i);
				});
				wrap.appendChild(b);
			}
			if (hidden) {
				this.revealTimers.push(setTimeout(() => {
					wrap.classList.remove('card-veil');
					wrap.classList.add('card-reveal');
					this.onReveal && this.onReveal(i, c);
				}, this.readyAt[i] - now));
			}
			box.appendChild(wrap);
		};
		if (living) $('levelup-title-text').textContent = this.liveUI.source(offer.source);
		choices.forEach((c, i) => {
			if (living) {
				const card = this.liveUI.card(c,i);
				card.addEventListener('click', () => this.onPick?.(i));
				add(card,c,i);
				return;
			}
			if (c.kind === 'swap') {
				const card = el('div', 'card card-evo');
				// #247: the artifact offered at the Altar shows its pixel icon like the pick card and the HUD slot.
				card.appendChild(decorativeAtlasIcon(el('div', 'card-icon', c.icon || PASSIVES[c.id]?.icon || '?'), 'passive', c.id));
				card.appendChild(el('div', 'card-name', c.name));
				card.appendChild(el('div', 'card-desc', c.desc));
				const select = el('select', 'card-swap-select');
				select.setAttribute('aria-label', `Какой артефакт отдать за «${c.name}»?`);
				select.appendChild(new Option('Какой артефакт отдать?', ''));
				for (const { id, name, level } of c.replace) select.appendChild(new Option(`${name} · ур. ${level}`, id));
				const replace = el('button', 'btn card-swap-button', 'Заменить');
				replace.type = 'button';
				const updateReplace = () => {
					const item = c.replace.find(r => r.id === select.value);
					replace.disabled = !item;
					replace.setAttribute('aria-label', item
						? `Заменить «${item.name}» уровня ${item.level} на «${c.name}»`
						: `Заменить артефакт на «${c.name}»`);
				};
				updateReplace();
				select.addEventListener('change', updateReplace);
				replace.addEventListener('click', () => this.onPick?.(i, select.value));
				card.append(select, replace);
				add(card, c, i);
				return;
			}
			if (c.kind === 'imprint') {
				const card = el('button', 'card card-evo card-imprint');
				card.type = 'button';
				card.appendChild(el('span', 'card-key', String(i + 1)));
				card.appendChild(el('span', 'card-kind', 'кузня'));
				card.appendChild(el('div', 'card-name', c.name));
				const carrier = [c.carrierName, ROMAN[c.level - 1] || c.level].filter(Boolean).join(' ');
				const donor = { sickle: 'Серпа', frost: 'Инея', flask: 'Зелья', lightning: 'Грозы' }[c.donor];
				const slots = weaponSlots(sl, 2);
				cardSummary(card, c, donor ? `${carrier} бьёт без ${donor}` : `${carrier} ← ${c.donorName}`, slots);
				card.appendChild(decorativeAtlasIcon(el('div', 'card-icon', c.icon), 'weapon', c.id)); // #121: the carrier's icon
				// Issue #14: the card name is the property, `donorName` the weapon it comes from — never call the donor a property.
				card.appendChild(el('div', 'card-level', `«${c.carrierName}» получает свойство от «${c.donorName}»`));
				card.appendChild(el('div', 'card-desc', c.desc));
				card.appendChild(el('div', 'card-hint', `Не связка: атакует только «${c.carrierName}»`));
				card.appendChild(el('div', 'card-slot', `Слот «${c.donorName}» освободится${slotShift(slots)}`));
				card.appendChild(el('div', 'card-warn', 'Носитель сохраняет уровень, но не эволюционирует и не входит в связку'));
				card.addEventListener('click', () => this.onPick?.(i));
				add(card, c, i);
				return;
			}
			if (c.kind === 'duo') {
				add(this.duoCard(c, i, sl), c, i);
				return;
			}
			if (c.kind === 'evo') {
				add(this.evoCard(c, i), c, i);
				return;
			}
			if (c.kind === 'ovr') {
				add(this.ovrCard(c, i), c, i);
				return;
			}
			const R = RARITIES[c.kind === 'rare' && c.id === 'forge' ? 3 : c.rar];
			// #151 wave 2: an item that can replace one of two belt items asks which (a button per item, no card click).
			const pickDrop = c.kind === 'relic' && c.swap?.length > 1;
			const card = el(pickDrop ? 'div' : 'button', (c.kind === 'rare' ? 'card card-rare' : c.kind === 'relic' ? 'card card-relic' : c.kind === 'ember' ? 'card card-ember' : DUOS[c.id] ? 'card card-duo-up' : 'card') + (R ? ` rar rar-${R.id}` : ''));
			if (!pickDrop) card.type = 'button';
			card.appendChild(el('span', 'card-key', String(i + 1)));
			const role = c.kind === 'weapon' && WEAPONS[c.id]?.role;
			const kind = c.kind === 'weapon' ? (DUOS[c.id] ? 'связка' : 'оружие')
				: c.kind === 'passive' ? 'артефакт' : c.kind === 'rare' ? 'перековка'
				: c.kind === 'relic' ? (c.type === 'active' ? 'предмет · активный' : 'предмет')
				: c.kind === 'ember' ? 'угли' : '';
			const label = el('span', 'card-kind', kind);
			if (role) {
				label.appendChild(el('span', '', ' · '));
				label.appendChild(inlineIcon('role', role, ROLES[role].icon));
				label.appendChild(el('span', '', ' ' + ROLES[role].name));
			}
			card.appendChild(label);
			const def = c.kind === 'weapon' ? weaponDef(c.id) : c.kind === 'passive' ? PASSIVES[c.id] : null;
			const icon = el('div', 'card-icon', c.icon || def?.icon || '?');
			card.appendChild(decorativeAtlasIcon(icon, c.kind === 'relic' ? 'item' : c.kind, c.id, def?.sprite));
			card.appendChild(el('div', 'card-name', c.name || def?.name || c.id));
			if (R) card.appendChild(el('div', 'card-rarity', R.name));
			if (c.native && HEROES[c.native]) {
				// #232: an own weapon of the hero (charges the verb).
				const badge = el('div', 'card-native', `★ родное · ${HEROES[c.native].name}`);
				badge.style.color = HEROES[c.native].color;
				card.appendChild(badge);
			}
			if (c.kind === 'weapon' || c.kind === 'passive') {
				// A new pick costs a slot: show which one it takes.
				const slot = sl ? (c.kind === 'weapon' ? ` · слот ${sl[0] + 1}/${sl[1]}` : ` · слот ${sl[2] + 1}/${sl[3]}`) : '';
				const from = c.from ?? c.level - 1;
				const jump = c.level - from > 1 ? ` (+${c.level - from})` : '';
				card.appendChild(from <= 0
					? el('div', 'card-level card-new', 'Новое!' + (c.level > 1 ? ` Ур. ${c.level}` : '') + slot)
					: el('div', 'card-level', `Ур. ${jump ? `${from}→` : ''}${lvlText(c.id, c.level)}${jump}`));
			}
			if (c.kind === 'relic') {
				const slot = c.swap ? `Заменит: ${c.swap.map((x) => x.name).join(' или ')}` : `Слот предмета ${(offer.relicSlots?.[0] ?? 0) + 1}/${offer.relicSlots?.[1] ?? MAX_RELICS}`;
				card.appendChild(el('div', 'card-level card-new', c.type === 'active' ? `${slot} · кнопка F, перезарядка ${c.cd} с` : `${slot} · работает сам`));
				if (c.trophy) card.appendChild(el('div', 'card-hint card-hint-rec', '🏆 трофей отряда: предмет из этого сундука — только вам'));
				// #151 wave 2: what the item is against, and what downed this hero this run among it.
				if (c.counter?.length) card.appendChild(el('div', 'card-hint card-counter', `Против: ${c.counter.map(counterName).join(', ')}`));
				if (c.killer) card.appendChild(el('div', 'card-hint card-hint-rec', c.killer.id === 'down' ? `Вы падали ×${c.killer.n}` : `Вас валил ${ENEMIES[c.killer.id]?.name ?? c.killer.id} ×${c.killer.n}`));
			}
			if (pickDrop) {
				for (const x of c.swap) {
					const b = el('button', 'btn card-swap-button', `Вместо «${x.name}»`);
					b.type = 'button';
					b.addEventListener('click', () => this.onPick?.(i, x.id));
					card.appendChild(b);
				}
			}
			card.appendChild(el('div', 'card-desc', c.desc || def?.desc || ''));
			if (c.kind === 'relic' && c.awaken) card.appendChild(el('div', 'card-hint', `⚡ с «${c.awaken.reqName}» ${c.awaken.need} ур. → «${c.awaken.name}»`));
			if (c.kind === 'ember') card.appendChild(el('div', 'card-level', `×${c.level}`));
			if (c.draft) card.appendChild(el('div', 'card-hint card-hint-rec', c.draft === 'fit' ? '★ Для текущей сборки' : '↗ Другое направление'));
			if (c.rec) card.appendChild(el('div', 'card-hint card-hint-rec', c.rec === 2 ? '★ рекомендуем: оружия мало для середины забега' : '★ рекомендуем: одного оружия мало'));
			// #147: a duo level-up spends the lineage of its higher parts; the card names that price.
			if (Array.isArray(c.lineage) && c.lineage.length === 2) {
				const x = (v) => `×${Number(v).toFixed(2).replace('.', ',')}`;
				card.appendChild(el('div', 'card-now', `Наследие частей: ${x(c.lineage[0])} → ${x(c.lineage[1])}`));
			}
			if (c.rerolls > 0) card.appendChild(el('div', 'card-hint', `🎲 +${c.rerolls} «Перебросить»`));
			// Weapons at 4–5 show what they evolve into (#234: named, so the player sees what the choice leads to).
			const evoId = c.kind === 'weapon' && c.level >= 4 ? EVO_BY_WEAPON[c.id] : null;
			if (evoId) card.appendChild(el('div', 'card-hint', `⚡ на 5 ур. с «${PASSIVES[EVOS[evoId].requires].name}» → «${EVOS[evoId].name}»`));
			if (c.kind === 'passive') {
				const evo = Object.values(EVOS).find((E) => E.requires === c.id);
				// #151 wave 2: Оберег and Фонарь are items now — they awaken with this artifact at level 5.
				const item = evo && !WEAPONS[evo.from] && RELICS[evo.from];
				const awk = item && Object.keys(EVOS).find((k) => EVOS[k] === evo);
				if (evo && c.level === 1) card.appendChild(el('div', 'card-hint', item ? `⚡ с предметом «${item.name}» на 5 ур. → «${RELICS[awk]?.name ?? evo.name}»`
					: `⚡ «${WEAPONS[evo.from].name}» 5 ур. → «${evo.name}»`));
			}
			let hints = 0;
			if (c.forgeHint) {
				card.appendChild(el('div', 'card-hint', `⚒ кузня с «${c.forgeHint.withName}» на ${c.forgeHint.need} + ${c.forgeHint.need} ур.`));
				hints++;
			}
			for (const h of c.duoHints ?? (c.duoHint ? [c.duoHint] : [])) {
				const name = known.has(h.id) ? h.name : '???';
				// #151: an item partner is a catalyst: only the weapon needs its level. On an item card the weapon is the partner.
				const text = h.item ? `🔗 с предметом «${h.withName}» → ${name} (оружие ${h.need}+ ур.)`
					: c.kind === 'relic' ? `🔗 катализатор для «${h.withName}» → ${name} (оружие ${h.need}+ ур.)`
						: `🔗 с «${h.withName}» → ${name} (нужно ${h.need} + ${h.need})`;
				card.appendChild(el('div', 'card-hint', text));
				hints++;
			}
			if (c.reactHint) {
				card.appendChild(el('div', 'card-hint card-hint-react', `💥 реакция «${c.reactHint.name}» с «${c.reactHint.withName}»${c.reactHint.ally ? ' союзника' : ''}`));
				hints++;
			}
			if (c.synHint) {
				card.appendChild(el('div', 'card-hint', `✦ с «${c.synHint.withName}»: ${c.synHint.desc}`));
				hints++;
			}
			// v24 affinity: one line, only while the card has room (a duo is worth more).
			if (c.affHint && hints < 3) {
				const A = AFFINITY[c.affHint.id];
				const line = el('div', 'card-hint card-hint-aff');
				line.appendChild(inlineIcon('affinity', c.affHint.id, A.icon));
				line.appendChild(el('span', '', ` сродство с «${c.affHint.withName}»: ${A.name}`));
				line.title = A.desc;
				card.appendChild(line);
			}
			if (c.pairHint) card.appendChild(el('div', 'card-hint card-hint-react', `✦ с «${c.pairHint.withName}»${c.pairHint.ally ? ' союзника' : ''}: ${c.pairHint.desc}`));
			if (!pickDrop) card.addEventListener('click', () => this.onPick && this.onPick(i, c.swap?.[0]?.id));
			add(card, c, i);
		});
		box.style.gridTemplateColumns = `repeat(${Math.max(1, choices.length)}, 1fr)`;
		this.closeHudTip();
		this.levelup.hidden = false;
		this.levelup.scrollTop = scrollTop;
		this.placeOffer(true);
		this.syncOfferDowned(this.downed, offer.pending | 0);
		this.levelupMore();
		if (focusControl >= 0) {
			// A refreshed swap resets «Заменить» to disabled: focus then goes to the list of the same card.
			const target = box.children[focusCard]?.querySelectorAll('button, select')[focusControl];
			const swapList = target?.disabled ? box.children[focusCard].querySelectorAll('.card-swap-select')[0] : null;
			(swapList ?? target)?.focus({ preventScroll: true });
		}
		return !refresh;
	}

	// v20. Overclock card: the weapon's icon, the variant's name and its one-line description.
	ovrCard(c, i) {
		const card = el('button', 'card card-ovr');
		card.type = 'button';
		card.appendChild(el('span', 'card-key', String(i + 1)));
		card.appendChild(el('span', 'card-kind', 'разгон'));
		card.appendChild(decorativeAtlasIcon(el('div', 'card-icon', c.icon || WEAPONS[c.id]?.icon || '?'), 'weapon', c.id));
		card.appendChild(el('div', 'card-name', c.name || OVERCLOCKS[c.id]?.[c.v - 1]?.name || 'Разгон'));
		card.appendChild(el('div', 'card-level card-ovr-of', `Разгон: ${c.wName || WEAPONS[c.id]?.name || ''}`));
		card.appendChild(el('div', 'card-desc', c.desc || ''));
		card.appendChild(el('div', 'card-hint', '⚙ один разгон на оружие, до конца забега'));
		card.addEventListener('click', () => this.onPick && this.onPick(i));
		return card;
	}

	banLabel(b, armed) {
		b.classList.toggle('armed', armed);
		b.disabled = !(this.bans > 0);
		b.textContent = armed ? 'Точно убрать?' : `🚫 Изгнать (${this.bans | 0})`;
		b.title = 'Убрать эту карточку из выбора до конца забега (B, затем номер карточки)';
	}

	// B on the keyboard: the next card tap or digit banishes instead of picking.
	setBanMode(on) {
		this.banMode = !!on;
		this.levelup.classList.toggle('ban-mode', this.banMode);
		$('levelup-banhint').hidden = !this.banMode;
	}

	// False while a boss chest card is still face down.
	cardReady(i) {
		return !(this.readyAt?.[i] > performance.now());
	}

	// Duo card: both part icons merge into the duo icon; the price is spelled out.
	duoCard(c, i, sl = null) {
		const card = el('button', 'card card-duo');
		card.type = 'button';
		card.appendChild(el('span', 'card-key', String(i + 1)));
		card.appendChild(el('span', 'card-kind', 'связка'));
		const icons = el('div', 'card-icon duo-icons');
		icons.ariaHidden = 'true';
		const [ia, ib] = c.partIcons || ['?', '?'];
		icons.appendChild(atlasIcon(el('span', 'duo-part duo-a', ia), WEAPONS[c.parts?.[0]] ? 'weapon' : RELICS[c.parts?.[0]] ? 'item' : 'passive', c.parts?.[0]));
		icons.appendChild(atlasIcon(el('span', 'duo-main', c.icon || '?'), 'duo', c.id));
		icons.appendChild(atlasIcon(el('span', 'duo-part duo-b', ib), WEAPONS[c.parts?.[1]] ? 'weapon' : RELICS[c.parts?.[1]] ? 'item' : 'passive', c.parts?.[1]));
		card.appendChild(el('div', 'card-name', c.name));
		const items = new Set(c.items ?? []);
		const names = (c.parts ?? []).map((id, k) => [id, c.partNames?.[k] ?? '?']);
		const weapons = names.filter(([id]) => !items.has(id));
		const itemNames = names.filter(([id]) => items.has(id)).map(([, name]) => name);
		const complete = names.length === 2 && items.size === itemNames.length
			&& names.every(([id]) => items.has(id) ? RELICS[id] : WEAPONS[id]);
		const slots = complete ? weaponSlots(sl, weapons.length) : null;
		cardSummary(card, c, c.partNames?.join(' + '), slots);
		card.appendChild(icons);
		card.appendChild(el('div', 'card-level card-new', `Связка: ${(c.partNames || []).join(' + ')} · Ур. ${ROMAN[c.level - 1] || c.level}`));
		card.appendChild(el('div', 'card-desc', c.desc || ''));
		// Issue #14: the duo takes the first part's slot (server fuseDuo), the second part's slot is freed.
		const [carrier, freed] = c.partNames || ['?', '?'];
		// #147: the real damage of the two parts right now (server window), the price of the fusion in numbers.
		if (Number.isFinite(c.now)) card.appendChild(duoNow(c));
		// #151: a catalyst item stays in its item slot; the duo takes the weapon's slot (two items take a free one).
		if (itemNames.length) {
			card.appendChild(el('div', 'card-hint', `Предмет «${itemNames.join('», «')}» — катализатор, остаётся в поясе`));
			card.appendChild(el('div', 'card-slot', weapons.length ? `Займёт слот «${weapons[0][1]}»` : 'Займёт свободный слот оружия'));
			if (weapons.length) card.appendChild(el('div', 'card-warn', '⚠ это оружие не сможет эволюционировать'));
		} else {
			card.appendChild(el('div', 'card-hint', 'Одна атака вместо двух'));
			card.appendChild(el('div', 'card-slot', `Займёт слот «${carrier}», слот «${freed}» освободится${slotShift(slots)}`));
			card.appendChild(el('div', 'card-warn', '⚠ эти оружия не смогут эволюционировать'));
		}
		if (c.loseOvr?.length) card.appendChild(el('div', 'card-warn', `⚠ разгон «${c.loseOvr.join('», «')}» пропадёт`));
		card.addEventListener('click', () => this.onPick && this.onPick(i));
		return card;
	}

	// Evolution card: weapon + artifact → evolved weapon.
	evoCard(c, i) {
		const summary = !c.item && EVO_BY_WEAPON[c.from] === c.id && evolutionSummary[c.from];
		const card = el('button', summary ? 'card card-evo card-evolution' : 'card card-evo');
		card.type = 'button';
		card.appendChild(el('span', 'card-key', String(i + 1)));
		card.appendChild(el('span', 'card-kind', c.item ? 'пробуждение предмета' : 'Эволюция'));
		const icons = el('div', 'card-icon duo-icons');
		icons.ariaHidden = 'true';
		icons.appendChild(atlasIcon(el('span', 'duo-part duo-a', c.fromIcon || '?'), c.item ? 'item' : 'weapon', c.from));
		icons.appendChild(atlasIcon(el('span', 'duo-main', c.icon || '?'), c.item ? 'item' : 'evo', c.id));
		// #247: the artifact an evolution needs (Маяк needs Подкова) shows its pixel icon.
		icons.appendChild(atlasIcon(el('span', 'duo-part duo-b', c.reqIcon || '?'), 'passive', c.requires));
		if (summary) {
			const [source, effect, detail] = summary;
			card.appendChild(el('div', 'card-name', c.name));
			card.appendChild(el('div', 'card-summary card-pair', `вместо ${source}`));
			card.appendChild(el('div', 'card-summary card-effect', effect));
			const artifact = c.reqName.replace('Восстановление', 'Восстанов\u00adление');
			card.appendChild(el('div', 'card-summary card-keep', `${artifact} и бонусы остаются`));
			card.appendChild(icons);
			card.appendChild(el('div', 'card-desc', detail ?? c.desc));
		} else {
			card.appendChild(icons);
			card.appendChild(el('div', 'card-name', c.name));
			card.appendChild(el('div', 'card-level card-new', `${c.item ? 'Пробуждение' : 'Эволюция'}: ${c.fromName} + ${c.reqName}`));
			card.appendChild(el('div', 'card-desc', c.desc || ''));
			card.appendChild(el('div', 'card-hint', `«${c.reqName}» остаётся, бонусы работают`));
		}
		// #151 wave 2: an awakened item takes the item's place in the belt; it opens no new duos.
		card.appendChild(el('div', 'card-warn', c.item ? `⚠ «${c.fromName}» станет «${c.name}» на том же месте пояса и не откроет новых связок` : '⚠ оружие не сможет войти в связку'));
		if (c.loseOvr?.length) card.appendChild(el('div', 'card-warn', `⚠ разгон «${c.loseOvr.join('», «')}» пропадёт`));
		if (summary) {
			const label = [...card.children].filter(n => n !== icons).map(n => n.textContent).join('. ');
			card.setAttribute('aria-label', label.replaceAll('\u00ad', ''));
		}
		card.addEventListener('click', () => this.onPick && this.onPick(i));
		return card;
	}

	// #147: after the own fusion the freed weapon slot is marked in the HUD (until filled, at most FREED_SLOT_MS).
	markFreedSlot(count) {
		this.freedSlot = { count, until: performance.now() + FREED_SLOT_MS };
	}

	flashWeapons() {
		this.flashRow('hud-weapons');
	}

	flashRow(id) {
		const box = $(id);
		box.classList.remove('duo-flash');
		void box.offsetWidth;
		box.classList.add('duo-flash');
		clearTimeout(box.flashTimer);
		box.flashTimer = setTimeout(() => box.classList.remove('duo-flash'), WEAPON_FLASH_MS);
	}

	// #81. After a «Кузня удачи» pick the same card stays alone in the panel until the server's `reforge` turns it over.
	holdForge(i, offerEpoch) {
		const wrap = $('levelup-cards').children[i];
		const card = wrap?.children[0];
		if (!card) return false;
		this.resetForge();
		this.setBanMode(false);
		$('levelup-cards').textContent = '';
		$('levelup-cards').appendChild(wrap);
		for (const b of wrap.querySelectorAll('.card-ban')) b.remove();
		$('levelup-cards').style.gridTemplateColumns = '';
		card.disabled = true;
		// The next offer is a new draw, never a refresh of this one.
		this.offerKey = '';
		this.offerIds = null;
		this.levelup.classList.add('forge');
		$('levelup-title-text').textContent = 'Кузня удачи';
		$('levelup-pending').textContent = '';
		const cont = $('levelup-continue');
		cont.hidden = false;
		cont.disabled = true;
		this.forge = { wrap, card, offerEpoch, shown: false, queued: null, timers: [], closeAt: 0, readableAt: 0 };
		return true;
	}

	restoreReforgeReceipts(game, eventId) {
		for (const [slot, id] of [['nh.lastForge', 'read-forge'], ['nh.lastReforgeEvent', 'read-reforge-event']]) {
			const key = slot + '.' + game.me;
			const { manual } = game.reforgeReceipt(key, eventId);
			if (!manual) continue;
			const button = $(id);
			button.textContent = manual.source === 'forge' ? 'Результат Кузни'
				: manual.source === 'caravan' ? 'Награда каравана' : 'Награда аванпоста';
			button.hidden = false;
			button.onclick = () => {
				button.hidden = true;
				button.onclick = null;
				this.reforgeReadToast?.remove();
				this.reforgeReadToast = this.toast(manual.text, 'info');
				// За время ожидания могла быть показана новая награда.
				const latest = game.reforgeReceipt(key);
				delete latest.manual;
				latest.seen ||= manual.id;
				game.saveReforgeReceipt(key, latest);
			};
		}
	}

	clearReforgeReceipts() {
		for (const id of ['read-forge', 'read-reforge-event']) {
			const button = $(id);
			button.hidden = true;
			button.onclick = null;
		}
		this.reforgeReadToast?.remove();
		this.reforgeReadToast = null;
	}

	forgeBusy() { return !!this.forge; }

	// An offer that arrives while the result is on screen waits behind it; one that comes instead of the result
	// (the server refused the pick) drops the waiting card. Returns true when the offer must not be shown now.
	holdOffer(msg) {
		if (!this.forge) return false;
		if (!this.forge.shown) {
			this.resetForge();
			return false;
		}
		this.forge.queued = msg;
		return true;
	}

	// Returns 'shown' for a new result, 'again' to ignore a replay, false to show a toast.
	showForgeResult(msg) {
		const f = this.forge;
		if (!f || msg?.source !== 'forge') return false;
		// #93: a tagged receipt belongs only to its own held card. Old servers send no epoch.
		if (msg.offerEpoch != null && f.offerEpoch != null && f.offerEpoch !== msg.offerEpoch) return 'again';
		if (f.shown) return 'again';
		f.shown = true;
		const r = msg.result;
		const { card, wrap } = f;
		card.textContent = '';
		card.classList.add('card-back');
		card.appendChild(el('span', 'card-kind', 'перековка'));
		if (r) {
			// #142: the result is a legendary card — its frame, colour and label from RARITIES, the gain in large print.
			const R = RARITIES[r.rar ?? 3];
			card.classList.add('rar', `rar-${R.id}`, 'card-forge-legend');
			this.levelup.classList.add('forge-legend');
			$('levelup-title-text').textContent = 'Легендарная перековка';
			const def = r.kind === 'weapon' ? weaponDef(r.id) : PASSIVES[r.id];
			// #247: a reforged artifact shows its pixel icon on the back of the card.
			card.appendChild(decorativeAtlasIcon(el('div', 'card-icon', def?.icon || '⚒'), r.kind === 'weapon' ? 'weapon' : 'passive', r.id));
			card.appendChild(el('div', 'card-name', r.name || def?.name || r.id));
			card.appendChild(el('div', 'card-rarity', R.name));
			card.appendChild(el('div', 'card-level', `Ур. ${lvlText(r.id, r.from)} → ${lvlText(r.id, r.to)}`));
			if (r.kind === 'weapon' && r.add) {
				// One row: on a phone both lines fit next to each other above the fold.
				const gains = el('div', 'card-forge-gains');
				gains.appendChild(el('div', 'card-forge-gain', `+${r.add} ${r.add === 1 ? 'уровень' : 'уровня'}`));
				if (r.rerolls) gains.appendChild(el('div', 'card-desc card-forge-bonus', `+${r.rerolls} переброс`));
				card.appendChild(gains);
			} else if (r.bonus) card.appendChild(el('div', 'card-forge-gain', r.bonus));
		} else {
			card.appendChild(el('div', 'card-icon', '⚒'));
			card.appendChild(el('div', 'card-name', 'Улучшать нечего'));
			card.appendChild(el('div', 'card-desc', 'Все подходящие предметы уже максимального уровня'));
		}
		wrap.setAttribute('role', 'status');
		wrap.setAttribute('aria-live', 'polite');
		const reduce = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		wrap.classList.remove('card-reveal');
		if (!reduce) {
			void wrap.offsetWidth; // restart the flip
			wrap.classList.add('card-reveal');
		}
		const now = performance.now();
		f.readableAt = now + (reduce ? 0 : FORGE_FLIP_MS);
		// The reading time counts from the moment the back is actually readable, never less than FORGE_READ_MS.
		f.readable = () => {
			f.readableAt = performance.now();
			f.closeAt = f.readableAt + FORGE_READ_MS;
			f.timers.push(setTimeout(() => this.closeForge(true), FORGE_READ_MS));
			const cont = $('levelup-continue');
			cont.disabled = false;
			cont.focus({ preventScroll: true });
		};
		if (reduce) f.readable();
		else f.timers.push(setTimeout(f.readable, FORGE_FLIP_MS));
		this.holdForgeClock();
		return 'shown';
	}

	// «Продолжить», Enter or Esc close the result once it is readable; the timer closes it after FORGE_READ_MS.
	closeForge(force = false) {
		const f = this.forge;
		if (!f || !f.shown || (!force && (f.left || performance.now() < f.readableAt))) return false;
		const queued = f.queued;
		this.hideOffer();
		this.onForgeClose?.(queued);
		return true;
	}

	// A background tab may delay the timer: close a result that is already due (not while the run is paused).
	forgeTick() {
		const f = this.forge;
		if (f?.shown && !f.left && f.closeAt && performance.now() >= f.closeAt) this.closeForge(true);
	}

	// The solo pause menu stops the result's clock: the reading time left is kept and resumes after the pause.
	pauseForge(on) {
		this.forgeMenuPause = !!on;
		this.holdForgeClock();
	}

	// #225: the clock also stands while the hero is down with the result on screen. The two reasons are kept apart: the
	// down one lives only as long as this result (resetForge drops it), so a run that ends before the lift leaves no
	// pause behind for the next result.
	holdForgeClock() {
		const on = !!(this.forgeMenuPause || this.forgeDownPause);
		const f = this.forge;
		if (!f?.shown || !!f.left === on) return;
		const now = performance.now();
		if (on) {
			for (const t of f.timers) clearTimeout(t);
			f.timers = [];
			// Before the back became readable the flip is still due; after it, the rest of the reading time.
			f.left = f.closeAt ? { close: Math.max(0, f.closeAt - now) } : { flip: Math.max(0, f.readableAt - now) };
			return;
		}
		const { close, flip } = f.left;
		f.left = null;
		if (close !== undefined) {
			f.closeAt = now + close;
			f.timers.push(setTimeout(() => this.closeForge(true), close));
		} else {
			f.readableAt = now + flip;
			f.timers.push(setTimeout(f.readable, flip));
		}
	}

	resetForge() {
		const f = this.forge;
		if (!f) return;
		for (const t of f.timers) clearTimeout(t);
		this.forge = null;
		this.forgeDownPause = false;
		this.levelup.classList.remove('forge', 'forge-legend');
		f.wrap.removeAttribute?.('role');
		f.wrap.removeAttribute?.('aria-live');
		const cont = $('levelup-continue');
		cont.hidden = true;
		cont.disabled = true;
	}

	hideOffer() {
		this.resetForge();
		this.levelup.hidden = true;
		this.syncOfferDowned(this.downed, 0);
		this.placeOffer(true);
		this.offerKey = '';
		this.offerIds = null;
		for (const t of this.revealTimers ?? []) clearTimeout(t);
		this.revealTimers = [];
		this.readyAt = [];
		this.setBanMode(false);
	}

	// Game over

	// #691: the host changed on the open results; a redraw when the sprites arrive must know it too.
	setOverHost(isHost) {
		if (this.lastOver) this.lastOver[2] = isHost;
		$('over-again').hidden = !isHost;
	}

	renderOver(msg, me, isHost) {
		this.lastOver = [msg, me, isHost];
		const title = $('over-title');
		// v21: grade 2 — the Lord is slain (gold), 1 — lived to the dawn, 0 — the group fell.
		const grade = msg.grade ?? (msg.win ? 1 : 0);
		const horde = msg.ruleset === HORDE_RULESET;
		const director = horde && msg.directorPid === me;
		const ownWin = director ? msg.directorWin === true : msg.win;
		const fin = msg.fin && typeof msg.fin === 'object' ? msg.fin : null;
		title.textContent = grade === 2 ? 'Владыка повержен' : msg.win ? 'Ночь пережита' : 'Орда победила';
		title.className = 'over-title ' + (grade === 2 ? 'gold' : msg.win ? 'win' : 'lose');
		const len = msg.len || modeOf(msg.mode).seconds;
		const left = fin && fin.hpLeft > 0 ? Math.max(1, Math.round(fin.hpLeft * 100)) : 0;
		const modeName = msg.ruleset === 'living' ? livingModeLabel(msg) : modeOf(msg.mode).name;
		let sub = `${modeName} · ${msg.win ? 'Вы продержались' : 'Продержались'} ${runClock(msg.time, len)} из ${runClock(len)}`;
		if (grade === 2 && fin) sub = `${modeName} · ${dawnEarly(msg.time, len)} · бой ${Math.round(fin.sec)} с${fin.lastHit ? ` · последний удар: ${fin.lastHit}` : ''}`;
		else if (grade === 1 && fin) sub = `${modeName} · Владыка ушёл в тень — у него оставалось ${left}% здоровья`;
		else if (fin) sub += ` · Владыке оставалось ${left}%`;
		if (horde) {
			title.textContent = ownWin ? (director ? 'Орда победила — вы выиграли' : 'Герои победили — вы выиграли') : (director ? 'Герои победили' : 'Орда победила');
			title.className = 'over-title ' + (ownWin ? 'win' : 'lose');
			const reason = { boss: 'Герои повергли босса', time: 'Герои продержались 15 минут', wipe: 'Все герои пали', 'director-left': 'Игрок за орду покинул матч', 'heroes-left': 'Все герои покинули матч' }[msg.reason];
			sub = `Орда против героев · ${director ? 'Вы играли за орду' : 'Вы играли за героя'} · ${runClock(msg.time, msg.len)}${reason ? ` · ${reason}` : ''}`;
		}
		$('over-sub').textContent = (msg.daily ? dailyLabel(msg.daily) + ' · ' : '') + sub;
		const share = new Map((fin?.by ?? []).map((b) => [b.pid, b.share]));
		$('over-lord-th').hidden = !fin;
		const box = $('over-unlock');
		const fresh = !horde && Array.isArray(msg.unlockedNow) ? msg.unlockedNow.filter((id) => HEROES[id]) : [];
		box.hidden = !fresh.length;
		box.textContent = '';
		if (fresh.length) {
			box.appendChild(el('b', '', fresh.length > 1 ? 'Открыты новые герои!' : 'Открыт новый герой!'));
			const row = el('div', 'unlock-heroes');
			for (const id of fresh) {
				const it = el('span', 'unlock-hero');
				it.append(heroMark(id, HEROES[id].color), el('span', '', HEROES[id].name));
				row.appendChild(it);
			}
			box.appendChild(row);
			box.appendChild(el('div', 'muted small', 'Выберите его в лобби перед следующим забегом'));
		}
		// #391: the own hero was borrowed for this night — how far its opening is now (this run counted).
		const mineStat = !horde && Array.isArray(msg.stats) ? msg.stats.find((s) => s.pid === me && s.loan && HEROES[s.hero]) : null;
		if (mineStat) {
			const id = mineStat.hero, H = HEROES[id];
			const forge = msg.card?.players?.find(p => p.pid === me)?.smithy;
			const line = fresh.includes(id) ? `${H.name} теперь с вами навсегда`
				: `${H.name} — на одну ночь. Откроется навсегда: ${unlockProgress(id, this.achStats, !!forge, !!forge?.items)}`;
			box.appendChild(el('div', 'over-loan', line));
			box.hidden = false;
		}
		const body = $('over-stats');
		body.textContent = '';
		const stats = (Array.isArray(msg.stats) ? msg.stats : []).slice().sort((a, b) => (b.kills | 0) - (a.kills | 0));
		for (const s of stats) {
			const tr = el('tr', s.pid === me ? 'me' : '');
			const name = el('td');
			const mark = heroMark(s.hero, s.color || '#90a4ae');
			name.appendChild(this.signMark?.(mark, s.hat) ?? mark);
			const who = name.appendChild(el('span', '', s.name));
			this.wearLine?.(who, s.wear, null);
			tr.appendChild(name);
			tr.appendChild(el('td', '', HEROES[s.hero]?.name || '—'));
			tr.appendChild(el('td', 'num', String(s.level ?? '—')));
			tr.appendChild(el('td', 'num', String(s.kills | 0)));
			tr.appendChild(el('td', 'num', String(Math.round(s.dmg || 0))));
			if (fin) tr.appendChild(el('td', 'num', `${Math.round((share.get(s.pid) ?? 0) * 100)}%`));
			body.appendChild(tr);
		}
		// v23: the results card (group, awards, finale, a tab per player) replaces the plain table when the server sent one.
		this.card = !horde && msg.card && typeof msg.card === 'object' ? msg.card : null;
		this.cardColors = new Map(stats.map((s) => [s.pid, s.color || '#90a4ae']));
		const wear = new Map((Array.isArray(msg.stats) ? msg.stats : []).map((s) => [s.pid, s.wear]));
		const signs = new Map(stats.map((s) => [s.pid, s.hat]));
		const shown = renderResults($('over-card'), this.card, me, this.cardColors, {
			pngButton: $('over-share-png'),
			wearOf: (pid) => wear.get(pid), wearLine: this.wearLine,
			signMark: (mark, pid) => this.signMark?.(mark, signs.get(pid)) ?? mark,
		});
		// #139: this player's огарки, drawn by main.js (shop.js).
		this.ogBlock?.($('over-og'), msg);
		$('over-table').hidden = shown;
		$('over-share').hidden = !shown;
		$('over-again').hidden = !isHost;
		const log = msg.log && typeof msg.log === 'object' ? msg.log : null;
		this.runLog = log;
		$('over-log').hidden = !log;
		$('over-runid').textContent = log ? `Лог #${log.id}` : '';
	}

	// HUD (writes to the DOM only when values change)

	set(id, prop, value) {
		const key = id + '.' + prop;
		if (this.cache[key] === value) return;
		this.cache[key] = value;
		const n = $(id);
		if (prop === 'text') n.textContent = value;
		else if (prop === 'width') n.style.width = value;
		else if (prop === 'hidden') n.hidden = value;
		else if (prop === 'class') n.className = value;
		else if (prop === 'title') n.title = value;
	}

	// #400: bind the private report to the snapshot, even if several arrive between frames.
	syncHordeDown(game) {
		if (!game.latest()) return; // A delta without its base cannot confirm or dismiss a restored fall.
		const restored = game.restoredDown;
		game.restoredDown = null;
		if (game.myRow()?.[P.st] !== 1) return this.clearHordeDown();
		if (this.hordeDown) return;
		this.revival?.toast?.remove();
		this.revival = null;
		this.hordeDown = { since: game.latest().tm, report: restored ?? game.takeDownReport() };
		// Resync has no down effect. Mark the banner so a queued effect cannot show it twice.
		if (restored) {
			this.hordeDown.banner = true;
			this.banner(restored.banner, '', { key: 'down' });
		}
	}

	clearHordeDown() {
		if (!this.hordeDown) return;
		this.dropBanner('down');
		this.hordeDown.toast?.remove();
		this.hordeDown = null;
		this.set('hud-down', 'hidden', true);
		this.set('hud-down-text', 'text', '');
	}

	updateDownText(reviving, spiritSeconds = 0) {
		this.set('hud-spirit-time', 'text', spiritSeconds ? spiritSeconds + ' с' : '');
		const text = spiritSeconds ? 'Беги к своим!' : reviving ? 'Вас поднимают…' : 'Вы повержены — ждите, пока союзник поднимет вас';
		const down = this.hordeDown;
		// Expose the status for a frame before inserting the cause. Only the instruction changes on a lift.
		if (!down?.line) {
			this.set('hud-down-text', 'text', text);
			if (down) down.line = $('hud-down-text').firstChild;
			return;
		}
		if (down.line.data !== text) down.line.data = text;
		if (down.report?.cause && !down.announced) {
			$('hud-down-text').appendChild(el('span', 'hud-marks-live', ' Добил: ' + down.report.cause));
			down.announced = true;
		}
	}

	updateHud(game) {
		const snap = game.latest();
		if (this.midnight) this.syncMidnight(game);
		this.set('hud-time', 'text', fmtTime(game.view.tm));
		// #189: the run length is its own part, so a narrow phone can drop it and keep the mode on one line.
		if (this.cache['hud-mode:parts'] !== this.modeText) {
			this.cache['hud-mode:parts'] = this.modeText;
			const text = this.modeText || '', cut = text.lastIndexOf(' · до ');
			$('hud-mode').replaceChildren(...(cut < 0 ? [text] : [el('span', 'hud-mode-name', text.slice(0, cut)), el('span', 'hud-mode-len', text.slice(cut))]));
		}
		this.set('hud-horde-boss', 'hidden', !game.bossSchedule);
		this.set('hud-horde-boss', 'text', game.bossSchedule ? scheduledBoss(game.bossSchedule) : '');
		this.set('hud-pause', 'hidden', !game.solo());
		const status = game.hordeStatus(game.me), statusParts = [];
		if (status?.poisonLeft > 0) statusParts.push(`☣ Яд · ${Math.ceil(status.poisonLeft)} с`);
		if (status?.chillLeft > 0) statusParts.push(`❄ Замедление −${Math.round(status.slow * 100)}% · ${Math.ceil(status.chillLeft)} с`);
		this.set('hud-horde-status', 'hidden', !statusParts.length);
		this.set('hud-horde-status', 'text', statusParts.join(' / '));
		const pk = game.peak();
		// v21 finale: its own line instead of the peak's — the closing ring, then the time left until the dawn.
		const fin = game.finale();
		this.set('hud-peak', 'hidden', !pk && !fin);
		if (fin) {
			this.set('hud-peak', 'text', fin.phase === 1 ? `Тьма смыкается · ${Math.ceil(fin.left)} с` : (fin.phase === 4 ? 'Светает · ' : 'До рассвета ') + fmtTime(Math.ceil(fin.left)));
			this.set('hud-peak', 'class', 'hud-peak hud-fin' + (fin.phase >= 2 && fin.left <= 10 ? ' hud-last' : ''));
		} else {
			this.set('hud-peak', 'class', 'hud-peak');
			// #156: a peak that cuts the enemies' xp says so — the stalled bar reads as the peak, not as a bug.
			const xpm = pk?.def.xpMul;
			// No-break spaces keep «опыт ×0,5 · 39 с» whole: on a 320 px phone the pill breaks after the name only.
			if (pk) this.set('hud-peak', 'text', `${pk.def.name}${xpm && xpm !== 1 ? ` · опыт\u00a0×${String(xpm).replace('.', ',')}\u00a0·` : ' ·'}\u00a0${Math.ceil(pk.left)}\u00a0с`);
		}
		const ev = game.event();
		const route = game.ruleset === 'pve' && snap?.route, hunt = snap?.slotHunt;
		const labels = [];
		if (ev) labels.push(`${snap?.slotSmall ? SLOT_NOTICE[ev.def.id] : eventLabel(ev)} · ${Math.ceil(ev.left)} с`);
		if (route) {
			const def = SHORT_ROUTES[route.id];
			labels.push(`${def.name} · ${route.done}/${def.count} · ${game.smithy?.paths ? def.pathReward : def.reward} · ${Math.max(0,Math.ceil(route.end-snap.tm))} с`);
		}
		if (hunt) labels.push(`${SLOT_HUNTS.find(h => h.id === hunt.id).name} · сундук · ${Math.max(0,Math.ceil(hunt.end-snap.tm))} с`);
		this.set('hud-event', 'hidden', !labels.length);
		const emblem = route?.id || hunt?.id;
		const journey = emblem ? ' hud-journey journey-' + emblem : '';
		const backup = emblem && !sprites.get('event_journey') ? ' journey-backup' : '';
		this.set('hud-event', 'class', 'hud-peak hud-event' + journey + backup);
		this.set('hud-event', 'title', route ? SHORT_ROUTES[route.id].action : hunt ? 'Победите и заберите сундук' : '');
		const evText = labels.join('  /  '), evWhy = ev ? eventWhy(ev) : '';
		// Refit an open offer on the first frame after the fog changes the height of the HUD.
		if (this.fogVisible !== !!evWhy) {
			this.fogVisible = !!evWhy;
			this.offerAt = -Infinity;
			this.bannerDirty = true;
		}
		if (labels.length && this.cache['hud-event:parts'] !== evText + '|' + evWhy) {
			this.cache['hud-event:parts'] = evText + '|' + evWhy;
			const pill = $('hud-event');
			pill.textContent = '';
			pill.appendChild(el('span', 'hud-event-name', evText));
			if (evWhy) pill.appendChild(el('span', 'hud-event-why', evWhy));
		}
		if (!snap) { this.resetCaravan(); return; }
		const cv = snap.cv;
		if (!cv) this.resetCaravan();
		else {
			this.set('hud-caravan', 'hidden', false);
			this.set('hud-caravan-reward', 'text', game.ruleset === 'living'
				? 'Каждый герой получит легендарную карту из груза и 25% опыта до следующего уровня. Живые герои восстановят 20% максимального здоровья.'
				: game.smithy ? 'Оружие всего отряда станет сильнее. Каждый получит ' + (game.forgeLevels ? '12,5' : '25') + '% опыта до уровня, а живые герои восстановят 20% здоровья.'
				: `Награда каждому — легендарная перековка случайного своего предмета (оружию +2 уровня и переброс, артефакту легендарная прибавка) и 25% порога следующего уровня. Если перековывать нечего, караван даст переброс. Если остались только угли — ${EMBERS.ember_dmg.name} (${EMBERS.ember_dmg.desc}). Живым дополнительно лечение на 20% максимального здоровья, павшие не воскреснут. Можно пройти мимо.`);
			if (!this.caravanObserver && typeof ResizeObserver === 'function') this.watchCaravan();
		}
		if (cv) this.set('hud-caravan-status', 'text', `◆ Караван · ${cv.status === 'open' ? 'заберите груз' : `охрана ${cv.killed}/${cv.total}`} · ${Math.max(0, Math.ceil(cv.expires - snap.tm))} с · ${game.ruleset === 'living' ? 'легендарная карта' : game.smithy ? 'усиление оружия' : 'перековка каждому'} · необязательно`);
		const result = snap.swarmResult && snap.tm >= snap.swarmResult.end && snap.tm < snap.swarmResult.end + 6 ? snap.swarmResult : null;
		this.set('hud-swarm', 'hidden', !snap.swarm && !result);
		if (snap.swarm) this.set('hud-swarm', 'text', `Рой: ${snap.swarm.killed}/${snap.swarm.spawned} · 70% к концу натиска`);
		else if (result) this.set('hud-swarm', 'text', result.success ? `Натиск выполнен: ${result.killed}/${result.spawned} · каждому +15% опыта уровня` : `Натиск завершён: ${result.killed}/${result.spawned} · цель не выполнена`);
		const op = snap.op;
		this.set('hud-outposts', 'hidden', !op);
		if (op) {
			this.set('hud-outposts', 'title', game.ruleset === 'living'
				? 'За зачистку всех аванпостов каждый герой получит Знамя победителя и выбранный трофей. Каждый сундук даёт команде опыт и лечение.'
				: game.smithy ? 'Зачистите все аванпосты, чтобы усилить оружие отряда и получить Знамя победителя. В сундуках опыт и лечение.'
				: 'Зачистите все аванпосты: Знамя победителя и легендарная перековка каждому. Каждый сундук даёт команде опыт и лечение.');
			const killed = op.posts.reduce((sum, post) => sum + post[3], 0);
			this.set('hud-outposts', 'text', op.status === 'closed' ? '⚑ Аванпосты закрыты · награда упущена'
				: op.status === 'won' ? `⚑ Аванпосты: ${op.cleared}/${op.total} · победа`
				: `⚑ Аванпосты: ${op.cleared}/${op.total} · охрана ${killed}/${op.guards}`);
		}
		this.set('hud-trophy', 'hidden', !game.hasVictoryBanner());

		this.set('hud-kills', 'text', String(snap.k));
		const row = snap.pMap.get(game.me);
		const watch = game.canSpectate();
		const support = snap.support?.find(([pid]) => pid === game.me);
		const parts = support ? [[support[5], 'Метки союзникам'], [support[2], 'Лечение'], [support[3], 'Блок'], [support[4], 'Контроль, с']].filter(([n])=>n>0).map(([n,label])=>`${label}: ${Math.round(n).toLocaleString('ru-RU')}`) : [];
		this.set('hud-support', 'hidden', !parts.length);
		if (!parts.length && this.hudTip?.btn.id === 'hud-support') this.closeHudTip();
		this.set('hud-support', 'text', parts.join(' · '));
		if (row) {
			const xpNext = row[P.xpNext] || 1;
			this.set('hud-xp-fill', 'width', `${Math.min(100, (row[P.xp] / xpNext) * 100).toFixed(1)}%`);
			this.set('hud-level', 'text', `Ур. ${row[P.level]}`);
			const hp = Math.max(0, displayHealth(game, snap, row));
			const maxHp = row[P.maxHp] || 1;
			this.set('hud-hp-fill', 'width', `${Math.min(100, (hp / maxHp) * 100).toFixed(1)}%`);
			this.set('hud-hp-text', 'text', `${Math.ceil(hp)} / ${maxHp}`);
			this.set('hud-down', 'hidden', row[P.st] !== 1);
			const spirit = row[P.st] === 1 && snap.bossItems?.[game.me]?.spirit;
			this.updateDownText(game.beingRevived, spirit ? Math.min(12, Math.max(1, Math.ceil(spirit.start + 12 - snap.tm))) : 0);
			this.set('hud-spectate', 'hidden', !watch);
			this.set('spectate-name', 'text', !watch ? '' : game.spectate === null ? 'Смотреть за союзником' : 'Смотрим: ' + game.meta(game.spectate).name);
			this.set('spectate-self', 'hidden', !watch || game.spectate === null);
			this.syncOfferDowned(row[P.st] === 1, game.offer?.pending | 0);
			const w = Array.isArray(row[P.w]) ? row[P.w] : [];
			if (this.freedSlot && (performance.now() > this.freedSlot.until || w.length > this.freedSlot.count)) this.freedSlot = null;
			const freed = !!this.freedSlot && w.length < MAX_WEAPONS;
			const wKey = weaponRowKey(w, freed);
			if (!game.smithy && this.cache.weapons !== wKey) {
				this.cache.weapons = wKey;
				const box = $('hud-weapons');
				// v20: an overclocked weapon (4th field of a plain weapon) gets a violet frame, a mark and the variant in the title.
				fillIcons(box, w.map(([id, lvl, , oc, donor]) => {
					const O = WEAPONS[id] && oc ? OVERCLOCKS[id]?.[oc - 1] : null;
					const F = donor ? forgeRecipe(id, donor) : null;
					const role = ROLES[WEAPONS[id]?.role];
					// v24: affinities of this weapon with the other plain weapons, in the tooltip.
					const aff = w.map(([o]) => [o, affinityOf(id, o)]).filter(([, a]) => a).map(([o, a]) => `${AFFINITY[a].name} с «${WEAPONS[o].name}»`);
					const title = weaponTitle(id) + (O ? ` — разгон «${O.name}»: ${O.desc}` : '') + (F ? ` — кузня «${F.name}»: ${F.desc}` : '')
						+ (role ? `\n${role.icon} ${role.name}` : '') + (aff.length ? `\nСродство: ${aff.join(', ')}` : '');
					return [weaponDef(id)?.icon || '?', lvlText(id, lvl) + (F ? '⚒' : O ? '⚙' : ''), title,
						F || EVOS[id] ? 'hud-icon-evo' : DUOS[id] ? 'hud-icon-duo' : O ? 'hud-icon-ovr' : '', WEAPONS[id]?.role, ['weapon', id]];
				}), `${w.length}/${MAX_WEAPONS}`, 'Слоты оружия');
				this.weaponRow = w;
				drawDuoLinks(box, w);
				// #234: a permanent line under the slots: the evolution the hero has and what it does.
				const evos = w.map(([id]) => id).filter(id => EVOS[id]), evo = $('hud-evo');
				evo.hidden = !evos.length;
				evo.textContent = evos.length > 1 ? '★ Эволюции: ' : evos.length ? '★ ' : '';
				evos.forEach((id, i) => {
					const E = EVOS[id];
					if (i) evo.appendChild(el('span', '', ', '));
					evo.appendChild(inlineIcon('evo', id, E.icon));
					evo.appendChild(el('span', '', evos.length === 1 ? ` «${E.name}»: ${E.hud}` : ` «${E.name}»`));
				});
				evo.title = evos.map(id => `${EVOS[id].name} — ${EVOS[id].desc}`).join('\n');
				// #147: the slot a duo freed glows until it is filled or the hint times out.
				if (freed) {
					const slot = el('div', 'hud-icon hud-slot-free', '+');
					slot.title = 'Слот освобождён связкой — возьми новое оружие';
					slot.setAttribute('aria-label', slot.title);
					box.appendChild(slot);
				}
			}
		}
		const pKey = !game.smithy && JSON.stringify(game.passives);
		if (!game.smithy && this.cache.passives !== pKey) {
			this.cache.passives = pKey;
			const ps = Object.entries(game.passives);
			fillIcons($('hud-passives'), ps.map(([id, lvl]) => [PASSIVES[id]?.icon || '?', lvl, PASSIVES[id] ? `${PASSIVES[id].name} — артефакт. ${PASSIVES[id].desc}` : id, '', '', ['passive', id]]), `${ps.length}/${MAX_PASSIVES}`, 'Слоты артефактов');
		}

		// #40: the relic slot; empty until a relic is taken, empty again once a totem is spent.
		const rKey = JSON.stringify(game.relics ?? []);
		if (this.cache.relics !== rKey) {
			this.cache.relics = rKey;
			const rs = (game.relics ?? []).filter((id) => RELICS[id]);
			const box = $('hud-relics');
			box.hidden = !rs.length;
			if (!rs.length) box.textContent = '';
			else fillIcons(box, rs.map((id) => [RELICS[id].icon, '', `${RELICS[id].name} — ${RELICS[id].type === 'active' ? 'активный предмет (F)' : 'предмет'}. ${RELICS[id].desc}`, 'hud-icon-relic', '', ['item', id]]), `${rs.length}/${MAX_RELICS}`, 'Предметы');
		}

		// v20: embers taken so far with their total effect.
		const eKey = JSON.stringify(game.embers ?? {});
		if (this.cache.embers !== eKey) {
			this.cache.embers = eKey;
			const parts = Object.entries(game.embers ?? {}).filter(([id, n]) => EMBERS[id] && n > 0);
			const box = $('hud-embers');
			box.hidden = !parts.length;
			box.textContent = '';
			for (const [id, n] of parts) {
				const [text, title] = emberText(id, n);
				const s = el('span', 'hud-ember');
				s.appendChild(atlasIcon(el('span', 'px-inline', EMBERS[id].icon), 'ember', id));
				s.appendChild(el('span', '', text));
				s.title = title;
				box.appendChild(s);
			}
		}

		this.set('hud-syn', 'hidden', !(game.syn > 0));
		if (!(game.syn > 0) && this.hudTip?.btn.id === 'hud-syn') this.closeHudTip();
		if (game.syn > 0) this.set('hud-syn', 'text', `Слаженность +${game.syn}%`);

		// Switching the camera can change the current ally without a new snapshot.
		const watchedPid = watch ? game.spectate : null;
		const allies = [watchedPid];
		for (const r of snap.p) {
			if (r[P.pid] === game.me) continue;
			const m = game.meta(r[P.pid]);
			allies.push(`${r[P.pid]}:${m.name}:${r[P.st]}:${Math.round((displayHealth(game, snap, r) / (r[P.maxHp] || 1)) * 20)}`);
		}
		const aKey = allies.join('|');
		if (this.cache.allies !== aKey) {
			this.cache.allies = aKey;
			const ul = $('hud-allies');
			ul.textContent = '';
			for (const r of snap.p) {
				if (r[P.pid] === game.me) continue;
				const m = game.meta(r[P.pid]);
				const down = r[P.st] === 1;
				const li = el('li', down ? 'down' : '');
				li.appendChild(heroMark(m.hero, m.color));
				const name = el('span', 'nm', (down ? '✝ ' : '') + m.name);
				if (!down && watchedPid !== null && r[P.pid] === watchedPid) {
					li.setAttribute('aria-current', 'true');
					li.setAttribute('aria-label', m.name + ', камера на союзнике');
					name.setAttribute('aria-hidden', 'true');
				}
				li.appendChild(name);
				const bar = el('div', 'bar');
				const fill = el('i');
				fill.style.width = `${down ? 0 : Math.max(0, Math.min(100, (displayHealth(game, snap, r) / (r[P.maxHp] || 1)) * 100))}%`;
				bar.appendChild(fill);
				li.appendChild(bar);
				ul.appendChild(li);
			}
		}

		// Boss.
		const boss = snap.boss;
		this.set('hud-boss', 'hidden', !boss);
		// The finale Lord (#42): marks at the phase thresholds, the bar turns violet in the second phase and red in the
		// rage, the frame glows gold in the window after his hit. An older server sends no duel phase: rage at half hp.
		const duel = boss && fin && fin.phase >= 2 ? (fin.duel || (boss[0] <= boss[1] / 2 ? 3 : 1)) : 0;
		// Hp stopped at a threshold (he has not shown his phase yet): the bar pulses white — «ещё держится».
		const hold = duel && duel < 3 && fin.duel && boss[0] <= boss[1] * FINALE.phases[duel - 1] + 1;
		// #292: my «Рассветная метка» — stacks, what they give and the time left — under his bar, not on my name.
		const dawn = boss && snap.dawn?.find((d) => d[0] === game.me);
		const dawnN = dawn ? Math.min(FINALE.dawnMark.max, dawn[1] | 0) : 0;
		// The first snapshot may already carry it (a reconnect while it is on): start from the full name then too.
		this.dawnShort = dawnN ? this.dawnShort ?? 0 : 0;
		const dawnLine = () => dawnText(dawnN, +dawn[2], this.dawnShort);
		this.set('hud-boss-dawn', 'hidden', !dawnN);
		this.set('hud-boss-dawn', 'text', dawnN ? dawnLine() : '');
		this.set('hud-boss', 'class', 'hud-boss' + (duel ? ' fin' : '') + (duel === 2 ? ' ph2' : '') + (duel >= 3 ? ' rage' : '') + (duel && fin.open > 0 ? ' open' : '') + (hold ? ' hold' : '') + (dawnN ? ' dawn' : ''));
		// #313: the low banner stands under the Lord's bar; when the bar or its «Рассветная метка» line comes or goes while
		// a banner is up (the mark earned with «Капкан!» on the screen), the banner is placed again below it.
		const bannerKey = (boss ? 1 : 0) + (dawnN ? 2 : 0);
		if (this.bannerKey !== bannerKey) { this.bannerKey = bannerKey; this.bannerDirty = true; }
		// #42: the duel phase goes with his name (the line above stays short on a phone).
		// #290: the phase is a part of its own: a narrow bar shortens the name, never the phase.
		if (boss && boss[2] !== undefined) {
			const phase = boss[3] ? ' · Скоро его заберёт Владыка' : duel && fin.duel ? `\u00a0· фаза ${fin.duel}` : '';
			this.set('hud-boss-title', 'text', ENEMIES[ENEMY_TYPES[boss[2]]]?.name || 'Босс');
			this.set('hud-boss-phase', 'text', phase);
			this.set('hud-boss-phase', 'hidden', !phase);
		}
		if (boss) this.set('hud-boss-fill', 'width', `${Math.max(0, Math.min(100, (boss[0] / (boss[1] || 1)) * 100)).toFixed(1)}%`);
		this.placeSound();
		this.placeBoss(!!boss);
		this.placeToasts();
		this.placeOffer(false);
		this.placeRail();
		// #292: a Lord's bar narrowed beside the slot column (390×844) shortens the mark's name; the numbers always stay.
		// One line either way: the toasts placed under the bar stay where they are.
		for (const n = $('hud-boss-dawn'); dawnN && this.dawnShort < DAWN_NAMES.length - 1 && n.scrollWidth > n.clientWidth + 1;) {
			this.dawnShort++;
			this.set('hud-boss-dawn', 'text', dawnLine());
		}
		if (this.bannerDirty) { this.bannerDirty = false; this.placeBannerIfShown(); }
	}

	// #335: measure only on appearance or a HUD resize. The card is outside the grid and
	// isn't observed: opening it or scrolling the description cannot move the target.
	watchCaravan() {
		const card = $('hud-caravan'), top = document.querySelector('.hud-top');
		const parts = document.querySelectorAll('.hud-left > *, .hud-center > *, #hud-allies, #hud-pause, #hud-support, .hud-challenge > *, '
			+ '#hud-boss, #hud-down, #hud-marks, .hud-mark-reply, #hud-dash, #hud-item, #snd, .chat-toggle, .fx-minimap');
		this.caravanObserver = new ResizeObserver(() => {
			if (card.hidden || this.hud.hidden) return;
			const hud = this.hud.getBoundingClientRect(), edge = top.getBoundingClientRect();
			const boxes = [...parts].map(n => n.getBoundingClientRect()).filter(r => r.width && r.height);
			const gap = 6, left = edge.left + 46, right = edge.right; // leave the sound buttons free
			const column = top.querySelector('.hud-left').getBoundingClientRect();
			const middle = innerWidth / 2, maxWidth = 290;
			const side = Math.max(column.right + gap, right - maxWidth, innerWidth > innerHeight ? middle + 40 + gap : 0);
			// Compare free vertical intervals below the slots and beside them. Prefer a
			// whole description on desktop and keep the hero clear on small screens.
			let best;
			for (const [x, end] of [[left, Math.min(left + maxWidth, right)], [side, right]]) {
				const width = end - x;
				if (width < 120) continue;
				const obstacles = boxes.filter(r => r.left < end + gap && r.right > x - gap);
				if (x < middle + 40 && end > middle - 40)
					obstacles.push({ top: innerHeight / 2 - 42, bottom: innerHeight / 2 + 32 });
				let y = edge.top;
				obstacles.push({ top: hud.bottom, bottom: hud.bottom });
				for (const r of obstacles.sort((a, b) => a.top - b.top)) {
					const room = r.top - gap - y;
					// Beyond 260px the full-width card already fits. Keep at least a touch target before optimising area.
					const score = room < 46 ? room : Math.min(room, 260) * width;
					if (room > 0 && (!best || score > best.score)) best = { x, y, width, room, score };
					y = Math.max(y, r.bottom + gap);
				}
			}
			if (best) Object.assign(card.style, {
				left: best.x + 'px', top: (best.y - hud.top) + 'px',
				width: best.width + 'px', maxHeight: best.room + 'px',
			});
		});
		for (const node of [this.hud, top, ...parts]) this.caravanObserver.observe(node);
	}

	// #228: on a portrait phone the toasts never lie on the slot rows or the lines under them («Слаженность», the support
	// line), whatever the column's length, and end 40 px above the hero's head (#128). Two bands are tried: under the
	// whole HUD at full width, and right of the slot column above the support line; the one that holds more toast lines
	// wins (the upper one, then the full-width one on a tie). The band sets --hud-toasts-top (and --hud-toasts-left and
	// --hud-toasts-width beside the column) and how many toasts (data-count) of how many lines (data-lines) fit in it.
	placeToasts() {
		const root = globalThis.document?.documentElement, list = $('toasts');
		if (!root?.style || !list?.dataset || typeof globalThis.matchMedia !== 'function') return;
		if (!matchMedia(SOUND_PORTRAIT).matches || this.hud.hidden) {
			if (this.toastsPlaced != null) {
				this.toastsPlaced = null;
				for (const v of ['--hud-toasts-top', '--hud-toasts-left', '--hud-toasts-width']) root.style.removeProperty(v);
				for (const k of ['side', 'lines', 'count']) delete list.dataset[k];
			}
			return;
		}
		if (!this.toastsObserver && typeof ResizeObserver === 'function') {
			this.toastsObserver = new ResizeObserver(() => { this.toastsDirty = true; });
			const watched = '.hud-top, .hud-left > *, .hud-center > *, #hud-allies, #hud-pause, #hud-support, .hud-challenge, #hud-caravan, #hud-boss';
			for (const n of document.querySelectorAll(watched)) this.toastsObserver.observe(n);
			addEventListener('resize', () => { this.toastsDirty = true; });
		}
		const boss = $('hud-boss'), hint = this.trapHint, now = performance.now();
		const key = `${boss.hidden ? '' : boss.style.top + boss.style.left}|${hint ? Math.round(hint.bottom / 8) : ''}`;
		if (this.toastsPlaced === key && !this.toastsDirty && now - this.toastsAt < 1000) return;
		this.toastsPlaced = key; this.toastsDirty = false; this.toastsAt = now;
		const shownBox = (n, whole) => {
			if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null;
			const r = document.createRange(); r.selectNodeContents(n);
			const b = n.firstChild && !whole ? r.getBoundingClientRect() : n.getBoundingClientRect();
			return b.width && b.height ? b : null;
		};
		// 40 px above the hero's head (#128); on a short portrait above a two-line chat bubble over him, 209 px on 320×568
		// (#144).
		const W = innerWidth, gap = 4, limit = innerHeight / 2 - (matchMedia('(max-height: 620px)').matches ? 75 : 58);
		const column = [...document.querySelectorAll('.hud-left > *')].map((n) => shownBox(n)).filter(Boolean);
		const support = shownBox($('hud-support'));
		const parts = [...column, support, ...[...document.querySelectorAll('.hud-center > *, .hud-challenge > *')].map((n) => shownBox(n)),
			shownBox($('hud-allies'), true), shownBox($('hud-pause'), true), shownBox($('hud-caravan'), true), shownBox(boss, true)].filter(Boolean);
		// Keep the full warning clear, including the 8 px slide of an incoming toast.
		if (this.hasProtectedBanner()) {
			const b = shownBox($('banner'), true);
			if (b) parts.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom + 8 });
		}
		// A toast is 0.78rem × 1.25 per line plus a 6 px frame above and below; toasts stand 6 px apart (style.css, #128).
		const fits = (room) => [[2, 3], [2, 2], [1, 3], [2, 1], [1, 2], [1, 1]]
			.filter(([count, lines]) => count * (lines * 15.6 + 12) + (count - 1) * 6 <= room).map(([count, lines]) => ({ count, lines }));
		// The bands of [x0, x1] free of the parts crossing it, from the top of the screen down to `limit`.
		const band = (x0, x1, side) => {
			const hits = parts.filter((r) => r.left < x1 && r.right > x0);
			return [18, ...hits.map((r) => r.bottom + gap)].filter((y) => y < limit && !hits.some((r) => r.top - gap < y && r.bottom + gap > y))
				.flatMap((y) => fits(Math.min(limit, ...hits.filter((r) => r.top >= y).map((r) => r.top - gap)) - y).map((f) => ({ x0, x1, side, top: y, ...f })));
		};
		const left = Math.max(0, ...column.map((r) => r.right)) + 8;
		// #287: what one toast reads (its text lines × its text width inside the 10 px frame) up to what the longest toast
		// on screen needs: its one-line width and a quarter more for the words that wrap («Начался финал. Незачищенные
		// аванпосты закрыты, общая награда упущена» does not fit three lines of 190 px). The band that shows the toasts
		// on screen (two at most; one on a short portrait with a boss bar, #144) wins, then the one that reads most, then
		// the one with more toasts, then the upper one.
		this.toastsCtx ??= document.createElement('canvas').getContext?.('2d') ?? null;
		const ctx = this.toastsCtx;
		const ENOUGH = !ctx ? 0 : Math.max(0, ...[...list.querySelectorAll('.toast')].map((n) => {
			const cs = getComputedStyle(n); ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
			return ctx.measureText(n.textContent).width * 1.25;
		}));
		const read = (o) => Math.min(ENOUGH, o.lines * (o.x1 - o.x0 - 20));
		// The Caravan can occupy the entire lower band. Keep the latest warning whole above it.
		const crowded = !boss.hidden || (this.fogVisible && !$('hud-caravan').hidden);
		const want = matchMedia('(max-height: 620px)').matches && crowded ? 1 : Math.max(1, Math.min(2, list.children.length));
		const rank = (o) => [Math.min(want, o.count), read(o), o.count, -o.top];
		const better = (b, a) => { const x = rank(b), y = rank(a); for (let i = 0; i < 4; i++) if (Math.abs(x[i] - y[i]) > 0.5) return x[i] > y[i]; return false; };
		const pick = (list) => list.reduce((a, b) => (better(b, a) ? b : a), { top: Infinity, count: 1, lines: 0, x0: 16, x1: W - 16 });
		let best = pick([...band(16, W - 16, false), ...(W - 8 - left >= Math.min(150, W * 0.45) ? band(left, W - 8, true) : [])]);
		// When no band above the hero reads the longest toast whole (320×568 in the finale: the Lord's bar, the column and
		// the head leave two lines beside the column), the toasts stand under the hero, 12 px under his feet, above the
		// command row and the dash, right of the sound buttons; while the hero is caught, under the tug hint and the chain
		// icon drawn there (#324: the toasts of the phase start used to cover them).
		if (read(best) < ENOUGH || best.count < want) {
			const y0 = Math.max(innerHeight / 2 + 36, hint ? hint.bottom + 10 : 0);
			const below = ['snd', 'hud-marks', 'hud-dash', 'hud-item', 'hud-down', 'chat-toggle', 'hud-caravan'].map((id) => shownBox($(id), true)).filter(Boolean);
			const y1 = Math.min(innerHeight - 8, ...below.filter((r) => r.left < W / 2 + 30 && r.right > W / 2 - 30 && r.bottom > y0).map((r) => r.top - 6));
			const side = below.filter((r) => r.top < y1 && r.bottom > y0 && !(r.left < W / 2 + 30 && r.right > W / 2 - 30));
			const x0 = Math.max(8, ...side.filter((r) => r.right <= W / 2).map((r) => r.right + 8));
			const x1 = Math.min(W - 8, ...side.filter((r) => r.left >= W / 2).map((r) => r.left - 8));
			const under = pick(fits(y1 - y0).map((f) => ({ x0, x1, side: 'below', top: y0, ...f })));
			if (better(under, best)) best = under;
		}
		const top = Number.isFinite(best.top) ? best.top : 132;
		root.style.setProperty('--hud-toasts-top', `${Math.round(top)}px`);
		if (best.side) {
			root.style.setProperty('--hud-toasts-left', `${Math.round(best.x0)}px`);
			root.style.setProperty('--hud-toasts-width', `${Math.round(best.x1 - best.x0)}px`);
			list.dataset.side = best.side === 'below' ? 'below' : 'right';
		} else delete list.dataset.side;
		list.dataset.lines = String(best.lines); list.dataset.count = String(best.count);
	}

	// #250: on a portrait phone the sound buttons stay at 42% of the height unless the left column (slots, items, embers,
	// «Слаженность», the banner) reaches there; then they stand 8 px under it. --hud-left-bottom on :root is the column's
	// lower edge, read when the column changes size, the window resizes or once a second.
	placeSound() {
		const root = globalThis.document?.documentElement;
		if (!root?.style || typeof globalThis.matchMedia !== 'function') return;
		if (!matchMedia(SOUND_PORTRAIT).matches || this.hud.hidden) {
			if (this.soundTop != null) { this.soundTop = null; root.style.removeProperty('--hud-left-bottom'); }
			return;
		}
		if (!this.soundObserver && typeof ResizeObserver === 'function') {
			this.soundObserver = new ResizeObserver(() => { this.soundDirty = true; });
			for (const n of document.querySelectorAll('.hud-left, .hud-left > *')) this.soundObserver.observe(n);
			addEventListener('resize', () => { this.soundDirty = true; });
		}
		const now = performance.now();
		if (this.soundTop != null && !this.soundDirty && now - this.soundAt < 1000) return;
		this.soundDirty = false; this.soundAt = now;
		const bottom = Math.round(Math.max(0, ...[...document.querySelectorAll('.hud-left > *')]
			.filter((n) => !n.closest('[hidden]') && n.getClientRects().length).map((n) => n.getBoundingClientRect().bottom)));
		if (bottom !== this.soundTop) { this.soundTop = bottom; root.style.setProperty('--hud-left-bottom', `${bottom}px`); this.bossDirty = true; }
	}

	// #191: on desktop the toasts stand in a shelf on the right under the top HUD (clock, mode and dawn lines, outposts,
	// allies) and under the boss bar. --hud-rail-top on :root is that line; it is read when a part of the top HUD changes
	// size, the window resizes or once a second.
	placeRail() {
		const root = globalThis.document?.documentElement;
		if (!root?.style || typeof globalThis.matchMedia !== 'function') return;
		if (!matchMedia(DESKTOP_RAIL).matches) {
			if (this.railTop != null) { this.railTop = null; root.style.removeProperty('--hud-rail-top'); }
			return;
		}
		if (!this.railObserver && typeof ResizeObserver === 'function') {
			this.railObserver = new ResizeObserver(() => { this.railDirty = true; });
			for (const n of document.querySelectorAll('.hud-top, #hud-boss')) this.railObserver.observe(n);
			for (const n of document.querySelectorAll('.hud-center, .hud-right')) this.railObserver.observe(n);
			addEventListener('resize', () => { this.railDirty = true; });
		}
		const now = performance.now();
		if (this.railTop != null && !this.railDirty && now - this.railAt < 1000) return;
		this.railDirty = false; this.railAt = now;
		const bottom = (n) => (n && !n.closest('[hidden]') && n.getClientRects().length ? n.getBoundingClientRect().bottom : 0);
		// The second notice (heart after the dawn bonus) can reach the zooming banner.
		const warning = this.hasProtectedBanner() ? bottom($('banner')) : 0;
		// Раскрытый выбор в левой колонке не занимает место под уведомлениями справа.
		const panel = this.smithy?.panel;
		const leftHand = panel && !panel.hidden && panel.parentNode === $('hud-smithy');
		const hud = leftHand ? Math.max(bottom(document.querySelector('.hud-center')), bottom(document.querySelector('.hud-right')))
			: bottom(document.querySelector('.hud-top'));
		const top = Math.round(Math.max(hud, bottom($('hud-boss')), Math.ceil(warning)));
		if (top !== this.railTop) { this.railTop = top; root.style.setProperty('--hud-rail-top', `${top}px`); }
	}

	// #189: the boss bar never lies on the clock, the dawn plate, the outposts line or a slot row. It goes under the HUD
	// columns it crosses: centred at its own width, or in the gap beside the slot column when that sits higher. On a
	// phone it rises to just under those lines; on desktop it only moves down from its place. Layout is read only when
	// a watched part of the HUD changes size, the window resizes or once a second.
	placeBoss(shown) {
		const box = $('hud-boss'), root = document.documentElement;
		if (!shown) {
			if (this.bossPlaced) { this.bossPlaced = false; root.style.removeProperty('--hud-boss-bottom'); }
			return;
		}
		if (!this.bossObserver) {
			this.bossObserver = new ResizeObserver(() => { this.bossDirty = true; });
			for (const n of document.querySelectorAll('.hud-left, .hud-center, .hud-center > *, #hud-allies, #hud-pause, #hud-support, .hud-challenge')) this.bossObserver.observe(n);
			addEventListener('resize', () => { this.bossDirty = true; this.bannerDirty = true; });
		}
		// The Lord's bar has its own place on desktop: a class change places it again. Text that grows sideways inside
		// an unchanged block is caught by a recheck once a second.
		const now = performance.now();
		if (this.bossPlaced === box.className && !this.bossDirty && now - this.bossAt < 1000) return;
		this.bossPlaced = box.className; this.bossDirty = false; this.bossAt = now;
		box.style.top = box.style.left = box.style.width = box.style.transform = '';
		const W = innerWidth, own = box.getBoundingClientRect();
		// A part counts by its content (the text of a line, the icons of a slot row), not by the full-width block.
		const shownBox = (n) => {
			if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null;
			const r = document.createRange(); r.selectNodeContents(n);
			const b = n.firstChild ? r.getBoundingClientRect() : n.getBoundingClientRect();
			return b.width && b.height ? b : null;
		};
		const slots = [...document.querySelectorAll('.hud-left > *')], sides = [$('hud-allies'), $('hud-pause')];
		const rects = [...slots, ...sides, $('snd'), ...document.querySelectorAll('.hud-center > *'), $('hud-support'),
			...document.querySelectorAll('.hud-challenge > *')].map(shownBox).filter(Boolean);
		const phone = matchMedia('(max-width: 560px), (max-height: 500px)').matches, gap = 6, min = phone ? 18 : own.top, h = own.height;
		// The highest place from `min` where the bar (with a gap) crosses none of the parts in its span.
		const under = (x0, x1) => {
			const hits = rects.filter((r) => r.left < x1 && r.right > x0);
			return [min, ...hits.map((r) => r.bottom + gap)].filter((y) => y >= min).sort((a, b) => a - b)
				.find((y) => hits.every((r) => r.bottom + gap <= y || r.top >= y + h + gap));
		};
		const left = Math.max(0, ...slots.map(shownBox).filter(Boolean).map((r) => r.right)) + gap + 2;
		const right = Math.min(W, ...sides.map(shownBox).filter(Boolean).map((r) => r.left)) - gap - 2;
		const edge = document.querySelector('.hud-top').getBoundingClientRect().right;
		// Candidates: the centred bar; on a phone also the gap right of the slots to the HUD's edge and the gap between
		// the slots and the allies.
		const options = [[own.left, own.right], [left, edge], [left, right]]
			.map(([x0, x1], i) => ({ i, x0, x1, top: under(x0, x1) }))
			.filter((o, i) => i === 0 || (phone && o.x1 - o.x0 >= Math.min(own.width, 150)));
		const best = options.reduce((a, b) => (b.top < a.top - 0.5 ? b : a));
		box.style.top = `${Math.round(best.top)}px`;
		if (best.i) { box.style.left = `${Math.round(best.x0)}px`; box.style.width = `${Math.round(best.x1 - best.x0)}px`; box.style.transform = 'none'; }
		root.style.setProperty('--hud-boss-bottom', `${Math.round(box.getBoundingClientRect().bottom)}px`);
	}

	// #249, #266: on a very short landscape (568×320), a short landscape phone (844×390) and a narrow portrait (320×568)
	// the banner stands in the band under the centre HUD lines and the boss bar, right of the slot rows that reach down
	// into that band, so the clock, the boss bar and the slots stay in view.
	// Elsewhere it keeps its place in the middle (the inline place is cleared).
	// #313: a banner already on the screen follows the HUD that grew under it (same text, same timer).
	placeBannerIfShown() {
		const b = $('banner');
		if (b && !b.hidden) {
			this.placeBanner(b);
			this.placeWarningToasts();
		}
	}

	placeBanner(b) {
		const down = this.bannerQueue?.current?.key === 'down' && this.hordeDown;
		// A report may arrive after the effect or while the banner waits in the queue.
		if (down?.report?.banner && b.textContent !== down.report.banner) b.textContent = down.report.banner;
		b.style.left = b.style.top = b.style.width = '';
		if (typeof globalThis.matchMedia !== 'function' || !matchMedia(LOW_BANNER).matches || !b.getBoundingClientRect) return;
		const box = (n, content) => {
			if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null;
			const r = document.createRange(); r.selectNodeContents(n);
			const b = content && n.firstChild ? r.getBoundingClientRect() : n.getBoundingClientRect();
			return b.width && b.height ? b : null;
		};
		const hud = this.hud.getBoundingClientRect(), W = innerWidth;
		const lines = [...document.querySelectorAll('.hud-center > *')].map((n) => box(n, true))
			.concat(box($('hud-boss'), false), box($('hud-boss-dawn'), false)).filter(Boolean);
		const top = Math.max(0, ...lines.map((r) => r.bottom)) + 4;
		const side = (r) => r && r.bottom > top;
		const left = Math.max(8, ...[...document.querySelectorAll('.hud-left > *')].map((n) => box(n, true)).filter(side).map((r) => r.right + 8));
		const right = Math.min(W - 8, ...[box($('hud-allies'), false), box($('hud-pause'), false)].filter(side).map((r) => r.left - 8));
		b.style.left = `${Math.round(left)}px`;
		b.style.width = `${Math.round(Math.max(0, right - left))}px`;
		// #266: the first free band from that line down: off the support and challenge lines and the allies in its span.
		const h = b.getBoundingClientRect().height;
		const hits = [...lines, box($('hud-support'), true), ...[...document.querySelectorAll('.hud-challenge > *')].map((n) => box(n, true)),
			box($('hud-allies'), false), box($('hud-pause'), false)].filter((r) => r && r.left < right && r.right > left);
		// #567: landscape toasts have a fixed row. Preserve an earlier call for help
		// and fit the fall below it. In portrait placeToasts fits around the banner.
		if (down && matchMedia('(max-height: 500px)').matches) {
			const row = box($('toasts'), false);
			if (row) hits.push(row);
		}
		const y = [top, ...hits.map((r) => r.bottom + 4)].filter((v) => v >= top).sort((p, q) => p - q)
			.find((v) => hits.every((r) => r.bottom + 4 <= v || r.top >= v + h + 4)) ?? top;
		b.style.top = `${Math.round(y - hud.top)}px`;
	}

	// #200: «Слаженность» and the support line («Метки союзникам», «Лечение», «Блок», «Контроль, с») explain themselves.
	// Desktop with a mouse: the native title on hover. A click or a tap toggles a short panel under the line (above it
	// near the bottom); it closes on a second tap, a tap elsewhere, Esc, the pause, an offer, a screen change, when the
	// line goes away, or after 8 s. The panel takes no touches, so the fight goes on under it.
	bindHudHints() {
		const hover = typeof globalThis.matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
		for (const [btnId, tipId] of [['hud-support', 'hud-support-tip'], ['hud-syn', 'hud-syn-tip']]) {
			const btn = $(btnId), tip = $(tipId);
			if (!btn || !tip) continue;
			if (hover) btn.title = [...tip.querySelectorAll('p')].map((p) => p.textContent.trim()).join('\n');
			btn.addEventListener('click', (e) => {
				if (this.hudTip?.btn === btn) this.closeHudTip(); else this.openHudTip(btn, tip);
				// A pointer tap gives the keys back to the hero (Space is the dash); the keyboard keeps its focus.
				if (e.detail > 0) btn.blur();
			});
		}
		document.addEventListener('pointerdown', (e) => {
			if (this.hudTip && !this.hudTip.btn.contains(e.target)) this.closeHudTip();
		}, true);
	}

	openHudTip(btn, tip) {
		this.closeHudTip();
		tip.hidden = false;
		btn.setAttribute('aria-expanded', 'true');
		// The line's text, not the taller touch target around it.
		const range = document.createRange(); range.selectNodeContents(btn);
		const b = btn.firstChild ? range.getBoundingClientRect() : btn.getBoundingClientRect(), W = innerWidth, H = innerHeight;
		// #267: the buttons (sound, command row, dash, item, chat) are never covered while there is a place for it; then
		// the panel stays inside the screen; then it covers as little as it can of the boss bar, the centre lines and the
		// minimap; under the line before over it. Where the full width would cover a button, it narrows to the widest
		// free gap between the buttons in that band; where it covers a button or does not fit, it tries a compact text once.
		const shown = (n) => n && !n.closest('[hidden]') && n.getClientRects().length;
		const rects = (nodes) => nodes.filter(shown).map((n) => n.getBoundingClientRect());
		const hard = rects([$('snd'), ...document.querySelectorAll('#hud-marks button'), $('hud-dash'), $('hud-item'), document.querySelector('.chat-toggle')]);
		const soft = rects([$('hud-boss'), document.querySelector('.hud-center'), document.querySelector('.fx-minimap')]);
		const cover = (list, o) => list.reduce((sum, r) => sum + Math.max(0, Math.min(o.x + o.w, r.right) - Math.max(o.x, r.left)) * Math.max(0, Math.min(o.y + o.h, r.bottom) - Math.max(o.y, r.top)), 0);
		const L = 56, R = W - 8, base = Math.min(420, R - L);
		const place = (w, side, x0 = L, x1 = R) => {
			tip.style.width = `${w}px`;
			const h = tip.getBoundingClientRect().height, want = side === 'above' ? b.top - 6 - h : b.bottom + 6;
			const y = Math.max(8, Math.min(want, H - 8 - h));
			return { w, h, x: Math.max(x0, Math.min(b.left, x1 - w)), y, side, moved: Math.abs(y - want) > 0.5 };
		};
		const score = (o) => [cover(hard, o), o.moved ? 1 : 0, cover(soft, o), o.side === 'below' ? 0 : 1];
		const better = (p, q) => { const x = score(p), z = score(q); for (let i = 0; i < x.length; i++) if (x[i] !== z[i]) return x[i] < z[i]; return false; };
		const choose = () => {
			const options = [];
			for (const side of ['below', 'above']) {
				const o = place(base, side);
				options.push(o);
				if (!cover(hard, o)) continue;
				// The free gaps between the buttons that cross this band, 6 px apart from them.
				const cut = hard.filter((r) => r.top < o.y + o.h && r.bottom > o.y).sort((p, q) => p.left - q.left);
				let from = L, gap = null;
				for (const r of [...cut, { left: R + 6, right: R + 6 }]) {
					const to = Math.min(R, r.left - 6);
					if (to - from > (gap ? gap[1] - gap[0] : 0)) gap = [from, to];
					from = Math.max(from, r.right + 6);
				}
				if (gap && gap[1] - gap[0] >= 200) options.push(place(Math.min(base, gap[1] - gap[0]), side, gap[0], gap[1]));
			}
			return options.reduce((p, q) => (better(q, p) ? q : p));
		};
		tip.classList.remove('tight');
		let best = choose();
		if (cover(hard, best) || best.moved) { tip.classList.add('tight'); const t = choose(); if (better(t, best)) best = t; else tip.classList.remove('tight'); }
		tip.style.width = `${Math.round(best.w)}px`;
		tip.style.left = `${Math.round(best.x)}px`;
		tip.style.top = `${Math.round(best.y)}px`;
		this.hudTip = { btn, tip, timer: setTimeout(() => this.closeHudTip(), 8000) };
	}

	// Returns true when a panel was open (Esc then closes only it).
	closeHudTip() {
		const t = this.hudTip;
		if (!t) return false;
		clearTimeout(t.timer);
		t.tip.hidden = true;
		t.btn.setAttribute('aria-expanded', 'false');
		this.hudTip = null;
		return true;
	}

	// #190: on a phone the offer starts under the HUD lines it would otherwise cover (the clock, the mode and dawn lines,
	// the boss bar, the allies); the slot column under it is hidden by the opaque panel. --levelup-top on :root is that
	// line; it is measured when the offer opens and at most twice a second while it stays open.
	placeOffer(force) {
		const root = globalThis.document?.documentElement;
		if (!root?.style || typeof globalThis.matchMedia !== 'function') return;
		if (this.levelup.hidden || !matchMedia(PHONE_OFFER).matches) {
			if (this.offerTop != null) { this.offerTop = null; root.style.removeProperty('--levelup-top'); }
			return;
		}
		const now = performance.now();
		if (!force && this.offerTop != null && now - this.offerAt < 500) return;
		this.offerAt = now;
		const bottom = (n) => {
			if (!n || n.closest('[hidden]') || !n.getClientRects().length) return 0;
			const r = document.createRange(); r.selectNodeContents(n);
			const b = n.firstChild && n.id !== 'hud-boss' ? r.getBoundingClientRect() : n.getBoundingClientRect();
			return b.height ? b.bottom : 0;
		};
		const top = Math.round(Math.max(0, ...[...document.querySelectorAll('.hud-center > *'), $('hud-boss'), $('hud-allies'), $('hud-pause')].map(bottom)) + 6);
		if (top !== this.offerTop) { this.offerTop = top; root.style.setProperty('--levelup-top', `${top}px`); this.levelupMore(); }
	}

	// #225: while the hero is down an open level-up (or the «Кузня удачи» result) waits: the panel is out of the way
	// (not hidden: the same cards come back on the revive, nothing is redrawn), the downed panel says that a choice
	// waits, the forge's reading time stops, and the card keys do nothing. The server keeps the offer and the queue.
	syncOfferDowned(down, pending) {
		this.downed = !!down;
		if (!this.levelup) return;
		const levels = this.smithy?.game?.smithy;
		// #692: a forge hand stays open and takes the same keys while the hero is down.
		const open = this.downed && Boolean(levels?.levels && levels.choice);
		const defer = this.downed && (!this.levelup.hidden || this.forgeBusy());
		const line = $('hud-down-offer');
		if (line) {
			const text = open ? 'Пока лежишь, выбирай карты · 1–3'
				: pending > 0 ? `Выбор улучшения ждёт подъёма · ещё ${pending} в очереди` : 'Выбор улучшения ждёт подъёма';
			const show = open || defer;
			if (line.hidden !== !show) line.hidden = !show;
			if (show && line.textContent !== text) line.textContent = text;
		}
		if (defer === !!this.offerDefer) return;
		this.offerDefer = defer;
		if (defer && this.levelup.contains?.(document.activeElement)) {
			const next = [$('spectate-prev'), $('hud-pause')].find((n) => n && !n.closest('[hidden]') && n.getClientRects?.().length);
			if (next) next.focus({ preventScroll: true }); else document.activeElement?.blur?.();
		}
		this.levelup.classList.toggle('defer', defer);
		if (this.forge && !this.forgeDownPause !== !defer) { this.forgeDownPause = defer; this.holdForgeClock(); }
		const live = $('offer-live');
		if (live) live.textContent = defer ? 'Выбор улучшения отложен до подъёма' : this.levelup.hidden ? '' : 'Выбор улучшения снова доступен';
		if (!defer && !this.levelup.hidden) { this.placeOffer(true); this.levelupMore(); }
	}

	offerDeferred() { return !!this.offerDefer; }
	// The panel (or the forge result) is on the screen and takes the card keys.
	offerOpen() { return (!this.levelup.hidden || this.forgeBusy()) && !this.offerDefer; }

	// #190: «▾ ещё ниже» at the lower edge while part of the offer is below the fold.
	levelupMore() {
		const p = this.levelup;
		p.classList.toggle('more', !p.hidden && p.scrollTop + p.clientHeight < p.scrollHeight - 2);
	}

	resetHud() {
		this.cache = Object.create(null);
		$('hud-weapons').textContent = '';
		this.weaponRow = null;
		for (const box of [$('hud-weapons'), $('hud-relics')]) {
			clearTimeout(box.flashTimer);
			box.classList.remove('duo-flash');
		}
		$('hud-passives').textContent = '';
		$('hud-relics').textContent = '';
		$('hud-relics').hidden = true;
		$('hud-allies').textContent = '';
		$('hud-embers').hidden = true;
		$('hud-evo').hidden = true;
		$('hud-evo').textContent = '';
		$('hud-boss').hidden = true;
		this.placeBoss(false);
		this.placeToasts();
		$('hud-down').hidden = true;
		this.downed = false; this.offerDefer = false; this.levelup.classList.remove('defer');
		if ($('hud-down-offer')) $('hud-down-offer').hidden = true;
		$('hud-spectate').hidden = true;
		$('spectate-self').hidden = true;
		$('spectate-name').textContent = '';
		$('hud-outposts').hidden = true;
		$('hud-trophy').hidden = true;
		$('hud-horde-status').hidden = true;
		$('hud-horde-boss').hidden = true;
		$('banner').hidden = true;
	}

	setBossName(name) {
		this.set('hud-boss-title', 'text', name || 'Босс');
		this.set('hud-boss-phase', 'text', '');
		this.set('hud-boss-phase', 'hidden', true);
	}
}

// Player marker: hero portrait in the player's colour, or the old colour dot until the atlas loads.
function heroMark(hero, color) {
	const url = hero && sprites.ready ? sprites.portrait(hero, color) : null;
	if (url) {
		const img = el('img', 'portrait portrait-sm');
		img.alt = '';
		img.src = url;
		return img;
	}
	const dot = el('span', 'dot');
	dot.style.background = color;
	dot.style.color = color;
	return dot;
}

// «♦×6 +30%»: ember icon, how many were taken and what they add up to.
function emberText(id, n) {
	const E = EMBERS[id];
	const v = E.value * n;
	const total = E.stat === 'maxHp' ? `+${Math.round(v)}` : `${v < 0 ? '−' : '+'}${Math.round(Math.abs(v) * 100)}%`;
	return [`×${n} ${total}`, `${E.name} ×${n}: ${E.desc.replace(/^[+−-]?[\d.,]+%?/, total)}`];
}

// HUD hint of a weapon slot: says it is a weapon, so a shield-like icon (Ward) is not taken for armour.
function weaponTitle(id) {
	const W = weaponDef(id);
	if (!W) return id;
	const d = W.desc.replace(/^Оружие:\s*/, '');
	return `${W.name} — оружие. ${d[0].toUpperCase()}${d.slice(1)}`;
}

const FREED_SLOT_MS = 30000;
// #334: `duo-flash` runs 0.9 s (style.css); the class leaves right after so a rebuilt icon does not start at ×1.5 again.
export const WEAPON_FLASH_MS = 1000;
// #334: the weapon row is rebuilt only when what it shows changes. A duo's 4th field is live state (the «Планетарий»
// sparks still on the orbit, for the renderer) and changes on every shot, so it is left out of the key.
export function weaponRowKey(w, freed) {
	return JSON.stringify(w.map((x) => (DUOS[x[0]] ? [x[0], x[1], x[2], 0, ...x.slice(4)] : x))) + (freed ? '+' : '');
}
const fmtDps = (n) => (n >= 10000 ? `${Math.round(n / 1000)} тыс.` : String(Math.round(n)));
export { fmtDps };
// #147: «Громовой разрез: 640 урона/с — было 410 (+56%)»; without a «before» (too early to measure) only the duo's dps.
export function duoReportText(name, before, after) {
	if (!Number.isFinite(before) || before <= 0) return `${name}: ${fmtDps(after)} урона/с`;
	const pct = Math.round((after / before - 1) * 100);
	return `${name}: ${fmtDps(after)} урона/с — было ${fmtDps(before)} (${pct >= 0 ? '+' : '−'}${Math.abs(pct)}%)`;
}

// #207: a pixel icon from /sprites/ instead of the font symbol; the symbol stays as alt text and comes back if the PNG fails.
function spriteIcon(box, sprite) {
	if (!sprite) return box;
	const symbol = box.textContent;
	const img = document.createElement('img');
	img.className = 'px-icon';
	img.src = '/sprites/' + sprite;
	img.alt = symbol;
	img.onerror = () => img.replaceWith(symbol);
	box.textContent = '';
	box.appendChild(img);
	return box;
}

// Соседняя подпись уже называет картинку. Скрываем также запасной символ.
function decorativeAtlasIcon(box, kind, id, sprite) {
	box.ariaHidden = 'true';
	return atlasIcon(box, kind, id, sprite);
}

export function inlineIcon(kind, id, symbol) {
	return decorativeAtlasIcon(el('span', 'px-inline', symbol), kind, id);
}

// #151 wave 2: «Против: …» on item cards — an enemy kind, or a situation.
const COUNTER_NAMES = { crowd: 'толпы', down: 'падений', boss: 'Владыки и боссов' };
function counterName(id) {
	return COUNTER_NAMES[id] ?? ENEMIES[id]?.name ?? id;
}

const iconDefinitions = { weapon: WEAPONS, passive: PASSIVES, item: RELICS, duo: DUOS, evo: EVOS, role: ROLES, affinity: AFFINITY, ember: EMBERS };

export function atlasIcon(box, kind, id, sprite = null) {
	// Upgrades, reforges and slots use the weapon family even for a finished recipe.
	if (kind === 'weapon') kind = DUOS[id] ? 'duo' : EVOS[id] ? 'evo' : kind;
	if (kind === 'duo') sprite ??= DUOS[id]?.sprite;
	const cell = iconCell(kind, id);
	if (cell < 0) return spriteIcon(box, sprite);
	const symbol = box.textContent;
	const pic = document.createElement('span');
	pic.className = 'px-atlas';
	pic.role = 'img';
	pic.ariaLabel = iconDefinitions[kind]?.[id]?.name ?? symbol;
	if (pic.style) Object.assign(pic.style, iconCellStyle(cell)); // minimal DOM stubs have no style
	pic.textContent = symbol;
	box.textContent = '';
	box.appendChild(pic);
	return box;
}
if (typeof Image === 'function' && typeof document !== 'undefined' && document.documentElement) {
	const atlas = new Image();
	atlas.onload = () => {
		// During an update a stale strip would give every slot the wrong offset.
		if (atlas.naturalWidth === ICON_ORDER.length * 32 && atlas.naturalHeight === 32) document.documentElement.classList.add('icons-ready');
	};
	atlas.src = ICON_ATLAS_FILE;
}

function fillIcons(box, items, slots, slotsTitle) {
	box.textContent = '';
	if (slots) {
		const s = el('span', 'hud-slots', slots);
		s.title = slotsTitle;
		box.appendChild(s);
	}
	for (const [icon, lvl, title, cls, badge, sprite] of items) {
		const slot = el('div', cls ? `hud-icon ${cls}` : 'hud-icon', icon);
		const d = Array.isArray(sprite) ? atlasIcon(slot, sprite[0], sprite[1]) : spriteIcon(slot, sprite);
		d.title = title;
		d.appendChild(el('b', '', String(lvl)));
		if (badge) d.appendChild(atlasIcon(el('i', 'hud-role', ROLES[badge].icon), 'role', badge));
		box.appendChild(d);
	}
}

// Thin lines between owned weapons that form a duo: dim, pulsing at 2 + 2, glowing at 3 + 3.
// v24: with four partners per weapon only the two best pairs (highest lower level) get a line.
// #308: when the slot row wraps (phones) a line would run across the icons in between; there both slots of a pair get
// a frame in the same state and a shared pair number instead. One row keeps the line as before.
function drawDuoLinks(box, w) {
	// Called again on a resize: drop the previous lines and marks.
	for (const old of box.querySelectorAll('.duo-link, .duo-peer-mark')) old.remove();
	for (const peer of box.querySelectorAll('.duo-peer')) peer.classList.remove('duo-peer', 'ready', 'warm');
	const icons = [...box.querySelectorAll('.hud-icon')];
	const pairs = [];
	for (let i = 0; i < w.length; i++) {
		for (let j = i + 1; j < w.length; j++) {
			// A weapon carrying an imprint (5th field, Кузня) joins no duo.
			if (w[i][4] || w[j][4] || DUOS[w[i][0]] || DUOS[w[j][0]] || !DUO_BY_PAIR[duoKey(w[i][0], w[j][0])]) continue;
			pairs.push([i, j, Math.min(w[i][1], w[j][1]), w[i][1] + w[j][1]]);
		}
	}
	pairs.sort((x, y) => y[2] - x[2] || y[3] - x[3]);
	const wrapped = new Set(icons.map((n) => n.offsetTop)).size > 1;
	pairs.slice(0, 2).forEach(([i, j], k) => {
		const a = icons[i], b = icons[j];
		if (!a || !b) return;
		const lo = Math.min(w[i][1], w[j][1]);
		const state = lo >= 3 ? 'ready' : lo >= 2 ? 'warm' : '';
		const name = DUOS[DUO_BY_PAIR[duoKey(w[i][0], w[j][0])]].name;
		if (wrapped) {
			for (const node of [a, b]) {
				node.classList.add('duo-peer');
				if (state) node.classList.add(state);
				const mark = node.querySelector('.duo-peer-mark');
				// A slot in both best pairs lists both numbers.
				if (mark) mark.textContent += '·' + (k + 1);
				else {
					const m = el('i', 'duo-peer-mark', String(k + 1));
					m.setAttribute('aria-hidden', 'true');
					node.appendChild(m);
				}
				if (!node.title.includes(`Связка: ${name}`)) node.title += `\nСвязка: ${name}`;
			}
			return;
		}
		const ax = a.offsetLeft + a.offsetWidth / 2, ay = a.offsetTop + a.offsetHeight + 3;
		const bx = b.offsetLeft + b.offsetWidth / 2, by = b.offsetTop + b.offsetHeight + 3;
		const len = Math.hypot(bx - ax, by - ay);
		const line = el('i', 'duo-link' + (state ? ' ' + state : ''));
		line.style.left = ax + 'px';
		line.style.top = ay + 'px';
		line.style.width = len + 'px';
		line.style.transform = `rotate(${Math.atan2(by - ay, bx - ax)}rad)`;
		line.title = name;
		box.appendChild(line);
	});
}
