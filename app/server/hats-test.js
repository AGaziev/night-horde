// #138: hats for rare achievements — counters, storage, the server check, run accounting, mid-run opening, sprites.
// No network: the app storage is a stub. node server/hats-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { Room, Hub } from './game.js';
import { ProgressStore, parseRecord, recordJson, emptyRecord, progressMsg, playerKey, sanitizeAch, mergeProgress, hatMsg, SCHEMA, BOARD_SCHEMA } from './storage.js';
import { ACH_STATS, HEROES, MODES, mergeAchStats, heroBit } from '../public/shared/content.js';
import { HATS, HAT_IDS, sanitizeHat, hatOwned, ownedHats, hatProgress, allHatsStats } from '../public/shared/hats.js';
import { hatRunStats, hatTick, hatsOfRun, hatChatLine, lordSoloHp, LIVE_HATS } from './hats-run.js';
import { soloRoomWithLord } from './finale-lord-fixture.js';
import { Chat } from './chat.js';

const tick = () => new Promise((r) => setImmediate(r));
const quiet = { warn() {} };
const stub = (initial = {}) => {
	const data = new Map(Object.entries(initial));
	return { data, async get(key) { await tick(); return data.has(key) ? data.get(key) : null; }, async put(key, text) { data.set(key, text); } };
};
const ALL = 2 ** Object.keys(HEROES).length - 1;

test('набор шапок: шесть, на существующих и новых счётчиках, мусор отбрасывается', () => {
	assert.deepEqual(HAT_IDS, ['crown', 'horns', 'feather', 'banner', 'halo', 'hood']);
	assert.deepEqual(HAT_IDS.map((id) => HATS[id].name), ['Призрачная корона', 'Серп луны', 'Неугасимый огарок', 'Вымпел стаи', 'Нимб спасителя', 'Блуждающая душа']);
	for (const h of Object.values(HATS)) assert.ok(ACH_STATS.includes(h.stat) && h.need > 0 && h.name && h.text, h.name);
	for (const bad of ['__proto__', 'toString', '', 'CROWN', 5, null, undefined, {}]) assert.equal(sanitizeHat(bad), null);
	assert.deepEqual(ownedHats({}), []);
	assert.deepEqual(ownedHats(null), []);
	assert.deepEqual(ownedHats(allHatsStats()), HAT_IDS);
	// Thresholds exactly at the edge.
	assert.equal(hatOwned({ lordHeroes: ALL - 1 }, 'crown'), false);
	assert.equal(hatOwned({ lordHeroes: ALL }, 'crown'), true);
	assert.equal(hatOwned({ lordDmg: 999_999 }, 'horns'), false);
	assert.equal(hatOwned({ cleanNight: 899 }, 'feather'), false, 'took 101');
	assert.equal(hatOwned({ cleanNight: 900 }, 'feather'), true, 'took 100');
	assert.equal(hatOwned({ revives: 99 }, 'halo'), false);
	assert.equal(hatOwned({ revives: 100 }, 'halo'), true);
	assert.equal(hatOwned({ kills: 100_000 }, 'hood'), true);
	assert.equal(hatOwned({ packFlawless: 1 }, 'banner'), true);
	// Progress lines; hats on new counters say they count from this release.
	assert.equal(hatProgress('halo', { revives: 37 }), 'Подъёмов союзников: 37/100');
	assert.match(hatProgress('crown', { lordHeroes: heroBit('knight') | heroBit('witch') }), /^Владыка повержен героями: 2\/8 · осталось: Следопыт, .*\(считается с выпуска v55\)$/);
	assert.match(hatProgress('horns', { lordDmg: 214_000 }), /^Урон по Владыке: 214\s000 \/ 1\s000\s000/);
	assert.match(hatProgress('feather', { cleanNight: 660 }), /^Лучшая ночь: получено 340 урона, нужно не больше 100/);
	assert.match(hatProgress('feather', {}), /^Переживите «Полную ночь»/);
	assert.equal(hatProgress('nope', {}), '');
});

test('счётчики: маска героев складывается через ИЛИ, мусор не открывает «всех героев», старые записи читаются', () => {
	const t = mergeAchStats({ lordHeroes: 0b1001, kills: 10, cleanNight: 600, lordDmg: 5 }, { lordHeroes: 0b0011, kills: 5, cleanNight: 400, lordDmg: 7 });
	assert.equal(t.lordHeroes, 0b1011);
	assert.equal(t.kills, 15);
	assert.equal(t.cleanNight, 600, 'best night, not a sum');
	assert.equal(t.lordDmg, 12);
	assert.equal(mergeAchStats(t, { lordHeroes: 0b1011 }).lordHeroes, 0b1011, 'OR is idempotent');
	// A huge or junk mask keeps only real hero bits: clamping would have opened the crown.
	assert.equal(sanitizeAch({ lordHeroes: 256 }).lordHeroes, 0);
	assert.equal(sanitizeAch({ lordHeroes: 2 ** 30 + 3 }).lordHeroes, 3);
	assert.equal(sanitizeAch({ lordHeroes: -1, cleanNight: 5000 }).lordHeroes, 0);
	assert.equal(sanitizeAch({ cleanNight: 5000 }).cleanNight, 1000);
	// Browser ↔ server: the mask joins by OR in both orders.
	const a = { ach: { lordHeroes: 0b0101, kills: 30 } }, b = { ach: { lordHeroes: 0b1010, kills: 20 } };
	assert.equal(mergeProgress(a, b).ach.lordHeroes, 0b1111);
	assert.deepEqual(mergeProgress(a, b), mergeProgress(b, a));
	// A record written before #138: new counters are 0, nothing else is lost, no hat.
	const old = JSON.stringify({ schema: 1, uid: '42', ach: { wins: 3, revives: 120, lords: 2 }, duos: [], migrated: true, runs: 7, updatedAt: 5, cos: 'keeper' });
	const parsed = parseRecord(old, '42');
	assert.equal(parsed.hat, null);
	assert.equal(parsed.cos, 'keeper');
	assert.deepEqual([parsed.ach.revives, parsed.ach.lords, parsed.ach.kills, parsed.ach.lordHeroes], [120, 2, 0, 0]);
	assert.equal(emptyRecord('1').hat, null);
	assert.equal(parseRecord(JSON.stringify({ ...JSON.parse(old), hat: 'halo' }), '42').hat, 'halo', 'revives 120 keep the halo');
	assert.equal(parseRecord(JSON.stringify({ ...JSON.parse(old), hat: 'crown' }), '42').hat, null, 'a hat the totals do not open is dropped');
	assert.equal(JSON.parse(recordJson({ ...parsed, hat: 'halo' })).hat, 'halo');
});

test('сервер хранит шапку игрока портала и не даёт надеть закрытую', async () => {
	let now = 1_000_000;
	const backend = stub({ [playerKey('42')]: JSON.stringify({ schema: 1, uid: '42', ach: { revives: 100, kills: 99_999 }, duos: [], migrated: true, runs: 3 }) });
	const store = new ProgressStore({ backend, log: quiet, now: () => now });
	assert.equal(store.setHat('42', 'halo'), false, 'object not read yet');
	await store.retain('42');
	assert.equal(store.setHat('42', 'hood'), false, '99 999 kills: closed');
	assert.equal(store.setHat('42', 'bogus'), false);
	assert.equal(store.record('42').hat, null);
	assert.equal(store.setHat('42', 'halo'), true);
	assert.equal(progressMsg(store, store.record('42')).hat, 'halo');
	assert.equal('hat' in progressMsg(store, null), false, 'guest prog has no hat');
	// A run adds kills: the hood opens.
	store.addRun('42', { ach: { kills: 1 } });
	assert.equal(store.setHat('42', 'hood'), true);
	now += 60_000;
	store.tick();
	await store.flush();
	const restarted = new ProgressStore({ backend, log: quiet, now: () => now });
	await restarted.retain('42');
	assert.equal(restarted.record('42').hat, 'hood', 'the choice comes back after a restart');
	assert.equal(restarted.record('42').ach.kills, 100_000);
});

test('комната: шапка в лобби и в начале забега, гостю не надеть закрытую по его же счётчикам', () => {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push([pid, msg]));
	hub.onRunEnd = () => new Map();
	hub.addPlayer(1, 'Аня', null);
	hub.addPlayer(2, 'Вика', null);
	// Guests: server.js passes the browser totals as hatBase; here the Hub gets them directly.
	hub.handle(1, { t: 'create', mode: 'night', hero: 'knight', hat: 'halo', hatBase: { revives: 100 } });
	const room = hub.players.get(1).room;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch', hat: '__proto__', hatBase: {} });
	const lobby = () => room.lobbyMsg().players.map(({ pid, hat }) => ({ pid, hat }));
	assert.deepEqual(lobby(), [{ pid: 1, hat: 'halo' }, { pid: 2, hat: null }]);
	room.handle(2, { t: 'hat', id: 'crown' });
	assert.equal(room.members.get(2).hat, null, 'closed by the totals the browser sent');
	room.handle(1, { t: 'hat', id: null });
	assert.equal(room.members.get(1).hat, null);
	room.handle(1, { t: 'hat', id: 'halo' });
	room.start();
	assert.equal(room.startMsg().players.find((p) => p.pid === 1).hat, 'halo', 'others see it in the fight');
	room.handle(1, { t: 'hat', id: null });
	assert.equal(room.members.get(1).hat, 'halo', 'no change during a run');
});

const fakeRoom = (heroes, extra = {}) => ({
	heroes: new Map(heroes.map((h) => [h.pid, h])), members: new Map(heroes.map((h) => [h.pid, { hatBase: h.base ?? null }])),
	mode: 'night', runLength: MODES.night.seconds, isHorde: false, daily: null, grade: 1, time: 0, fin: null,
	sent: [], broadcast(m) { this.sent.push(m); }, ...extra,
});
const hero = (pid, o = {}) => ({ pid, name: 'P' + pid, hero: 'knight', kills: 0, revives: 0, taken: 0, downsBy: {}, ...o });

test('забег: Венец по доле урона, Рога с потолком, Перо по полученному урону, Знамя группе от трёх', () => {
	const by = new Map([[1, 70_000], [2, 25_000], [3, 5_000]]);
	const room = fakeRoom([hero(1, { hero: 'witch', kills: 1500 }), hero(2, { hero: 'smith', taken: 100 }), hero(3, { hero: 'herald', taken: 101 })],
		{ grade: 2, fin: { lord: { by, soloHp: 50_000 } } });
	const s = [...room.heroes.values()].map((h) => hatRunStats(room, h, true));
	// Even share of three is 1/3: half of it is 16,7%. 70% and 25% count, 5% does not.
	assert.deepEqual(s.map((x) => x.lordHeroes), [heroBit('witch'), heroBit('smith'), 0]);
	assert.deepEqual(s.map((x) => x.lordDmg), [50_000, 25_000, 5_000], 'no more than the solo Lord per run');
	assert.deepEqual(s.map((x) => x.cleanNight), [1000, 900, 899]);
	assert.deepEqual(s.map((x) => x.packFlawless), [1, 1, 1]);
	assert.equal(s[0].kills, 1500);
	// «Ночь пережита» without the Lord: no crown; lunch: no feather; a loss: nothing of both.
	assert.equal(hatRunStats({ ...room, grade: 1 }, room.heroes.get(1), true).lordHeroes, 0);
	assert.equal(hatRunStats({ ...room, mode: 'lunch', runLength: MODES.lunch.seconds }, room.heroes.get(2), true).cleanNight, 0);
	assert.deepEqual([hatRunStats(room, room.heroes.get(2), false).cleanNight, hatRunStats(room, room.heroes.get(2), false).packFlawless], [0, 0]);
	// One down anywhere spoils the banner for everyone; two heroes are not a pack; a catch-up hero does not count.
	room.anyDown = true;
	assert.equal(hatRunStats(room, room.heroes.get(1), true).packFlawless, 0);
	const pair = fakeRoom([hero(1), hero(2), hero(3, { lateJoin: true })]);
	assert.equal(hatRunStats(pair, pair.heroes.get(1), true).packFlawless, 0, 'two from the start + one catch-up');
});

test('потолок «Рогов» — здоровье Владыки одного героя в этом режиме, в группе его здоровье больше', () => {
	const solo = soloRoomWithLord(Room, { name: 'HAT1' });
	assert.ok(solo.fin.lord.soloHp > 0);
	assert.ok(Math.abs(solo.fin.lord.soloHp - solo.fin.lord.maxHp) / solo.fin.lord.maxHp < 1e-9, 'solo: equals his health');
	const r = new Room('HAT4', () => {});
	for (let p = 1; p <= 4; p++) r.addPlayer(p, 'P' + p, 'knight');
	r.start();
	r.time = solo.time;
	assert.ok(Math.abs(lordSoloHp(r, r.bossAt.length - 1) / lordSoloHp(solo, solo.bossAt.length - 1) - 1) < 1e-9, 'does not depend on the group size');
});

test('шапка открывается посреди забега один раз и сразу видна всем', () => {
	const room = fakeRoom([hero(1, { revives: 3, base: { revives: 97 } }), hero(2, { kills: 10, base: { kills: 50 } }), hero(3, { base: null })]);
	hatTick(room);
	assert.deepEqual(room.sent, [{ t: 'hatOpen', pid: 1, name: 'P1', hat: 'halo' }]);
	assert.equal(room.heroes.get(1).hat, 'halo', 'put on for this run');
	room.time = 0.5;
	hatTick(room);
	room.time = 2;
	hatTick(room);
	assert.equal(room.sent.length, 1, 'once');
	// Already owned before the run: no event.
	const owned = fakeRoom([hero(1, { revives: 5, base: { revives: 120 } })]);
	hatTick(owned);
	assert.equal(owned.sent.length, 0);
	// Daily and Horde never count.
	const daily = fakeRoom([hero(1, { revives: 3, base: { revives: 97 } })], { daily: { mods: {} } });
	hatTick(daily);
	assert.equal(daily.sent.length, 0);
	assert.deepEqual(LIVE_HATS, ['horns', 'halo', 'hood']);
});

test('итоги: открытые за забег шапки у каждого, строка в чат комнаты', () => {
	const room = fakeRoom([hero(1, { base: { revives: 99 } }), hero(2, { base: {} }), hero(3, { base: {} })]);
	const stats = [
		{ pid: 1, name: 'Аня', ach: { revives: 1, packFlawless: 1 } },
		{ pid: 2, name: 'Боря', ach: { packFlawless: 1 } },
		{ pid: 3, name: 'Вера', ach: null },
	];
	const opened = hatsOfRun(room, stats);
	assert.deepEqual(stats.map((s) => s.hats), [['banner', 'halo'], ['banner'], undefined]);
	assert.equal(room.members.get(1).hatBase.revives, 100, 'the room keeps the new totals for the next run');
	assert.equal(hatChatLine(opened), 'Вымпел стаи: Аня, Боря · Нимб спасителя: Аня');
	const chat = new Chat(() => 5);
	const m = chat.system('✦ Открыт знак — ' + hatChatLine(opened));
	assert.equal(m.pid, 0);
	assert.ok(chat.snapshot().includes(m));
	assert.deepEqual(hatsOfRun(room, [{ pid: 1, name: 'Аня', ach: { revives: 1 } }])[0], undefined, 'nothing new the second time');
});

test('настоящий забег: счётчики шапок идут в ach итогов и в тоталы игрока портала', () => {
	const sent = [];
	const r = new Room('HATRUN', (pid, msg) => sent.push(msg));
	r.addPlayer(1, 'Аня', 'knight', null, null, null, null, { kills: 99_990 });
	r.start();
	r.heroes.get(1).kills = 12;
	r.finish(true, 1);
	const over = sent.find((m) => m.t === 'over');
	const st = over.stats.find((s) => s.pid === 1);
	assert.equal(st.ach.kills, 12);
	assert.ok(st.hats.includes('hood'), '99 990 + 12 ≥ 100 000');
	assert.ok(st.hats.includes('feather'), 'a night won with no damage taken');
	for (const k of ['lordHeroes', 'lordDmg', 'cleanNight', 'packFlawless']) assert.ok(k in st.ach, k);
	assert.ok(sent.some((m) => m.t === 'chat' && /Блуждающая душа: Аня/.test(m.m?.text)), 'one line in the room chat');
});

// --- CEO review of #381 ---

test('Знамя: павший и вышедший герой всё равно портит его оставшимся, без падений трое получают', () => {
	const run = (fall) => {
		const sent = [];
		const r = new Room(fall ? 'BANNF' : 'BANNO', (pid, msg) => sent.push(msg));
		for (let p = 1; p <= 4; p++) r.addPlayer(p, 'P' + p, 'knight', null, null, null, null, {});
		r.start();
		if (fall) r.downHero(r.heroes.get(4), 'spit');
		r.removePlayer(4); // leaves the run, fallen or not
		assert.equal(r.heroes.size, 3);
		r.finish(true, 1);
		return sent.find((m) => m.t === 'over').stats.filter((s) => s.ach).map((s) => s.ach.packFlawless);
	};
	assert.deepEqual(run(true), [0, 0, 0], 'the fall is remembered after the fallen hero left');
	assert.deepEqual(run(false), [1, 1, 1], 'three left without a fall: the banner');
});

test('повторный забег в той же комнате проверяет шапки по своим часам', () => {
	const sent = [];
	const r = new Room('HATAGAIN', (pid, msg) => sent.push(msg));
	r.addPlayer(1, 'Аня', 'knight', null, null, null, null, { kills: 99_990 });
	r.start();
	r.time = 600; // a long first night: the next check would be at 601 s of its clock
	hatTick(r);
	r.finish(false, 0);
	r.handle(1, { t: 'again' });
	assert.equal(r.state, 'lobby');
	r.start();
	assert.equal(r.time, 0);
	r.heroes.get(1).kills = 10;
	r.time = 2;
	hatTick(r);
	assert.deepEqual(sent.filter((m) => m.t === 'hatOpen').map((m) => m.hat), ['hood'], 'opens at the threshold in the second run');
});

test('откат на сервер схемы 1: запись с шапками он только читает и не перезаписывает', async () => {
	let now = 1_000_000;
	const backend = stub({ [playerKey('42')]: JSON.stringify({ schema: 1, uid: '42', ach: { revives: 100 }, duos: [], migrated: true, runs: 3 }) });
	const store = new ProgressStore({ backend, log: quiet, now: () => now });
	await store.retain('42');
	store.addRun('42', { ach: { kills: 7, cleanNight: 950, lordHeroes: heroBit('witch') } });
	assert.equal(store.setHat('42', 'halo'), true);
	now += 60_000;
	store.tick();
	await store.flush();
	const saved = backend.data.get(playerKey('42'));
	const obj = JSON.parse(saved);
	// A schema-1 server drops unknown fields when it saves, so the object must carry a schema it does not write.
	assert.equal(SCHEMA, 3); // #139/#432: the wallet and bundles
	assert.equal(obj.schema, 3);
	assert.deepEqual([obj.hat, obj.ach.kills, obj.ach.cleanNight, obj.ach.lordHeroes], ['halo', 7, 950, heroBit('witch')]);
	// The old server (main before #138) runs the same load as this one with SCHEMA = 1: `rec.schema > SCHEMA` → read-only.
	// Its view of this object is what this store sees for an object one schema ahead: it is never written back.
	const ahead = stub({ [playerKey('42')]: JSON.stringify({ ...obj, schema: SCHEMA + 1 }) });
	const before = ahead.data.get(playerKey('42'));
	const old = new ProgressStore({ backend: ahead, log: quiet, now: () => now });
	assert.equal(await old.retain('42'), null, 'read-only: the player stays in the browser');
	old.addRun('42', { ach: { wins: 1 } });
	assert.equal(old.setHat('42', null), false);
	now += 60_000;
	old.tick();
	await old.flush();
	assert.equal(ahead.data.get(playerKey('42')), before, 'not a byte changed');
	// The board did not change its shape and stays at schema 1 for older servers.
	assert.equal(BOARD_SCHEMA, 1);
	// And back on the new server the object of schema 2 reads with everything in it.
	const back = new ProgressStore({ backend, log: quiet, now: () => now });
	const rec = await back.retain('42');
	assert.deepEqual([rec.hat, rec.ach.kills, rec.ach.cleanNight], ['halo', 7, 950]);
});

test('вход с UID: пока запись читается, браузеру не верят ни в шапке, ни в счётчиках', async () => {
	let release;
	const gate = new Promise((r) => { release = r; });
	const data = new Map([[playerKey('42'), JSON.stringify({ schema: 1, uid: '42', ach: { revives: 100 }, duos: [], migrated: true, runs: 1 })]]);
	const backend = { data, async get(key) { await gate; return data.get(key) ?? null; }, async put(key, text) { data.set(key, text); } };
	const store = new ProgressStore({ backend, log: quiet });
	const loaded = store.retain('42');
	assert.equal(store.reading('42'), true);
	const forged = { revives: 100, kills: 1e9, wins: 99, lordHeroes: ALL, packFlawless: 9, cleanNight: 1000, lordDmg: 1e9 };
	// create/join: the browser's hat and totals are dropped while the object is read.
	const join = hatMsg(store, '42', { t: 'join', code: 'X', hat: 'crown', ach: forged });
	assert.deepEqual([join.msg.hat, join.msg.hatBase], [null, null]);
	assert.match(hatMsg(store, '42', { t: 'hat', id: 'crown' }).err, /загружается/);
	// A guest is not affected: its own browser totals, checked by the room.
	assert.equal(hatMsg(store, null, { t: 'join', hat: 'halo', ach: { revives: 100 } }).msg.hatBase.revives, 100);
	// The room: the member joined while reading cannot put on anything; the object comes in — the server totals decide.
	const sent = [];
	const r = new Room('HATUID', (pid, msg) => sent.push(msg));
	r.addPlayer(1, 'Аня', 'knight', null, '42', null, join.msg.hat, join.msg.hatBase);
	assert.equal(r.members.get(1).hat, null);
	release();
	await loaded;
	assert.equal(store.reading('42'), false);
	assert.equal(hatMsg(store, '42', { t: 'hat', id: 'crown' }).err, 'Этот знак ещё не открыт');
	const ok = hatMsg(store, '42', { t: 'hat', id: 'halo' });
	assert.deepEqual([ok.msg.id, ok.changed], ['halo', true]);
	r.setHatBase(1, store.record('42').hat, store.record('42').ach);
	assert.equal(r.members.get(1).hat, 'halo');
	assert.equal(r.members.get(1).hatBase.kills, 0, 'server totals, not the forged ones');
	r.setHatBase(1, 'crown', store.record('42').ach);
	assert.equal(r.members.get(1).hat, null, 'a hat the totals do not open is not put on');
});

test('вход с UID: ошибка чтения → старт без гостевой шапки → запись пришла, открытие в бою засчитано', async () => {
	let now = 1_000_000, broken = true;
	const data = new Map([[playerKey('42'), JSON.stringify({ schema: 2, uid: '42', ach: { revives: 99 }, duos: [], migrated: true, runs: 1 })]]);
	const backend = { data, async get(key) { await tick(); if (broken) throw new Error('503'); return data.get(key) ?? null; }, async put(key, text) { data.set(key, text); } };
	const sent = [];
	const r = new Room('HATFAIL', (pid, msg) => sent.push(msg));
	// server.js: sendProgress → syncHat once the object comes in.
	const store = new ProgressStore({ backend, log: quiet, now: () => now, onLoaded: (uid, rec) => r.setHatBase(1, rec.hat, rec.ach) });
	assert.equal(await store.retain('42'), null, 'the read failed');
	assert.equal(store.reading('42'), false);
	const join = hatMsg(store, '42', { t: 'create', hat: 'crown', ach: { lordHeroes: ALL, revives: 100 } });
	assert.deepEqual([join.msg.hat, join.msg.hatBase], [null, null], 'guest hat and totals are not confirmed after a failed read');
	assert.match(hatMsg(store, '42', { t: 'hat', id: 'crown' }).err, /загружается/);
	r.addPlayer(1, 'Аня', 'knight', null, '42', null, join.msg.hat, join.msg.hatBase);
	r.start();
	assert.equal(r.startMsg().players[0].hat, null, 'starts without a hat');
	hatTick(r);
	assert.equal(sent.filter((m) => m.t === 'hatOpen').length, 0);
	// The storage is back: the retry reads the object and the room takes the server totals mid-run.
	broken = false;
	now += 60_000;
	store.tick();
	while (!store.record('42')) await tick();
	assert.equal(r.members.get(1).hatBase.revives, 99);
	r.heroes.get(1).revives = 1;
	r.time = 5;
	hatTick(r);
	assert.deepEqual(sent.filter((m) => m.t === 'hatOpen').map((m) => m.hat), ['halo'], 'a rightful opening in the fight');
	r.finish(true, 1);
	assert.ok(sent.find((m) => m.t === 'over').stats[0].hats.includes('halo'));
});

test('спрайты: шесть лент Codex (клетка 64²) в манифесте, у каждого героя точки шапки на 5 кадров', () => {
	const manifest = JSON.parse(fs.readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
	for (const id of HAT_IDS) {
		const m = manifest['hat_' + id];
		const frames = id === 'halo' ? 4 : 8;
		assert.equal(m.fps, 6);
		assert.deepEqual([m.file, m.cell, m.frames, m.anchor], [`hat_${id}.png`, [64, 64], frames, [32, 60]], id);
		const png = fs.readFileSync(new URL('../public/sprites/' + m.file, import.meta.url));
		assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [frames * 64, 64], id);
	}
	for (const id of Object.keys(HEROES)) {
		const hat = manifest[id].hat;
		assert.equal(hat?.length, 5, id);
		for (const [x, y] of hat) assert.ok(x >= 0 && x < 96 && y >= 0 && y < 96, id);
		// the hat sits on the head, not on the top pixel of the cell; the halo floats above that point
		for (const [, y] of hat.slice(0, 4)) assert.ok(y >= 12, `${id}: seat below the cell top`);
		const halo = manifest[id].hatHalo;
		assert.equal(halo?.length, 4, id);
		halo.forEach(([x, y], k) => assert.ok(x === hat[k][0] && y < hat[k][1], `${id}: halo above the head`));
	}
});

test('переход один на аккаунт, в том числе в двух сессиях, после перезапуска и при пустом первом входе', async () => {
	const backend = stub();
	const store = new ProgressStore({ backend, log: quiet });
	await Promise.all([store.retain('42'), store.retain('42'), store.retain('43')]);
	store.migrate('42', { ach: { revives: 101, kills: 123456 } });
	store.setHat('42', 'hood');
	assert.equal(store.takeSignNotice('42'), 'Ваша шапка стала знаком: Блуждающая душа');
	assert.equal(store.takeSignNotice('42'), null);
	assert.equal(store.takeSignNotice('43'), null);
	store.migrate('43', {});
	assert.equal(store.takeSignNotice('43'), null);
	store.addRun('43', { ach: { revives: 100 } });
	await store.flush();
	const again = new ProgressStore({ backend, log: quiet });
	for (const uid of ['42', '43']) {
		await again.retain(uid);
		assert.equal(again.takeSignNotice(uid), null);
	}
	assert.equal(again.record('42').hat, 'hood');
	assert.equal(again.record('43').ach.revives, 100);
});

test('текст перехода следует выбору и порядку знаков', async () => {
	const { signNotice } = await import('../public/shared/hats.js');
	assert.equal(signNotice({}, null), null);
	assert.equal(signNotice({ revives: 101 }, null), 'Ваша шапка стала знаком: Нимб спасителя');
	assert.equal(signNotice({ revives: 101, lordDmg: 1e6 }, null), 'Ваши шапки стали знаками: Серп луны, Нимб спасителя');
});

test('поздняя загрузка записи: достижение в ожидающем забеге не было открыто до выпуска', async () => {
	const old = JSON.stringify({ schema: 3, uid: '42', migrated: true, ach: { revives: 99 }, hat: null });
	const store = new ProgressStore({ backend: stub({ [playerKey('42')]: old }), log: quiet });
	const loading = store.retain('42');
	store.addRun('42', { ach: { revives: 1 } });
	await loading;
	assert.equal(store.record('42').ach.revives, 100);
	assert.equal(store.takeSignNotice('42'), null);
});

test('К16: прогресс для старой вкладки не расходует показ, первая миграция учитывает выбранный знак', async () => {
	const store = new ProgressStore({ backend: stub(), log: quiet });
	const rec = await store.retain('42');
	assert.equal(progressMsg(store, rec).signsPending, undefined);
	store.migrate('42', { ach: { revives: 111, kills: 100123 }, hat: 'hood' });
	assert.equal(rec.hat, 'hood');
	for (let i = 0; i < 2; i++) {
		const msg = progressMsg(store, rec);
		assert.equal(msg.signsPending, true);
		assert.equal(msg.signNotice, undefined);
		assert.equal(rec.signsSeen, false);
	}
	assert.equal(store.takeSignNotice('42'), 'Ваша шапка стала знаком: Блуждающая душа');
	assert.equal(progressMsg(store, rec).signsPending, undefined);
	assert.equal(store.takeSignNotice('42'), null);
});

test('К16: первый импорт добавляет старые открытия к снимку до очереди, закрытый знак не надевается', async () => {
	const old = JSON.stringify({ schema: 3, uid: '42', migrated: false, ach: { revives: 99, lordDmg: 1e6 } });
	const store = new ProgressStore({ backend: stub({ [playerKey('42')]: old }), log: quiet });
	const loading = store.retain('42');
	store.addRun('42', { ach: { revives: 1 } });
	await loading;
	const rec = store.migrate('42', { ach: { kills: 100000, revives: 100 }, beforeRun: { kills: 100000, revives: 99 }, hat: 'crown' });
	assert.equal(rec.hat, null);
	assert.equal(rec.ach.revives, 100);
	assert.equal(store.takeSignNotice('42'), 'Ваши шапки стали знаками: Серп луны, Блуждающая душа');
});

test('К16: накопленный забег уже есть в локальных итогах, выбор на сервере имеет приоритет', async () => {
	const old = JSON.stringify({ schema: 3, uid: '42', migrated: false, ach: { lordDmg: 1e6 }, hat: 'horns' });
	const store = new ProgressStore({ backend: stub({ [playerKey('42')]: old }), log: quiet });
	const loading = store.retain('42');
	store.addRun('42', { ach: { revives: 1 } });
	await loading;
	const beforeRun = { kills: 100000, revives: 99 };
	const rec = store.migrate('42', { ach: { ...beforeRun, revives: 100 }, beforeRun, hat: 'hood' });
	assert.equal(rec.hat, 'horns');
	assert.equal(rec.ach.revives, 100);
	assert.equal(store.takeSignNotice('42'), 'Ваша шапка стала знаком: Серп луны');
});

test('К17: открытие в старой вкладке до первого запроса не считается прежней шапкой', async () => {
	const backend = stub();
	const store = new ProgressStore({ backend, log: quiet });
	await store.retain('42');
	store.migrate('42', { ach: { revives: 99 } });
	store.addRun('42', { ach: { revives: 1 } });
	await store.flush();
	const again = new ProgressStore({ backend, log: quiet });
	await again.retain('42');
	assert.equal(again.record('42').ach.revives, 100);
	assert.equal(again.takeSignNotice('42'), null);
	assert.equal(JSON.parse(recordJson(again.record('42'))).beforeSignRun, undefined);
});
