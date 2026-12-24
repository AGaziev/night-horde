import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { Hub, Room } from './game.js';
import { DUOS, EVOS, RELICS } from '../public/shared/content.js';

// Use the production state and role controls. Only browser-root URLs and unused canvas imports are adapted.
const browserSource = (name) => fs.readFileSync(new URL('../public/js/' + name, import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const moduleUrl = (source) => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const gameUrl = moduleUrl(browserSource('game.js'));
const { Game, P } = await import(gameUrl);
const uiUrl = moduleUrl(browserSource('ui.js')
	.replace("import { drawHeroPreview } from './render.js';", '')
	.replace("import { sprites } from './sprites.js';", '')
	.replace("import { renderResults } from './results.js';", '')
	.replace("'./game.js'", JSON.stringify(gameUrl)));
const { UI, knownDuos, rememberDuo } = await import(uiUrl);
const { setupLobbyInvites } = await import(moduleUrl(browserSource('lobby-invites.js').replace("'./ui.js'", JSON.stringify(uiUrl))));
const { setupRunHistory, historyResult, renderHordeHistory, renderLivingHistory } = await import(moduleUrl(browserSource('run-history.js')
	.replace("'./living-icons.js'", JSON.stringify(moduleUrl(browserSource('living-icons.js'))))
	.replace("'./daily-records.js'", JSON.stringify(moduleUrl(browserSource('daily-records.js'))))
	.replace("'./ui.js'", JSON.stringify(uiUrl)).replace("import { renderResults } from './results.js';", '')));

test('a full horde lobby can release and transfer its director role without removing a participant', (t) => {
	const button = (role) => ({ dataset: { role }, classList: { toggle() {} }, setAttribute() {}, disabled: false });
	const hero = button('hero'), director = button('director');
	const box = { childElementCount: 2, children: [hero, director] }, hint = {};
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: (id) => id === 'lobby-role' ? box : hint } });
	t.after(() => { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; });
	const ui = Object.create(UI.prototype);
	ui.renderRole('director', { pid: 1, name: 'Director' }, 4, 1);
	assert.equal(hero.disabled, false, 'director must be able to temporarily become the fifth hero');
	ui.renderRole('hero', { pid: 1, name: 'Director' }, 4, 2);
	assert.equal(director.disabled, true, 'a second director cannot occupy an already taken role');
	ui.renderRole('hero', null, 5, 2);
	assert.equal(director.disabled, false, 'a hero can take the now-vacant director role');
});

test('invite countdown updates cannot enable Start after role validation disabled it', (t) => {
	const nodes = new Map();
	const node = (id) => {
		if (!nodes.has(id)) nodes.set(id, { disabled: false, addEventListener() {}, close() {}, querySelector: () => ({}) });
		return nodes.get(id);
	};
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: node } });
	t.after(() => { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; });
	const invites = setupLobbyInvites({ invites: false, send() {} }, () => {});
	node('lobby-start').disabled = true;
	invites.update({ code: 'FULL', host: 1, startsAt: null }, 1);
	assert.equal(node('lobby-start').disabled, true, 'countdown rendering preserves the role/start validator result');
});

test('horde slowing is capped, expires and is cleared when the next run starts', () => {
	const game = new Game({ send() {} }); game.me = 1;
	const player = { pid: 1, hero: 'knight', name: 'Hero', x: 0, y: 0 };
	game.begin({ ruleset: 'horde', directorPid: 2, players: [player] });
	game.onHordeStatus({ time: 10, effects: [{ pid: 1, poisonUntil: 13, chillUntil: 12, slow: 0.8 }] });
	assert.equal(game.speedMul(), 0.78, 'server status cannot slow the predicted hero beyond 22%');
	game.onHordeStatus({ time: 9, effects: [] });
	assert.ok(game.hordeStatus(1), 'a stale frame cannot erase a newer status');
	game.hordeTime = () => 13;
	assert.equal(game.speedMul(), 1, 'expired chill restores ordinary movement');
	assert.equal(game.hordeStatus(1), null);
	game.begin({ ruleset: 'pve', players: [player] });
	assert.equal(game.hordeStatuses.size, 0);
	game.onHordeStatus({ time: 14, effects: [{ pid: 1, chillUntil: 30, slow: 0.2 }] });
	assert.equal(game.speedMul(), 1, 'horde frames cannot change an ordinary PvE run');
});

test('horde archive renders its own outcome and army build without a PvE results card', (t) => {
	class Element {
		constructor() { this.children = []; this.hidden = true; this.text = ''; }
		append(...children) { this.children.push(...children); }
		replaceChildren() { this.children = []; }
		set textContent(value) { this.text = value; this.children = []; }
		get textContent() { return this.text + this.children.map((c) => c.textContent).join(' '); }
	}
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => new Element() } });
	t.after(() => { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; });
	const log = { ruleset: 'horde', win: false, reason: 'wipe', time: 120,
		director: { name: 'Commander', build: { packs: { swarm: 2 }, weapons: { venom: 1 }, artifacts: { censer: 1 } } },
		team: [{ name: 'Hero', hero: 'knight', level: 3 }] };
	const container = new Element();
	assert.equal(historyResult(log), 'Орда победила', 'history names the winning side instead of falsely calling the director a loser');
	assert.equal(historyResult({ ...log, win: true }), 'Герои победили');
	assert.equal(renderHordeHistory(container, log), true);
	assert.equal(container.hidden, false);
	assert.match(container.textContent, /Чумной жезл 1 ур\./);
	assert.match(container.textContent, /Чумная кадильница 1 ур\./);
	assert.match(container.textContent, /Матч без рейтинга/);
	assert.match(container.textContent, /Hero/);
	assert.equal(historyResult({ win: true, grade: 1 }), 'Победа', 'ordinary PvE history keeps its label');
	assert.equal(renderHordeHistory(container, { ...log, ruleset: 'pve' }), false);
});

test('horde resync restores only remaining warning, charge and projectile state in its own round', () => {
	const game = new Game({ send() {} }); game.me = 1;
	game.begin({ ruleset: 'horde', roundId: 'resync-round', directorPid: 2, players: [{ pid: 1, hero: 'knight' }] });
	const resync = { t: 'horde-resync', roundId: 'resync-round', time: 42,
		warnings: [{ x: 10, y: 20, r: 88, remaining: 0.35 }],
		shots: [{ id: 7, x: 300, y: 120, vx: 80, vy: -20, remaining: 0.5, r: 8 }],
		lanes: [{ x1: 0, y1: 1, x2: 20, y2: 30, w: 50, remaining: 0.2 }], fxBefore: [] };
	game.onHordeResync(resync);
	assert.equal(game.warns.length, 1); assert.equal(game.warns[0].life, 0.35);
	assert.equal(game.blines[0].life, 0.2);
	assert.equal(game.hostile.get(7).x, 300, 'restore the current position rather than the original spawn point');
	assert.equal(game.hostile.get(7).end, 42.5);
	game.hordeTime = () => 42.1; game.advanceHostile(); game.updateEffects(0.001);
	assert.equal(game.hostile.get(7).show, true);
	assert.ok(Math.abs(game.hostile.get(7).x - 308) < 1e-6);
	assert.ok(Math.abs(game.warns[0].t - 0.1) < 1e-6, 'remaining duration follows the server clock, not render dt');
	game.onHordeResync({ ...resync, roundId: 'older-round', warnings: [], shots: [], lanes: [] });
	assert.equal(game.warns.length, 1); assert.equal(game.hostile.size, 1);
	game.hordeTime = () => 42.6; game.advanceHostile(); game.updateEffects(0.001);
	assert.equal(game.hostile.size, 0); assert.equal(game.warns.length, 0); assert.equal(game.blines.length, 0);
	game.begin({ ruleset: 'pve', players: [] }); game.onHordeResync(resync);
	assert.equal(game.hostile.size, 0); assert.equal(game.warns.length, 0);
});

test('resync skips queued effects once without suppressing an identical new warning', () => {
	const game = new Game({ send() {} });
	game.begin({ ruleset: 'horde', roundId: 'fx-round', directorPid: 2, players: [] });
	const warn = ['warn', 10, 20, 88, 1.5], shot = ['eshot', 7, 100, 0, 20, 0, 4, 39];
	game.onHordeResync({ roundId: 'fx-round', time: 42, warnings: [{ x: 10, y: 20, r: 88, remaining: 0.2 }],
		shots: [], lanes: [], fxBefore: [warn, shot] });
	game.onSnapshot({ tm: 42.1, p: [], fx: [warn, shot, [...warn]] });
	game.view.tm = 42.1; game.teleTm = 42.1; game.applyEffects(); game.updateEffects(0);
	assert.equal(game.warns.length, 2, 'one old warning is skipped and the genuinely new identical warning is preserved');
	assert.equal(game.warns[0].life, 0.2, 'old full-duration warning must not restart');
	assert.equal(game.hostile.size, 0, 'a completed queued projectile cannot be resurrected');
	game.onSnapshot({ tm: 42.2, p: [], fx: [warn] });
	game.view.tm = 42.2; game.teleTm = 42.2; game.applyEffects(); game.updateEffects(0);
	assert.equal(game.warns.filter((w) => w.serverStart === undefined).length, 2, 'filter is consumed exactly once; both new warnings survive');
});

test('resync effect dedup also covers a snapshot gap and stale snapshots cannot replace restored attacks', () => {
	const game = new Game({ send() {} });
	game.begin({ ruleset: 'horde', roundId: 'gap-round', players: [] });
	const shot = ['eshot', 7, 100, 0, 20, 0, 4, 39];
	game.onHordeResync({ roundId: 'gap-round', time: 42, warnings: [], lanes: [],
		shots: [{ id: 7, x: 160, y: 0, vx: 20, vy: 0, remaining: 1 }], fxBefore: [shot] });
	game.onSnapshot({ tm: 41, p: [], fx: [shot] });
	assert.equal(game.hostile.get(7).x0, 160);
	game.onSnapshot({ gap: true, tm: 42.1, fx: [shot] });
	assert.equal(game.hostile.get(7).x0, 160);
	game.onHordeResync({ roundId: 'gap-round', time: 41, warnings: [], shots: [], lanes: [] });
	assert.equal(game.hostile.size, 1, 'older resync cannot erase newer restored state');
});


function observeDuo(client, remember) {
	const main = browserSource('main.js');
	const handler = main.slice(main.indexOf('game.onEvent ='), main.indexOf('\nfunction pick('));
	const banners = [], freed = [], ui = { banner: (text) => banners.push(text), flashWeapons() {}, toast() {}, markFreedSlot: (n) => freed.push(n) };
	new Function('game', 'state', 'ui', 'rememberDuo', 'DUOS', 'EVOS', 'RELICS', 'P', 'HORDE_RULESET', handler)(
		client, { me: client.me }, ui, remember, DUOS, EVOS, RELICS, P, 'horde');
	return { banners, freed };
}

for (const [id, weapons, items, message] of [
	['rockets', ['bolt', 'bomb'], [], 'слот освобождён'],
	['spectral', ['prism'], ['tuning'], 'слот сохранён'],
	['gravitybell', [], ['tuning', 'anchor'], 'слот занят'],
]) test(`#14: ${id} announces the real weapon slot change before and after the snapshot`, () => {
	const room = new Room('SLOTS', () => {});
	room.addPlayer(1, 'Hero', 'ranger'); room.start();
	const hero = room.heroes.get(1);
	hero.weapons = new Map(['knives', ...weapons].map(w => [w, { lvl: 3, t: 0 }]));
	for (const item of items) assert.ok(room.takeRelic(hero, item));
	room.updateCombos(hero);
	hero.offer = [room.duoCard(hero, hero.combos.find(c => c.id === id && c.ready))];
	const row = () => [...hero.weapons].map(([key, w]) => [key, w.lvl]);
	const before = row();
	room.onPick(1, { i: 0 });
	const after = row();
	assert.deepEqual(after.map(w => w[0]), ['knives', id]);
	const event = room.fx.find(e => e[0] === 'duo');
	for (const snapshot of [before, after]) {
		const client = new Game({ send() {} });
		client.me = 1;
		client.myRow = () => ({ [P.w]: snapshot });
		const { banners, freed } = observeDuo(client, () => false);
		client.effect(event);
		assert.deepEqual(banners, [`Связка: ${DUOS[id].name} · ${message}`]);
		assert.deepEqual(freed, after.length < before.length ? [after.length] : []);
	}
});

test('real onPick/fuseDuo events in PvP do not grow the fresh PvE book; PvE discoveries still persist', (t) => {
	const storage = new Map();
	const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
	const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
	class Element {
		constructor() { this.children = []; this.textContent = ''; }
		appendChild(child) { this.children.push(child); return child; }
	}
	const nodes = new Map();
	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) } });
	Object.defineProperty(globalThis, 'document', { configurable: true, value: {
		createElement: () => new Element(), getElementById: (id) => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); },
	} });
	t.after(() => {
		for (const [key, previous] of [['localStorage', previousStorage], ['document', previousDocument]]) {
			if (previous) Object.defineProperty(globalThis, key, previous); else delete globalThis[key];
		}
	});
	const client = new Game({ send() {} }); client.me = 2;
	const { banners, freed } = observeDuo(client, rememberDuo);
	for (const ruleset of ['horde', 'pve']) {
		const hub = new Hub(() => {}); hub.addPlayer(1, 'Host'); hub.addPlayer(2, 'Hero');
		hub.handle(1, { t: 'create', hero: 'ranger', ruleset });
		const room = hub.players.get(1).room;
		hub.handle(2, { t: 'join', code: room.code, hero: 'ranger' }); hub.handle(1, { t: 'start' });
		const hero = room.heroes.get(2);
		hero.weapons = new Map([['whip', { lvl: 3, t: 0 }], ['lightning', { lvl: 3, t: 0 }]]);
		hero.offer = [{ kind: 'duo', id: 'thunderslash', parts: ['whip', 'lightning'], level: 1 }];
		room.fx.length = 0; room.onPick(2, { i: 0 });
		assert.ok(hero.weapons.has('thunderslash'), 'a real accepted pick must fuse the duo');
		client.begin({ ruleset, roundId: 'duo-round', players: [{ pid: 2, hero: 'ranger' }] });
		for (const ev of room.fx) client.effect(ev);
		assert.equal(knownDuos().size, ruleset === 'horde' ? 0 : 1);
		const freshPve = Object.create(UI.prototype); freshPve.renderDuoBook();
		assert.match(nodes.get('duo-book-count').textContent, ruleset === 'horde' ? /^0 \/ / : /^1 \/ /);
	}
	assert.equal(banners.length, 2, 'both modes retain gameplay announcements');
	assert.ok(banners.every((text) => text.endsWith('· слот освобождён')), '#147: the fusion banner names the freed slot');
	assert.equal(freed.length, 2, '#147: the freed slot is marked in both modes');
});

test('both lobby roles learn the scheduled boss before start, and the HUD retains the server schedule on late resync', (t) => {
	const nodes = new Map();
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: (id) => {
		if (!nodes.has(id)) nodes.set(id, { childElementCount: 1, children: [], style: {}, contains(node) { return node === this || this.children.includes(node); } });
		return nodes.get(id);
	} } });
	t.after(() => { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; });
	for (const isHost of [true, false]) {
		const ui = Object.assign(Object.create(UI.prototype), { cache: {} });
		ui.renderRuleset(true, isHost, { type: 'boss', at: 720 });
		assert.match(nodes.get('lobby-ruleset-hint').textContent, /Владыка ночи.*12:00/);
		const game = new Game({ send() {} }); game.me = isHost ? 2 : 1;
		game.begin({ ruleset: 'horde', roundId: 'boss-round', directorPid: 2, bossSchedule: { type: 'boss', at: 720 }, players: [] });
		ui.updateHud(game);
		assert.equal(nodes.get('hud-horde-boss').hidden, false);
		assert.match(nodes.get('hud-horde-boss').textContent, /Владыка ночи.*12:00/);
		game.begin({ ruleset: 'horde', roundId: 'boss-round', directorPid: 2, bossSchedule: { type: 'boss', at: 720 }, players: [] });
		game.onHordeResync({ roundId: 'boss-round', time: 600, warnings: [], shots: [], lanes: [] });
		ui.updateHud(game);
		assert.match(nodes.get('hud-horde-boss').textContent, /Владыка ночи.*12:00/);
	}
});

test('resync dedup uses the snapshot centisecond boundary even when room time has more precision', () => {
	const game = new Game({ send() {} });
	game.begin({ ruleset: 'horde', roundId: 'precise-round', players: [] });
	const shot = ['eshot', 7, 100, 0, 20, 0, 4, 39];
	game.onHordeResync({ roundId: 'precise-round', time: 42.2533333, warnings: [], lanes: [], shots: [], fxBefore: [shot] });
	game.onSnapshot({ tm: 42.25, p: [], fx: [shot, ['eshot', 8, 200, 0, 20, 0, 4, 42.25]] });
	assert.equal(game.hostile.has(7), false, 'queued old shot is skipped');
	assert.equal(game.hostile.has(8), true, 'new same-tick shot must survive time rounding');
});

test('living history distinguishes the old lunch and the full night regardless of time survived', async t => {
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
	t.after(() => { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; });
	const nodes = new Map();
	const createElement = () => ({
		children: [], setAttribute() {}, addEventListener(event, fn) { this[event] = fn; },
		append(...nodes) { this.children.push(...nodes); }, replaceChildren() { this.children = []; }, showModal() {},
	});
	const getElementById = id => {
		if (!nodes.has(id)) nodes.set(id, createElement());
		return nodes.get(id);
	};
	const open = createElement();
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement, getElementById, querySelectorAll: () => [open] } });
	const recent = ['lunch','night'].map(mode => ({ mode, ruleset:'living', players:[], time:90, at:'2026-01-01' }));
	t.mock.method(globalThis, 'fetch', async () => Response.json({ recent }));
	setupRunHistory();
	await open.click();
	const [lunch,night] = getElementById('run-history-list').children.map(row => row.children[0].children[1].textContent);
	assert.match(lunch,/Орда 2\.0 · 10 мин/);
	assert.match(night,/Орда 2\.0 · 15 мин/);
});

test('living history renders each finding with its icon and keeps horde results separate', t => {
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
	t.after(() => { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; });
	const createElement = () => ({
		children: [], style: {}, setAttribute() {}, append(...nodes) { this.children.push(...nodes); },
		get childElementCount() { return this.children.length; }, replaceChildren() { this.children = []; },
	});
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement } });
	const card = createElement();
	const log = { ruleset: 'living', team: [{ name: 'Ива', hero: 'ranger', level: 4, living: { fork: 2, back: 1 } }] };
	assert(!renderHordeHistory(card,log));
	assert(renderLivingHistory(card,log));
	const [fork,back] = card.children[1].children;
	assert.equal(fork.children[1].trim(), 'Развилка ×2');
	assert.equal(back.children[1].trim(), 'Веретено');
	assert.equal(fork.children[0].className, 'live-icon');
	assert.notEqual(fork.children[0].style.backgroundPosition,back.children[0].style.backgroundPosition);
});

test('former director can use all four draft actions on a living late join without a page reload', () => {
	const handlers = {}, out = [];
	const net = { on: (key, fn) => { handlers[key] = fn; }, send: msg => out.push(msg) };
	const game = new Game(net);
	game.me = 2;
	game.begin({ ruleset: 'horde', directorPid: 2, players: [] });
	assert.ok(game.isDirector());
	const ui = {
		show(screen) { this.screen = screen; }, renderLate() {}, holdOffer() {}, showOffer() {},
		hideOffer() {}, focusScreen() {}, setLatePicks(n) { this.left = n; },
	};
	const ctx = {
		net, game, ui, state: {}, stopGame: () => game.stop(), hordeUI: { stop() {} },
		lobbyInvites: { update() {} }, input: { setEnabled() {} }, live: { begin() {} }, sound: { setMode() {} },
	};
	const main = browserSource('main.js');
	for (const event of ['late', 'lvl']) {
		const handler = main.match(new RegExp("net.on\\('" + event + "', \\(msg\\) => \\{[\\s\\S]*?\\n\\}\\);"))[0];
		new Function(...Object.keys(ctx), handler)(...Object.values(ctx));
	}
	const queue = [];
	const room = new Room('LATE', (pid, msg) => { if (pid === game.me) queue.push(msg); });
	room.setRuleset('living');
	room.addPlayer(1, 'Hero', 'knight');
	assert.ok(room.start());
	room.heroes.get(1).level = 8;
	room.lateJoin = true;
	assert.equal(room.beginLateJoin(2, 'Guest', 'ranger'), null);
	const deliver = () => { for (const msg of queue.splice(0)) handlers[msg.t]?.(msg); };
	deliver();
	assert.equal(ui.left, 5);
	assert.equal(game.isDirector(), false);
	assert.equal(game.ruleset, 'living');
	assert.equal(game.directorPid, null);
	for (const action of ['reroll', 'ban', 'skip', 'pick', 'pick', 'pick', 'pick']) {
		const epoch = game.offer.offerEpoch;
		const i = action === 'ban' ? game.offer.choices.findIndex(c => c.ban) : 0;
		assert.ok(game[action](i), action);
		const msg = out.shift();
		assert.equal(msg.t, action);
		assert.equal(msg.offerEpoch, epoch);
		room.handle(game.me, msg);
		deliver();
	}
	assert.equal(room.lateDrafts.size, 0);
	assert.equal(room.heroes.get(game.me).level, 6);
});
