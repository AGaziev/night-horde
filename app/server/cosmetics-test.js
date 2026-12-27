// #19 first step: cosmetic looks opened by existing achievement counters, chosen in the lobby, stored on the server
// for portal users and shown to the room. No network: the app storage is a stub. node server/cosmetics-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { Room, Hub } from './game.js';
import { ProgressStore, parseRecord, recordJson, emptyRecord, progressMsg, playerKey, SCHEMA } from './storage.js';
import { ACH_STATS, GAME_VERSION } from '../public/shared/content.js';
import { COSMETICS, sanitizeCosmetic, ownedCosmetics, cosmeticProgress } from '../public/shared/cosmetics.js';
import { PROTO } from './snapshot-codec.js';

const tick = () => new Promise((r) => setImmediate(r));
const quiet = { warn() {} };
const stub = (initial = {}) => {
	const data = new Map(Object.entries(initial));
	return { data, async get(key) { await tick(); return data.has(key) ? data.get(key) : null; }, async put(key, text) { data.set(key, text); } };
};

test('каталог обликов опирается на существующие счётчики достижений', () => {
	assert.deepEqual(Object.keys(COSMETICS), ['dawn', 'keeper', 'hunter']);
	for (const c of Object.values(COSMETICS)) {
		assert.ok(ACH_STATS.includes(c.stat), c.stat);
		assert.ok(c.need > 0 && c.name && c.icon && c.text);
	}
	assert.equal(sanitizeCosmetic('dawn'), 'dawn');
	for (const bad of ['__proto__', 'toString', '', 'DAWN', 5, null, undefined, {}]) assert.equal(sanitizeCosmetic(bad), null);
	assert.deepEqual(ownedCosmetics({}), []);
	assert.deepEqual(ownedCosmetics(null), []);
	assert.deepEqual(ownedCosmetics({ wins: 1, revives: 9, bosses: 5 }), ['dawn', 'hunter']);
	assert.deepEqual(ownedCosmetics({ wins: 'x', revives: -3 }), []);
	assert.equal(cosmeticProgress('keeper', { revives: 3 }), 'Поднимите союзников: 3/10');
	assert.equal(cosmeticProgress('keeper', { revives: 40 }), 'Поднимите союзников: 10/10');
	assert.equal(cosmeticProgress('nope', {}), '');
});

test('выбор облика хранится в записи игрока: старые записи читаются, закрытый облик не сохраняется', async () => {
	// A record written before #19 has no `cos`: it opens with no look and keeps every counter (#138 moved writes to schema 2,
	// #139 to schema 3 for the wallet; a schema 1 record still reads).
	const old = JSON.stringify({ schema: 1, uid: '42', ach: { wins: 3, revives: 12 }, duos: [], migrated: true, runs: 7, updatedAt: 5 });
	const parsed = parseRecord(old, '42');
	assert.equal(parsed.cos, null);
	assert.equal(parsed.ach.wins, 3);
	assert.equal(parsed.runs, 7);
	assert.equal(SCHEMA, 5); // #428: vow
	assert.equal(emptyRecord('42').cos, null);
	assert.equal(parseRecord(JSON.stringify({ ...JSON.parse(old), cos: 'hunter' }), '42').cos, 'hunter', 'stored choice survives even if the counter dropped');
	assert.equal(parseRecord(JSON.stringify({ ...JSON.parse(old), cos: '<img>' }), '42').cos, null);
	assert.equal(JSON.parse(recordJson({ ...parsed, cos: 'dawn' })).cos, 'dawn');

	let now = 1_000_000;
	const backend = stub({ [playerKey('42')]: old });
	const store = new ProgressStore({ backend, log: quiet, now: () => now });
	assert.equal(store.setCos('42', 'dawn'), false, 'object not read yet');
	await store.retain('42');
	assert.equal(store.setCos('42', 'hunter'), false, 'bosses 0/5: closed look is refused');
	assert.equal(store.record('42').cos, null);
	assert.equal(store.setCos('42', 'bogus'), false);
	assert.equal(store.setCos('42', 'keeper'), true, 'revives 12 ≥ 10');
	assert.equal(store.record('42').cos, 'keeper');
	assert.deepEqual(progressMsg(store, store.record('42')).cos, 'keeper');
	assert.equal('cos' in progressMsg(store, null), false, 'guest prog has no cos');
	assert.equal(store.setCos('42', null), true, 'the look can be removed');
	assert.equal(store.record('42').cos, null);
	assert.equal(store.setCos('42', 'dawn'), true);
	now += 60_000;
	store.tick();
	await store.flush();
	assert.equal(JSON.parse(backend.data.get(playerKey('42'))).cos, 'dawn', 'written to players/<uid>.json');
	const restarted = new ProgressStore({ backend, log: quiet, now: () => now });
	await restarted.retain('42');
	assert.equal(restarted.record('42').cos, 'dawn', 'the choice comes back after a restart');
	assert.equal(restarted.record('42').ach.revives, 12);
});

test('комната показывает облик в лобби, меняет его только до старта и отбрасывает мусор', () => {
	const sent = [];
	const room = new Room('ABCD', (pid, msg) => sent.push({ pid, msg }));
	room.addPlayer(1, 'Аня', 'knight', null, null, 'dawn');
	room.addPlayer(2, 'Боря', 'witch', null, null, '__proto__');
	room.addPlayer(3, 'Вера', 'witch');
	const lobby = () => room.lobbyMsg().players.map(({ pid, cos }) => ({ pid, cos }));
	assert.deepEqual(lobby(), [{ pid: 1, cos: 'dawn' }, { pid: 2, cos: null }, { pid: 3, cos: null }]);
	sent.length = 0;
	room.handle(2, { t: 'cos', id: 'hunter' });
	assert.deepEqual(lobby()[1], { pid: 2, cos: 'hunter' });
	assert.ok(sent.some(({ pid, msg }) => pid === 1 && msg.t === 'lobby' && msg.players[1].cos === 'hunter'), 'the room sees the new look');
	room.handle(2, { t: 'cos', id: 'nope' });
	assert.equal(lobby()[1].cos, null, 'unknown id clears to no look');
	room.handle(1, { t: 'cos', id: null });
	assert.equal(lobby()[0].cos, null);
	room.handle(1, { t: 'cos', id: 'keeper' });
	room.state = 'play';
	sent.length = 0;
	room.handle(1, { t: 'cos', id: 'dawn' });
	assert.equal(room.members.get(1).cos, 'keeper', 'no change during a run');
	assert.equal(sent.length, 0);
	assert.equal(PROTO, 60); // #761 the wall, the hot blade and the ram of the knight
	assert.equal(typeof GAME_VERSION, 'string');
});

test('опоздавший (#9) входит в идущий забег со своим обликом и не теряет его в следующем лобби', () => {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push([pid, msg]));
	hub.onRunEnd = () => new Map();
	hub.addPlayer(1, 'Аня', 'u1');
	hub.addPlayer(2, 'Вика', 'u2');
	hub.handle(1, { t: 'create', mode: 'night', hero: 'knight', cos: 'dawn' });
	const room = hub.players.get(1).room;
	room.start();
	room.time = 60;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch', cos: 'hunter' });
	assert.equal(sent.filter(([p, m]) => p === 2 && m.t === 'err').length, 0, 'late entry accepted');
	assert.equal(room.members.get(2).cos, 'hunter');
	assert.equal(room.lobbyMsg().players.find((p) => p.pid === 2).cos, 'hunter', 'the next lobby keeps the look');
	hub.handle(2, { t: 'leave' });
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch', cos: '__proto__' });
	assert.equal(room.members.get(2)?.cos ?? null, null, 'junk is dropped on a late entry too');
});

test('#596: сохранение знака не меняет облик, прогресс и вещи старой записи', async () => {
	for (const cos of Object.keys(COSMETICS)) {
		const uid = '42';
		const raw = { schema: 3, uid, cos, og: 17, runs: 18, migrated: true, ach: { wins: 2, bosses: 7, revives: 105 },
			own: ['s_inkwell', 't_dawnfive'], wear: { sign: 's_inkwell', title: 't_dawnfive' } };
		const backend = stub({ [playerKey(uid)]: JSON.stringify(raw) });
		const store = new ProgressStore({ backend, log: quiet });
		await store.retain(uid);
		assert.ok(store.setHat(uid, 'halo'));
		await store.flush();
		const restarted = new ProgressStore({ backend, log: quiet });
		await restarted.retain(uid);
		const rec = restarted.record(uid);
		assert.equal(rec.hat, 'halo');
		assert.equal(rec.cos, cos);
		assert.equal(rec.runs, raw.runs);
		assert.equal(rec.og, raw.og);
		for (const key of Object.keys(raw.ach)) assert.equal(rec.ach[key], raw.ach[key]);
		assert.deepEqual(rec.own, raw.own);
		for (const slot of Object.keys(raw.wear)) assert.equal(rec.wear[slot], raw.wear[slot]);
	}
});

test('#596: в списке игроков нет наплечных значков даже у старых профилей', async () => {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cosmetics-client-'));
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
			constructor(tag) {
				this.tag = tag; this.children = []; this.style = {}; this.dataset = {}; this.attributes = {}; this.listeners = {};
				this.classList = { toggle() {} };
			}
			get childElementCount() { return this.children.length; }
			append(...children) { this.children.push(...children); }
			replaceChildren(...children) { this.text = ''; this.children = children; }
			contains(other) { return other === this || this.children.some((child) => child.contains?.(other)); }
			set textContent(value) { this.text = value; this.children = []; }
			get textContent() { return [this.text ?? '', ...this.children.map((n) => n.textContent)].filter(Boolean).join(' '); }
			appendChild(child) { this.children.push(child); return child; }
			setAttribute(key, value) { this.attributes[key] = String(value); }
			getAttribute(key) { return this.attributes[key] ?? null; }
			addEventListener(type, fn) { this.listeners[type] = fn; }
			click() { this.listeners.click?.(); }
		}
		const nodes = new Map();
		const byId = (id) => { if (!nodes.has(id)) nodes.set(id, new Node('div')); return nodes.get(id); };
		Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: (tag) => new Node(tag), getElementById: byId } });
		Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: class { observe() {} disconnect() {} } });
		const { UI } = await import(pathToFileURL(path.join(tmp, 'ui.js')));
		const ui = Object.create(UI.prototype);
		ui.selectHero = () => {}; ui.renderDuoBook = () => {};
		ui.lookTag = () => assert.fail('legacy badge requested');
		const players = Object.keys(COSMETICS).map((cos, pid) => ({ pid, name: 'Игрок', hero: 'witch', cos }));
		ui.renderLobby({ code: 'ABCDEF', mode: 'lunch', host: 1, players }, 2);
		const rows = byId('lobby-players').children;
		assert.equal(rows.length, players.length);
		for (const row of rows) assert.doesNotMatch(row.textContent, /Ловчий|Хранитель|Рассвет/);
	} finally {
		if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument);
		else delete globalThis.document;
		if (oldObserver) Object.defineProperty(globalThis, 'ResizeObserver', oldObserver);
		else delete globalThis.ResizeObserver;
		fs.rmSync(tmp, { recursive: true, force: true });
	}
});
