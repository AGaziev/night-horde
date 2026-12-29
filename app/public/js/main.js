import { dailyLabel } from '/shared/daily.js';
import { BANNER, peakWarnBanner } from '/shared/banner-queue.js';
import { rememberDaily } from './daily-records.js';
import { routeMessage } from '/shared/living-routes.js';
import { setupLiving } from './living-ui.js';
import { HEROES, HERO_VERBS, ITEMS, ELITE_AFFIXES, DUOS, EVOS, PEAK_WARN, ALTAR_DEALS, MODES, DEFAULT_MODE, modeOf, livingModeLabel, START_HEROES, mergeAchStats, unlockedHeroes, unlockProgress, OVERCLOCKS, WEAPONS, AFFINITY, RELICS, RELIC_HORN, FINALE } from '/shared/content.js';
import { MAPS, DEFAULT_MAP, mapOf } from '/shared/maps.js';
import { Net } from './net.js';
import { Input, isVisualRadio, secondFingerTaps } from './input.js';
import { Game, P } from './game.js';
import { Renderer } from './render.js';
import { UI, atlasIcon, rememberDuo, rememberDuos, knownDuos, fmtTime, reforgeMessage, duoReportText, heroVerbLine } from './ui.js';
import { Speech, speechEnabled, speechRevision } from './speech.js';
import { Sound } from './audio.js';
import { cardText, cardImage } from './results.js';
import { setupRunHistory } from './run-history.js';
import { setupResultsStay } from './results-stay.js';
import { setupFeedback } from './feedback.js';
import { setupCombinations } from './combinations.js';
import { setupLobbyInvites } from './lobby-invites.js';
import { cosmeticOwned, sanitizeCosmetic } from '/shared/cosmetics.js';
import { renderHats, hatTag, renderHatCard, signMark } from './hats.js';
import { setupCamp } from './camp.js';
import { loadCampArt } from './camp-art.js';
import { setupTips } from './camp-tips.js';
import { sprites, campAssets, campHeroes } from './sprites.js';
import { followSpriteGroups } from './sprite-preload.js';
import { SHEETS } from '/shared/ogranka.js';
import { HATS, hatOwned, sanitizeHat, signNotice, allHatsStats } from '/shared/hats.js';
import { setupChat } from './chat.js';
import { setupShop, decorateName, renderOgBlock } from './shop.js';
import { setupCircle } from './circle.js';
import { ChatBubbles } from './chat-bubbles.js';
import { setupHeroStories } from './hero-stories.js';
import { setupEvolutionReels } from './evolution-reels.js';
import { setupSandbox } from './sandbox.js';
import { HORDE_RULESET, HORDE_SECONDS } from '/shared/horde-content.js';
import { HordeUI } from './horde-ui.js';
import { bossPicker, bossSheets, drawBossGear, drawBossFields, drawBossCompanions, drawBossSwarm } from './boss-items.js';
import { EvolutionPanel } from './evolution-moment.js';
import { SmithyUI } from './smithy.js';
import { SMITHY_CURSED_WIN } from '/shared/smithy.js';
import { VISUAL_KEY, loadVisual, saveVisual, syncVisual } from './visual.js';
import { TeamMarks } from './team-marks.js';
import { setupDiag } from './diag.js';
import { itemButtonState } from './item-button.js';
import { MARK_BY_CODE } from '/shared/marks.js';

const $ = (id) => document.getElementById(id);
const store = {
	get(k) { try { return localStorage.getItem(k); } catch { return null; } },
	set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
};

// The small sheets load independently of the main atlas. Never tint their finished rows.
const skins = Object.fromEntries(Object.entries(SHEETS).filter(([id]) => id.startsWith('skin_'))
	.map(([id, s]) => [id, { ...s, file: 'ogranka/' + s.file, anchor: [16, 16] }]));
sprites.loadMany(skins, Object.keys(skins)).then(missing => {
	if (missing.length) sprites.retry(skins, 0, missing);
});

const net = new Net();
followSpriteGroups(net, sprites);
const ui = new UI();
const runHistory = setupRunHistory();
const feedback = setupFeedback(() => net.sid);
setupCombinations();
const heroStories = setupHeroStories(document, () => !!state.lobby?.smithy, () => !!state.lobby?.forgeItems, () => !!state.lobby?.forgeLevels);
const lobbyInvites = setupLobbyInvites(net, (msg) => ui.toast(msg, 'info'));
// Room chat: keys go to its field only while it has focus (input.js isTyping), so the hero keeps its controls.
const chat = setupChat({ net, onLive: m => speech.receive(m), onRoom: code => speech.join(code), decorate: (name, wear) => decorateName(name, wear) });
// #144: run messages also pop as bubbles over the author's hero (the panel keeps the history).
net.on('chat', (msg) => { chat.receive(msg); chatBubbles.receive(msg); if (ui.screen === 'lobby') camp.chat(msg); });
net.on('chat-err', (msg) => chat.error(msg));
// In the lobby the chat, menu and sign picker share the portrait area. Keep drafts when switching.
$('camp-menu')?.addEventListener('click', () => chat.close());
const game = new Game(net);
const canvas = $('game');
const renderer = new Renderer(canvas);
renderer.bossGear = drawBossGear;
renderer.bossFields = drawBossFields;
renderer.bossCompanions = drawBossCompanions;
renderer.bossSwarm = drawBossSwarm;
const bossPick = bossPicker(net, game);
sprites.loadMany(bossSheets, Object.keys(bossSheets).filter(id => id !== 'bi_icons')).then(missing => {
	if (missing.length) sprites.retry(bossSheets, 0, missing);
});
for (const event of ['start', 'over', 'lobby']) net.on(event, () => bossPick.show(null));
net.on('status', msg => { if (!msg.connected) bossPick.show(null); });
net.on('boss-hand', msg => {
	if (!game.running) return;
	bossPick.show(msg.hand);
	if (game.smithy?.paths) ui.smithy.sync();
});
const input = new Input(canvas, $('joystick'));
const sound = new Sound();
game.sound = sound;
ui.smithy = new SmithyUI({ game, net, sound });
ui.smithy.evolution = new EvolutionPanel(document, msg => net.send(msg));
input.onEvolution = event => !chat.isOpen() && !game.menuPause && ui.smithy.evolution.key(event);
const chatBubbles = new ChatBubbles({ game, onEvent: (kind, pid) => sound.chat(kind, game, pid) });
input.onDash = () => game.requestDash(input);
input.onDashRelease = () => game.releaseDash();
net.on('status', ({connected}) => { if (!connected) input.reset(); });
// #398: in a group the run goes on under the offer, and Space on a focused card dashes (cards: click, Enter, digits).
input.spaceOnCards = () => !game.frozen && !!game.offer;
net.on('dash', msg => game.acceptDash(msg));
net.on('dash-hold', msg => game.confirmDashHold(msg));
$('hud-dash').addEventListener('pointerdown', e => {
	if (e.pointerType === 'mouse' && e.button !== 0) return;
	e.preventDefault(); e.stopPropagation();
	e.currentTarget.setPointerCapture(e.pointerId);
	input.pressDash(e.pointerId);
});
for (const type of ['pointerup','pointercancel','lostpointercapture']) {
	$('hud-dash').addEventListener(type, e => input.releaseDash(e.pointerId));
}
$('hud-dash').addEventListener('click', e => { if (e.detail === 0) input.onDash(); });
// #151: the active item — key F and the button next to the dash (touch / mouse / keyboard activation).
input.onUse = () => game.useRelic();
$('hud-item').addEventListener('pointerdown', e => {
	if (e.pointerType === 'mouse' && e.button !== 0) return;
	e.preventDefault(); e.stopPropagation(); input.onUse();
});
$('hud-item').addEventListener('click', e => { if (e.detail === 0) input.onUse(); });
input.onSpectate = dir => game.spectateStep(dir);
input.onReturnCamera = () => game.returnToBody();
// #16: on a phone the first tap on the field closes the open chat and its keyboard instead of steering the hero.
input.onSurfaceDown = (e) => {
	// #208 wave 2: caught in «Капкан», a tap on the left / right half of the field tugs at the chain (alternate them).
	if (e && game.myTrap()) {
		game.tug(e.clientX < innerWidth / 2 ? -1 : 1);
		return true;
	}
	if (!chat.isOpen()) return false;
	chat.close();
	return true;
};
secondFingerTaps($('levelup'));
// #22 quick team commands: buttons over the dash and keys Z / C / V.
const teamMarks = new TeamMarks({ root: $('hud-marks'), live: $('hud-marks-live'), game, net, onReply: (text) => chat.say(text) });
input.markKeys = MARK_BY_CODE;
input.onMark = kind => { if (ui.screen === 'game') teamMarks.send(kind); };
// X answers a fresh teammate mark even over open cards (the cards and their epoch stay); with nothing to answer it skips.
input.onReply = () => ui.screen === 'game' && teamMarks.answer();
for (const [id, dir] of [['spectate-prev', -1], ['spectate-next', 1]]) {
	// Blur so a focused button does not keep Space (dash) or arrows after the hero gets up.
	$(id).addEventListener('click', e => { game.spectateStep(dir); if (e.detail !== 0) e.currentTarget.blur(); });
}
$('spectate-self').addEventListener('click', e => { game.returnToBody(); if (e.detail !== 0) e.currentTarget.blur(); });
const hordeUI = new HordeUI({ game, net, renderer, canvas, ui });
ui.signMark = signMark;
ui.hatTag = hatTag; // #138
game.visual = loadVisual();

// Hero unlocks live in this browser: totals of per-run stats the server sends in `over`.
// ?unlockall=1 opens everyone (debug, remembered); ?unlockall=0 turns it off.
const params = new URLSearchParams(location.search);
setupDiag(params); // #16: phone check overlay, only with ?diag=1
if (params.has('unlockall')) store.set('nh.unlockall', params.get('unlockall') === '1' ? '1' : '');
const unlockAll = store.get('nh.unlockall') === '1';
const readJson = (k) => { try { return JSON.parse(store.get(k) || '{}') || {}; } catch { return {}; } };
const initialStats = readJson('nh.ach');
const ach = { stats: initialStats };
const unlocked = () => new Set(unlockAll ? Object.keys(HEROES) : unlockedHeroes(ach.stats));
const savedHero = store.get('nh.hero');
// #596: keep the legacy cos in join/create, but never change the saved guest or portal choice.
const cosOpen = (id) => !id || unlockAll || cosmeticOwned(ach.stats, id);
const savedCos = sanitizeCosmetic(store.get('nh.cos'));
// #138: chosen achievement sign.
const hatOpen = (id) => !id || unlockAll || hatOwned(ach.stats, id);
const savedHat = sanitizeHat(store.get('nh.hat'));

const state = {
	me: null,
	name: '',
	hero: HEROES[savedHero] && unlocked().has(savedHero) ? savedHero : START_HEROES[0],
	mode: MODES[store.get('nh.mode')] ? store.get('nh.mode') : DEFAULT_MODE,
	cos: cosOpen(savedCos) ? savedCos : null,
	hat: hatOpen(savedHat) ? savedHat : null,
	map: MAPS[store.get('nh.map')] ? store.get('nh.map') : DEFAULT_MAP,
	lobby: null,
	host: null,
	myReady: false,
	urlRoom: (new URLSearchParams(location.search).get('room') || '').trim().toUpperCase(),
	// v22: srv — the server keeps this player's progress (portal user, storage on); board — weekly records are on.
	srv: false,
	board: false,
	migSent: false,
};

const live = setupLiving({ net, game, ui, sound, state, unlocked, ach });
ui.liveUI = live;
net.on('living', live.accept);

// #139 «Лавка Свечника»: the wallet (server for a portal user, this browser for a guest), the shop and the worn items.
const shop = setupShop({ net, store, sound, toast: (text, kind) => ui.toast(text, kind), getName: () => state.name, inRun: () => ui.screen === 'game' || ui.screen === 'late', inCircle: () => circle?.inCircle() ?? false });
// #432 «Круг у костра»: the board and the circle of bundles in the lobby.
const circle = setupCircle({ net, shop, sound, me: () => state.me, getName: () => state.name });
net.on('opened', (msg) => shop.opened(msg));
// #453 «Ночной лагерь»: the lobby scene. Codex's interface art and the sitting poses come by key from ui_key.json.
const campArt = loadCampArt({ sprites, assets: campAssets }).catch(() => null);
const camp = setupCamp({ onShop: id => shop.open(id ? 'shelf' : 'counter', id), onPickToggle: togglePick, onPickClose: closePick, art: campArt });
setupTips();

// #645. Decode only the embedded lobby before first contact (including automatic rejoin).
// No pending room snapshot, screen switch or combat atlas in this promise.
async function prepareCamp() {
	if (!campAssets) return;
	// A broken url() is still a valid CSS value. Keep camp.css's independent art
	// unless a full sheet decodes at its native size within the startup budget.
	let preparing = true;
	const backgrounds = [
		['ground', 'ground.png', 256, 256],
		['campfire', 'campfire.png', 192, 48],
		['stump', 'camp-stump.png', 34, 12],
	].map(async ([name, file, width, height]) => {
		const url = campAssets.images[file];
		if (!url?.startsWith('data:image/png;base64,')) return;
		const image = new Image();
		image.src = url;
		await image.decode();
		if (preparing && image.naturalWidth === width && image.naturalHeight === height) {
			document.documentElement.style.setProperty('--camp-' + name, 'url(' + url + ')');
		}
	});
	for (const id of Object.keys(HATS)) {
		const url = campAssets.images['hat_' + id + '.png'];
		if (url) document.documentElement.style.setProperty('--hat_' + id, 'url(' + url + ')');
	}
	const fonts = [500, 700].map(async weight => document.fonts.load(weight + ' 16px "Alegreya SC"', 'Лобби ABC'));
	let timer;
	await Promise.race([
		Promise.allSettled([campHeroes, campArt, ...fonts, ...backgrounds]),
		new Promise(resolve => { timer = setTimeout(resolve, 400); }),
	]);
	preparing = false;
	clearTimeout(timer);
}
const campPrepared = prepareCamp().catch(() => {});

// The sign picker opens from the first socket of the own closeup and closes by its ×, Esc or a tap outside; the focus
// goes back to the socket (the closeup stays as it was).
function togglePick(anchor) {
	const pick = $('camp-pick');
	if (!pick.hidden) return closePick(true);
	chat.close();
	pick.hidden = false;
	anchor?.setAttribute('aria-expanded', 'true');
	pick.scrollTop = 0;
	const selected = pick.querySelector('[aria-checked="true"]') ?? $('camp-pick-close');
	selected.focus({ preventScroll: true });
	selected.scrollIntoView({ block: 'nearest' });
}
function closePick(back) {
	const pick = $('camp-pick');
	if (pick.hidden) return;
	pick.hidden = true;
	const socket = document.querySelector('.camp-socket[data-slot="hat"]');
	socket?.setAttribute('aria-expanded', 'false');
	if (back) socket?.focus({ preventScroll: true });
}
$('camp-pick-close').addEventListener('click', () => closePick(true));
document.addEventListener('pointerdown', (e) => {
	const pick = $('camp-pick');
	if (!pick.hidden && !pick.contains(e.target) && !e.target.closest?.('.camp-socket[data-slot="hat"], .camp-rule')) closePick(false);
});
document.addEventListener('keydown', (e) => {
	// A note with a rule over the picker closes first (camp.js), the picker on the next Esc.
	if (e.key === 'Escape' && !$('camp-pick').hidden && !document.querySelector('.camp-rule:not([hidden])')) {
		e.stopImmediatePropagation();
		closePick(true);
	}
}, true);
ui.wearLine = (name, wear, line) => decorateName(name, wear, line);
ui.ogBlock = (root, msg) => {
	const view = msg.ogView;
	const key = String(msg.runId ?? '') + ':' + (view?.og?.n ?? '');
	// The results are redrawn on resize: the block keeps its animation and sound to the first show.
	if (root.dataset.run === key && !root.hidden) return;
	root.dataset.run = key;
	renderOgBlock(root, view?.og, { balance: view?.balance ?? null, bud: view?.bud ?? null, day: shop.day(),
		smithy: !!msg.card?.players?.some(p => p.smithy), forgeItems: !!msg.card?.players?.some(p => p.smithy?.items),
		onShop: () => shop.open('counter'), sound });
};

const campStory = document.querySelector('.camp-cu-story');
campStory.addEventListener('click', () => heroStories.open(campStory.dataset.heroStory));

// Native dialogs keep focus inside the active section and restore it to its button.
const campPages = [...document.querySelectorAll('.camp-pages button')].map(button => {
	const dialog = $(button.getAttribute('aria-controls'));
	button.addEventListener('click', () => dialog.showModal());
	return { button, dialog, section: dialog.querySelector('section') };
});

const sandbox = setupSandbox({ net, sound, me: () => state.me, hud: ui.hud, notify: (text) => ui.toast(text, 'info') });
const evolutionReels = setupEvolutionReels({ ownHero: () => state.hero, canTry: () => !!state.lobby?.forgeLevels, onTry: sandbox.open });

function syncCampPages(leaving = false) {
	if (leaving) evolutionReels.close();
	else evolutionReels.refresh();
	for (const { button, dialog, section } of campPages) {
		button.hidden = section.hidden;
		if (dialog.open && (leaving || button.hidden)) {
			// The matrix is a separate modal above the book. Close it before restoring focus.
			if (dialog.id === 'camp-book-dialog') $('combination-matrix').close();
			dialog.close();
		}
	}
}

function stopGame() {
	ui.clearReforgeReceipts();
	if (game.smithy) ui.smithy.stop();
	input.onSmithy = null;
	game.forgePause = null;
	game.stop();
}

function goMenu() {
	sandbox.end();
	resultsStay.reset();
	live.reset();
	syncCampPages(true);
	camp.reset();
	lobbyInvites.update(null);
	circle.leave();
	chat.join(null);
	chatBubbles.setRoom(null);
	heroStories.close();
	stopGame();
	hordeUI.stop();
	input.setEnabled(false);
	state.lobby = null;
	shop.setSmithy(net.smithy, net.forgeItems);
	ui.show('menu');
	$('horde-exit').hidden = true;
	sound.setMode('menu');
	net.send({ t: 'list' });
	if (state.board) net.send({ t: 'top' });
}

function goGame() {
	syncCampPages(true);
	lobbyInvites.update(null);
	runHistory.close();
	heroStories.close();
	if (ui.screen !== 'game') {
		ui.resetHud();
		ui.show('game');
		// #477: the host can start while a guest is choosing a sign. Dismiss the note and picker
		// after the lobby is hidden so their focus return cannot take the keys from the game.
		if (!$('camp-pick').hidden) {
			document.querySelector('.camp-rule:not([hidden]) .camp-rule-close')?.click();
			closePick(false);
		}
	}
	input.setEnabled(!game.isDirector() && !game.menuPause);
	sound.setMode('game');
}

function joinRoom(code) {
	code = String(code || '').trim().toUpperCase();
	if (!code) {
		ui.toast('Введите код комнаты');
		return;
	}
	state.resumeRoom = null;
	net.send({ t: 'join', code, hero: state.hero, heroes: [...unlocked()], cos: state.cos, hat: state.hat, ach: ach.stats, wear: shop.wear() });
}

function joinInvitedRoom(currentCode) {
	const code = state.urlRoom;
	if (!code) return;
	state.urlRoom = '';
	const url = new URL(location.href);
	url.searchParams.delete('room');
	history.replaceState(history.state, '', url);
	if (code !== currentCode) joinRoom(code);
}

let rescueHint = '';
function announceRescue() {
	const rescue = game.rescueState();
	const hint = rescue?.kind === 1 ? 'Можно быстро поднять союзника'
		: rescue?.kind === 2 ? 'Быстрый подъём. Оставайтесь рядом'
		: rescue?.kind === 3 ? 'Союзник спасён' : '';
	if (hint !== rescueHint) {
		rescueHint = hint;
		$('hud-rescue-live').textContent = hint;
	}
}

// Network events

net.on('status', ({ connected, transport, replaced }) => {
	if (!connected) game.clearRescue();
	if (!connected && game.smithy) ui.smithy.stop();
	hordeUI.connection();
	chat.connection(connected);
	if (!connected) speech.connect(null);
	ui.setNet(transport, net.ping, connected);
	ui.setConnecting(!connected && !replaced);
	if (replaced) $('session-replaced').showModal();
});
net.on('ping', (ping) => ui.setNet(net.transport, ping, net.connected));

function finishLegacyReforgeSync(pid) {
	game.restoreLegacyReforges = false;
	for (const slot of ['nh.lastForge', 'nh.lastReforgeEvent']) {
		const key = slot + '.' + pid;
		// После восстановления без награды следующий живой результат точно новый.
		if (game.reforgeReceipt(slot).seen && game.reforgeReceipt(key).seen === null) {
			game.saveReforgeReceipt(key, { seen: '' });
		}
	}
}
// Room.resync присылает историю чата после личных наград. Дальше приходят уже новые результаты.
net.on('chat', msg => { if (game.restoreLegacyReforges && Array.isArray(msg.log)) finishLegacyReforgeSync(game.me); });
net.on('welcome', (msg) => {
	game.restoreLegacyReforges = !!msg.room;
	if (!msg.room) finishLegacyReforgeSync(msg.pid);
	ui.clearReforgeReceipts();
	if (game.me !== msg.pid && ui.forgeBusy()) {
		ui.hideOffer(); // сбрасывает таймер и выбор, ожидавший за чужой карточкой
	}
	net.smithy = msg.smithy === true;
	net.forgeItems = msg.forgeItems === true;
	net.forgeLevels = msg.forgeLevels === true;
	if (!msg.room) shop.setSmithy(net.smithy, net.forgeItems);
	$('menu-combinations').textContent = net.smithy ? 'Связки для «Орды» и испытания дня' : 'Комбинации оружия';
	$('combination-title').textContent = net.smithy ? 'Связки · «Орда» и испытание дня' : 'Комбинации оружия';
	speech.connect(msg.voiceKey, net.transport === 'SSE');
	state.me = msg.pid;
	state.resumeRoom = msg.room;
	chat.setMe(msg.pid);
	chat.join(msg.room ?? null);
	chatBubbles.setRoom(msg.room ?? null);
	game.me = msg.pid;
	state.name = msg.name || state.name;
	const wanted = store.get('nh.name');
	if (wanted && wanted !== state.name) {
		net.send({ t: 'name', name: wanted });
		state.name = wanted;
	}
	$('menu-name').value = state.name;
	if (msg.room) return; // the server resends lobby/start for the room
	if (ui.screen === 'game' || ui.screen === 'lobby' || ui.screen === 'late' || ui.screen === 'over') {
		ui.toast('Связь с комнатой потеряна', 'info');
	}
	goMenu();
	joinInvitedRoom();
});

net.on('signNotice', ({ text }) => ui.toast(text, 'info'));

// v22: progress from the server. The first time the browser hands over its own totals once (the server keeps the
// bigger of both); afterwards the server's totals replace the local ones, localStorage is only a cache.
net.on('prog', (msg) => {
	shop.prog(msg);
	// A portal account can still be waiting for its record. Never use its browser cache as a guest.
	if ((!net.portal || !msg.board) && !store.get('nh.signsSeen')) {
		store.set('nh.signsSeen', '1');
		const note = signNotice(ach.stats, state.hat);
		if (note) ui.toast(note, 'info');
	}
	const boardWas = state.board;
	state.board = msg.board === true;
	ui.setBoard(state.board);
	if (state.board && !boardWas && ui.screen === 'menu') net.send({ t: 'top' });
	if (!msg.srv || !msg.ach) return;
	state.cos = sanitizeCosmetic(msg.cos);
	if (!msg.mig) {
		if (!state.migSent) {
			state.migSent = true;
			// A run may have ended while the record was loading. Keep its new openings out of the notice.
			const beforeRun = initialStats !== ach.stats ? initialStats : undefined;
			net.send({ t: 'mig', ach: ach.stats, duos: [...knownDuos()], hat: savedHat, beforeRun });
		}
		return;
	}
	state.srv = true;
	ach.stats = mergeAchStats({}, msg.ach);
	store.set('nh.ach', JSON.stringify(ach.stats));
	rememberDuos(msg.duos);
	ui.setUnlocks(state.lobby?.ruleset === 'living' ? new Set(Object.keys(HEROES)) : unlocked(), ach.stats);
	ui.setLords(ach.stats.lords);

	// #138: the same hand-over for the hat.
	if (msg.hat == null && state.hat && !state.hatSent) {
		state.hatSent = true;
		net.send({ t: 'hat', id: state.hat });
	} else setHat(sanitizeHat(msg.hat));
	if (msg.signsPending) net.send({ t: 'signNotice' });
	drawHats();
});

function setHat(id) {
	state.hat = id;
	store.set('nh.hat', id ?? '');
}

function drawHats() {
	renderHats($('lobby-hats'), {
		stats: unlockAll ? allHatsStats() : ach.stats, current: state.hat,
		onPick: (id) => {
			// A guest's room takes the choice as is; keep it here at once so the next lobby shows it.
			if (!state.srv) setHat(id);
			net.send({ t: 'hat', id });
		},
		onLocked: (text, b) => ruleNote(b, [text]),
	});
}

net.on('top', (msg) => ui.renderTop(msg));

net.on('rooms', (msg) => {
	ui.renderRooms(msg.rooms, joinRoom);
});

const resultsStay = setupResultsStay({ net, me: () => state.me, enter: enterLobby, setHost: (own) => ui.setOverHost(own), notify: (text) => ui.toast(text, 'info') });

function enterLobby(msg) {
	// #708: the news of the lobby do not take a player off his meadow.
	if (sandbox.lobby(msg)) {
		state.lobby = msg;
		state.host = msg.host;
		return;
	}
	stopGame();
	hordeUI.stop();
	$('horde-exit').hidden = true;
	input.setEnabled(false);
	if (state.lobby && (!!state.lobby.smithy !== !!msg.smithy || !!state.lobby.forgeItems !== !!msg.forgeItems
		|| !!state.lobby.forgeLevels !== !!msg.forgeLevels)) {
		heroStories.close();
		$('combination-matrix').close();
	}
	state.lobby = msg;
	live.lobby(msg);
	shop.setSmithy(msg.smithy, msg.forgeItems);
	state.host = msg.host;
	chat.join(msg.code);
	chatBubbles.setRoom(msg.code);
	ui.showPause(false);
	if (msg.ruleset !== 'living' && MODES[msg.mode] && msg.host === state.me) {
		state.mode = msg.mode;
		store.set('nh.mode', msg.mode);
	}
	// The Daily shows its fixed field: the host's own map choice is remembered only outside it.
	if (msg.ruleset !== 'living' && MAPS[msg.map] && msg.host === state.me && !msg.dailySelected) {
		state.map = msg.map;
		store.set('nh.map', msg.map);
	}
	game.setLobbyPlayers(msg.players);
	if (ui.screen !== 'lobby') ui.show('lobby');
	sound.setMode('lobby');
	state.myReady = ui.renderLobby(msg, state.me);
	lobbyInvites.update(msg, state.me);
	camp.render(msg, state.me);
	circle.lobby(msg);
	syncCampPages();
	const mine = (msg.players || []).find((p) => p.pid === state.me);
	ui.smithy.lobby(!!msg.smithy, mine?.hero, !!msg.forgeItems, !!msg.forgeLevels, !!msg.weaponPaths);
	if (mine && HEROES[mine.hero]) {
		state.hero = mine.hero;
		if (msg.ruleset !== 'living' && !mine.loan) store.set('nh.hero', mine.hero); // #391: a hero for one night is not remembered as the own pick
	}
	if (mine && 'hat' in mine) setHat(sanitizeHat(mine.hat));
	drawHats();
	joinInvitedRoom(msg.code);
}

// A win at dawn holds the field for the burn and the sunrise before the results screen.
const DAWN_HOLD_MS = 3200;
let overTimer = 0;

net.on('start', (msg) => {
	const invitedElsewhere = state.urlRoom && state.urlRoom !== state.resumeRoom;
	state.urlRoom = '';
	clearTimeout(overTimer);
	camp.clearChat();
	if (ui.screen !== 'game') chat.close(); // the run starts with the field free; history stays
	game.forgePause = null;
	const sameRun = game.running && game.mobilityRun === msg.mobilityRun;
	if (game.mobilityRun !== msg.mobilityRun) {
		renderer.verbBars?.clear();
		// Гость может перейти с рассвета прямо в следующий бой. При переподключении id забега сохраняется.
		ui.bannerQueue?.reset();
	}
	game.begin(msg);
	live.begin(msg);
	ui.clearLordHint();
	ui.clearMidnight();
	ui.clearHordeDown();
	chatBubbles.reset();
	hordeUI.begin();
	sandbox.begin(msg);
	const horde = game.ruleset === HORDE_RULESET;
	const len = +msg.len || (horde ? HORDE_SECONDS : modeOf(msg.mode).seconds);
	const mapName = !horde && MAPS[msg.map] && msg.map !== DEFAULT_MAP ? ` · ${mapOf(msg.map).short}` : '';
	ui.modeText = `${horde ? `Орда · ${game.isDirector() ? 'вы за орду' : 'вы герой'}` : modeOf(msg.mode).name}${mapName} · до ${fmtTime(len)}`;
	if (msg.ruleset === 'living') ui.modeText = livingModeLabel(msg) + mapName;
	$('hud-daily').hidden = !msg.daily;
	$('hud-daily').textContent = msg.daily ? dailyLabel(msg.daily) : '';
	$('hud-daily').title = msg.daily?.description ?? '';
	goGame();
	shop.setSmithy(!!game.smithy, game.forgeItems);
	ui.smithy.start();
	if (game.forgeLevels && !sandbox.active) {
		ui.smithy.evolution.prepare(game.meta(game.me).hero);
		net.send({ t: 'evolution-ready' });
	}
	input.onSmithy = sandbox.active ? action => !chat.isOpen() && sandbox.key(action) : game.smithy ? action => !chat.isOpen() && $('snd-panel').hidden && (game.bossHand ? bossPick.pick(action) : ui.smithy.act(action)) : null;
	$('hud-weapons').hidden = $('hud-passives').hidden = !!game.smithy;
	ui.hud.classList.toggle('horde', horde);
	ui.hud.classList.toggle('director', game.isDirector());
	$('horde-exit').hidden = !horde;
	$('horde-exit-hint').textContent = game.isDirector() ? 'Уход завершит матч победой героев' : 'Выход из текущего матча';
	ui.showPause(game.menuPause);
	if (invitedElsewhere) ui.toast('Откройте приглашение после текущего забега.', 'info');
	// #232: one line on the hero's verb at the start of a run (heroes only).
	const hero = game.meta(state.me)?.hero;
	const verb = msg.ruleset !== 'living' && !game.isDirector() ? HERO_VERBS[hero] : null;
	if (verb && !sandbox.active && !sameRun) ui.toast(heroVerbLine(hero, game.smithy, game.forgeLevels), 'hint');
});

net.on('smithy', msg => {
	if (game.running && game.smithy) ui.smithy.receive(msg);
});

net.on('pause', (msg) => {
	if (!game.running || game.ruleset === HORDE_RULESET) return;
	game.setPause(msg.on, msg.menu, msg.smithy);
	ui.syncMidnight(game);
	ui.showPause(game.menuPause);
	bossPick.menu();
	if (game.smithy) ui.smithy.pause();
	input.setEnabled(!game.menuPause);
	ui.pauseForge(game.menuPause); // #81: the result's reading time stands still under the pause menu
	// #112: the offer can release before or after the forge receipt. A hidden tab and a
	// click share one request, including the trip back from the server with the menu state.
	if (msg.on || !game.solo()) game.forgePause = null;
	else if (document.hidden || game.forgePause?.waiting) togglePause(true);
});

function togglePause(on = !game.menuPause) {
	if (ui.screen !== 'game' || !game.solo() || sandbox.active) return;
	const request = { t: 'pause', v: on };
	if (on) {
		if (game.menuPause || game.forgePause?.request) return;
		if (game.forgePause?.blockedUntilVisible && document.hidden) return;
		const forge = ui.forge;
		if ((!ui.levelup.hidden && !forge) || forge?.queued?.choices?.length) return;
		// The player may close the result before the server releases the old offer.
		if (forge || game.forgePause) {
			if (game.frozen) {
				// Only the button persists. For auto-pause we recheck visibility at release.
				if (!document.hidden) game.forgePause = { waiting: true };
				return;
			}
			game.forgePause = { request, wasVisible: !document.hidden };
		}
	}
	net.send(request);
}
// Net.flush reports the original SSE batch. Only its own failure releases the button:
// a late error from another run must not unlock a newer request. Never replay a failed POST.
net.on('send-error', ({ messages }) => {
	if (game.smithy) ui.smithy.failed(messages);
	const request = game.forgePause?.request;
	if (request && messages.includes(request)) {
		// A separate hide may have waited for this POST. Honour it once, never
		// retry the same hidden interval. A confirmed menu already cleared the request.
		const newHide = document.hidden && game.forgePause.wasVisible;
		game.forgePause = { blockedUntilVisible: document.hidden && !newHide };
		if (newHide) togglePause(true);
	}
});
$('hud-pause').addEventListener('click', (e) => {
	if (game.smithyOpen) ui.smithy.act('read');
	else togglePause(true);
	e.currentTarget.blur();
});
$('pause-resume').addEventListener('click', () => togglePause(false));
$('pause-quit').addEventListener('click', () => net.send({ t: 'quit' }));
addEventListener('keydown', (e) => {
	// #81: Enter closes the «Кузня удачи» result wherever the focus is.
	if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat && ui.forgeBusy() && !game.menuPause && !ui.offerDeferred()) {
		e.preventDefault();
		ui.closeForge();
		return;
	}
	if (e.code !== 'Escape' || e.repeat) return;
	// #200: Esc with a HUD hint open only closes it.
	if (ui.closeHudTip()) return;
	// Esc with the sound and visuals panel open only closes it and gives the keys back to the hero.
	if (!$('snd-panel').hidden) {
		toggleSoundPanel(false);
		if ($('snd').contains(document.activeElement)) document.activeElement.blur();
		return;
	}
	// Esc with the chat open closes it and does not pause.
	if (chat.isOpen()) {
		chat.close();
		return;
	}
	if (sandbox.active) {
		sandbox.leave();
		return;
	}
	if (game.smithyOpen) {
		ui.smithy.act('read');
		return;
	}
	// Esc on the pause menu resumes the run; otherwise it closes the «Кузня удачи» result.
	if (ui.forgeBusy() && !game.menuPause) {
		ui.closeForge();
		return;
	}
	togglePause();
});
// A solo run pauses itself when the tab goes to the background.
document.addEventListener('visibilitychange', () => {
	if (document.hidden && !game.menuPause) togglePause(true);
	if (!document.hidden) {
		if (game.forgePause?.request) game.forgePause.wasVisible = true;
		if (game.forgePause?.blockedUntilVisible) game.forgePause.blockedUntilVisible = false;
		ui.forgeTick();
	}
});

// #208: the finale's telegraphs under way, resent after a reconnect (a Midnight with its islands).
net.on('tele', (msg) => game.onTele(msg));

net.on('s', (msg) => {
	// The server resends `start` on reconnect, so stray snapshots outside a run are ignored.
	if (game.running) {
		// После повторного start предыдущего снимка нет: героя могли поднять за время обрыва.
		const wasStanding = game.myRow()?.[P.st] === 0;
		game.onSnapshot(msg);
		if (game.smithy) ui.smithy.sync();
		// A stale solo client may have sent a pause the now cooperative room ignored.
		if (game.forgePause && !game.solo()) game.forgePause = null;
		if (game.ruleset === HORDE_RULESET) ui.syncHordeDown(game);
		else if (!wasStanding && game.myRow()?.[P.st] === 0) ui.dropBanner('down');
		sound.snapshot(game);
		teamMarks.announce();
	}
});

net.on('horde', (msg) => hordeUI.receive(msg));
net.on('horde-resync', (msg) => game.onHordeResync(msg));
net.on('horde-status', (msg) => game.onHordeStatus(msg));
net.on('horde-fx', (msg) => game.onHordeFx(msg));
// #400: the snapshot may precede the report, and the banner runs on the slower render clock.
net.on('down-report', (msg) => {
	if (!game.running || game.ruleset !== HORDE_RULESET || !game.onDownReport(msg)) return;
	const report = game.takeDownReport(), down = ui.hordeDown;
	if (!report?.cause || !down || down.report?.cause) return;
	down.report = report;
	// Complete the current line without restarting its animation or the queue.
	if (ui.bannerQueue?.current?.key === 'down') ui.placeBannerIfShown();
	if (down.banner) ui.toast(`Добил: ${report.cause}${report.detail ? ' · ' + report.detail : ''}`, { down });
});

// #9: joined a running run — draft the catch-up levels on a separate screen, the cards come as usual `lvl`.
net.on('late', (msg) => {
	stopGame();
	hordeUI.stop();
	lobbyInvites.update(null);
	input.setEnabled(false);
	state.lobby = null;
	state.urlRoom = '';
	game.offer = null;
	ui.restoringLateOffer = msg.code === state.resumeRoom;
	// Catch-up choices arrive before Game.begin can clear the previous role.
	if (msg.ruleset === 'living') {
		game.ruleset = 'living';
		game.directorPid = null;
	}
	live.begin(msg);
	ui.show('late');
	ui.renderLate(msg);
	sound.setMode('lobby');
});
// #391: the wanted hero was held in the room; the server gave a free one (borrowed for one night if needed).
net.on('hero-swap', (msg) => {
	if (!HEROES[msg.want] || !HEROES[msg.hero]) return;
	ui.toast(`${HEROES[msg.want].name} занят — вы ${HEROES[msg.hero].name}${msg.loan ? ' · на одну ночь' : ''}`, 'info');
});
// #719: the same player opened this lobby in another tab, which took his place over.
net.on('moved', (msg) => {
	goMenu();
	ui.focusScreen();
	ui.toast(msg.msg, 'info');
});
net.on('late-joined', (msg) => {
	if (msg.pid === state.me) return;
	if (msg.arena) game.forgePause = null; // a brief visit can fall between snapshots
	if (msg.arena && msg.hero) game.registerLook(msg);
	if (msg.arena && msg.hero) Object.assign(game.meta(msg.pid), { name: msg.name, hero: msg.hero, color: msg.color || game.meta(msg.pid).color, cos: sanitizeCosmetic(msg.cos), hat: sanitizeHat(msg.hat) });
	ui.toast(msg.arena ? `${msg.name} вступает в бой (ур. ${msg.level})` : `${msg.name} догоняет отряд`, 'info');
});
// The window closed before the last catch-up card: back to the menu with the reason (the server already let us out).
net.on('late-closed', (msg) => {
	if (ui.screen !== 'late') return;
	goMenu();
	// #116: the focused draft card lives outside screen-late, so show() misses it.
	ui.focusScreen();
	ui.toast(msg.msg || 'Время на подготовку вышло');
});
$('late-leave').addEventListener('click', () => {
	net.send({ t: 'leave' });
	goMenu();
});

net.on('lvl', (msg) => {
	// #9: a latecomer takes its catch-up cards on the draft screen, before the run starts for it.
	const late = ui.screen === 'late';
	if (!late && (!game.running || game.isDirector() || game.smithy)) return;
	// A refused pick or a new offer supersedes the click, even when queued behind the result.
	if (!ui.forge?.shown || msg.choices?.length) game.forgePause = null;
	// #81: the «Кузня удачи» result stays on screen; the next offer waits until it closes.
	if (ui.holdOffer(msg)) return;
	const restored = late && ui.restoringLateOffer;
	ui.restoringLateOffer = false;
	if (msg.closed || !Array.isArray(msg.choices) || !msg.choices.length) {
		game.offer = null;
		ui.hideOffer();
		return;
	}
	game.offer = msg;
	if (late) ui.setLatePicks((msg.pending | 0) + 1);
	if (ui.showOffer(msg) && !restored && msg.choices?.some((c) => c.rar === 3)) sound.legendary();
	if (late) ui.focusScreen();
});

// The authoritative inventory also covers altar swaps and reconnects.
net.on('ps', (msg) => {
	if (!game.running || !msg.levels || !msg.values) return;
	game.passives = msg.levels;
	game.pvals = msg.values;
});

// #40 / #151: the item slots, also after a reconnect or a spent totem; `ready` — server time the active item is ready.
net.on('rel', (msg) => {
	if (!game.running || !Array.isArray(msg.ids)) return;
	const previousReady = game.relicReady;
	game.relics = msg.ids.filter((id) => RELICS[id]);
	game.relicReady = msg.ready && typeof msg.ready === 'object' ? { ...msg.ready } : {};
	game.relicTime = Number.isFinite(msg.time) ? msg.time : 0;
	const id = game.activeRelic();
	// После потери ответа на применение новый срок может оказаться уже в прошлом.
	if (id && (game.relicRemaining(id) > 0 || game.relicReady[id] > previousReady[id])) game.pendingReadyRelic = id;
	else if (id !== game.pendingReadyRelic) game.pendingReadyRelic = null;
});

// #147: 20 s after the own fusion — a banner with the duo's measured dps against what its parts dealt right before it.
net.on('duorep', (msg) => {
	if (!game.running || !DUOS[msg.id] || !Number.isFinite(msg.after)) return;
	ui.banner(duoReportText(DUOS[msg.id].name, msg.before, msg.after), 'banner-report');
});

// v20: embers taken so far, for the HUD.
net.on('emb', (msg) => {
	if (game.running && msg.e && typeof msg.e === 'object') game.embers = msg.e;
});

net.on('over', (msg) => {
	speech.reset();
	game.clearRescue();
	input.setEnabled(false);
	hordeUI.stop();
	$('horde-exit').hidden = true;
	clearTimeout(overTimer);
	if (msg.win && game.dawnSeen && game.running && !game.isDirector()) overTimer = setTimeout(() => showOver(msg), DAWN_HOLD_MS);
	else showOver(msg);
});

// Adds this run's stats to the browser's totals and returns heroes opened by it.
function takeAchievements(msg) {
	if (msg.daily || msg.ruleset === HORDE_RULESET || msg.ruleset === 'living') return [];
	const mine = (Array.isArray(msg.stats) ? msg.stats : []).find((s) => s.pid === state.me);
	// The server resends `over` on reconnect: a run counts once.
	if (!mine?.ach || (msg.runId && store.get('nh.achRun') === msg.runId)) return [];
	if (msg.runId) store.set('nh.achRun', msg.runId);
	const before = unlocked();
	// v22: a portal user gets the server's totals after the run (`tot`), a guest adds the run locally as before.
	ach.stats = mine.tot ? mergeAchStats({}, mine.tot) : mergeAchStats(ach.stats, mine.ach);
	store.set('nh.ach', JSON.stringify(ach.stats));
	ui.setUnlocks(unlocked(), ach.stats);
	ui.setLords(ach.stats.lords);
	net.send({ t: 'heroes', heroes: [...unlocked()] });
	return unlockAll ? [] : [...unlocked()].filter((id) => !before.has(id));
}

// #138: the sign floats down mid-run (the server already put it on for this run): toast, sound and the flash.
net.on('hatOpen', (msg) => {
	const id = sanitizeHat(msg.hat);
	if (!id) return;
	const own = msg.pid === state.me;
	game.meta(msg.pid).hat = id;
	game.meta(msg.pid).hatAt = performance.now();
	ui.toast(own ? `Открыт знак: ${HATS[id].name}!` : `${msg.name} открывает знак «${HATS[id].name}»`, 'info');
	sound.hatOpen(own);
});

// Results: the own new hats with «Надеть», the others' in one line. A run is shown once (the server resends `over`).
function showHats(msg) {
	const list = Array.isArray(msg.stats) ? msg.stats : [];
	const valid = (s) => (Array.isArray(s.hats) ? s.hats.map(sanitizeHat).filter(Boolean) : []);
	const mine = valid(list.find((s) => s.pid === state.me) ?? {});
	const others = list.filter((s) => s.pid !== state.me).flatMap((s) => valid(s).map((hat) => ({ name: s.name, hat })));
	renderHatCard($('over-hats'), {
		mine, others, current: state.hat,
		onWear: (id) => {
			setHat(id);
			net.send({ t: 'hat', id });
		},
	});
	if (mine.length && store.get('nh.hatRun') !== msg.runId) {
		store.set('nh.hatRun', msg.runId ?? '');
		sound.hatOpen(true);
	}
}

function showOver(msg) {
	rememberDaily(null, msg);
	stopGame();
	// The HUD stays under the results; watch buttons must not stay reachable by Tab there.
	$('hud-spectate').hidden = true;
	ui.showPause(false);
	msg.unlockedNow ??= takeAchievements(msg);
	if (msg.ruleset !== 'living') msg.ogView ??= shop.over(msg, state.me);
	if (msg.unlockedNow.length) sound.legendary();
	if (msg.host !== undefined) state.host = msg.host;
	const stats = (Array.isArray(msg.stats) ? msg.stats : []).map((s) => ({ ...s, hat: s.hat ?? game.meta(s.pid).hat, color: s.color || game.meta(s.pid).color }));
	ui.renderOver({ ...msg, stats }, state.me, state.host === state.me);
	live.result(msg);
	showHats(msg);
	feedback.forRun(net.portal ? msg.runId : null);
	ui.show('over');
	const ownWin = msg.ruleset === HORDE_RULESET && msg.directorPid === state.me ? msg.directorWin === true : msg.win;
	sound.setMode('over', ownWin, msg.ruleset !== HORDE_RULESET && msg.grade === 2);
	joinInvitedRoom(state.resumeRoom);
}

net.on('reforge', (msg) => {
	if (!game.running && ui.screen !== 'late') return;
	// #93: resync may also carry the forge receipt preceding this event.
	if (msg.forge) net.emit('reforge', msg.forge);
	// F5 keeps the tab's session but loses the held card. Remember the two receipts separately:
	// the toast for a caravan/outpost must never evict a forge result that was already shown.
	// В одном забеге у разных игроков могут совпасть eventId.
	const slot = msg.source === 'forge' ? 'nh.lastForge' : 'nh.lastReforgeEvent';
	const key = `${slot}.${game.me}`;
	const receipt = msg.eventId && game.reforgeReceipt(key, msg.eventId);
	if (receipt) {
		if (game.restoreLegacyReforges) {
			if (receipt.seen === null && game.reforgeReceipt(slot).seen === msg.eventId) {
				// Общий ID без владельца. Личный просмотр запишем только по нажатию.
				receipt.seen = '';
				receipt.manual = { id: msg.eventId, source: msg.source, text: reforgeMessage(msg) };
				game.saveReforgeReceipt(key, receipt);
			}
			ui.restoreReforgeReceipts(game, msg.eventId);
		}
		if (receipt.seen === msg.eventId || receipt.manual?.id === msg.eventId) return;
	}
	const held = ui.showForgeResult(msg);
	if (held === 'again') return;
	if (!held) ui.toast(reforgeMessage(msg), 'info');
	if (receipt) {
		receipt.seen = msg.eventId;
		game.saveReforgeReceipt(key, receipt);
	}
	if (msg.result) sound.legendary();
});
// The card's back closed («Продолжить», Enter, Esc or the timer): the offer that waited behind it is shown now.
ui.onForgeClose = (queued) => {
	if (queued) net.emit('lvl', queued);
	if (document.hidden) togglePause(true);
};

net.on('err', (msg) => {
	hordeUI.denied();
	if (msg.shop) shop.denied();
	ui.toast(msg.msg || 'Ошибка');
});
// v24: the first trigger of an affinity kind in this run.
net.on('aff', (msg) => {
	const A = AFFINITY[msg.id];
	if (A && WEAPONS[msg.a] && WEAPONS[msg.b]) ui.toast(`≈ Сродство «${A.name}»: ${WEAPONS[msg.a].name} + ${WEAPONS[msg.b].name} — ${A.desc}`, 'info');
});

// No gender: the name says nothing about it. #731: only a hero on their feet is asked to help.
const fallText = pid => game.meta(pid).name + (game.canLift() ? ' на земле — помогите встать!' : ' на земле');
// A short phone may defer a toast until the current banner is gone. Check delayed
// news of a fall against the latest snapshot before the browser paints it.
new MutationObserver(records => {
	for (const record of records) for (const node of record.addedNodes) {
		if (node.fallen == null) continue;
		const players = game.latest()?.p;
		if (players && !players.some(row => row[P.st] === 1 && row[P.pid] === node.fallen)) node.remove();
		else node.textContent = fallText(node.fallen);
	}
}).observe($('toasts'), { childList: true });

// Game events

game.onEvent = (kind, arg, arg2, arg3) => {
	switch (kind) {
		case 'boss':
			ui.setBossName(arg);
			ui.banner(arg ? `Босс: ${arg}!` : 'Босс!');
			break;
		case 'chest':
			ui.banner(game.isDirector() ? 'Герои нашли сундук' : 'Сундук! Всем — улучшение');
			break;
		case 'outposts':
			if (arg === 'arrive') {
				ui.banner('⚑ Аванпосты противника');
				ui.toast(game.ruleset === 'living' ? 'Зачистите все аванпосты, чтобы получить выбранный трофей и знамя'
					: game.smithy ? `Аванпостов на карте: ${arg2}. Победите все гарнизоны, чтобы получить Знамя и усилить оружие отряда`
					: `Аванпостов на карте: ${arg2}. Все гарнизоны повержены — команда получит Знамя победителя и по легендарной перековке`, 'info');
			} else if (arg === 'clear') ui.toast(`Аванпост ${arg2} зачищен. Сундук даст команде опыт и лечение`, 'info');
			else if (arg === 'chest') ui.toast('Сундук аванпоста: +' + (game.forgeLevels ? 10 : 20) + '% опыта до уровня и +20% здоровья живым союзникам', 'info');
			else if (arg === 'won') {
				ui.banner('⚑ Знамя победителя');
				sound.legendary();
			} else if (arg === 'closed') ui.toast('Начался финал. Незачищенные аванпосты закрыты, общая награда упущена', 'info');
			break;

		case 'down':
			if (arg === state.me) {
				for (const toast of $('toasts').children) if (toast.fallen != null) toast.textContent = fallText(toast.fallen);
				const down = ui.hordeDown;
				// Skip a duplicate or an effect still in the render buffer after recovery.
				if (down?.banner) break;
				if (game.fxTm != null && game.isAlive()) break;
				if (game.fxTm != null && game.ruleset === HORDE_RULESET && (!down || game.fxTm < down.since)) break;
				if (down) down.banner = true;
				const report = down ? down.report : game.takeDownReport();
				ui.banner(report?.banner ?? 'Вы пали!', '', { key: 'down' });
				if (report?.detail) ui.toast(report.detail, { down });
			} else ui.toast(fallText(arg), { fallen: arg });
			break;
		case 'up':
			if (arg === state.me) {
				for (const toast of $('toasts').children) if (toast.fallen != null) toast.textContent = fallText(toast.fallen);
				ui.dropBanner('down');
				ui.revival = {};
				ui.toast('Вас подняли!', { revival: ui.revival });
			} else if (!game.isDirector()) {
				for (const toast of Array.from($('toasts').children)) if (toast.fallen === arg) toast.remove();
			}
			break;
		case 'relic': {
			const R = RELICS[arg2];
			if (!R) break;
			if (arg === state.me) ui.banner(`Предмет: ${R.icon} ${R.name}${R.type === 'active' ? (touchOnly.matches ? ' — кнопка у рывка' : ' — клавиша F') : ''}`);
			else ui.toast(`${game.meta(arg).name}: предмет «${R.name}»`, 'info');
			break;
		}
		case 'rdrop': { // #151 wave 2: a swapped-out item lies for an ally
			const R = RELICS[arg2];
			if (!R) break;
			if (arg === state.me) ui.toast(`«${R.name}» лежит на земле${game.solo() ? '' : ': союзник может подобрать'}`, 'info');
			else ui.toast(`${game.meta(arg).name}: «${R.name}» на земле — подберите, если есть место`, 'info');
			break;
		}
		case 'trophy': // #151 «Трофей отряда»: one hero of a big party picks the boss chest items
			if (arg === state.me) ui.toast('🏆 Трофей отряда — ваш: выберите предмет', 'info');
			else ui.toast(`🏆 Трофей отряда достался: ${game.meta(arg).name}`, 'info');
			break;
		case 'horn': {
			const source = arg === state.me ? '' : `${game.meta(arg).name}: `;
			let text = `${source}${RELICS.horn.icon} ${RELICS.horn.name}`;
			if (Array.isArray(arg2)) {
				text += arg2.includes(state.me)
					? ` — ваш урон +${Math.round((RELIC_HORN.mul - 1) * 100)}% на ${RELIC_HORN.dur} с`
					: ' — вы не получили усиление';
			}
			ui.toast(text, 'info');
			break;
		}
		case 'save':
			if (arg === state.me) ui.banner(`${RELICS.totem.icon} Тотем спас от гибели`);
			else ui.toast(`${game.meta(arg).name}: тотем спас от гибели`, 'info');
			break;
		case 'groundcall':
			ui.toast('Зов углей! Подберите очаг, чтобы собрать весь опыт на поле.', 'info');
			sound.ui();
			break;
		case 'item': {
			const def = ITEMS[arg2];
			if (!def) break;
			if (game.smithy && arg2 === 'chest') break; // The weapon gain is already shown at the XP bar.
			// #693: a level of the forge is worth two, the star keeps its experience.
			const desc = game.forgeLevels && arg2 === 'star' ? 'Всем: 15% опыта до уровня и +20 здоровья' : def.desc;
			if (arg === state.me) ui.toast(`${def.name}: ${desc}`, 'info');
			else if ((game.forgeLevels && arg2 === 'magnet') || arg2 === 'rage' || arg2 === 'cracker' || arg2 === 'slowtime') ui.toast(`${game.meta(arg).name}: ${def.name}`, 'info');
			break;
		}
		case 'evo': {
			const item = RELICS[arg2]?.awakened;
			const name = item ? RELICS[arg2].name : EVOS[arg2]?.name || 'эволюция';
			const label = item ? 'Пробуждение' : 'Эволюция';
			if (arg === state.me) {
				ui.banner(`${label}: ${name}`);
				ui.flashRow(item ? 'hud-relics' : 'hud-weapons');
			} else {
				ui.toast(`${game.meta(arg).name}: ${label.toLowerCase()} «${name}»`, 'info');
			}
			break;
		}
		case 'ovr': {
			const name = OVERCLOCKS[arg2]?.[arg3 - 1]?.name || 'разгон';
			const wName = WEAPONS[arg2]?.name || 'оружие';
			if (arg === state.me) {
				ui.banner(`Разгон: ${wName} — «${name}»`);
				ui.flashWeapons();
			} else {
				ui.toast(`${game.meta(arg).name}: разгон «${name}» (${wName})`, 'info');
			}
			break;
		}
		case 'duo': {
			const name = DUOS[arg2]?.name || 'связка';
			if (arg === state.me) {
				const first = !game.daily && game.ruleset !== HORDE_RULESET && rememberDuo(arg2);
				// Catalysts stay in the belt. Only two weapon parts free a weapon slot.
				const itemCount = DUOS[arg2]?.parts.filter((id) => RELICS[id]).length;
				const slot = ['слот освобождён', 'слот сохранён', 'слот занят'][itemCount];
				ui.banner(`${first ? 'Новая связка' : 'Связка'}: ${name}${slot ? ' · ' + slot : ''}`);
				if (itemCount === 0) {
					// The snapshot may still show the two parts instead of the duo.
					const weapons = game.myRow()?.[P.w];
					const w = Array.isArray(weapons) ? weapons : [];
					const count = w.some((x) => Array.isArray(x) && x[0] === arg2) ? w.length : Math.max(0, w.length - 1);
					ui.markFreedSlot(count);
				}
				ui.flashWeapons();
			} else {
				ui.toast(`${game.meta(arg).name}: связка «${name}»`, 'info');
			}
			break;
		}
		case 'inv':
			ui.banner('Орда смыкается кольцом!');
			break;
		case 'peakw':
			ui.banner(...peakWarnBanner(arg.name, PEAK_WARN, performance.now())); // #263: queued, the countdown stays true
			ui.toast(game.solo() && arg.soloHint || arg.hint, 'info');
			break;
		case 'peak':
			ui.banner(`${arg.name}!`, '', BANNER.peak);
			break;
		case 'gemcool': {
			// #156: the first cooled gem of a run, in the first five runs of this browser.
			const n = +(store.get('nh.coolHint') || 0);
			if (n < 5) {
				store.set('nh.coolHint', String(n + 1));
				ui.toast(game.smithy?.paths ? 'Пройдите рядом с кристаллами, чтобы усилить отряд. На отмеченных уровнях выберите путь оружия или ступень приёма клавишами 1–3.' : game.forgeLevels ? 'Пройдите рядом с кристаллами. Зов углей собирает оставленный опыт для всего отряда. На уровне выберите улучшение клавишами 1–3. Дополнительное свойство карты указано после плюса' :
					game.forgeItems ? 'Кристаллы приближают выбор предмета. Через 8 с они сами тянутся к вам' : game.smithy
					? 'Кристаллы ускоряют ковку. Через 8 секунд они сами тянутся к вам'
					: 'Оставленные кристаллы через 8 с ползут к вам. Кружите — и они догонят', 'hint');
			}
			break;
		}
		case 'dawn':
			// After the Lord's death its own gold banner is already up.
			if (arg !== 2) ui.banner('Рассвет! Ночь отступила');
			break;
		// v21 finale «Последний рубеж».
		case 'finw':
			ui.banner(game.solo() ? 'Владыка ночи идёт' : 'Владыка ночи идёт — соберитесь вместе');
			ui.toast('Тьма сомкнётся кольцом. Убьёте Владыку — рассвет наступит сразу', 'info');
			break;
		case 'fin':
			if (arg === 1) ui.banner('Тьма смыкается!');
			else if (arg === 3) ui.banner('Владыка в ярости! Фаза 3');
			break;
		// #42: the duel's second phase (the third is the rage above).
		case 'finph':
			if (arg === 2) {
				ui.banner('Владыка звереет! Фаза 2');
				ui.toast('Теперь он бросается рывком — уходите с линии', 'info');
			} else if (arg === 3 && arg2) ui.toast(game.solo() ? 'Тьма смыкается — арена тесная' : 'Тьма смыкается — арена тесная, держите строй', 'info');
			break;
		// #208 «Полночный вальс».
		// #208 wave 2 «Вальс на всех».
		case 'ltrapped':
			if (arg === state.me) {
				ui.banner(matchMedia('(hover: none)').matches ? 'Капкан! Тапайте влево-вправо' : 'Капкан! Жмите A ⇄ D', '', { prio: 1, key: 'trap', deadline: performance.now() + FINALE.atk.trap.rust * 1000 }); // #263: over an ordinary banner, while it holds
				// Not «рывок»: that is the dash, on its own key (#732).
				ui.toast(`Нажмите ${arg2} раз попеременно, влево и вправо${game.solo() ? '' : ' — или союзник разобьёт цепь'}`, 'info');
			} else ui.toast(`${game.meta(arg)?.name ?? 'Союзник'} в капкане — встаньте рядом, чтобы разбить цепь`, 'info');
			break;
		case 'ltrapx':
			if (arg === state.me) ui.dropBanner('trap'); // #293: free (escaped, freed, rust, down) — the instruction goes at once
			if (arg2 === 'freed' && arg3) ui.toast(`Цепь разбита: ${game.meta(arg3)?.name ?? 'союзник'}`, 'info');
			else if (arg === state.me && arg2 === 'escaped') ui.toast('Вырвались!', 'info');
			break;
		// #292: named when it is gained, with what it gives; the HUD line under the Lord's bar keeps the stacks and the time.
		case 'ldawn':
			if (arg === state.me) ui.toast(`Рассветная метка ×${arg2}: +${Math.round(arg2 * FINALE.dawnMark.per * 100)}% по Владыке`, 'info');
			break;
		case 'lmark':
			if (arg === state.me) ui.banner('На вас метка — отбегите от своих!', '', { key: 'lord-mark', prio: 1, deadline: performance.now() + FINALE.atk.mark.warn * 1000 }); // #263: for its windup
			break;
		case 'lchain':
			if (arg === state.me || arg2 === state.me) ui.toast(`Цепь: вы и ${game.meta(arg === state.me ? arg2 : arg)?.name ?? 'союзник'} — сбегитесь ближе`, 'info');
			break;
		// #264: a toast, not a banner — the banner is Midnight's, which comes with it.
		case 'lastw':
			ui.toast('Выстойте «Последний вальс» и добейте', 'info'); // #264: short enough for one line on 320×568
			break;
		case 'lfloor':
			ui.toast(`${Math.round(FINALE.killFloor * 100)}% добьёте после «Последнего вальса»`, 'info');
			break;
		case 'mid': {
			const warn = arg2 || FINALE.atk.midnight.warn;
			const now = game.latest()?.tm ?? 0;
			const hitAt = (game.fxTm ?? now) + warn;
			const left = Math.min(warn, hitAt - now);
			const hint = arg > 2 ? 'В островке света помещаются двое — третий гасит свет' : 'Встаньте в золотой круг до удара';
			ui.showMidnight(left, hitAt, hint, arg > 2 ? 'Полночь! В круг по двое' : null);
			break;
		}
		case 'lopen':
			ui.clearMidnight();
			if (arg > 0 && !ui.heartTold) {
				ui.showLordHint(game, 'heart', 'Сердце Владыки открыто — бейте из золотого круга, пока он не взмахнул');
			}
			break;
		case 'lcrash':
			ui.showLordHint(game, 'crash', 'Владыка врезался в стену — оглушён!');
			break;
		case 'ray':
			ui.toast(arg > 0 ? 'Луч рассвета поднял павших' : 'Луч рассвета: павших нет', 'info');
			break;
		case 'absorb':
			if (arg > 0) ui.toast('Владыка поглотил орду — новый опыт не падает, соберите кристаллы с земли', 'info'); // #156
			break;
		case 'lorddie':
			ui.banner('Владыка повержен!', 'banner-gold');
			break;
		case 'slotStart':
			if (!arg3) {
				ui.banner(arg, 'banner-gold');
				if (arg2) ui.toast(arg2, 'info');
			}
			break;
		case 'routeStart':
			ui.toast(arg.action+' за '+arg.duration+' с. Награда каждому — '+arg.reward,'info');
			break;
		case 'routeEnd':
			ui.toast(game.smithy?.paths && arg.pathReward && arg2 ? arg.name + ' · маршрут пройден' : routeMessage(arg,arg2),'info');
			break;
		case 'evt': {
			// Wave 4 event: banner with the name, the hint as a toast (the streak goal and the altar deal filled in).
			ui.banner(arg.banner ?? arg.name, arg.id === 'gold' ? 'banner-gold' : '');
			let hint = arg.hint.replace('{n}', String(arg2)).replace('{t}', String(arg.dur ?? ''));
			if (game.ruleset === 'living' && arg.id === 'streak') hint = 'Убейте '+arg2+' врагов за '+arg.dur+' с, чтобы временно усилить урон отряда';
			if (game.smithy && arg.id === 'cursed') hint = `Сундук вызовет волну. Выдержите ${arg.hold} с без падений, чтобы усилить своё оружие.`;
			const ev = game.event();
			if (arg.id === 'altar' && ev && ALTAR_DEALS[ev.a]) {
				hint += `. Сделка «${ALTAR_DEALS[ev.a].name}»: ${ALTAR_DEALS[ev.a].desc}`;
				if (game.smithy) hint += '. Алтарь также усилит ваше оружие';
			}
			ui.toast(hint, 'info');
			break;
		}
		case 'evphase':
			if (arg.id === 'cursed') ui.banner(`Волна! Продержитесь ${arg.hold} с`);
			break;
		case 'evte':
			if (game.smithy && arg.id === 'cursed' && arg2 === 1) ui.toast(game.smithy.paths ? 'Испытание сундука пройдено' : SMITHY_CURSED_WIN, 'info');
			else if (arg.done?.[arg2]) ui.toast(arg.done[arg2], 'info');
			break;
		case 'altar':
			if (arg === state.me) ui.banner(`Сделка: ${ALTAR_DEALS[arg2]?.name || 'алтарь'}`);
			else ui.toast(`${game.meta(arg).name} принял сделку алтаря`, 'info');
			break;
		case 'elite':
			ui.toast(`Элита: ${ELITE_AFFIXES[arg]?.name || '?'} — в награду сундук или золото`, 'info');
			break;
	}
};

function pick(i, drop) {
	if (!offerScreen() || ui.levelup.hidden || ui.offerDeferred() || ui.forgeBusy()) return;
	// v20: in «Изгнать» mode a digit banishes; a boss chest card cannot be taken before it is revealed.
	if (ui.banMode) return void ban(i);
	if (!ui.cardReady(i)) return;
	const c = game.offer?.choices?.[i];
	// #151 wave 2: a digit on an item card with one belt item to replace takes it in its place.
	if (drop === undefined && c?.kind === 'relic' && c.swap?.length === 1) drop = c.swap[0].id;
	const offerEpoch = game.offer?.offerEpoch;
	if (game.pick(i, drop)) {
		sound.card('pick');
		// #81: «Кузня удачи» keeps its card until the server's result turns it over.
		if (!(c?.kind === 'rare' && c.id === 'forge' && ui.holdForge(i, offerEpoch))) ui.hideOffer();
	}
}
ui.onPick = pick;
input.onDigit = pick;
// Cards are taken in the run and, for a latecomer, on the catch-up screen (#9).
function offerScreen() {
	return ui.screen === 'game' || ui.screen === 'late';
}

function reroll() {
	if (!offerScreen() || ui.levelup.hidden || ui.offerDeferred() || ui.forgeBusy()) return;
	if (game.reroll()) {
		sound.card('reroll');
		// Pressing reroll leaves «Изгнать»; the cards change only when the server confirms the reroll (`lvl.rerolled`).
		ui.setBanMode(false);
	}
}
function skip() {
	if (!offerScreen() || ui.levelup.hidden || ui.offerDeferred() || ui.forgeBusy()) return;
	if (game.skip()) {
		sound.card('skip');
		ui.hideOffer();
	}
}
function ban(i) {
	if (!offerScreen() || ui.levelup.hidden || ui.offerDeferred() || ui.forgeBusy() || !ui.cardReady(i)) return;
	if (game.ban(i)) sound.card('reroll');
	ui.setBanMode(false);
}
ui.onBan = ban;
// B: the next digit (or a tap on a card) banishes instead of picking; B again cancels.
input.onBan = () => {
	if (!offerScreen() || ui.levelup.hidden || ui.offerDeferred() || ui.forgeBusy() || !(game.offer?.bans > 0)) return;
	ui.setBanMode(!ui.banMode);
};
ui.onReroll = input.onReroll = reroll;
ui.onSkip = input.onSkip = skip;

// DOM controls

// #453: in the camp the rule of a closed or taken hero opens as a note at its card (focus comes back to the card);
// elsewhere — a toast as before.
function ruleNote(anchor, lines) {
	if (anchor && !$('screen-lobby').hidden) camp.rule(anchor, lines);
	else ui.toast(lines.join(' '), 'info');
}
function heroRule(id, lines) {
	ruleNote(ui.heroCards?.get(id)?.card, lines);
}
ui.onHero = (id) => {
	if (state.lobby?.ruleset !== 'living' && !unlocked().has(id) && !ui.heroLoanable(id)) {
		heroRule(id, [`${HEROES[id].name} пока закрыт.`, unlockProgress(id, ach.stats, state.lobby?.smithy, state.lobby?.forgeItems)]);
		return;
	}
	// #391: one hero — one player; the server refuses too (two players pressing at once).
	const holder = ui.heroTakenBy(id);
	if (holder) {
		heroRule(id, [`${HEROES[id].name} уже в отряде: его взял ${holder.name}.`]);
		return;
	}
	// No optimistic switch: the server's lobby says whose the hero is (two players may press at once).
	if (id === state.hero) {
		// Accept the room's existing pick locally, unless another choice is still in flight.
		if (!ui.requestedHero && !ui.requestedReady && state.lobby?.players.some(p => p.pid === state.me && p.hero === id)) {
			ui.setHeroRowOpen(false);
		}
		return;
	}
	if (net.connected) ui.requestedHero = id;
	net.send({ t: 'hero', hero: id });
};
$('lobby-ready').addEventListener('click', () => {
	ui.requestedReady = net.connected && !state.myReady;
});
net.on('err', ({ msg }) => {
	// The protocol has no request ID. Only the two refusals from Room.handle('hero')
	// cancel the pending pick. A role error can arrive before either lobby confirmation.
	const hero = HEROES[ui.requestedHero];
	if (hero && (msg === 'Этот герой ещё не открыт' || msg?.startsWith(`${hero.name} уже в отряде: его взял `))) {
		ui.requestedHero = null;
	}
});
net.on('status', ({ connected }) => { if (!connected) ui.clearHeroRequests(); });
$('lobby-hero-change').addEventListener('click', () => ui.setHeroRowOpen(true, true));
// Check overlays before their own Escape handlers dismiss them.
document.addEventListener('keydown', (e) => {
	if (e.key !== 'Escape' || e.repeat || e.defaultPrevented || ui.screen !== 'lobby') return;
	if ($('lobby-hero-box').hidden || $('lobby-hero-choices').hidden || chat.isOpen() || !$('snd-panel').hidden) return;
	if (document.querySelector('dialog[open], .camp-rule:not([hidden]), #camp-pick:not([hidden]), #lobby-settings[open]')) return;
	if (document.querySelector('.camp-flyout:not([hidden]), [role="menu"]:not([hidden])')) return;
	ui.setHeroRowOpen(false, true);
}, true);
ui.onMode = (id) => net.send({ t: 'mode', mode: id });
ui.onMap = (id) => net.send({ t: 'map', map: id });
$('lobby-daily').addEventListener('change', (event) => net.send({ t: 'daily', enabled: event.target.checked }));
$('lobby-open').addEventListener('change', (event) => net.send({ t: 'room-open', open: event.target.checked }));
$('lobby-paths').addEventListener('change', event => net.send({ t: 'weapon-paths', enabled: event.target.checked }));
$('lobby-late').addEventListener('change', (event) => net.send({ t: 'late-join', allow: event.target.checked }));
ui.onRuleset = (id) => net.send({ t: 'ruleset', id });
ui.onRole = (role) => net.send({ t: 'role', role });
ui.buildHeroCards(state.hero);
ui.setUnlocks(unlocked(), ach.stats);
ui.setLords(ach.stats?.lords);

$('menu-name').addEventListener('change', (e) => {
	const name = e.target.value.trim().slice(0, 20);
	if (!name) return;
	state.name = name;
	store.set('nh.name', name);
	net.send({ t: 'name', name });
});
$('menu-living').addEventListener('click', () => net.send({ t:'create', ruleset:'living', hero:state.hero, map:state.map,
	cos:state.cos, hat:state.hat, ach:ach.stats, wear:shop.wear() }));
$('menu-create').addEventListener('click', () => net.send({ t: 'create', hero: state.hero, mode: state.mode, map: state.map, heroes: [...unlocked()], cos: state.cos, hat: state.hat, ach: ach.stats, wear: shop.wear() }));
$('menu-join').addEventListener('click', () => joinRoom($('menu-code').value));
$('menu-code').addEventListener('keydown', (e) => {
	if (e.key === 'Enter') joinRoom(e.target.value);
});
$('menu-refresh').addEventListener('click', () => net.send({ t: 'list' }));
$('top-refresh').addEventListener('click', () => net.send({ t: 'top' }));

$('lobby-ready').addEventListener('click', () => net.send({ t: 'ready', v: !state.myReady }));
$('lobby-start').addEventListener('click', () => net.send({ t: 'start' }));
$('lobby-leave').addEventListener('click', () => {
	net.send({ t: 'leave' });
	goMenu();
});
$('horde-leave').addEventListener('click', () => {
	if (!game.running || game.ruleset !== HORDE_RULESET) return;
	net.send({ t: 'leave' });
	goMenu();
});
$('lobby-copy').addEventListener('click', () => copyLink());

// v23: share the results — text to the clipboard, or a PNG (the system share sheet on a phone, a download elsewhere).
$('over-share-text').addEventListener('click', async () => {
	if (!ui.card) return;
	if (await copyText(cardText(ui.card))) ui.toast('Итоги скопированы — вставьте в чат', 'info');
	else ui.toast('Не удалось скопировать');
});
$('over-share-png').addEventListener('click', () => {
	const { card, cardColors } = ui;
	if (!card) return;
	const name = `horde-${card.id ?? 'run'}.png`;
	const canvas = cardImage(card, cardColors ?? new Map());
	canvas.toBlob(async (blob) => {
		if (!blob) return void ui.toast('Не удалось нарисовать картинку');
		const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
		if (file && navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
			try {
				await navigator.share({ files: [file], title: 'Ночная орда' });
				return;
			} catch (err) {
				if (err?.name === 'AbortError') return;
			}
		}
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = name;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
		ui.toast(`Картинка ${name} сохранена`, 'info');
	}, 'image/png');
});
$('over-menu').addEventListener('click', () => {
	net.send({ t: 'leave' });
	goMenu();
});

// Run log: summary lines on top, then the JSON (the same text as /api/runs/<id>.txt).
const runLogText = (log) => `${(Array.isArray(log.summary) ? log.summary : []).join('\n')}\n\n${JSON.stringify(log)}`;

$('over-copy').addEventListener('click', async () => {
	const log = ui.runLog;
	if (!log) return;
	if (await copyText(runLogText(log))) ui.toast(`Лог #${log.id} скопирован`, 'info');
	else ui.toast('Не удалось скопировать — скачайте .json');
});

$('over-download').addEventListener('click', () => {
	const log = ui.runLog;
	if (!log) return;
	const url = URL.createObjectURL(new Blob([JSON.stringify(log, null, 1)], { type: 'application/json' }));
	const a = document.createElement('a');
	a.href = url;
	a.download = `horde-run-${log.id}.json`;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
});

async function copyText(text) {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const ta = document.createElement('textarea');
		ta.value = text;
		ta.setAttribute('readonly', '');
		ta.style.position = 'fixed';
		ta.style.opacity = '0';
		document.body.appendChild(ta);
		ta.select();
		let ok = false;
		try { ok = document.execCommand('copy'); } catch { ok = false; }
		ta.remove();
		return ok;
	}
}

async function copyLink() {
	const code = state.lobby?.code;
	if (!code) return;
	const link = `${location.origin}/?room=${encodeURIComponent(code)}`;
	let ok = false;
	try {
		await navigator.clipboard.writeText(link);
		ok = true;
	} catch {
		const ta = document.createElement('textarea');
		ta.value = link;
		ta.setAttribute('readonly', '');
		ta.style.position = 'fixed';
		ta.style.opacity = '0';
		document.body.appendChild(ta);
		ta.select();
		try { ok = document.execCommand('copy'); } catch { ok = false; }
		ta.remove();
	}
	if (ok) ui.toast('Ссылка скопирована', 'info');
	else prompt('Скопируйте ссылку:', link);
}

// Sound controls
const voiceBox = $('snd-speech');
const speech = new Speech(sound, game, () => sandbox.speechScreen(ui.screen),
	text => { $('speech-status').textContent = text; }, msg => net.send(msg));
net.on('voice', msg => speech.packet(msg));
voiceBox.checked = speechEnabled(store.get('nh.speech'));
voiceBox.addEventListener('change', () => {
	store.set('nh.speech', voiceBox.checked ? speechRevision : '');
	speech.enable(voiceBox.checked);
});
speech.enable(voiceBox.checked);

function renderSound(st) {
	const btn = $('snd-toggle');
	const off = st.muted;
	speech.update();
	btn.textContent = off ? '🔇' : '🔊';
	btn.classList.toggle('off', off);
	btn.title = (off ? 'Включить' : 'Выключить') + ' звук (M)';
	btn.setAttribute('aria-label', btn.title);
	btn.setAttribute('aria-pressed', String(off));
	$('snd-music').value = Math.round(st.music * 100);
	$('snd-sfx').value = Math.round(st.sfx * 100);
}
sound.onChange = renderSound;
renderSound(sound.settings);

function toggleSoundPanel(open) {
	const panel = $('snd-panel');
	panel.hidden = open === undefined ? !panel.hidden : !open;
	$('snd-more').setAttribute('aria-expanded', String(!panel.hidden));
}
$('snd-toggle').addEventListener('click', (e) => {
	sound.toggleMute();
	e.currentTarget.blur();
});
$('snd-more').addEventListener('click', () => toggleSoundPanel());
for (const kind of ['music', 'sfx']) {
	const el = $('snd-' + kind);
	el.addEventListener('input', () => sound.setVolume(kind, el.value / 100));
	el.addEventListener('change', () => {
		if (kind === 'sfx') sound.ui();
		el.blur();
	});
}

// Visual settings (Issue #11): stored in this browser, applied at once.
const VFX_HINT = {
	full: 'Частицы, вспышки и тряска экрана.',
	lite: 'Меньше частиц, без тряски, свечения и ярких вспышек. Предупреждения атак видны всегда.',
};
function renderVisual() {
	for (const kind of ['numbers', 'effects', 'bubbles']) {
		for (const el of document.getElementsByName('vfx-' + kind)) el.checked = el.value === game.visual[kind];
	}
	$('vfx-hint').textContent = VFX_HINT[game.visual.effects];
}
for (const kind of ['numbers', 'effects', 'bubbles']) {
	for (const el of document.getElementsByName('vfx-' + kind)) {
		el.addEventListener('change', () => {
			if (!el.checked) return;
			game.setVisual(saveVisual({ [kind]: el.value }, game.visual));
			renderVisual();
			// A mouse or touch pick gives the keys back to the hero; keyboard users keep focus in the group.
			if (!el.matches(':focus-visible')) el.blur();
		});
	}
}
renderVisual();
// Another tab changed the settings: follow what is stored now, not the possibly stale event value.
addEventListener('storage', (e) => {
	if (e.key !== VISUAL_KEY) return;
	game.setVisual(syncVisual(game.visual));
	renderVisual();
});
addEventListener('pointerdown', (e) => {
	if (!$('snd').contains(e.target)) toggleSoundPanel(false);
});
addEventListener('keydown', (e) => {
	if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
	const t = e.target;
	if (t && ((t.tagName === 'INPUT' && t.type !== 'range' && t !== voiceBox && !isVisualRadio(t)) || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
	sound.toggleMute();
});

// Main loop

// #151: the active item button mirrors the dash button: name, cooldown, readiness for assistive tech.
function updateItemButton() {
	const btn = $('hud-item'), id = game.isDirector() ? null : game.activeRelic();
	if (btn.hidden !== !id) btn.hidden = !id;
	if (!id) return;
	const R = RELICS[id], left = Math.ceil(game.relicRemaining(id));
	// #227: availability and the name for assistive tech in one place (item-button.js).
	const { disabled, aria: accessible } = itemButtonState(R.name, left, { alive: game.isAlive(), offer: !!game.offer, frozen: !!game.frozen }, touchOnly.matches);
	// Touch screens have no F key: the label names only the item (like the dash after #160).
	const key = touchOnly.matches ? '' : ' · F';
	// #193: on a short portrait phone the button is a 48 px glyph at the bottom edge (the name is in aria-label).
	// #256: in landscape too (the item is a 48 px glyph over the dash, placed by style.css).
	const compact = shortPortrait.matches || shortLandscape.matches;
	const label = compact ? (left ? `${R.icon} ${left}` : R.icon)
		: left ? `${R.icon} ${R.name} · ${left}` : `${R.icon} ${R.name}${key}`;
	if (btn.disabled !== disabled) btn.disabled = disabled;
	// Keep the belt's atlas cell (or its fallback symbol) mounted through the countdown.
	if (btn.dataset.item !== id) {
		const icon = document.createElement('span');
		icon.className = 'px-inline';
		icon.setAttribute('aria-hidden', 'true');
		icon.textContent = R.icon;
		btn.replaceChildren(atlasIcon(icon, 'item', id), document.createTextNode(''));
		btn.dataset.item = id;
	}
	if (btn.textContent !== label) btn.lastChild.data = label.slice(R.icon.length);
	if (btn.getAttribute('aria-label') !== accessible) btn.setAttribute('aria-label', accessible);
	if (btn.title !== R.desc) btn.title = R.desc;
	// Sit left of the dash whatever its label width (it differs by screen and label); 12 px gap.
	const dash = $('hud-dash').getBoundingClientRect();
	const right = dash.width && !shortLandscape.matches ? `${Math.round(innerWidth - dash.left + 12)}px` : '';
	if (btn.style.right !== right) btn.style.right = right;
	if (left === 0 && game.pendingReadyRelic === id) {
		game.pendingReadyRelic = null;
		ui.toast(`${R.icon} ${R.name}: можно применить`, 'info');
	}
}

let last = performance.now();
// Touch-only screens (#127): the dash label names no keyboard key; the same media as the hidden mark keys.
const touchOnly = matchMedia('(hover: none)');
// #193: the same query as the short portrait block in style.css.
const shortPortrait = matchMedia('(max-width: 560px) and (orientation: portrait) and (max-height: 720px)');
// #256: a landscape phone, where the item sits over the dash (the same query as the landscape block in style.css).
const shortLandscape = matchMedia('(max-height: 500px)');
function updateGameHud() {
	if (ui.screen !== 'game') return;
	ui.trapHint = renderer.trapHint; // #324: the phone toasts keep below the tug hint
	ui.updateHud(game);
}

let firstControlFrame = true;
function frame(now) {
	const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
	last = now;
	try {
		chat.setScreen(ui.screen, { offer: ui.offerOpen() });
		hordeUI.update(dt, input);
		game.update(dt, input);
		if (ui.lordHint) ui.syncLordHint(game);
		speech.update();
		renderer.draw(game, dt, chatBubbles, updateGameHud);
		if (ui.screen === 'game') {
			if (firstControlFrame && (game.isDirector() || game.myRow()) && game.latest() && !game.frozen && !game.awaitingSnapshot && !(game.offer && game.solo())) {
				firstControlFrame = false;
				requestAnimationFrame(() => {
					sprites.afterFirstFrame();
					sprites.warm('boss:fall');
				});
			}
			if (game.ruleset === 'living') live.update(game.latest());
			announceRescue();
			teamMarks.update();
			const left = Math.ceil(game.dashRemaining()), dash = $('hud-dash');
			dash.hidden = game.isDirector();
			const airborne = !!game.smithy?.flight;
			const debt = !airborne && left > 0 && game.canBorrowDash();
			const disabled = airborne || !game.isAlive() || game.frozen || !!game.dashWaiting || !!game.dashTravel || (left > 0 && !debt);
			const label = debt ? 'Рывок в долг' : left ? `Рывок · ${left}` : touchOnly.matches ? 'Рывок' : 'Рывок · пробел';
			const accessible = airborne ? 'Рывок доступен после приземления' : debt ? 'Рывок за 6% здоровья' : left ? `Рывок, перезарядка ${left} с` : 'Рывок готов';
			if (dash.disabled !== disabled) dash.disabled = disabled;
			if (dash.textContent !== label) dash.textContent = label;
			if (dash.getAttribute('aria-label') !== accessible) dash.setAttribute('aria-label', accessible);
			updateItemButton();
		}
	} catch (err) {
		// Keep the loop alive on unexpected data.
		console.error(err);
	}
	requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

ui.setConnecting(true);
campPrepared.then(() => net.start());

// Debug handle for manual testing.
window.__nh = { net, game, ui, state, input, P, renderer, sound, ach, unlocked, chat, chatBubbles };
