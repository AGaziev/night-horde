// #139: огарки and «Лавка Свечника» on the server — the formula, the catalog and today's deal, the wallet in the player
// object (schema 2, veteran gift, one payout per runId, purchases) and the room (worn items in the lobby, the chat and
// the results). No network: the app storage is a stub. node server/wallet-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room, Hub } from './game.js';
import { ProgressStore, parseRecord, recordJson, emptyRecord, progressMsg, playerKey, SCHEMA, PAID_KEEP } from './storage.js';
import { runOgarki, hordeOgarki, veteranGift, OG } from './wallet.js';
import {
	SHOP_ITEMS, SHOP_SOON, SHOP_SLOTS, shopItem, sanitizeShopId, sanitizeOwned, sanitizeWear, dealFor, priceOf, utcDay, ogWord,
	buyItem, wearItem, setGoalItem, shopError,
} from '../public/shared/shop.js';
import { PROTO } from './snapshot-codec.js';

const tick = () => new Promise((r) => setImmediate(r));
const quiet = { warn() {} };
const stub = (initial = {}) => {
	const data = new Map(Object.entries(initial));
	return { data, async get(key) { await tick(); return data.has(key) ? data.get(key) : null; }, async put(key, text) { data.set(key, text); } };
};
const sum = (og) => og.lines.reduce((s, l) => s + l.v, 0);

test('формула огарков: таблица 2.2 дизайна, потолки и строки', () => {
	const rows = [
		[{ present: 180 }, 4],
		[{ present: 480, bosses: 2, revives: 1, awards: 1 }, 18],
		[{ present: 750, bosses: 4, revives: 2, awards: 1 }, 29],
		[{ present: 900, grade: 1, bosses: 4, revives: 2, awards: 1 }, 42],
		[{ present: 850, time: 850, grade: 2, bosses: 5, revives: 2, awards: 2 }, 56],
	];
	for (const [args, n] of rows) {
		const og = runOgarki(args);
		assert.equal(og.n, n, JSON.stringify(args));
		assert.equal(sum(og), og.n, 'lines add up');
	}
	assert.equal(runOgarki({ present: 900, grade: 2, bosses: 99, revives: 99, awards: 99 }).n, 59, 'caps: 20 + 20 + 10 + 5 + 4');
	assert.ok(runOgarki({ present: 900, grade: 2, bosses: 99, revives: 99, awards: 99 }).n <= OG.cap);
	assert.deepEqual(runOgarki({ present: 59.9 }), { n: 0, lines: [{ k: 'short', label: 'Слишком короткая ночь — огарков нет', v: 0 }] });
	assert.equal(runOgarki({ present: 60 }).n, 1);
	assert.equal(runOgarki({ present: 600, len: 600, mode: 'lunch', grade: 1 }).n, 24, 'Обед ×0,8: 16 + 8');
	assert.equal(runOgarki({ present: 480 }).lines[0].label, 'Дожили до 08:00');
	assert.equal(runOgarki({ present: 900, grade: 1 }).lines[0].label, 'Дожили до рассвета');
	// The Lord slain at 12:00 does not shorten the night: the run counts to the dawn.
	assert.equal(runOgarki({ present: 720, time: 720, grade: 2 }).n, 40);
	// A catch-up hero: his own presence, his own label.
	const late = runOgarki({ present: 600, time: 900, grade: 1, late: true });
	assert.equal(late.n, Math.round(20 * 600 / 900) + Math.round(10 * 600 / 900));
	assert.match(late.lines[0].label, /опозданием: 10:00/);
	// Daily challenge: the seal once for a win; a second attempt of the day pays nothing.
	const dly = runOgarki({ present: 900, grade: 1, daily: true });
	assert.equal(dly.lines.at(-1).k, 'seal');
	assert.equal(dly.n, 30 + OG.seal);
	assert.equal(runOgarki({ present: 400, daily: true }).lines.some((l) => l.k === 'seal'), false, 'no seal for a lost challenge');
	assert.deepEqual(runOgarki({ present: 900, grade: 1, daily: true, dailyPaid: true }).n, 0);
	assert.deepEqual(hordeOgarki().n, 0);
	assert.equal(veteranGift(7, 3, 1), 75);
	assert.equal(veteranGift(100, 0, 0), 250);
	assert.equal(veteranGift(0, 0, 0), 0);
	assert.equal(veteranGift(-5, 'x', null), 0);
});

test('каталог лавки, товар дня и правила покупки одинаковы на сервере и в браузере', () => {
	const by = (slot) => SHOP_ITEMS.filter((i) => i.slot === slot).length;
	assert.deepEqual([by('title'), by('sign'), by('plate')], [8, 7, 4]);
	assert.equal(new Set(SHOP_ITEMS.map((i) => i.id)).size, SHOP_ITEMS.length);
	for (const it of SHOP_ITEMS) assert.ok(SHOP_SLOTS.includes(it.slot) && it.price >= 40 && it.price <= 300 && it.name && it.text, it.id);
	for (const it of SHOP_ITEMS.filter((i) => i.slot === 'sign')) assert.match(it.cell, /^sign:/);
	assert.deepEqual(SHOP_SOON.map((s) => s.price), [125, 200, 300]);
	for (const bad of ['__proto__', 'toString', '', 5, null, undefined, {}, 'soon_hero']) assert.equal(sanitizeShopId(bad), null);
	assert.deepEqual(sanitizeOwned(['s_owl', 's_owl', 'x', 't_lunch']), ['s_owl', 't_lunch']);
	assert.deepEqual(sanitizeWear({ title: 's_owl', sign: 's_owl', plate: 'p_iron' }, ['s_owl']), { title: null, sign: 's_owl', plate: null });
	assert.deepEqual(sanitizeWear({ plate: 'p_iron' }), { title: null, sign: null, plate: 'p_iron' }, 'no owned list: any catalog item (the room)');
	assert.equal(utcDay(Date.UTC(2026, 11, 10, 23, 59)), '2026-12-10');
	const day = '2026-12-10', deal = dealFor(day);
	assert.equal(dealFor(day), deal, 'deterministic');
	assert.ok(shopItem(deal));
	assert.equal(priceOf(deal, day), Math.round(shopItem(deal).price * 0.75));
	const other = SHOP_ITEMS.find((i) => i.id !== deal);
	assert.equal(priceOf(other.id, day), other.price);
	assert.ok(new Set(Array.from({ length: 30 }, (_, i) => dealFor(utcDay(Date.UTC(2026, 11, 1 + i))))).size > 5, 'the deal changes from day to day');
	assert.deepEqual([1, 2, 5, 11, 21, 24, 112].map(ogWord), ['огарок', 'огарка', 'огарков', 'огарков', 'огарок', 'огарка', 'огарков']);

	const day2 = '2026-01-01';
	const id = SHOP_ITEMS.find((i) => i.id !== dealFor(day2) && i.price === 60).id;
	const w = { og: 50, own: [], wear: { title: null, sign: null, plate: null }, goal: id };
	assert.deepEqual(buyItem(w, id, day2), { code: 'funds', need: 10 });
	assert.equal(shopError('funds', 10), 'Не хватает 10 🕯');
	assert.equal(w.og, 50, 'nothing taken on refusal');
	w.og = 70;
	assert.deepEqual(buyItem(w, id, day2), { ok: true, price: 60 });
	assert.equal(w.og, 10);
	assert.deepEqual(w.own, [id]);
	assert.equal(w.wear[shopItem(id).slot], id, 'bought → worn at once');
	assert.equal(w.goal, null, 'the reached goal is cleared');
	assert.deepEqual(buyItem(w, id, day2), { code: 'owned' });
	assert.deepEqual(buyItem(w, 'soon_hero', day2), { code: 'item' });
	assert.deepEqual(wearItem(w, shopItem(id).slot, null), { ok: true });
	assert.equal(w.wear[shopItem(id).slot], null);
	assert.deepEqual(wearItem(w, 'sign', 's_raven'), { code: 'wear' }, 'not owned');
	assert.deepEqual(wearItem(w, 'plate', id), { code: 'wear' }, 'wrong slot');
	assert.deepEqual(setGoalItem(w, 's_raven'), { ok: true });
	assert.equal(w.goal, 's_raven');
	assert.deepEqual(setGoalItem(w, id), { code: 'goal' }, 'an owned item is no goal');
	assert.deepEqual(setGoalItem(w, null), { ok: true });
});

test('кошелёк в записи игрока: схема 3, подарок ветерану один раз, огарки за забег один раз', async () => {
	assert.equal(SCHEMA, 3);
	// #138 wrote schema 2 with a hat and no wallet: it reads with the hat kept and the veteran gift still due.
	const v2 = parseRecord(JSON.stringify({ schema: 2, uid: '43', ach: { wins: 1 }, duos: [], migrated: true, runs: 3, updatedAt: 5, cos: null, hat: null }), '43');
	assert.deepEqual([v2.og, v2.gift, v2.hat], [0, null, null]);
	const v1 = JSON.stringify({ schema: 1, uid: '42', ach: { wins: 3, lords: 1, revives: 2 }, duos: [], migrated: true, runs: 7, updatedAt: 5, cos: null });
	const old = parseRecord(v1, '42');
	assert.equal(old.og, 0);
	assert.equal(old.gift, null, 'a schema 1 record still waits for its gift');
	assert.equal(old.ach.wins, 3);
	assert.equal(emptyRecord('9').gift, 0, 'a new player has no old nights');
	const round = parseRecord(recordJson({ ...emptyRecord('42'), og: 12, own: ['s_owl', 'bad'], wear: { sign: 's_owl', title: 't_lunch' }, goal: 'p_dawn', paid: ['a', 7], dly: '2026-12-10', gift: 75 }), '42');
	assert.deepEqual([round.og, round.own, round.wear, round.goal, round.paid, round.dly, round.gift],
		[12, ['s_owl'], { title: null, sign: 's_owl', plate: null }, 'p_dawn', ['a', '7'], '2026-12-10', 75], 'worn only what is owned');
	assert.equal(JSON.parse(recordJson(round)).schema, 3);

	let now = Date.UTC(2026, 11, 10, 12);
	const backend = stub({ [playerKey('42')]: v1 });
	const store = new ProgressStore({ backend, log: quiet, now: () => now });
	// A run that ends before the object is read waits in the queue, and is paid once even if it comes twice.
	assert.equal(store.payRun('42', { runId: 'r1', n: 18 }), null);
	assert.equal(store.payRun('42', { runId: 'r1', n: 18 }), null);
	await store.retain('42');
	const rec = store.record('42');
	assert.equal(rec.gift, 75, 'min(250, 5·7 + 10·3 + 10·1)');
	assert.equal(rec.og, 75 + 18, 'gift + the queued run, paid once');
	const prog = progressMsg(store, rec, now);
	assert.deepEqual(prog.gift, { n: 75, runs: 7 });
	assert.equal(progressMsg(store, rec, now).gift, undefined, 'the gift is announced once');
	assert.equal(prog.og, 93);
	assert.equal(prog.deal, dealFor(utcDay(now)));
	assert.deepEqual(progressMsg(store, null), { t: 'prog', board: true, srv: false }, 'a guest gets no wallet');
	assert.equal(store.payRun('42', { runId: 'r1', n: 18 }), null, 'the same run again pays nothing');
	assert.equal(store.payRun('42', { runId: null, n: 18 }), null, 'a run without id pays nothing');
	assert.equal(store.payRun('42', { runId: 'r2', n: 29 }), 122);
	// The daily challenge: once per UTC day.
	assert.equal(store.payRun('42', { runId: 'd1', n: 40, daily: true, day: '2026-12-10' }), 162);
	assert.equal(rec.dly, '2026-12-10');
	assert.equal(store.payRun('42', { runId: 'd2', n: 40, daily: true, day: '2026-12-10' }), null);
	assert.equal(store.payRun('42', { runId: 'd3', n: 30, daily: true, day: '2026-12-11' }), 192, 'next day pays again');
	for (let i = 0; i < PAID_KEEP + 5; i++) store.payRun('42', { runId: 'x' + i, n: 1 });
	assert.equal(rec.paid.length, PAID_KEEP);
	// Purchases: the server price, never what a client says.
	const day = utcDay(now), cheap = SHOP_ITEMS.find((i) => i.id !== dealFor(day) && i.slot === 'sign');
	const bal = rec.og;
	assert.deepEqual(store.shop('42', { t: 'buy', id: cheap.id, price: 1 }), { ok: true, price: cheap.price });
	assert.equal(rec.og, bal - cheap.price);
	assert.equal(rec.wear.sign, cheap.id);
	assert.deepEqual(store.shop('42', { t: 'buy', id: 't_master' }).code, rec.og >= 300 ? undefined : 'funds');
	assert.deepEqual(store.shop('42', { t: 'goal', id: 't_master' }), { ok: true });
	assert.deepEqual(store.shop('42', { t: 'wear', slot: 'sign', id: null }), { ok: true });
	assert.equal(rec.wear.sign, null);
	assert.deepEqual(store.shop('42', { t: 'wear', slot: 'sign', id: 's_raven' }), { code: 'wear' });
	assert.deepEqual(store.shop('7', { t: 'buy', id: cheap.id }), { code: 'wait' }, 'object not read yet');
	// Everything survives a restart (written as schema 3) and the gift is not given again.
	const og = rec.og;
	now += 60_000;
	store.tick();
	await store.flush();
	const saved = JSON.parse(backend.data.get(playerKey('42')));
	assert.equal(saved.schema, 3);
	const restarted = new ProgressStore({ backend, log: quiet, now: () => now });
	await restarted.retain('42');
	const again = restarted.record('42');
	assert.deepEqual([again.og, again.own, again.goal, again.dly], [og, [cheap.id], 't_master', '2026-12-11']);
	assert.equal(restarted.payRun('42', { runId: 'x' + (PAID_KEEP + 4), n: 29 }), null, 'paid runs survive the restart');
	assert.equal(progressMsg(restarted, again).gift, undefined, 'no second gift');
	// A server of an older schema would wipe the wallet: a newer object stays read-only here, and the reverse holds too.
	const newer = new ProgressStore({ backend: stub({ [playerKey('5')]: JSON.stringify({ schema: SCHEMA + 1, uid: '5', og: 5 }) }), log: quiet });
	assert.equal(await newer.retain('5'), null);
});

test('отложенная выплата портала переживает уход сессии и применяется один раз после чтения', async () => {
	let now = 1_000_000, down = true;
	const backend = stub({ [playerKey('77')]: recordJson({ ...emptyRecord('77'), gift: 0, og: 50 }) });
	const get = backend.get;
	backend.get = async (key) => { if (down) { await tick(); throw new Error('storage down'); } return get(key); };
	const store = new ProgressStore({ backend, log: quiet, now: () => now });
	assert.equal(await store.retain('77'), null, 'the read failed');
	assert.equal(store.payRun('77', { runId: 'late-1', n: 5, daily: true, day: '2026-12-10' }), null, 'queued');
	store.release('77');
	now += 10 * 60_000;
	store.tick();
	await tick(); await tick();
	assert.ok(store.players.has('77'), 'the slot with a queued payout is not dropped after the session left');
	down = false;
	now += 10 * 60_000;
	store.tick();
	for (let i = 0; i < 5 && !store.record('77'); i++) await tick();
	assert.equal(store.record('77')?.og, 55, 'applied after the read');
	assert.equal(store.payRun('77', { runId: 'late-1', n: 5, daily: true, day: '2026-12-10' }), null, 'once');
	now += 60_000;
	store.tick();
	await tick();
	assert.equal(JSON.parse(backend.data.get(playerKey('77'))).og, 55, 'written');
	now += 60_000;
	store.tick();
	await tick();
	assert.equal(store.players.has('77'), false, 'dropped once written');
	const again = new ProgressStore({ backend, log: quiet, now: () => now });
	assert.equal((await again.retain('77')).og, 55, 'a new read sees 55, not 50');
});

test('комната: надетое в лобби, чате и итогах; огарки каждому герою в over', () => {
	const sent = [];
	const room = new Room('ABCD', (pid, msg) => sent.push({ pid, msg }));
	room.addPlayer(1, 'Аня', 'knight', null, null, null, null, null, { title: 't_lunch', sign: 's_owl', plate: 'p_iron' });
	room.addPlayer(2, 'Боря', 'witch', null, null, null, null, null, { sign: '__proto__', title: 's_owl' });
	const lobby = () => room.lobbyMsg().players.map(({ pid, wear }) => ({ pid, wear }));
	assert.deepEqual(lobby(), [
		{ pid: 1, wear: { title: 't_lunch', sign: 's_owl', plate: 'p_iron' } },
		{ pid: 2, wear: { title: null, sign: null, plate: null } },
	]);
	sent.length = 0;
	room.handle(2, { t: 'wear', wear: { sign: 's_raven' } });
	assert.equal(lobby()[1].wear.sign, 's_raven');
	assert.ok(sent.some(({ pid, msg }) => pid === 1 && msg.t === 'lobby'), 'the room sees it');
	sent.length = 0;
	room.handle(1, { t: 'chat', text: 'привет', cid: 'chat-0001' });
	const chat = sent.find(({ msg }) => msg.t === 'chat' && msg.m)?.msg.m;
	assert.equal(chat.sign, 's_owl');
	assert.equal(chat.title, 't_lunch');
	room.handle(2, { t: 'wear', wear: null });
	room.handle(2, { t: 'chat', text: 'тут', cid: 'chat-0002' });
	assert.equal('sign' in room.chat.log.at(-1), false);

	room.onRunEnd = () => new Map();
	room.start();
	room.time = 480;
	room.bossKills = 2;
	room.heroes.get(1).revives = 1;
	sent.length = 0;
	room.finish(false, 0);
	const over = sent.find(({ msg }) => msg.t === 'over').msg;
	const a = over.stats.find((s) => s.pid === 1);
	assert.equal(a.og.n, sum(a.og));
	assert.ok(a.og.n >= 15 && a.og.n <= 20, `8:00, 2 bosses, 1 revive: ${a.og.n}`);
	assert.deepEqual(a.wear, { title: 't_lunch', sign: 's_owl', plate: 'p_iron' });
	assert.equal(PROTO, 44, 'additive: the snapshot protocol stays');
});

test('опоздавший получает огарки за своё время и боссов после входа; Орда — ноль; сервер видит runId', () => {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push([pid, msg]));
	let info = null;
	hub.onRunEnd = (i) => { info = i; return new Map(); };
	hub.addPlayer(1, 'Аня', 'u1');
	hub.addPlayer(2, 'Вика', 'u2');
	hub.handle(1, { t: 'create', mode: 'night', hero: 'knight', wear: { sign: 's_key' } });
	const room = hub.players.get(1).room;
	room.start();
	room.time = 300;
	room.bossKills = 1;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch', wear: { title: 't_window' } });
	const late = room.lateDrafts.get(2) ?? room.heroes.get(2);
	if (room.lateDrafts.has(2)) room.admitLate(late);
	assert.equal(room.heroes.get(2).joinT, 300);
	room.time = 900;
	room.bossKills = 3;
	room.finish(true, 1);
	const og = (pid) => info.stats.find((s) => s.pid === pid).og;
	assert.equal(og(1).n, 20 + 10 + 6);
	assert.equal(og(2).n, Math.round(20 * 600 / 900) + Math.round(10 * 600 / 900) + 4, 'bosses after the entry only');
	assert.equal(info.stats.find((s) => s.pid === 2).ach, null, 'achievements stay closed for a catch-up hero (#9)');
	assert.equal(info.stats.find((s) => s.pid === 2).wear.title, 't_window');
	assert.ok(info.runId === null || typeof info.runId === 'string' || typeof info.runId === 'number');
	assert.deepEqual(hordeOgarki().lines[0].label, 'В Орде огарки пока не начисляются');
});
