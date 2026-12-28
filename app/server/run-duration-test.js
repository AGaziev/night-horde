// Issue #30: run length. «Обед» ends after 600 s and «Полная ночь» after 900 s of active game time; bosses, the finale
// and phases fit inside; a living Lord does not extend the run. Solo: the menu pause and an open level-up offer stop
// the clock (wall time may exceed the limit). Co-op: the clock runs on through long choices, an idle player and a
// reconnect. Event-loop stalls: what the fixed-step loop catches up and what it drops. node server/run-duration-test.js
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { createFixedStep, MAX_CATCH_UP } from './fixed-step.js';
import { TICK_HZ, MODES, FINALE, bossTimes, peakSchedule, finaleFight } from '../public/shared/content.js';

const dt = 1 / TICK_HZ;
const HEROES = ['knight', 'witch', 'ranger'];
const LIMIT = { lunch: 600, night: 900 };
const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

// Deterministic randomness for the whole file: the run length must not depend on luck.
let seed = 30;
Math.random = () => {
	seed = (seed + 0x6D2B79F5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Weaponless heroes that never die: nothing is killed, so bosses and the Lord stay alive to the end. Ordinary waves
// and specials are off to keep the full-length runs cheap; bosses, peaks, events and the finale run as usual.
function room(n, mode) {
	const msgs = [];
	const r = new Room('T30', (pid, msg) => { if (pid === 1) msgs.push(msg); });
	r.setMode(mode);
	for (let i = 0; i < n; i++) r.addPlayer(i + 1, 'P' + (i + 1), HEROES[i]);
	r.start();
	r.spawnSpecials = () => {};
	Object.defineProperty(r, 'spawnAcc', { get: () => -Infinity, set() {} });
	for (const h of r.heroes.values()) h.weapons = new Map();
	r.msgs = msgs;
	return r;
}
const over = (r) => r.msgs.find((m) => m.t === 'over');
// Nobody here can kill, so the escorts of peaks and events would pile up to the cap and walk for the whole run.
// The clock does not depend on them: every second only the bosses stay.
const keepAlive = (r) => {
	for (const h of r.heroes.values()) if (h.st === 0) { h.hp = h.maxHp; h.iframes = 9; }
	if (r.tickNo % TICK_HZ) return;
	for (const e of r.enemies) if (!e.boss) e.dead = true;
};

// --- 1. the limits and the schedule inside them ---
{
	assert.equal(MODES.lunch.seconds, LIMIT.lunch);
	assert.equal(MODES.night.seconds, LIMIT.night);
	for (const mode of ['lunch', 'night']) {
		const r = room(1, mode);
		const len = r.runLength;
		assert.equal(len, LIMIT[mode], `${mode}: run length`);
		const bosses = bossTimes(len);
		assert.ok(bosses.every((t) => t > 0 && t < len), `${mode}: bosses inside the limit ${bosses}`);
		assert.equal(bosses.at(-1), len - finaleFight(len), `${mode}: the Lord comes out ${finaleFight(len)} s before the end`);
		const fp = r.finPlan;
		assert.ok(fp && fp.warn > 0 && fp.warn < fp.pre && fp.pre < fp.lord && fp.lord < len && fp.lord + fp.fight === len,
			`${mode}: finale plan inside the limit ${JSON.stringify(fp)}`);
		assert.equal(fp.pre + FINALE.prelude, fp.lord);
		const peaks = peakSchedule(len, bosses);
		assert.ok(peaks.length > 0 && peaks.every((p) => p.at >= 0 && p.at < len), `${mode}: phases inside the limit`);
	}
	console.log('1 schedule inside 600/900 s: OK');
}

// --- 2. solo: pauses and offers stop the clock, the run ends after exactly the limit of active time ---
// Every 60 s of play: a 20 s menu pause, then a level-up offer held for 15 s. The Lord is never hurt.
const measured = [];
for (const mode of ['lunch', 'night']) {
	const r = room(1, mode);
	const h = r.heroes.get(1), len = r.runLength;
	let wall = 0, active = 0, paused = 0, nextBreak = 60, phase = null, phaseLeft = 0, lord = null;
	while (r.state === 'play') {
		keepAlive(r);
		lord = r.fin?.lord ?? lord;
		if (!phase) while (h.offer) r.handle(1, { t: 'skip' }); // offers outside the test's own breaks are declined at once
		if (!phase && r.time >= nextBreak && r.time < len - 1) { r.handle(1, { t: 'pause', v: true }); phase = 'menu'; phaseLeft = 20; nextBreak += 60; }
		if (phase && phaseLeft <= 0) {
			if (phase === 'menu') { r.handle(1, { t: 'pause', v: false }); r.grantOffer(h); r.updateFrozen(); phase = 'offer'; phaseLeft = 15; }
			else { while (h.offer) r.handle(1, { t: 'skip' }); phase = null; }
		}
		const t0 = r.time, held = phase;
		r.tick(dt);
		wall += dt;
		if (r.time > t0) active += dt; else paused += dt;
		if (phase) phaseLeft -= dt;
		assert.ok(!held || r.time === t0, `${mode}: the clock stands during the ${held}`);
		assert.equal(r.runLength, len, 'pauses do not change the run length');
	}
	const o = over(r);
	assert.ok(o, `${mode}: the run ended`);
	assert.ok(o.win === true && o.grade === 1, `${mode}: ended by time (grade ${o.grade})`);
	assert.ok(lord && lord.hp > 0 && o.fin?.killedAt === null, `${mode}: the Lord is alive at the end`);
	// r.time is exact (the over message rounds it to 0.1 s); float sums may need one extra tick to reach the limit.
	assert.ok(r.time >= len && r.time < len + dt + 1e-9 && Math.abs(o.time - len) < 0.1, `${mode}: game time ${r.time} ends at the limit`);
	assert.ok(Math.abs(active - r.time) < 1e-6, `${mode}: active ${active} = game time ${r.time}`);
	assert.ok(paused >= (Math.floor((len - 1 - 60) / 60) + 1) * 35 - 1, `${mode}: pauses measured ${paused}`);
	assert.ok(Math.abs(wall - active - paused) < 1e-6);
	measured.push({ mode, team: 'соло', active, paused, wall });
}
console.log('2 solo: pause and offer stop the clock, end at the limit: OK');

// --- 3. co-op: the clock runs on through a long choice, an idle player, a pause request and a reconnect ---
// Player 2 keeps an offer open for the whole run, player 3 never sends a move, player 1 drops for 20 s mid-run.
for (const mode of ['lunch', 'night']) {
	const r = room(3, mode);
	const len = r.runLength;
	r.grantOffer(r.heroes.get(2));
	r.handle(1, { t: 'pause', v: true });
	let wall = 0, ticks = 0, dropAt = len / 2, lord = null;
	while (r.state === 'play') {
		keepAlive(r);
		lord = r.fin?.lord ?? lord;
		if (r.time >= dropAt && !r.heroes.get(1).offline && dropAt > 0) r.setOffline(1, true);
		if (r.heroes.get(1).offline && r.time >= dropAt + 20) { r.setOffline(1, false); dropAt = -1; }
		if (!r.heroes.get(2).offer) r.grantOffer(r.heroes.get(2));
		const t0 = r.time;
		r.tick(dt);
		wall += dt; ticks++;
		if (r.state === 'play') assert.ok(r.time > t0 && !r.frozen, `${mode}: co-op never stands still (t=${t0})`);
		assert.equal(r.runLength, len);
	}
	const o = over(r);
	assert.ok(o.win === true && o.grade === 1, `${mode}: co-op ended by time`);
	assert.ok(lord && lord.hp > 0 && o.fin?.killedAt === null, `${mode}: the Lord is alive at the end`);
	assert.equal(dropAt, -1, `${mode}: player 1 came back`);
	assert.ok(r.time >= len && r.time < len + dt + 1e-9, `${mode}: co-op game time ${r.time}`);
	assert.ok(Math.abs(wall - r.time) < 1e-6, `${mode}: co-op wall ${wall} = game time ${r.time}`);
	assert.equal(ticks, Math.round(r.time * TICK_HZ));
	measured.push({ mode, team: 'кооп ×3', active: r.time, paused: 0, wall });
}
console.log('3 co-op: continuous clock from the start to the end: OK');

// --- 4. event-loop stalls: the fixed-step loop catches up to MAX_CATCH_UP, the rest is dropped ---
// Feeds a fake wall clock (ms) in 1/30 s intervals with stalls inserted; returns steps and the dropped time.
function drive(seconds, stalls = []) {
	const fs = createFixedStep({ hz: TICK_HZ, start: 0 });
	let now = 0, steps = 0, burst = 0;
	const at = [...stalls].sort((a, b) => a.at - b.at);
	while (now < seconds * 1000 - 1e-6) {
		now += 1000 / TICK_HZ;
		while (at.length && now >= at[0].at * 1000) now += at.shift().ms;
		const n = fs.advance(now);
		burst = Math.max(burst, n);
		steps += n;
	}
	return { steps, game: steps * dt, dropped: fs.dropped, burst, wall: now / 1000 };
}
{
	const steady = drive(900);
	assert.ok(Math.abs(steady.steps - 900 * TICK_HZ) <= 1 && steady.dropped < 1e-9, `steady pace: ${steady.steps} steps`);
	assert.ok(steady.burst <= 2);
	// The late interval plus the remainder of the accumulator (under one tick) share the 250 ms budget.
	const short = drive(60, [{ at: 30, ms: 150 }]);
	assert.ok(short.dropped < 1e-9 && Math.abs(short.game - short.wall) <= dt + 1e-9, 'a 150 ms stall is caught up');
	const rows = [];
	for (const ms of [300, 1000, 5000]) {
		const s = drive(60, [{ at: 30, ms }]);
		const lost = ms / 1000 - MAX_CATCH_UP + dt; // the late interval itself is one tick
		assert.ok(Math.abs(s.dropped - lost) <= dt, `${ms} ms stall drops ${s.dropped} s (expected ${lost} ± one tick)`);
		assert.ok(Math.abs(s.wall - s.game - s.dropped) <= dt + 1e-9, 'wall = game + dropped');
		assert.ok(s.burst <= Math.floor(MAX_CATCH_UP * TICK_HZ + 1e-9), `catch-up burst ${s.burst} ticks`);
		rows.push(`${ms} мс → потеряно ${s.dropped.toFixed(3)} с, догон ${s.burst} тактов`);
	}
	// 15 one-second stalls during a run: game time still ends at the limit, the wall clock runs longer by the drop.
	for (const mode of ['lunch', 'night']) {
		const len = LIMIT[mode];
		const s = drive(len + 30, Array.from({ length: 15 }, (_, i) => ({ at: (i + 1) * (len / 16), ms: 1000 })));
		const lost = 15 * (1 - MAX_CATCH_UP + dt);
		assert.ok(Math.abs(s.dropped - lost) <= 15 * dt, `15 stalls drop ${s.dropped} s`);
		rows.push(`${mode}: 15 остановок по 1 с → потеряно ${s.dropped.toFixed(2)} с, реальный конец позже на ${(s.dropped / len * 100).toFixed(2)} %`);
	}
	console.log('4 event-loop stalls:\n  ' + rows.join('\n  '));
}

// --- 5. a real room driven by the fixed-step loop with stalls: the game clock still stops at the limit ---
{
	const r = room(2, 'lunch');
	const len = r.runLength;
	const fs = createFixedStep({ hz: TICK_HZ, start: 0 });
	const stalls = [100, 200, 300, 400, 500].map((t) => ({ at: t, ms: 2000 }));
	let now = 0;
	while (r.state === 'play') {
		now += 1000 / TICK_HZ;
		if (stalls.length && now >= stalls[0].at * 1000) now += stalls.shift().ms;
		const n = fs.advance(now);
		for (let i = 0; i < n && r.state === 'play'; i++) { keepAlive(r); r.tick(fs.dt); }
	}
	const o = over(r);
	assert.ok(o.win && o.grade === 1 && r.time >= len && r.time < len + dt + 1e-9, `stalled room ends at ${r.time}`);
	const wall = now / 1000;
	assert.ok(Math.abs(wall - r.time - fs.dropped) <= dt + 1e-6, `wall ${wall} = game ${r.time} + dropped ${fs.dropped}`);
	console.log(`5 room under stalls: game ${fmt(r.time)}, wall ${fmt(wall)}, dropped ${fs.dropped.toFixed(2)} s: OK`);
}

console.log('| Режим | Состав | Активное | Паузы | Реальное |');
for (const m of measured) console.log(`| ${m.mode} | ${m.team} | ${fmt(m.active)} | ${fmt(m.paused)} | ${fmt(m.wall)} |`);
console.log('run duration: all OK');
