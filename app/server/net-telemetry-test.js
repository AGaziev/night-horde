// #328: connection telemetry in the run log — RTT and late pings by minute per hero, pauses in the player's input
// (only while the server waits for it), RTT and seconds since the last input at a down, the «Связь» summary line,
// old logs without the fields. A manual wall clock stands in for a lagging client. node server/net-telemetry-test.js
import assert from 'node:assert/strict';
import { Hub, Room } from './game.js';
import { summarize, logText } from './runlog.js';
import { TICK_HZ } from '../public/shared/content.js';

const dt = 1 / TICK_HZ, TICK_MS = 1000 / TICK_HZ;

// A solo run on a manual clock; the hero cannot fall or level up by itself, so only the test downs it.
function setup() {
	const r = new Room('NET', () => {});
	r.addPlayer(1, 'Аня', 'witch');
	r.start();
	const h = r.heroes.get(1);
	h.maxHp = h.hp = 1e9;
	r.xpMul = 0; // no level-up offer freezes the solo run in the middle of a measured gap
	const clock = { now: 5_000 };
	r.runLog.clock = () => clock.now;
	// One server tick; a level-up offer is skipped at once so the solo run does not stand on it.
	const tick = () => {
		clock.now += TICK_MS;
		r.tick(dt);
		if (h.offer) r.onSkip(1, { offerEpoch: h.offerEpoch });
	};
	// Ticks with the client's traffic: input at 15 Hz unless `silent`, a ping every 2 s carrying `rtt`.
	const play = (sec, { silent = false, rtt = 80, late = 0 } = {}) => {
		for (let i = 0; i < Math.round(sec * TICK_HZ) && r.state === 'play'; i++) {
			tick();
			if (!silent && i % 2 === 0) r.netHeard(1, { t: 'pos' });
			if (i % (2 * TICK_HZ) === 0) r.netHeard(1, { t: 'ping', c: 1, rtt, late });
		}
	};
	return { r, h, clock, play, tick };
}

// --- 1. a 2.5 s pause of input inside the first minute, pings keep coming: one pause, RTT by minute ---
{
	const { r, play } = setup();
	play(20, { rtt: 80 });
	play(2.5, { silent: true, rtt: 300, late: 1 });
	play(37.6, { rtt: 120 });
	const p = r.runLog.p.get(1);
	assert.equal(p.netMin.length, 1, 'one minute sampled');
	const [med, max, late, gap, pauses] = p.netMin[0];
	assert.equal(pauses, 1, 'pings do not cut the pause in pieces');
	assert.ok(gap >= 2.4 && gap <= 2.7, `longest gap ≈ 2.5 s: ${gap}`);
	assert.equal(late, 1, 'late pings reported by the client');
	assert.equal(max, 300, 'max RTT');
	assert.ok(med === 80 || med === 120, `median RTT: ${med}`);
	// The second minute is calm: no pauses, the gap is the 15 Hz step.
	play(60, { rtt: 90 });
	const [, , late2, gap2, pauses2] = p.netMin[1];
	assert.deepEqual([late2, pauses2], [0, 0]);
	assert.ok(gap2 < 0.2, `calm minute gap: ${gap2}`);
	console.log('1 pause and RTT by minute: OK', p.netMin);
}

// --- 2. legitimate silence is not a pause: a solo pause (frozen), a down hero, a server stall ---
{
	const { r, h, clock, play } = setup();
	play(5);
	r.paused = true;
	r.updateFrozen();
	assert.ok(r.frozen, 'frozen');
	play(10, { silent: true });
	r.paused = false;
	r.updateFrozen();
	play(5);
	h.st = 1; // down: the client sends no position
	play(4, { silent: true });
	h.st = 0;
	play(3);
	clock.now += 3000; // the server itself stood 3 s: one late tick
	r.tick(dt);
	play(34);
	const row = r.runLog.p.get(1).netMin[0];
	assert.equal(row[4], 0, `no pauses: ${row}`);
	assert.ok(row[3] < 0.2, `no long gap: ${row}`);
	console.log('2 frozen / down / server stall are not pauses: OK', row);
}

// --- 3. a down after 3 s without input: RTT and seconds since the last input land in deaths and the summary ---
{
	const { r, h, play } = setup();
	play(10, { rtt: 140 });
	play(3, { silent: true, rtt: 140 });
	r.downHero(h, 'elite');
	const d = r.runLog.p.get(1).deaths[0];
	assert.equal(d.rtt, 140, 'fresh RTT at the down');
	assert.ok(d.sinceIn >= 2.9 && d.sinceIn <= 3.1, `seconds since the last input: ${d.sinceIn}`);
	r.finish(false);
	const log = r.lastLog;
	const t = log.team[0];
	assert.equal(t.deaths[0].rtt, 140);
	assert.ok(t.netByMin.length >= 1 && t.net.pauses === 1 && t.net.gapMax >= 2.9, `team net: ${JSON.stringify(t.net)}`);
	assert.ok(typeof log.netFormat === 'string');
	const line = log.summary.find((s) => s.startsWith('Связь: '));
	assert.ok(line && line.includes('Аня — пинг медиана 140 мс / макс 140 мс, паузы ввода 1'), `summary line: ${line}`);
	assert.ok(log.summary.some((s) => s.includes('связь: пинг 140 мс, ввод 3')), 'the down line shows the connection');
	console.log('3 deaths and summary: OK —', line);
}

// --- 4. an old RTT is not reported at a down; a run without pauses has no «Связь» line ---
{
	const { r, h, play, tick } = setup();
	play(4, { rtt: 60 });
	h.trap = { x: h.x, y: h.y }; // caught: no stream expected, and pings stop for a while
	for (let i = 0; i < 12 * TICK_HZ; i++) tick();
	h.trap = null;
	r.downHero(h, 'elite');
	const d = r.runLog.p.get(1).deaths[0];
	assert.equal(d.rtt, null, 'RTT measured 12 s ago is not current');
	r.finish(false);
	assert.ok(!r.lastLog.summary.some((s) => s.startsWith('Связь: ')), 'no pauses — no line');
	console.log('4 stale RTT, no pause line: OK');
}

// --- 5. the hub funnel: every message of a player reaches the log, pong still goes out, bad numbers are dropped ---
{
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push(msg));
	hub.addPlayer(1, 'Аня');
	const { r } = setup();
	hub.players.get(1).room = r;
	hub.handle(1, { t: 'ping', c: 7, rtt: 55, late: 2 });
	assert.deepEqual(sent.at(-1), { t: 'pong', c: 7 });
	const n = r.runLog.p.get(1).net;
	assert.deepEqual([n.rtt, n.late], [55, 2]);
	hub.handle(1, { t: 'ping', c: 8, rtt: -5, late: 1e9 });
	hub.handle(1, { t: 'ping', c: 9, rtt: 'x', late: 1.5 });
	hub.handle(1, { t: 'ping', c: 10 }); // an old client
	assert.deepEqual([n.rtt, n.late, n.rtts], [55, 2, [55]], 'invalid or missing values are ignored');
	hub.handle(2, { t: 'ping', c: 1 }); // unknown player
	console.log('5 hub funnel: OK');
}

// --- 6. observation only: the room's state does not depend on the telemetry ---
{
	const a = setup();
	a.play(3);
	const snap = (s) => JSON.stringify([s.r.time, s.r.kills, s.r.frozen, s.h.x, s.h.y, s.h.hp, s.h.st, s.h.level, s.r.enemies.length, s.r.fx.length]);
	const before = snap(a);
	for (let i = 0; i < 50; i++) a.r.netHeard(1, { t: i % 2 ? 'pos' : 'ping', rtt: 40, late: 0 });
	a.r.runLog.netTick(a.r);
	assert.equal(snap(a), before, 'heard()/netTick() change nothing in the room');
	console.log('6 observation only: OK');
}

// --- 7. old logs without the fields: summary, text and the stored card read as before ---
{
	const { r, h, play } = setup();
	play(61);
	r.downHero(h, 'elite');
	r.finish(false);
	const old = JSON.parse(JSON.stringify(r.lastLog));
	delete old.netFormat;
	for (const p of old.team) {
		delete p.netByMin;
		delete p.net;
		for (const d of p.deaths) { delete d.rtt; delete d.sinceIn; }
	}
	const lines = summarize(old);
	assert.ok(lines.length > 3 && !lines.some((s) => s.startsWith('Связь: ') || s.includes('связь: ')), 'old log reads');
	old.summary = lines;
	assert.ok(logText(old).includes('Ночная орда'));
	// A log cut by the size limit keeps quiet minutes as null rows; the summary still reads.
	const cut = JSON.parse(JSON.stringify(r.lastLog));
	cut.team[0].netByMin = cut.team[0].netByMin.map(() => null);
	assert.ok(summarize(cut).length > 3);
	console.log('7 old logs: OK');
}

// --- 8. tick cost: a solo minute with and without the client's traffic ---
{
	const time = (traffic) => {
		const { r, h, tick } = setup();
		const t0 = performance.now();
		for (let i = 0; i < 60 * TICK_HZ; i++) {
			tick();
			if (traffic && i % 2 === 0) r.netHeard(1, { t: 'pos' });
			if (traffic && i % 60 === 0) r.netHeard(1, { t: 'ping', rtt: 50, late: 0 });
		}
		void h;
		return performance.now() - t0;
	};
	time(true); // warm up
	const off = Math.min(time(false), time(false)), on = Math.min(time(true), time(true));
	console.log('8 tick cost per simulated minute: without traffic %s ms, with %s ms', off.toFixed(1), on.toFixed(1));
	assert.ok(on < off * 2 + 50, `telemetry does not make the tick noticeably heavier: ${on.toFixed(1)} vs ${off.toFixed(1)}`);
}

console.log('net-telemetry: all OK');
