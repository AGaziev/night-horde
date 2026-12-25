// #139/#432: огарки and «Лавка Свечника» on the server — the formula, the catalog of bundle items, the wallet in the
// player object (schema 3, veteran gift, one payout per runId, the daily cap, bundles and the weekday board) and the room
// (worn items in the lobby, the chat and the results). No network: the app storage is a stub. node server/wallet-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room, Hub } from './game.js';
import { ProgressStore, parseRecord, recordJson, emptyRecord, progressMsg, playerKey, SCHEMA, PAID_KEEP } from './storage.js';
import { runOgarki, hordeOgarki, veteranGift, OG } from './wallet.js';
import {
	SHOP_ITEMS, SHOP_SLOTS, shopItem, sanitizeShopId, sanitizeOwned, sanitizeWear, utcDay, ogWord, wearItem, shopError,
	payDay, OG_DAY_CAP,
} from '../public/shared/shop.js';
import { RARITY, BUNDLE_PRICE } from '../public/shared/bundles.js';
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

test('каталог: вещи по редкостям, без цен; надеть только своё; дневной предел огарков', () => {
	const by = (slot) => SHOP_ITEMS.filter((i) => i.slot === slot).length;
	assert.deepEqual([by('title'), by('sign'), by('plate'), by('weapon')], [12, 11, 6, 6]);
	assert.equal(new Set(SHOP_ITEMS.map((i) => i.id)).size, SHOP_ITEMS.length);
	for (const it of SHOP_ITEMS) {
		assert.ok(SHOP_SLOTS.includes(it.slot) && RARITY[it.rarity] && it.name && it.text, it.id);
		assert.equal('price' in it, false, 'nothing is sold directly: items come from bundles only');
	}
	for (const it of SHOP_ITEMS.filter((i) => i.slot === 'sign')) assert.match(it.sheet, /^sign_/);
	for (const id of ['t_onemore', 't_standup', 't_friday', 't_afterlunch']) assert.equal(shopItem(id)?.rarity, 'soot', id);
	for (const bad of ['__proto__', 'toString', '', 5, null, undefined, {}, 'soon_hero']) assert.equal(sanitizeShopId(bad), null);
	assert.deepEqual(sanitizeOwned(['s_owl', 's_owl', 'x', 't_lunch']), ['s_owl', 't_lunch']);
	assert.deepEqual(sanitizeWear({ title: 's_owl', sign: 's_owl', plate: 'p_iron', weapon: null }, ['s_owl']), { title: null, sign: 's_owl', plate: null, weapon: null });
	assert.deepEqual(sanitizeWear({ plate: 'p_iron', weapon: null }), { title: null, sign: null, plate: 'p_iron', weapon: null }, 'no owned list: any catalog item (the room)');
	assert.equal(utcDay(Date.UTC(2026, 11, 10, 23, 59)), '2026-12-10');
	assert.deepEqual([1, 2, 5, 11, 21, 24, 112].map(ogWord), ['огарок', 'огарка', 'огарков', 'огарков', 'огарок', 'огарка', 'огарков']);

	const w = { og: 0, own: ['s_owl'], wear: { title: null, sign: null, plate: null, weapon: null }, ogDay: null };
	assert.deepEqual(wearItem(w, 'sign', 's_owl'), { ok: true });
	assert.equal(w.wear.sign, 's_owl');
	assert.deepEqual(wearItem(w, 'sign', null), { ok: true });
	assert.deepEqual(wearItem(w, 'sign', 's_raven'), { code: 'wear' }, 'not owned');
	assert.deepEqual(wearItem(w, 'plate', 's_owl'), { code: 'wear' }, 'wrong slot');
	// 60 🕯 a UTC day, then nothing until the next day.
	assert.equal(OG_DAY_CAP, 60);
	assert.equal(payDay(w, 42, '2026-12-10'), 42);
	assert.equal(payDay(w, 42, '2026-12-10'), 18);
	assert.equal(payDay(w, 5, '2026-12-10'), 0);
	assert.equal(payDay(w, 5, '2026-12-11'), 5, 'a new day');
	assert.equal(shopError('funds', 10), 'Не хватает 10 🕯');
	for (const code of ['cases', 'swap', 'circle', 'run']) assert.notEqual(shopError(code), 'Не получилось', code);
});

test('кошелёк в записи игрока: схема 3, подарок ветерану, огарки за забег один раз, свёртки и будники', async () => {
	assert.equal(SCHEMA, 5);
	// #138 wrote schema 2 with a hat and no wallet: it reads with the hat kept and the veteran gift still due.
	const v2 = parseRecord(JSON.stringify({ schema: 2, uid: '43', ach: { wins: 1 }, duos: [], migrated: true, runs: 3, updatedAt: 5, cos: null, hat: null }), '43');
	assert.deepEqual([v2.og, v2.gift, v2.hat, v2.cases], [0, null, null, 0]);
	const v1 = JSON.stringify({ schema: 1, uid: '42', ach: { wins: 3, lords: 1, revives: 2 }, duos: [], migrated: true, runs: 7, updatedAt: 5, cos: null });
	const old = parseRecord(v1, '42');
	assert.equal(old.og, 0);
	assert.equal(old.gift, null, 'a schema 1 record still waits for its gift');
	assert.equal(old.ach.wins, 3);
	assert.equal(emptyRecord('9').gift, 0, 'a new player has no old nights');
	const round = parseRecord(recordJson({
		...emptyRecord('42'), og: 12, own: ['s_owl', 'bad'], wear: { sign: 's_owl', title: 't_lunch' }, paid: ['a', 7], dly: '2026-12-10', gift: 75,
		cases: 4, seals: 2, pity: { f: 3, s: 99 }, jr: [{ d: '2026-12-10', r: 'soot', id: 's_owl' }, { d: 'x', r: 'soot', id: 's_owl' }],
		ogDay: { day: '2026-12-10', n: 30 }, rest: 1, last: '2026-12-09', hist: [{ h: 'witch', m: 'lunch', sq: 0 }],
	}), '42');
	assert.deepEqual([round.og, round.own, round.wear, round.paid, round.dly, round.gift],
		[12, ['s_owl'], { title: null, sign: 's_owl', plate: null, weapon: null }, ['a', '7'], '2026-12-10', 75], 'worn only what is owned');
	assert.deepEqual([round.cases, round.seals, round.pity, round.jr.length, round.ogDay, round.rest, round.last, round.hist],
		[4, 2, { f: 3, s: 24 }, 1, { day: '2026-12-10', n: 30 }, 1, '2026-12-09', [{ h: 'witch', m: 'lunch', sq: 0 }]]);
	assert.equal(JSON.parse(recordJson(round)).schema, 5);
	assert.equal('goal' in JSON.parse(recordJson(round)), false, 'no shop goal any more');

	let now = Date.UTC(2026, 11, 10, 12); // Thursday
	const backend = stub({ [playerKey('42')]: v1 });
	const store = new ProgressStore({ backend, log: quiet, now: () => now });
	// A run that ends before the object is read waits in the queue, and is paid once even if it comes twice.
	assert.equal(store.payRun('42', { runId: 'r1', n: 18 }), null);
	assert.equal(store.payRun('42', { runId: 'r1', n: 18 }), null);
	await store.retain('42');
	const rec = store.record('42');
	assert.equal(rec.gift, 75, 'min(250, 5·7 + 10·3 + 10·1)');
	assert.equal(rec.og, 75 + 18, 'gift (outside the daily cap) + the queued run, paid once');
	const prog = progressMsg(store, rec, now);
	assert.deepEqual(prog.gift, { n: 75, runs: 7 });
	assert.equal(progressMsg(store, rec, now).gift, undefined, 'the gift is announced once');
	assert.equal(prog.og, 93);
	assert.equal('deal' in prog, false);
	assert.equal(prog.cases, 0);
	assert.equal(prog.bud.day, '2026-12-10', 'the board of a weekday is made on the first look');
	assert.equal(prog.bud.slots.length, 3);
	assert.deepEqual(progressMsg(store, null), { t: 'prog', board: true, srv: false }, 'a guest gets no wallet');
	assert.equal(store.payRun('42', { runId: 'r1', n: 18 }), null, 'the same run again pays nothing');
	assert.equal(store.payRun('42', { runId: null, n: 18 }), null, 'a run without id pays nothing');
	assert.deepEqual(store.payRun('42', { runId: 'r2', n: 29 }), { bal: 122, cut: 0, bud: null });
	// The daily cap: 18 + 29 already today, 13 left.
	assert.deepEqual(store.payRun('42', { runId: 'r3', n: 29 }), { bal: 135, cut: 16, bud: null });
	assert.deepEqual(store.payRun('42', { runId: 'r4', n: 29 }), { bal: 135, cut: 29, bud: null });
	// The daily challenge: once per UTC day; the next day the cap is fresh.
	assert.deepEqual(store.payRun('42', { runId: 'd1', n: 40, daily: true, day: '2026-12-11' }), { bal: 175, cut: 0, bud: null });
	assert.equal(rec.dly, '2026-12-11');
	assert.deepEqual(store.payRun('42', { runId: 'd2', n: 40, daily: true, day: '2026-12-11' }), { bal: 175, cut: 0, bud: null });
	for (let i = 0; i < PAID_KEEP + 5; i++) store.payRun('42', { runId: 'x' + i, n: 1, day: '2026-12-12' });
	assert.equal(rec.paid.length, PAID_KEEP);
	assert.equal(rec.og, 175 + Math.min(OG_DAY_CAP, PAID_KEEP + 5), 'small runs add up to the daily cap');
	// The weekday board moves with the run's facts: a 5:00 lunch run closes «Продержись» if it is on the board.
	now = Date.UTC(2026, 11, 14, 12); // Monday
	const day = utcDay(now);
	progressMsg(store, rec, now);
	const facts = { present: 900, mode: 'lunch', hero: 'witch', kills: 2000, bosses: 5, weapons: 6, lvl: 30, duos: 2, awards: 4, revives: 5, startLvl: 8, daily: true, squad: true };
	const res = store.payRun('42', { runId: 'b1', n: 10, day, bf: facts });
	assert.deepEqual(res.bud.done, [0, 1, 2], 'a huge run closes the whole board');
	assert.equal(res.bud.closed, true);
	assert.equal(rec.cases, 1, '3 seals make a bundle at once');
	assert.equal(rec.seals, 0);
	// Bundles: open alone (the server rolls), buy for огарки (the server price), swap a task, wear.
	const before = rec.own.length;
	const opened = store.shop('42', { t: 'open' }, now);
	assert.equal(opened.ok, true);
	assert.ok(shopItem(opened.content.id), 'a new item');
	assert.equal(rec.own.length, before + 1);
	assert.equal(rec.cases, 0);
	assert.equal(rec.jr.at(-1).id, opened.content.id);
	assert.deepEqual(store.shop('42', { t: 'open' }, now), { code: 'cases' });
	const bal = rec.og;
	assert.deepEqual(store.shop('42', { t: 'buyCase', price: 1 }, now), { ok: true });
	assert.equal(rec.og, bal - BUNDLE_PRICE);
	assert.equal(rec.cases, 1);
	rec.og = 10;
	assert.deepEqual(store.shop('42', { t: 'buyCase' }, now), { code: 'funds', need: BUNDLE_PRICE - 10 });
	assert.deepEqual(store.shop('42', { t: 'swap', i: 1 }, now), { code: 'swap' }, 'no swap on a closed day');
	assert.deepEqual(store.shop('42', { t: 'wear', slot: 'sign', id: null }, now), { ok: true });
	assert.deepEqual(store.shop('42', { t: 'buy', id: 's_raven' }, now), { code: 'item' }, 'the old direct purchase is gone');
	assert.deepEqual(store.shop('7', { t: 'open' }), { code: 'wait' }, 'object not read yet');
	// Everything survives a restart (written as schema 3) and the gift is not given again.
	const snap = { og: rec.og, own: [...rec.own], cases: rec.cases, jr: rec.jr.length, last: rec.last };
	now += 60_000;
	store.tick();
	await store.flush();
	const saved = JSON.parse(backend.data.get(playerKey('42')));
	assert.equal(saved.schema, 5);
	const restarted = new ProgressStore({ backend, log: quiet, now: () => now });
	await restarted.retain('42');
	const again = restarted.record('42');
	assert.deepEqual({ og: again.og, own: again.own, cases: again.cases, jr: again.jr.length, last: again.last }, snap);
	assert.equal(again.bud.day, day);
	assert.equal(restarted.payRun('42', { runId: 'b1', n: 29 }), null, 'paid runs survive the restart');
	assert.equal(progressMsg(restarted, again).gift, undefined, 'no second gift');
	// A server of an older schema would wipe the wallet: a newer object stays read-only here, and the reverse holds too.
	const newer = new ProgressStore({ backend: stub({ [playerKey('5')]: JSON.stringify({ schema: SCHEMA + 1, uid: '5', og: 5 }) }), log: quiet });
	assert.equal(await newer.retain('5'), null);
});

test('вещь из Круга для игрока портала, чья запись не в памяти, ждёт чтения и выдаётся один раз (старые записи с by читаются)', async () => {
	let now = 1_000_000;
	const backend = stub({ [playerKey('88')]: recordJson({ ...emptyRecord('88'), gift: 0, cases: 1 }) });
	const loaded = [];
	const store = new ProgressStore({ backend, log: quiet, now: () => now, onLoaded: (uid) => loaded.push(uid) });
	assert.equal(store.record('88'), null, 'not read: the player left before the circle handed out');
	assert.equal(store.bundleReceive('88', { r: 'candle', id: 's_owl' }, '2026-12-10', 'Вера'), null, 'queued');
	for (let i = 0; i < 5 && !store.record('88'); i++) await tick();
	const rec = store.record('88');
	assert.deepEqual(rec.own, ['s_owl'], 'applied after the read');
	assert.equal(rec.jr.at(-1).by, 'Вера');
	assert.deepEqual(loaded, ['88'], 'the client gets the new state');
	assert.equal(store.bundleReceive('88', { r: 'candle', id: 's_mug' }, '2026-12-10'), true, 'in memory: at once');
	assert.deepEqual(rec.own, ['s_owl', 's_mug']);
	now += 60_000;
	store.tick();
	await store.flush();
	assert.deepEqual(JSON.parse(backend.data.get(playerKey('88'))).own, ['s_owl', 's_mug'], 'written once each');
	assert.equal(store.bundleReceive('x', { r: 'soot', id: 's_owl' }, '2026-12-10'), false, 'not a portal id');
});

test('штатная остановка между вскрытием Круга и выдачей: в свежем чтении и расход, и вещь, ровно один раз', async () => {
	let now = Date.UTC(2026, 11, 14, 12);
	const backend = stub({ [playerKey('91')]: recordJson({ ...emptyRecord('91'), gift: 0, cases: 2 }) });
	const store = new ProgressStore({ backend, log: quiet, now: () => now });
	await store.retain('91');
	// The same calls the server's bank makes (server.js bundleBank) for a portal player.
	const bank = {
		cases: (m) => store.record(m.uid)?.cases ?? 0,
		state: (m) => store.bundleState(m.uid),
		opened: (m) => store.bundleOpened(m.uid),
		receive: (m, content, day, by) => store.bundleReceive(m.uid, content, day, by),
	};
	const hub = new Hub(() => {});
	hub.bundles = bank;
	hub.addPlayer(1, 'Аня', '91');
	hub.handle(1, { t: 'create', hero: 'knight' });
	const room = [...hub.rooms.values()][0];
	room.circle.now = () => now;
	hub.handle(1, { t: 'circle', op: 'put' });
	hub.handle(1, { t: 'circle', op: 'open' });
	const content = room.circle.open.bundles[0].content;
	assert.equal(store.record('91').cases, 1, 'spent at the opening');
	assert.equal(store.record('91').own.length, 0, 'the result still waits in the circle');
	// SIGTERM: server.js runs hub.finishCircles() and then store.flush().
	assert.equal(hub.finishCircles(), 1);
	assert.equal(room.circle.open, null);
	assert.equal(hub.finishCircles(), 0, 'a second stop closes nothing');
	await store.flush(5_000);
	const fresh = new ProgressStore({ backend, log: quiet, now: () => now });
	const rec = await fresh.retain('91');
	assert.equal(rec.cases, 1);
	assert.deepEqual(rec.own, content.id ? [content.id] : []);
	assert.equal(rec.jr.length, 1, 'one journal line: given exactly once');
	assert.equal('by' in rec.jr[0], false, '#484: one\'s own bundle, no «from the bundle of» mark');
});

test('вскрытие Круга → последний участник вышел из лобби → остановка: в свежем чтении вещь ровно один раз', async () => {
	let now = Date.UTC(2026, 11, 14, 12);
	const backend = stub({
		[playerKey('92')]: recordJson({ ...emptyRecord('92'), gift: 0, cases: 1 }),
		[playerKey('93')]: recordJson({ ...emptyRecord('93'), gift: 0, cases: 1 }),
	});
	const store = new ProgressStore({ backend, log: quiet, now: () => now });
	await store.retain('92');
	await store.retain('93');
	const bank = {
		cases: (m) => store.record(m.uid)?.cases ?? 0,
		state: (m) => store.bundleState(m.uid),
		opened: (m) => store.bundleOpened(m.uid),
		receive: (m, content, day, by) => store.bundleReceive(m.uid, content, day, by),
	};
	const hub = new Hub(() => {});
	hub.bundles = bank;
	hub.addPlayer(1, 'Аня', '92');
	hub.addPlayer(2, 'Боря', '93');
	hub.handle(1, { t: 'create', hero: 'knight' });
	const room = [...hub.rooms.values()][0];
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
	room.circle.now = () => now;
	hub.handle(1, { t: 'circle', op: 'put' });
	hub.handle(2, { t: 'circle', op: 'put' });
	hub.handle(1, { t: 'circle', op: 'open' });
	const contents = room.circle.open.bundles.map((b) => [b.who.uid, b.content]);
	// Both close the dialog and leave the lobby before the opening ends: the room is removed.
	hub.leaveRoom(1);
	hub.leaveRoom(2);
	assert.equal(hub.rooms.size, 0);
	assert.equal(room.circle.open, null, 'the circle ended with the room');
	// SIGTERM in this interval: nothing is left to close, the write already has the results.
	assert.equal(hub.finishCircles(), 0);
	await store.flush(5_000);
	const fresh = new ProgressStore({ backend, log: quiet, now: () => now });
	for (const [uid, content] of contents) {
		const rec = await fresh.retain(uid);
		assert.equal(rec.cases, 0, uid);
		assert.deepEqual(rec.own, content.id ? [content.id] : [], uid);
		assert.equal(rec.jr.length, 1, `${uid}: given exactly once`);
		assert.equal('by' in rec.jr[0], false, `${uid}: no «from the bundle of» mark`);
	}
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
	room.addPlayer(1, 'Аня', 'knight', null, null, null, null, null, { title: 't_lunch', sign: 's_owl', plate: 'p_iron', weapon: null });
	room.addPlayer(2, 'Боря', 'witch', null, null, null, null, null, { sign: '__proto__', title: 's_owl' });
	const lobby = () => room.lobbyMsg().players.map(({ pid, wear }) => ({ pid, wear }));
	assert.deepEqual(lobby(), [
		{ pid: 1, wear: { title: 't_lunch', sign: 's_owl', plate: 'p_iron', weapon: null } },
		{ pid: 2, wear: { title: null, sign: null, plate: null, weapon: null } },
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
	assert.deepEqual(a.wear, { title: 't_lunch', sign: 's_owl', plate: 'p_iron', weapon: null });
	assert.equal(PROTO, 60); // #761 the wall, the hot blade and the ram of the knight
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

test('К10–К13: схема 3, выбор по вещи, закрытые пары, восстановление незавершённого Круга', async () => {
	const uid = '427', day = '2026-12-15';
	const own = SHOP_ITEMS.filter(i => i.rarity === 'candle').map(i => i.id);
	const backend = stub({ [playerKey(uid)]: JSON.stringify({ schema: 3, uid, own, wear: { sign: 's_owl', facets: { sign: 'dawn' } },
		og: 211, gift: 12, cases: 3, pity: { f: 3, s: 14 }, jr: [{ d: day, id: 's_owl', r: 'candle' }] }) });
	const store = new ProgressStore({ backend, log: quiet });
	const w = await store.retain(uid);
	assert.deepEqual([w.og, w.gift, w.jr.length, w.pity.f, w.pity.s, w.wear.facets], [211, 12, 1, 3, 14, undefined]);
	const wear = (id, facet) => store.shop(uid, { t: 'wear', slot: 'sign', id, facet });
	const c = { id: 's_owl', r: 'candle', facet: 'copper' };
	assert.equal(wear(c.id, c.facet).code, 'wear');
	assert.ok(store.bundleOpened(uid, c, day, 'one'));
	assert.equal(store.shop(uid, { t: 'open' }).code, 'circle');
	assert.equal(store.bundleOpened(uid, c, day, 'two'), false);
	assert.equal(store.bundleReceive(uid, c, day, null, 'two'), false);
	assert.ok(store.bundleReceive(uid, c, day, null, 'one'));
	assert.equal(store.bundleReceive(uid, c, day, null, 'one'), false);
	assert.ok(wear(c.id, c.facet).ok);
	for (const bad of [null, 'dawn', 'ashen', 'dawn2', '__proto__']) assert.equal(wear(c.id, bad).code, 'wear');
	assert.deepEqual(w.wear.facets, { sign: 'copper' });
	assert.ok(wear('s_mug').ok);
	assert.equal(wear('s_mug', 'copper').code, 'wear');
	assert.equal(w.wear.facets, undefined);
	assert.ok(wear(c.id).ok);
	assert.equal(w.wear.facets.sign, c.facet);
	assert.ok(store.bundleOpened(uid, { ...c, facet: 'lunar' }, day, 'three'));
	await store.flush();
	const restart = new ProgressStore({ backend, log: quiet });
	const after = await restart.retain(uid);
	assert.deepEqual([after.cases, after.jr.length, after.fac.s_owl, after.pick.s_owl], [1, 3, 6, 'copper']);
	assert.deepEqual(after.wear.facets, { sign: 'copper' });
	assert.ok(wearItem(after, 'sign', c.id, 'native').ok);
	assert.equal(after.wear.facets, undefined);
	assert.equal(after.pick.s_owl, undefined);
});

test('#629. Одно подтверждение надевает пару, старая смена огранки требует надетую вещь', async () => {
	const uid = '629', key = playerKey(uid);
	const vow = { id: 's_owl', facet: 'dawn' };
	const backend = stub({ [key]: JSON.stringify({ schema: 5, uid, og: 0, own: ['s_owl', 's_moon'], fac: { s_owl: 2 }, vow }) });
	const store = new ProgressStore({ backend, log: quiet });
	const w = await store.retain(uid);
	const request = { t: 'wear', slot: 'sign', id: 's_owl', facet: 'copper' };
	const equip = { ...request, equip: true };
	function reject(msg) {
		const before = recordJson(w);
		assert.deepEqual(store.shop(uid, msg), { code: 'wear' });
		assert.equal(recordJson(w), before);
	}
	for (const id of [null, 's_moon', null]) {
		assert.ok(store.shop(uid, { t: 'wear', slot: 'sign', id }).ok);
		reject(request);
		reject({ ...request, facet: 'native' });
	}
	assert.deepEqual(store.shop(uid, equip), { ok: true });
	for (const invalid of [{ slot: 'title' }, { id: 's_raven' }, { id: null }, { equip: 'true' },
		...['lunar', 'blued', 'dawn2', null, undefined].map(facet => ({ facet }))]) reject({ ...equip, ...invalid });
	assert.equal(w.wear.sign, 's_owl');
	assert.equal(w.wear.facets.sign, 'copper');
	assert.deepEqual(w.pick, { s_owl: 'copper' });
	assert.ok(store.shop(uid, { ...equip, facet: 'native' }).ok);
	assert.deepEqual(w.pick, {});
	assert.equal(w.wear.facets, undefined);
	assert.ok(store.shop(uid, { t: 'wear', slot: 'sign', id: 's_moon' }).ok);
	reject(request);
	assert.ok(store.shop(uid, equip).ok);
	await store.flush();
	const loaded = await new ProgressStore({ backend, log: quiet }).retain(uid);
	assert.deepEqual(loaded.wear, { title: null, sign: 's_owl', plate: null, weapon: null, facets: { sign: 'copper' } });
	assert.deepEqual(loaded.pick, { s_owl: 'copper' });
	assert.deepEqual(loaded.vow, vow);
});

test('#632 К5. Повтор снятия Совы не снимает Ключ, надетый в другой вкладке', async () => {
	const uid = '632';
	const backend = stub({ [playerKey(uid)]: JSON.stringify({ schema: 5, uid, og: 0,
		own: ['s_owl', 's_key'], wear: { sign: 's_owl' }, fac: { s_key: 2 }, pick: { s_key: 'copper' } }) });
	const store = new ProgressStore({ backend, log: quiet });
	const w = await store.retain(uid);
	const remove = { t: 'wear', slot: 'sign', id: null };
	assert.ok(store.shop(uid, { ...remove, id: 's_key' }).ok);
	const before = recordJson(w);
	assert.equal(store.shop(uid, { ...remove, expectedId: 's_owl' }).code, 'wearChanged');
	assert.equal(recordJson(w), before);
	assert.ok(store.shop(uid, { ...remove, expectedId: 's_key' }).ok);
	assert.equal(w.wear.sign, null);
	assert.ok(store.shop(uid, { ...remove, id: 's_owl' }).ok);
	assert.ok(store.shop(uid, remove).ok, 'legacy request');
	assert.equal(w.wear.sign, null);
});
