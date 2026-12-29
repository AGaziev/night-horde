import { disableEvents } from './test-support/events.js';
// #9: joining a running co-op run by code or invitation. The latecomer drafts its catch-up levels on a separate
// screen while the shared clock goes on, then appears next to an ally; no second entry, no rewards for the run.
// node server/late-join-test.js
import assert from 'node:assert/strict';
import { Hub } from './game.js';
import { clientProto } from './snapshot-codec.js';
import { TICK_HZ, MAX_PLAYERS, modeHpMul } from '../public/shared/content.js';

const realRandom = Math.random;
function seed(n) {
	let s = n >>> 0;
	Math.random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

// Two players start a night run; the third one (pid 3, uid 'u3') is in the menu.
function setup({ levels = [8, 12], time = 300, mode = 'night' } = {}) {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push([pid, msg]));
	const finished = [];
	hub.onRunEnd = (info) => { finished.push(info); return new Map(); };
	hub.addPlayer(1, 'Аня', 'u1');
	hub.addPlayer(2, 'Боря', 'u2');
	hub.addPlayer(3, 'Вика', 'u3');
	hub.handle(1, { t: 'create', mode, hero: 'knight' });
	const room = hub.players.get(1).room;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
	room.start();
	room.enemies.length = 0;
	disableEvents(room);
	room.spawn = () => {};
	room.time = time;
	[...room.heroes.values()].forEach((h, i) => { h.level = levels[i] ?? 1; });
	sent.length = 0;
	return { hub, room, sent, finished };
}
const to = (sent, pid, t) => sent.filter(([p, m]) => p === pid && m.t === t).map(([, m]) => m);
const last = (sent, pid, t) => to(sent, pid, t).at(-1);

// Takes every catch-up card (the first one, or refuses when it cannot be taken) until the hero is on the field.
function draftAll(room, sent, pid) {
	for (let i = 0; i < 100 && !room.heroes.has(pid); i++) {
		const offer = last(sent, pid, 'lvl');
		room.handle(pid, { t: 'pick', i: 0, offerEpoch: offer.offerEpoch });
		if (!room.heroes.has(pid) && last(sent, pid, 'lvl').offerEpoch === offer.offerEpoch) {
			room.handle(pid, { t: 'skip', offerEpoch: offer.offerEpoch });
		}
	}
	assert.ok(room.heroes.has(pid), 'the draft ends on the field');
}

try {
	seed(9);
	// --- 1. join by code mid-run: separate draft, the run keeps its clock, the others are not touched ---
	{
		const { hub, room, sent } = setup();
		hub.handle(3, { t: 'join', code: room.code, hero: 'witch' });
		assert.equal(to(sent, 3, 'err').length, 0, 'no refusal');
		assert.equal(hub.players.get(3).room, room);
		const late = last(sent, 3, 'late');
		assert.ok(late, 'the latecomer gets the catch-up draft');
		assert.equal(late.level, 8, 'two levels below the group average (8 + 12) / 2');
		assert.equal(late.picks, 7, 'level 8 = seven catch-up cards');
		assert.deepEqual(late.players.map((p) => p.pid).sort(), [1, 2]);
		assert.equal(last(sent, 3, 'lvl').pending, 6, 'one card now, six in the queue');
		assert.equal(last(sent, 3, 'lvl').skipXp, 0, 'the draft does not promise skip experience');
		assert.ok(last(sent, 1, 'lvl') === undefined || last(sent, 1, 'lvl').skipXp > 0);
		assert.equal(room.heroes.has(3), false, 'no hero on the field while drafting');
		assert.equal(to(sent, 3, 'start').length, 0);
		assert.equal(to(sent, 1, 'start').length + to(sent, 2, 'start').length, 0, 'the others get no restart');
		assert.ok(last(sent, 1, 'late-joined') && last(sent, 2, 'late-joined'), 'allies hear about the latecomer');
		const modeHp = room.modeHp;

		// The shared co-op clock does not wait for the draft, and the drafter gets no snapshot stream.
		const t0 = room.time;
		for (let i = 0; i < TICK_HZ; i++) room.tick(1 / TICK_HZ);
		assert.ok(room.time > t0 + 0.9, `co-op time goes on during the draft: ${t0} → ${room.time}`);
		assert.equal(room.frozen, false);
		assert.equal(to(sent, 3, 's').length, 0, 'no snapshots before the hero is on the field');
		assert.equal(room.modeHp, modeHp, 'the group size changes only on arrival');

		// Pause and quit from the draft cannot hold or end the others' run.
		room.handle(3, { t: 'pause', v: true });
		assert.equal(room.paused, false);
		room.handle(3, { t: 'quit' });
		assert.equal(room.state, 'play');

		// Reconnect during the draft: the same draft and the same offer come back, no field yet.
		const before = last(sent, 3, 'lvl');
		hub.welcome(3);
		assert.equal(last(sent, 3, 'late').picks, 7);
		assert.equal(last(sent, 3, 'lvl').offerEpoch, before.offerEpoch, 'the same offer, not a new draw');
		assert.equal(to(sent, 3, 'start').length, 0);

		const t1 = room.time;
		draftAll(room, sent, 3);
		const h = room.heroes.get(3);
		assert.equal(room.time, t1, 'picks do not move the clock');
		assert.equal(h.level, 8);
		assert.equal(h.lateJoin, true);
		assert.equal(h.hp, h.maxHp);
		assert.equal(to(sent, 3, 'start').length, 1, 'one start, for the latecomer only');
		assert.equal(to(sent, 1, 'start').length, 0);
		assert.ok(last(sent, 3, 'start').players.some((p) => p.pid === 3));
		const near = [room.heroes.get(1), room.heroes.get(2)].some((o) => Math.hypot(o.x - h.x, o.y - h.y) <= 61);
		assert.ok(near, 'appears next to an ally');
		assert.equal(room.modeHp, modeHpMul('night', 3), 'enemies are scaled for three');
		assert.deepEqual(room.runLog.left.at(-1).slice(1), [2, 3], 'the run log records the group change');
		assert.ok(room.runLog.p.get(3).picks.length > 0, 'catch-up picks are logged');
		room.snapshot();
		assert.ok(to(sent, 3, 's').length > 0, 'snapshots start on arrival');
		console.log('join a running run: draft at level 8, clock goes on, arrival next to an ally: OK');
	}

	// --- 2. results: the latecomer gets no wins, bosses, unlocks or weekly totals ---
	{
		const { hub, room, sent, finished } = setup();
		hub.handle(3, { t: 'join', code: room.code, hero: 'knight' });
		draftAll(room, sent, 3);
		room.bossKills = 2;
		room.finish(true, 2);
		const stats = finished[0].stats;
		assert.equal(stats.find((s) => s.pid === 3).ach, null, 'no achievements for the latecomer');
		assert.equal(stats.find((s) => s.pid === 1).ach.wins, 1, 'those from the start keep theirs');
		assert.equal(stats.find((s) => s.pid === 1).ach.lords, 1);
		assert.equal(last(sent, 3, 'over').stats.find((s) => s.pid === 3).ach, null);
		console.log('results: the latecomer is on the card without achievements: OK');
	}

	// --- 3. leaving the draft, and no second entry into the same run ---
	{
		const { hub, room, sent } = setup();
		hub.handle(3, { t: 'join', code: room.code, hero: 'knight' });
		hub.handle(3, { t: 'leave' });
		assert.equal(room.members.has(3), false);
		assert.equal(room.lateDrafts.size, 0);
		hub.handle(3, { t: 'join', code: room.code, hero: 'knight' });
		assert.equal(last(sent, 3, 'err').msg, 'В этот забег вернуться нельзя');
		// A player who started the run and left cannot come back for a second catch-up either.
		hub.handle(2, { t: 'leave' });
		hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
		assert.equal(last(sent, 2, 'err').msg, 'В этот забег вернуться нельзя');
		// The same portal user from another tab is refused too.
		hub.addPlayer(4, 'Вика-2', 'u1');
		hub.handle(4, { t: 'join', code: room.code, hero: 'knight' });
		assert.equal(last(sent, 4, 'err').msg, 'Вы уже участвуете в этом забеге');
		console.log('leave during the draft; no second entry by pid or portal user: OK');
	}

	// --- 4. refusals: full room, late in the run, finale, daily, horde, finished run, old page ---
	{
		const { hub, room, sent } = setup();
		for (let pid = 10; room.members.size < MAX_PLAYERS; pid++) room.members.set(pid, { pid, name: 'x', hero: 'knight', color: '#fff', uid: null });
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(last(sent, 3, 'err').msg, 'Комната заполнена');
	}
	{
		const { hub, room, sent } = setup({ time: 600 });
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(last(sent, 3, 'err').msg, 'Забег почти закончился — присоединиться нельзя', 'night: open until 10:00');
		room.time = 599;
		hub.handle(3, { t: 'join', code: room.code });
		assert.ok(room.heroFor(3), 'a second before 10:00 still joins');
	}
	{
		const { hub, room, sent } = setup({ mode: 'lunch', time: 400 });
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(last(sent, 3, 'err').msg, 'Забег почти закончился — присоединиться нельзя', 'lunch: open until 6:40');
	}
	{
		const { hub, room, sent } = setup();
		room.fin = { cx: 0, cy: 0, r: 500 };
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(last(sent, 3, 'err').msg, 'Забег почти закончился — присоединиться нельзя', 'never into the finale');
	}
	{
		const { hub, room, sent } = setup();
		room.daily = { mods: {} };
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(last(sent, 3, 'err').msg, 'В испытание дня нельзя войти после старта');
	}
	{
		const { hub, room, sent } = setup();
		Object.defineProperty(room, 'isHorde', { value: true });
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(last(sent, 3, 'err').msg, 'В Орду нельзя войти после начала матча');
	}
	{
		const { hub, room, sent } = setup();
		room.finish(true);
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(last(sent, 3, 'err').msg, 'Забег уже закончился — дождитесь новой игры в лобби');
	}
	{
		const { hub, room, sent } = setup();
		clientProto.set(3, 35);
		hub.handle(3, { t: 'join', code: room.code });
		assert.match(last(sent, 3, 'err').msg, /обновите страницу/);
		assert.equal(room.members.has(3), false);
		clientProto.delete(3);
	}
	console.log('refusals: full room, after 10:00 / 6:40, finale, daily, horde, finished run, old page: OK');

	// --- 5. a refusal in the draft gives no experience; a level-1 group admits at once ---
	{
		const { hub, room, sent } = setup({ levels: [4, 4] });
		hub.handle(3, { t: 'join', code: room.code });
		const h = room.lateDrafts.get(3);
		assert.equal(h.level, 2);
		room.handle(3, { t: 'skip', offerEpoch: last(sent, 3, 'lvl').offerEpoch });
		assert.equal(room.heroes.get(3)?.level, 2, 'skip ends the one-card draft without extra levels');
		assert.equal(room.heroes.get(3).xp, 0);
	}
	{
		const { hub, room, sent } = setup({ levels: [2, 3] });
		hub.handle(3, { t: 'join', code: room.code });
		assert.ok(room.heroes.has(3), 'level 1 has nothing to draft');
		assert.equal(to(sent, 3, 'late').length, 0);
		assert.equal(to(sent, 3, 'start').length, 1);
	}
	// --- 6. the window also applies on arrival: a draft begun in time cannot step into the finale (CEO, PR #97) ---
	const draftAllowed = (room, sent, pid) => {
		for (let i = 0; i < 100 && room.lateDrafts.has(pid); i++) {
			const offer = last(sent, pid, 'lvl');
			room.handle(pid, { t: 'pick', i: 0, offerEpoch: offer.offerEpoch });
			if (room.lateDrafts.has(pid) && last(sent, pid, 'lvl').offerEpoch === offer.offerEpoch) room.handle(pid, { t: 'skip', offerEpoch: offer.offerEpoch });
		}
	};
	{
		// Inside: the last card at 599.9 s of the night still lets the hero in.
		const { hub, room, sent } = setup({ time: 590 });
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(last(sent, 3, 'late').until, 600, 'the draft knows its deadline');
		room.time = 599.9;
		draftAllowed(room, sent, 3);
		assert.ok(room.heroes.has(3), 'arrival before 10:00 is allowed');
		assert.equal(to(sent, 3, 'late-closed').length, 0);
	}
	{
		// Outside: the draft started at 590 s ends at 600 s (no tick in between): no arrival, a clear message, out of the room.
		const { hub, room, sent } = setup({ time: 590 });
		hub.handle(3, { t: 'join', code: room.code });
		room.time = 600;
		const modeHp = room.modeHp;
		draftAllowed(room, sent, 3);
		assert.equal(room.heroes.has(3), false, 'no arrival at 10:00');
		assert.equal(room.heroes.size, 2);
		assert.equal(room.modeHp, modeHp, 'the group is not rescaled');
		assert.match(last(sent, 3, 'late-closed').msg, /Время на подготовку вышло/);
		assert.equal(to(sent, 3, 'start').length, 0);
		assert.equal(room.members.has(3), false, 'the latecomer is out of the room');
		assert.equal(hub.players.get(3).room, null);
		assert.equal(room.lateDrafts.size, 0);
	}
	{
		// The window closes while the latecomer is still choosing: the next tick ends the draft.
		const { hub, room, sent } = setup({ time: 599.9 });
		hub.handle(3, { t: 'join', code: room.code });
		assert.ok(room.lateDrafts.has(3));
		for (let i = 0; i < TICK_HZ / 2; i++) room.tick(1 / TICK_HZ);
		assert.ok(room.time >= 600);
		assert.equal(room.lateDrafts.size, 0, 'the open draft is closed by the clock');
		assert.equal(to(sent, 3, 'late-closed').length, 1);
		assert.equal(hub.players.get(3).room, null);
	}
	{
		// CEO scenario: the draft is open when the finale is already active — the Lord's hp and the group stay as they were.
		const { hub, room, sent } = setup({ time: 590 });
		hub.handle(3, { t: 'join', code: room.code });
		const lord = { finLord: true, boss: true, hp: 553803, maxHp: 553803, dmg: 10, dmgMul: 1 };
		room.enemies.push(lord);
		room.fin = { cx: 0, cy: 0, r: 500, r1: 400, lord };
		room.time = 826;
		draftAllowed(room, sent, 3);
		assert.equal(room.heroes.has(3), false, 'never into the Lord fight');
		assert.equal(lord.hp, 553803, 'the active Lord keeps his hp');
		assert.equal(room.heroes.size, 2);
		assert.match(last(sent, 3, 'late-closed').msg, /Время на подготовку вышло/);
	}
	{
		// The same holds for a bare Room (no hub): the member is removed.
		const { hub, room, sent } = setup({ mode: 'lunch', time: 390 });
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(last(sent, 3, 'late').until, 400, 'lunch deadline 6:40');
		room.onLateClosed = null;
		room.time = 400;
		draftAllowed(room, sent, 3);
		assert.equal(room.heroes.has(3), false);
		assert.equal(room.members.has(3), false);
	}
	console.log('arrival window: 599.9 s in, 600 s out, closed by the clock, never into the active finale: OK');

	// A solo run: the host's open offer still holds the clock; the drafter's does not.
	{
		const sent = [];
		const hub = new Hub((pid, msg) => sent.push([pid, msg]));
		hub.addPlayer(1, 'Аня', 'u1');
		hub.addPlayer(3, 'Вика', 'u3');
		hub.handle(1, { t: 'create', mode: 'night', hero: 'knight' });
		const room = hub.players.get(1).room;
		room.start();
		room.enemies.length = 0;
		disableEvents(room);
		room.spawn = () => {};
		room.time = 200;
		room.heroes.get(1).level = 6;
		hub.handle(3, { t: 'join', code: room.code });
		assert.equal(room.frozen, false, 'a solo run is not frozen by the drafter');
		draftAll(room, sent, 3);
		assert.equal(room.isSolo(), false);
		assert.equal(room.frozen, false);
		console.log('draft refusal gives no XP; level 1 joins at once; solo host is not frozen: OK');
	}
} finally {
	Math.random = realRandom;
}
