// #432 «Круг у костра» (server/circle.js): bundles laid at the lobby fire open together; everyone who laid one picks one
// thing from any bundle without taking it from its owner; 15 s to choose, then one's own; a chat line only for Свеча+;
// guests' bundles come with `put`; the run start returns unopened bundles. node server/circle-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Circle, CIRCLE, circleChatLine } from './circle.js';
import { Room, Hub } from './game.js';
import { itemsOf } from '../public/shared/bundles.js';

// A bank over plain wallets: pid -> w (the server's records and the guests' browsers in one).
function bankOf(wallets) {
	const log = [];
	return {
		log,
		cases: (m, guest) => (m.uid ? wallets.get(m.pid)?.cases ?? 0 : guest?.cases ?? 0),
		state: (m, guest) => (m.uid ? { own: [...wallets.get(m.pid).own], pity: { ...wallets.get(m.pid).pity }, cases: wallets.get(m.pid).cases } : guest),
		opened: (m) => { log.push(['opened', m.pid]); if (m.uid) wallets.get(m.pid).cases--; },
		receive: (m, content, day, by) => { log.push(['got', m.pid, content.id ?? content.og, by]); if (m.uid) wallets.get(m.pid).own.push(content.id); },
	};
}
function fakeRoom(names) {
	const sent = [];
	const members = new Map(names.map((name, i) => [i + 1, { pid: i + 1, name, uid: name === 'Гость' ? null : 'u' + (i + 1) }]));
	return {
		sent, members, code: 'ABCD',
		broadcast: (msg) => sent.push(msg),
		chat: { system: (text) => ({ text, sys: true }) },
	};
}
function fakeTimers() {
	const t = { fn: null, ms: 0 };
	return { t, set: (fn, ms) => { t.fn = fn; t.ms = ms; return 1; }, clear: () => { t.fn = null; } };
}
const wallet = (cases, own = []) => ({ cases, own: [...own], pity: { f: 0, s: 0 } });

test('положить, забрать, вскрыть: свёртки уходят из стопки только при вскрытии', () => {
	const room = fakeRoom(['Аня', 'Боря', 'Гость']);
	const wallets = new Map([[1, wallet(2)], [2, wallet(0)]]);
	const bank = bankOf(wallets), timers = fakeTimers();
	const c = new Circle(room, bank, { now: () => Date.UTC(2026, 11, 14, 12), timers });
	assert.equal(c.handle(2, { op: 'put' }, room.members.get(2)), 'Свёртков нет — их дают будники');
	assert.equal(c.handle(1, { op: 'put' }, room.members.get(1)), null);
	assert.deepEqual(room.sent.at(-1).laid, [{ pid: 1, name: 'Аня' }]);
	assert.equal(c.handle(1, { op: 'take' }, room.members.get(1)), null);
	assert.deepEqual(room.sent.at(-1).laid, []);
	assert.equal(wallets.get(1).cases, 2, 'laying and taking back costs nothing');
	c.handle(1, { op: 'put' }, room.members.get(1));
	// A guest's bundle comes with the state of their browser.
	assert.equal(c.handle(3, { op: 'put', w: { own: [], pity: null, cases: 1 } }, room.members.get(3)), null);
	assert.equal(c.handle(2, { op: 'open' }, room.members.get(2)), null, 'anyone in the lobby may open');
	const m = room.sent.at(-1);
	assert.equal(m.phase, 'pick');
	assert.equal(m.bundles.length, 2);
	assert.deepEqual(m.pickers, [1, 3]);
	assert.equal(m.left, (CIRCLE.revealSec + CIRCLE.pickSec) * 1000);
	assert.equal(timers.t.ms, 17200);
	assert.equal(wallets.get(1).cases, 1);
	assert.deepEqual(bank.log, [['opened', 1], ['opened', 3]]);
	assert.equal(c.handle(1, { op: 'put' }, room.members.get(1)), 'Круг уже вскрыт — дождитесь выбора');
});

test('выбор: чужая вещь — своя копия, хозяин ничего не теряет; уже есть и чужие огарки нельзя; таймер — своё', () => {
	const room = fakeRoom(['Аня', 'Боря', 'Вера']);
	const soot = itemsOf('soot').map((i) => i.id);
	const wallets = new Map([[1, wallet(1)], [2, wallet(1)], [3, wallet(1)]]);
	const bank = bankOf(wallets), timers = fakeTimers();
	const c = new Circle(room, bank, { now: () => 1e12, timers });
	for (const pid of [1, 2, 3]) c.handle(pid, { op: 'put' }, room.members.get(pid));
	c.handle(1, { op: 'open' }, room.members.get(1));
	const o = c.open;
	// Make the contents known: Боря's bundle brings a candle item that Вера already has.
	o.bundles[0].content = { r: 'soot', id: soot[0] };
	o.bundles[1].content = { r: 'candle', id: itemsOf('candle')[0].id };
	o.bundles[2].content = { r: 'soot', og: 15 };
	o.bundles[2].own.add(itemsOf('candle')[0].id);
	assert.equal(c.handle(1, { op: 'pick', i: 2 }, room.members.get(1)), 'Огарки из чужого свёртка не берут — только вещь');
	assert.equal(c.handle(3, { op: 'pick', i: 1 }, room.members.get(3)), 'Это у вас уже есть');
	assert.equal(c.handle(1, { op: 'pick', i: 1 }, room.members.get(1)), null, 'Аня takes Боря\'s thing');
	assert.equal(c.handle(1, { op: 'pick', i: 0 }, room.members.get(1)), null);
	assert.equal(o.picks.get(1), 1, 'one pick only');
	assert.equal(c.handle(2, { op: 'pick', i: 1 }, room.members.get(2)), null, 'the owner takes it too');
	// Вера does not choose: the timer gives her own bundle.
	timers.t.fn();
	assert.equal(c.open, null);
	const got = bank.log.filter((l) => l[0] === 'got');
	assert.deepEqual(got, [
		['got', 1, itemsOf('candle')[0].id, 'Боря'],
		['got', 2, itemsOf('candle')[0].id, null],
		['got', 3, 15, null],
	]);
	const done = room.sent.find((x) => x.t === 'circle-done');
	assert.deepEqual(done.got, [{ pid: 1, i: 1 }, { pid: 2, i: 1 }, { pid: 3, i: 2 }]);
	const chat = room.sent.find((x) => x.t === 'chat');
	assert.match(chat.m.text, /^🕯 Круг у костра \(3\): Свеча «.+» · свёрток: Боря · взяли: Аня, Боря$/);
	assert.equal(room.sent.at(-1).phase, 'idle');
});

test('чат: Копоть не объявляется; круг из одного — тот же свёрток', () => {
	const only = [{ pid: 1, name: 'Аня', content: { r: 'soot', id: itemsOf('soot')[0].id } }];
	assert.equal(circleChatLine(only, new Map([[0, ['Аня']]])), null);
	const left = [{ pid: 1, name: 'Аня', content: { r: 'candle', id: itemsOf('candle')[0].id } }];
	assert.equal(circleChatLine(left, new Map()), null, 'a thing nobody took is not announced');
	const room = fakeRoom(['Аня']);
	const wallets = new Map([[1, wallet(1)]]);
	const bank = bankOf(wallets), timers = fakeTimers();
	const c = new Circle(room, bank, { now: () => 1e12, timers });
	c.handle(1, { op: 'put' }, room.members.get(1));
	c.handle(1, { op: 'open' }, room.members.get(1));
	c.handle(1, { op: 'pick', i: 0 }, room.members.get(1));
	assert.equal(c.open, null, 'everyone picked: no waiting for the timer');
	assert.equal(timers.t.fn, null);
	assert.equal(wallets.get(1).own.length, 1);
});

test('уход и старт забега: положенный свёрток возвращается, открытый выбор закрывается своим', () => {
	const room = fakeRoom(['Аня', 'Боря']);
	const wallets = new Map([[1, wallet(1)], [2, wallet(1)]]);
	const bank = bankOf(wallets), timers = fakeTimers();
	const c = new Circle(room, bank, { now: () => 1e12, timers });
	c.handle(1, { op: 'put' }, room.members.get(1));
	c.handle(2, { op: 'put' }, room.members.get(2));
	c.leave(2);
	assert.deepEqual(room.sent.at(-1).laid.map((l) => l.pid), [1]);
	c.reset();
	assert.equal(c.laid.size, 0);
	assert.equal(wallets.get(1).cases, 1, 'unopened: nothing spent');
	c.handle(1, { op: 'put' }, room.members.get(1));
	c.handle(1, { op: 'open' }, room.members.get(1));
	c.reset();
	assert.equal(c.open, null);
	assert.equal(wallets.get(1).own.length, 1, 'the open circle ends with one\'s own');
});

test('комната: круг только в лобби и не в Орде; старт забега чистит круг; новичок в лобби видит круг', () => {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push([pid, msg]));
	const wallets = new Map();
	hub.bundles = bankOf(wallets);
	hub.addPlayer(1, 'Аня', null);
	hub.addPlayer(2, 'Боря', null);
	hub.handle(1, { t: 'create', mode: 'lunch', hero: 'knight' });
	const room = hub.players.get(1).room;
	assert.equal(room.circle.bank, hub.bundles);
	room.handle(1, { t: 'circle', op: 'put', w: { own: [], pity: null, cases: 1 } });
	assert.deepEqual(room.circle.msg().laid.map((l) => l.pid), [1]);
	sent.length = 0;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
	assert.ok(sent.some(([pid, msg]) => pid === 2 && msg.t === 'circle' && msg.laid.length === 1), 'a newcomer sees the bundles');
	room.handle(2, { t: 'circle', op: 'put', w: { own: [], cases: 0 } });
	assert.ok(sent.some(([pid, msg]) => pid === 2 && msg.t === 'err'), 'a refusal is a toast for that member');
	room.onRunEnd = () => new Map();
	room.start();
	assert.equal(room.circle.laid.size, 0, 'the run start returns unopened bundles');
	room.handle(1, { t: 'circle', op: 'put', w: { own: [], cases: 1 } });
	assert.equal(room.circle.laid.size, 0, 'not during the run');
	const horde = new Room('HRDE', () => {}, 'horde');
	horde.addPlayer(1, 'Аня', 'knight');
	horde.handle(1, { t: 'circle', op: 'put', w: { own: [], cases: 1 } });
	assert.equal(horde.circle.laid.size, 0, 'no circle in Орда');
});

test('итоги: факты забега для будников у каждого героя, кроме Орды', () => {
	const sent = [];
	const room = new Room('ABCD', (pid, msg) => sent.push({ pid, msg }));
	room.addPlayer(1, 'Аня', 'ranger');
	room.addPlayer(2, 'Боря', 'witch');
	room.onRunEnd = () => new Map();
	room.start();
	room.time = 330;
	room.bossKills = 1;
	room.heroes.get(1).kills = 140;
	room.finish(false, 0);
	const over = sent.find(({ msg }) => msg.t === 'over').msg;
	const bf = over.stats.find((s) => s.pid === 1).bf;
	assert.equal(bf.present, 330);
	assert.equal(bf.hero, 'ranger');
	assert.equal(bf.kills, 140);
	assert.equal(bf.bosses, 1);
	assert.equal(bf.squad, true);
	assert.ok(bf.weapons >= 1);
});

test('будник «подними стартовое оружие»: уровень до эволюции и в связке засчитывается, недобор — нет', () => {
	const run = (lvl, how) => {
		const sent = [];
		const room = new Room('EVOL', (pid, msg) => sent.push({ pid, msg }));
		room.addPlayer(1, 'Аня', 'knight'); // start weapon: Кнут (whip)
		room.onRunEnd = () => new Map();
		room.start();
		const h = room.heroes.get(1);
		h.weapons.get('whip').lvl = lvl;
		if (how === 'evo') assert.equal(room.evolve(h, { id: 'crescent' }), true);
		if (how === 'duo') h.weapons = new Map([['thunderslash', { lvl: 2, t: 0, parts: [{ id: 'whip', lvl }, { id: 'lightning', lvl: 3 }] }]]);
		room.time = 300;
		room.finish(false, 0);
		return sent.find(({ msg }) => msg.t === 'over').msg.stats.find((s) => s.pid === 1).bf.startLvl;
	};
	assert.equal(run(5, null), 5);
	assert.equal(run(5, 'evo'), 5, 'Кнут V turned into Полумесяц still counts as V');
	assert.equal(run(3, 'evo'), 3, 'III stays III: no level is invented');
	assert.equal(run(4, 'duo'), 4, 'the part of a duo keeps its level');
});
