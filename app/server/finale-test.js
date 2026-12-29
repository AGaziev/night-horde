import { disableEvents } from './test-support/events.js';
// v21 finale «Последний рубеж»: schedule, the wall, the prelude, absorbing the horde, the Lord's hp, the arena without packs,
// the duel (#42: phases, attacks, windows) and the ray of dawn, the three endings, pause / resync, load.
// node server/finale-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Room } from './game.js';
import {
	TICK_HZ, ENEMIES, WARN_MIN, FINALE, finaleFight, finaleRingR, finaleHpMul, clampToRing, bossTimes, peakSchedule, bossHpScale,
	modeHpMul, PLAYER_RADIUS, REVIVE_HP_FRACTION, REVIVE_RADIUS, GAME_VERSION, MODES, mergeAchStats,
} from '../public/shared/content.js';
import { PROTO } from './snapshot-codec.js';

const dt = 1 / TICK_HZ;
const HEROES8 = ['knight', 'witch', 'ranger', 'herald', 'smith', 'stormcaller', 'alchemist', 'spearmaiden'];
// A room with weaponless heroes (nothing dies unless the test says so) standing together; msgs collects what is sent to pid 1.
function room(n = 1, mode = 'night', weapons = false) {
	const msgs = [];
	const r = new Room('FIN', (pid, msg) => { if (pid === 1) msgs.push(msg); });
	r.setMode(mode);
	for (let i = 0; i < n; i++) r.addPlayer(i + 1, 'P' + (i + 1), HEROES8[i]);
	r.start();
	disableEvents(r);
	for (const h of r.heroes.values()) if (!weapons) h.weapons = new Map();
	r.msgs = msgs;
	return r;
}
const hero = (r, pid) => r.heroes.get(pid);
const alive = (r) => [...r.heroes.values()].filter((h) => h.st === 0);
// Every fx of a kind so far as [time, ...fx]: the ones already sent in snapshots and the ones still waiting for the next one.
const fxOf = (r, kind) => [
	...r.msgs.filter((m) => m.t === 's').flatMap((m) => m.fx.filter((f) => f[0] === kind).map((f) => [m.tm, ...f])),
	...(r.state === 'play' ? r.fx.filter((f) => f[0] === kind).map((f) => [r.time, ...f]) : []),
];
const over = (r) => r.msgs.find((m) => m.t === 'over');
// Ticks until `until()` or the time is up; heroes are kept alive and offers declined unless `raw`.
function run(r, sec, until = null, raw = false) {
	for (let i = 0; i < Math.round(sec * TICK_HZ) && r.state === 'play'; i++) {
		for (const h of r.heroes.values()) {
			if (!raw && h.st === 0) { h.hp = h.maxHp; h.iframes = 9; }
			while (h.offer) r.handle(h.pid, { t: 'skip' });
		}
		r.tick(dt);
		if (until?.()) return true;
	}
	return false;
}
// Jumps to `before` seconds ahead of the prelude with the bosses already «spawned», then runs into the fight.
function toPrelude(r, before = 0.5) {
	r.bossIdx = r.bossAt.length - 1;
	r.time = r.finPlan.pre - before;
	r.nextEliteT = r.nextInvasionT = Infinity;
}
function toFight(r) {
	toPrelude(r);
	assert.ok(run(r, FINALE.prelude + 2, () => r.fin?.lord), 'the Lord came out');
	return r.fin.lord;
}
const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
// #42: takes the Lord's hp through the phases (each threshold stops it, then a stance) until he dies or `sec` runs out.
function slay(r, lord, h, sec = 60) {
	for (let i = 0; i < sec * TICK_HZ && !lord.dead && r.state === 'play'; i++) {
		if (!(lord.immuneT > r.time)) r.hurtEnemy(lord, lord.maxHp, h);
		if (!lord.dead) run(r, dt);
	}
	return lord.dead;
}
// Records every hit on a hero as [pid, from] (armour, shields and perks may soak the hp itself).
function hits(r) {
	const out = [], hurt = r.hurtPlayer.bind(r);
	r.hurtPlayer = (h, dmg, from, ...rest) => { out.push([h.pid, from]); return hurt(h, dmg, from, ...rest); };
	return out;
}
// #208: makes the Lord dance this combo (beats of strikes) right now.
function force(r, lord, beats) {
	lord.immuneT = 0;
	lord.bs = 0;
	lord.atkAt = Infinity;
	r.startCombo(lord, beats);
}

assert.equal(GAME_VERSION, 'v108.1');
assert.equal(PROTO, 73); // Пути оружия в пробной комнате.

// --- 1. schedule ---
{
	const n = room(1, 'night'), l = room(1, 'lunch');
	assert.deepEqual([n.finPlan.warn, n.finPlan.pre, n.finPlan.lord, n.peaks.at(-1).at], [811, 815, 825, 885], 'night: 13:31 / 13:35 / 13:45 / 14:45');
	assert.deepEqual([l.finPlan.warn, l.finPlan.pre, l.finPlan.lord, l.peaks.at(-1).at], [526, 530, 540, 585], 'lunch: 8:46 / 8:50 / 9:00 / 9:45');
	assert.equal(bossTimes(900).at(-1), 825);
	assert.equal(bossTimes(600).at(-1), 540);
	assert.equal(peakSchedule(900, bossTimes(900)).at(-1).at, 885, '«Светает» is not moved past the Lord');
	assert.ok(n.peaks.at(-1).burn && n.peaks.at(-1).id === 'dawn' && !n.peaks.at(-1).spawnMul, 'dawn: speed only, no extra horde');
	assert.equal(finaleFight(900), 75);
	assert.equal(finaleFight(600), 60);
	assert.equal(finaleFight(300), 30, 'custom length: 10%');
	assert.equal(finaleFight(100), 0, 'short runs have no finale');
	const s = room(1);
	s.runLength = 100;
	s.resetSim();
	assert.equal(s.finPlan, null);
	assert.equal(s.bossAt.at(-1), 70, 'short run: the Lord 30 s before the end, as before');
	// No event may start later than 60 s before the prelude.
	for (const r of [n, l]) {
		r.time = r.finPlan.pre - 59;
		assert.ok(r.events.blocked(), 'events are blocked 60 s before the prelude');
		r.time = r.runLength - 20;
		assert.ok(r.events.blocked(), 'and all the way to the end');
	}
	// The warning and the prelude fire once, in order.
	const r = room(1);
	r.bossIdx = r.bossAt.length - 1;
	r.time = r.finPlan.warn - 0.5;
	r.nextEliteT = r.nextInvasionT = Infinity;
	run(r, 6);
	const w = fxOf(r, 'finw'), p = fxOf(r, 'fin').filter((f) => f[2] === 1);
	assert.ok(w.length === 1 && p.length === 1 && close(w[0][0], 811, 0.001) && close(p[0][0], 815, 0.001), `finw ${w[0]?.[0]}, fin 1 ${p[0]?.[0]}`);
	console.log('1 schedule: OK');
}

// --- 2. the wall ---
{
	assert.deepEqual(clampToRing(100, 0, 0, 0, 50), [50, 0]);
	assert.deepEqual(clampToRing(10, 5, 0, 0, 50), [10, 5]);
	const [x, y] = clampToRing(300, 400, 0, 0, 100);
	assert.ok(close(x, 60) && close(y, 80));
	assert.deepEqual([1, 2, 4, 8].map(finaleRingR), [440, 465, 515, 615]);
	// The client predicts with the same function from the shared module.
	const client = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8');
	assert.ok(/import \{[^}]*clampToRing[^}]*\} from '\/shared\/content\.js'/.test(client) && client.includes('clampToRing(this.local.x, this.local.y'), 'client prediction uses the shared clampToRing');

	// A pos outside the ring comes back onto the circle; a downed ally 900 px away is dragged inside during the prelude.
	const r = room(2);
	const [a, b] = [hero(r, 1), hero(r, 2)];
	a.x = 0; a.y = 0;
	b.x = 900; b.y = 0;
	b.st = 1;
	toPrelude(r);
	run(r, 1, () => r.fin);
	const f = r.fin;
	assert.deepEqual([f.cx, f.cy, f.r1], [0, 0, 465], 'the ring is centred on the alive hero');
	assert.ok(f.r > 900 && f.r <= 900 + FINALE.ring.pad, `starts wide enough for the downed one: ${f.r}`);
	run(r, FINALE.prelude + 1, () => r.fin.lord);
	assert.equal(f.r, f.r1, 'closed by the time the Lord comes');
	assert.ok(Math.hypot(b.x - f.cx, b.y - f.cy) <= f.r1 - PLAYER_RADIUS + 0.01, 'the downed hero is inside');
	a.iframes = 99;
	for (let i = 0; i < 90; i++) {
		a.lastPosT = r.time - 1;
		r.handle(1, { t: 'pos', x: a.x + 40, y: a.y, fx: 1, fy: 0 });
		assert.ok(Math.hypot(a.x - f.cx, a.y - f.cy) <= f.r - PLAYER_RADIUS + 0.01, 'pos is projected into the ring');
	}
	assert.ok(close(a.x, f.r1 - PLAYER_RADIUS, 1e-3), `the hero stands at the wall: ${a.x}`);
	a.x = 5000;
	run(r, dt);
	assert.ok(close(Math.hypot(a.x - f.cx, a.y - f.cy), f.r - PLAYER_RADIUS, 1e-3), 'a hero outside is put back on the circle');
	// The Lord's charge does not carry him through the wall.
	const lord = r.fin.lord;
	lord.immuneT = 0;
	lord.x = f.cx + f.r - 60; lord.y = f.cy;
	lord.bs = 'dash'; lord.bvx = 1; lord.bvy = 0; lord.bt = 0.5;
	run(r, 0.5);
	assert.ok(Math.hypot(lord.x - f.cx, lord.y - f.cy) <= f.r - lord.r + 0.01, 'the Lord stays inside after a charge');
	console.log('2 wall: OK');
}

// --- 3. prelude: no regular spawn, specials, elites or invasions ---
{
	const r = room(2);
	toPrelude(r, 6);
	r.nextEliteT = r.nextInvasionT = r.finPlan.pre + 1;
	run(r, 5.5);
	assert.ok(r.enemies.length > 20, 'the horde spawns before the prelude');
	run(r, 1, () => r.fin);
	const pre = r.time;
	for (const id of Object.keys(r.specialT)) r.specialT[id] = 0;
	run(r, FINALE.prelude - 0.5);
	assert.ok(!r.fin.lord, 'still the prelude');
	assert.equal(r.enemies.filter((e) => e.born > pre).length, 0, 'nothing is born during the prelude');
	assert.ok(!r.enemies.some((e) => e.elite), 'no elite');
	assert.equal(fxOf(r, 'inv').length, 0, 'no invasion');
	assert.ok(r.enemies.length > 0, 'the living horde stays and attacks');
	const snap = r.snapshot();
	assert.equal(snap.fin[0], 1);
	assert.ok(snap.fin[1] > 0 && snap.fin[1] <= FINALE.prelude, 'seconds to the Lord');
	console.log('3 prelude: OK');
}

// --- 4. absorbing the horde ---
{
	// Seed 41 leaves a bloater with an armed fuse in the last tick before this fixture snapshot.
	const random = Math.random;
	let seed = 41;
	Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
	const r = room(2);
	toPrelude(r, 6);
	run(r, 6 + FINALE.prelude - 0.3);
	const ram = r.spawnBoss('ram', alive(r), 3);
	r.hostile.push({ id: r.nextId++, x: 0, y: 0, vx: 0, vy: 0, life: 9, dmg: 1, from: 'x' });
	// v28: the heroes' weapons used to finish an enemy in the last 0.3 s before the absorption now and then (flaky since v23):
	// disarm them and drop whatever still flies, burns or waits, so only the absorption itself is measured.
	for (const h of r.heroes.values()) h.weapons.clear();
	r.projectiles.length = r.puddles.length = r.traps.length = r.blasts.length = 0;
	// Already armed bloater fuses are combat deaths too. Fresh contact fuses need 0.5 s,
	// longer than the remaining 0.3 s until absorption, so cancel only the pending ones.
	for (const e of r.enemies) { e.burnT = 0; e.fuseT = 0; }
	const before = { enemies: r.enemies.filter((e) => !e.dead).length, kills: r.kills, gems: r.gems.length, bossKills: r.bossKills, lvl: alive(r).map((h) => h.level) };
	assert.ok(before.enemies > 20);
	run(r, 1, () => r.fin.lord);
	const lord = r.fin.lord;
	assert.equal(r.enemies.filter((e) => !e.dead && e !== lord).length, 0, 'everyone but the Lord is gone');
	assert.ok(ram.dead && !r.bosses.includes(ram) && r.bosses.length === 1 && r.bosses[0] === lord);
	assert.equal(r.kills, before.kills, 'no kills');
	assert.equal(r.gems.length, before.gems, 'no gems');
	assert.equal(r.bossKills, before.bossKills, 'the absorbed boss is not a kill');
	assert.deepEqual(alive(r).map((h) => h.level), before.lvl);
	assert.equal(r.hostile.length, 0, 'enemy shots are cleared');
	assert.ok(alive(r).every((h) => !h.offer), 'no chest for the absorbed boss');
	const ab = fxOf(r, 'absorb');
	assert.ok(ab.length === 1 && ab[0][2] === before.enemies, `absorb fx counts the horde: ${ab[0]?.[2]} vs ${before.enemies}`);
	assert.ok(fxOf(r, 'boss').some((f) => f[2] === ENEMIES.boss.name));
	assert.ok(r.runLog.bosses.find((b) => b.type === 'ram').absorbed, 'log: absorbed');
	assert.equal(r.runLog.fin.absorbed, before.enemies);
	// The Lord comes out harmless and immune for lordSpawnWarn seconds, then fights.
	const h = hero(r, 1);
	assert.equal(r.hurtEnemy(lord, 100, h), 0, 'immune while coming out');
	const x0 = lord.x;
	run(r, FINALE.lordSpawnWarn - 0.2);
	assert.equal(lord.x, x0, 'stands still');
	run(r, 0.4);
	assert.ok(r.hurtEnemy(lord, 100, h) > 0, 'takes damage afterwards');
	assert.equal(r.snapshot().fin[0], 2);
	Math.random = random;
	console.log('4 absorb: OK');
}

// --- 5. the Lord's hp for 1, 2, 4, 8 players in both modes; a player leaving ---
{
	const table = {};
	for (const mode of ['night', 'lunch']) for (const n of [1, 2, 4, 8]) {
		const r = room(n, mode);
		r.time = r.finPlan.lord;
		const lord = r.finaleLord(alive(r), 4);
		const want = ENEMIES.boss.hp * bossHpScale(r.nt, n, 4) * modeHpMul(mode, n) * finaleHpMul(mode, n);
		assert.ok(close(lord.maxHp, want), `${mode} ${n}: ${lord.maxHp} vs ${want}`);
		(table[mode] ??= []).push(Math.round(lord.maxHp));
		if (n === 2) {
			r.removePlayer(2);
			const solo = ENEMIES.boss.hp * bossHpScale(r.nt, 1, 4) * modeHpMul(mode, 1) * finaleHpMul(mode, 1);
			assert.ok(close(lord.maxHp, solo), `${mode}: rescaled to solo ${lord.maxHp} vs ${solo}`);
			assert.equal(r.fin.r1, finaleRingR(2), 'the arena keeps its size');
		}
	}
	assert.ok(table.night.every((v, i, a) => i === 0 || v > a[i - 1]), 'more players — more hp');
	console.log(`5 Lord hp: OK (night ${table.night.join(' / ')}, lunch ${table.lunch.join(' / ')})`);
}

// --- 6. the arena belongs to the Lord: no packs, no swarm, nothing but him for the whole fight ---
{
	for (const n of [1, 2, 4, 8]) {
		const r = room(n, 'night', true);
		const lord = toFight(r);
		let most = 0;
		run(r, 70, () => { most = Math.max(most, r.enemies.filter((e) => !e.dead && e !== lord).length); return lord.dead; });
		assert.equal(most, 0, `${n} players: enemies besides the Lord ${most}`);
		assert.ok(r.runLog.fin ? r.runLog.fin.adds.spawned === 0 : r.lastLog.finale.adds.spawned === 0, 'no packs in the log');
	}
	assert.equal(FINALE.adds, undefined, 'the packs are gone from the constants');
	console.log('6 arena: OK (only the Lord on the field for 1 / 2 / 4 / 8 players)');
}

// --- 7. the duel, #208 «Полночный вальс»: strikes warned ≥ WARN_MIN with honest shapes, combos, the heart window,
// «Три шага» and the wall, Midnight and its islands, the last waltz, phases by hp and by time, the ray ---
{
	const A = FINALE.atk, O = FINALE.open, W = FINALE.waltz;
	for (const [k, S] of Object.entries(A)) assert.ok(S.warn >= WARN_MIN, `${k} warn ${S.warn}`);
	assert.ok(FINALE.phaseHold >= 1 && O.t >= 1.5 && O.bonus + A.slap.warn <= O.t + 1e-9, 'a stance and a window long enough to see');
	for (const list of W.combos) for (const combo of list) for (const beat of combo) for (const k of beat) assert.ok(A[k], `known strike ${k}`);
	const lordAt = (r, lord) => { lord.x = r.fin.cx; lord.y = r.fin.cy; };
	const tough = (...hs) => { for (const h of hs) { h.hp = h.maxHp = 9999; h.iframes = 0; } };
	const pctOf = (r, h, pct) => pct * h.maxHp * r.finDmg;
	// Recorded hits with their damage before armour: [pid, from, dmg].
	const dmgHits = (r) => {
		const out = [], hurt = r.hurtPlayer.bind(r);
		r.hurtPlayer = (h, dmg, from, ...rest) => { out.push([h.pid, from, dmg]); return hurt(h, dmg, from, ...rest); };
		return out;
	};
	const fresh = (n = 1, mode = 'night') => {
		const r = room(n, mode);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		lordAt(r, lord);
		return [r, lord];
	};
	// «Отлив»: a disc around him — inside hurts pct of the hero's max hp, outside not; then the heart opens.
	{
		const [r, lord] = fresh(2);
		const [a, b] = [hero(r, 1), hero(r, 2)];
		a.x = lord.x + A.ebb.r - 40; a.y = lord.y;
		b.x = lord.x - A.ebb.r - 60; b.y = lord.y;
		tough(a, b);
		const got = dmgHits(r);
		const n0 = fxOf(r, 'warn').length;
		force(r, lord, [['ebb']]);
		run(r, dt, null, true);
		const w = fxOf(r, 'warn').slice(n0).find((f) => f[4] === A.ebb.r);
		assert.ok(w && w[2] === Math.round(lord.x) && w[5] >= WARN_MIN, `ebb warn ${w}`);
		assert.ok(fxOf(r, 'lcue').some((f) => f[2] === 'ebb'), 'its own sound cue');
		assert.ok(lord.bs === 'wind' && lord.windT > 0, 'winds up standing');
		const x0 = lord.x;
		run(r, A.ebb.warn - 0.1, null, true);
		assert.ok(got.length === 0 && lord.x === x0, 'nothing before the warning is over; he stands');
		run(r, 0.2, null, true);
		assert.deepEqual(got.map((g) => g.slice(0, 2)), [[1, 'boss:ebb']], 'the disc hits inside only');
		assert.ok(close(got[0][2], pctOf(r, a, A.ebb.pct), 1e-6), `a share of max hp: ${got[0][2]}`);
		// The heart: ×mul for a hero within O.r, plain from farther; sent with its radius.
		assert.ok(lord.bs === 'open' && lord.bonusT > r.time, 'the heart is open');
		const snap = r.snapshot().fin;
		assert.ok(snap[7] > 0 && snap[8] === O.r && snap.length === 10 && snap[9] === 1, `sent: ${snap}`);
		a.x = lord.x + O.r - 30; a.y = lord.y;
		b.x = lord.x - O.r - 80; b.y = lord.y;
		a.dawnT = b.dawnT = 0; // the window alone (b stepped out of the disc: a «Рассветная метка» of his own)
		assert.ok(close(r.hurtEnemy(lord, 100, a), 100 * O.mul, 0.01), 'near: the bonus');
		assert.ok(close(r.hurtEnemy(lord, 100, b), 100, 0.01), 'far: plain');
		assert.ok(fxOf(r, 'lopen').some((f) => f[5] === O.r), 'the open fx with its radius');
		// No new strike in the window but «Отмашка» in its last slap.warn s; the slap is a disc of slap.r.
		const kinds = () => fxOf(r, 'lcue').filter((f) => f[2] !== 'slap').length;
		const c0 = fxOf(r, 'lcue').length;
		const k0 = kinds(), s0 = fxOf(r, 'warn').length;
		run(r, O.t - A.slap.warn - 0.25, null, true); // the window opened ~0.1 s ago
		assert.ok(kinds() === k0 && fxOf(r, 'warn').length === s0, 'nothing in the first part of the window');
		run(r, 0.2, null, true);
		const sl = fxOf(r, 'warn').slice(s0).find((f) => f[4] === A.slap.r);
		assert.ok(sl && sl[5] >= WARN_MIN, `the slap is warned: ${sl}`);
		// #262: «Отмашка» has its own windup sound, sent with its telegraph, where he stands.
		assert.deepEqual(fxOf(r, 'lcue').slice(c0).map((f) => f.slice(1)), [['lcue', 'slap', Math.round(lord.x), Math.round(lord.y)]], 'the slap\'s own sound');
		assert.ok(close(r.hurtEnemy(lord, 100, a), 100, 0.01), 'the bonus is over when the slap winds up');
		assert.equal(r.snapshot().fin[9], 0, 'при замахе Отмашки ядро погасло');
		a.x = lord.x + 60; a.y = lord.y; // greedy: stays at him
		got.length = 0;
		run(r, A.slap.warn + 0.1, null, true);
		assert.deepEqual(got.map((g) => g.slice(0, 2)), [[1, 'boss:slap']], 'the greedy one gets the slap');
		assert.equal(lord.bs, 0, 'then he walks');
	}
	// «Прилив»: a ring around a safe middle — the middle and the far outside are safe, the band hurts.
	{
		const [r, lord] = fresh(3);
		const hs = [1, 2, 3].map((p) => hero(r, p));
		hs[0].x = lord.x + A.flood.r0 - PLAYER_RADIUS - 5; hs[0].y = lord.y; // inside, touching nothing
		hs[1].x = lord.x; hs[1].y = lord.y + A.flood.r0 + 60; // in the band
		hs[2].x = lord.x - A.flood.r1 - PLAYER_RADIUS - 5; hs[2].y = lord.y; // beyond it
		tough(...hs);
		r.fin.r1 = r.fin.r = 2000; // a wide ring for the far one
		const got = dmgHits(r);
		force(r, lord, [['flood']]);
		run(r, dt, null, true);
		const band = fxOf(r, 'lring').at(-1);
		assert.ok(band && band[4] === A.flood.r0 && band[5] === A.flood.r1 && band[6] >= WARN_MIN, `band ${band}`);
		run(r, A.flood.warn + 0.05, null, true);
		assert.deepEqual(got.map((g) => g.slice(0, 2)), [[2, 'boss:flood']], 'only the band');
	}
	// «Поклон»: a cone at the nearest hero — behind him and aside are safe.
	{
		const [r, lord] = fresh(3);
		const hs = [1, 2, 3].map((p) => hero(r, p));
		hs[0].x = lord.x + 150; hs[0].y = lord.y; // the nearest: the cone points at him
		hs[1].x = lord.x - 200; hs[1].y = lord.y; // behind
		hs[2].x = lord.x + 200; hs[2].y = lord.y + 80; // inside the cone, farther away
		tough(...hs);
		const got = dmgHits(r);
		force(r, lord, [['bow']]);
		run(r, dt, null, true);
		const c = fxOf(r, 'lcone').at(-1);
		assert.ok(c && Math.abs(c[4]) < 0.01 && c[5] === A.bow.arc && c[6] === A.bow.r && c[7] >= WARN_MIN, `cone ${c}`);
		run(r, A.bow.warn + 0.05, null, true);
		assert.deepEqual(got.map((g) => g[0]).sort(), [1, 3], 'in front hurt, behind not');
	}
	// «Веер»: two salvos, both drawn at the windup; the second half a step aside and later — a gap of the first is a spoke
	// of the second. Each needle bites a share of the hero's hp.
	{
		const [r, lord] = fresh(1);
		hero(r, 1).x = lord.x + 300; hero(r, 1).y = lord.y;
		const s0 = fxOf(r, 'eshot').length;
		force(r, lord, [['fan']]);
		run(r, dt);
		const sp = fxOf(r, 'lspk').slice(-2);
		assert.ok(sp.length === 2 && sp.every((f) => f[5] === A.fan.shots && f[7] >= WARN_MIN), `spokes ${sp}`);
		assert.ok(close(sp[1][4] - sp[0][4], Math.PI / A.fan.shots, 0.01) && close(sp[1][7] - sp[0][7], A.fan.again, 0.01), 'half a step aside, later');
		run(r, A.fan.warn - 0.1);
		assert.equal(fxOf(r, 'eshot').length, s0, 'no needle before the windup ends');
		run(r, 0.2 + A.fan.again);
		const shots = fxOf(r, 'eshot').slice(s0);
		assert.equal(shots.length, A.fan.shots * 2, 'two salvos');
		const want = [sp[0][4], sp[1][4]].flatMap((a0) => Array.from({ length: A.fan.shots }, (_, i) => a0 + (i / A.fan.shots) * Math.PI * 2));
		for (const s of shots) {
			const a = Math.atan2(s[6], s[5]);
			assert.ok(want.some((w) => Math.abs(Math.atan2(Math.sin(a - w), Math.cos(a - w))) < 0.02), `needle off its spoke: ${a}`);
		}
		const needle = r.hostile.find((s) => s.from === 'boss:shot');
		assert.ok(needle && needle.pct === A.fan.pct, 'a needle bites a share');
	}
	// Оба залпа одного «Веера» ранят ближнего героя. Напарник стоит в том же просвете дальше от Владыки.
	for (const n of [1, 2]) {
		const [r, lord] = fresh(n);
		const hs = alive(r);
		tough(...hs);
		hs[0].verb.off = true; // щит рыцаря не должен поглощать иглу
		force(r, lord, [['fan']]);
		const angle = fxOf(r, 'lspk').at(-2)[4] + Math.PI / (2 * A.fan.shots);
		for (const [i, h] of hs.entries()) {
			const radius = i === 0 ? 95 : 350;
			h.x = lord.x + radius * Math.cos(angle);
			h.y = lord.y + radius * Math.sin(angle);
		}
		run(r, A.fan.warn + A.fan.again + 350 / A.fan.speed, null, true);
		const { finale, summary } = r.runLog.build(r, false);
		const shotDamage = pctOf(r, hs[0], A.fan.pct) * hs[0].trait.dmgTaken;
		assert.ok(close(hs[0].maxHp - hs[0].hp, 2 * shotDamage), 'герой потерял здоровье от обоих залпов');
		if (n === 2) assert.equal(hs[1].hp, hs[1].maxHp, 'напарник уклонился');
		assert.equal(finale.taken.shot, Math.round(2 * shotDamage));
		assert.equal(finale.exposed.fan, n);
		assert.equal(finale.hit.fan, 1);
		assert.ok(summary.some(line => line.includes(`веер ${n - 1}/${n}`)));
	}
	// «Вихрь»: a spiral drawn at the windup; arms × per needles over dur s, the spout turning at spin.
	{
		const [r, lord] = fresh(1);
		hero(r, 1).x = lord.x + 300; hero(r, 1).y = lord.y;
		const s0 = fxOf(r, 'eshot').length;
		force(r, lord, [['whirl']]);
		run(r, dt);
		const wh = fxOf(r, 'lwhirl').at(-1);
		assert.ok(wh && wh[5] === A.whirl.arms && close(wh[6], A.whirl.spin * Math.PI / 180, 0.01) && wh[9] >= WARN_MIN, `whirl ${wh}`);
		run(r, A.whirl.warn - 0.1);
		assert.equal(fxOf(r, 'eshot').length, s0, 'no needle before the windup ends');
		run(r, A.whirl.dur + 0.3);
		const shots = fxOf(r, 'eshot').slice(s0);
		assert.equal(shots.length, A.whirl.arms * A.whirl.per);
		const first = shots.slice(0, A.whirl.arms), last = shots.slice(-A.whirl.arms);
		const ang = (s) => Math.atan2(s[6], s[5]);
		const turn = Math.atan2(Math.sin(ang(last[0]) - ang(first[0])), Math.cos(ang(last[0]) - ang(first[0])));
		const want = A.whirl.spin * Math.PI / 180 * A.whirl.dur;
		assert.ok(Math.abs(Math.atan2(Math.sin(turn - want), Math.cos(turn - want))) < 0.03, `the spout turned ${turn} of ${want}`);
		assert.ok(lord.bs === 'open', 'the heart after the whirl');
	}
	// The needles of «Вихрь» and «Веер» are shots: «Каменная накидка» (melee only) is not spent on them, so it still takes
	// the next blow at close range (PR #217: a needle ate its 20 s charge). In the log the whirl is a kind of its own.
	for (const kind of ['whirl', 'fan']) {
		const [r, lord] = fresh(1);
		const h = hero(r, 1);
		tough(h);
		h.relics.add('cloak');
		h.cloakAt = 0;
		h.verb.off = true; // the knight's own shield would take the needle first
		h.x = lord.x + 120; h.y = lord.y;
		force(r, lord, [[kind]]);
		const got = dmgHits(r);
		assert.ok(run(r, A[kind].warn + 3, () => got.some((g) => g[1].endsWith(':shot')), true), `a ${kind} needle hit him`);
		assert.ok(h.cloakAt === 0, `the cloak is not spent on a ${kind} needle`);
		h.iframes = 0;
		const hp = h.hp;
		r.hurtPlayer(h, 50, 'brute');
		assert.ok(h.hp === hp && h.cloakAt > r.time, `the cloak takes the next blow at close range (${kind})`);
		const hitKey = kind === 'whirl' ? 'whirl' : 'fan';
		assert.ok((r.runLog.fin.hit[hitKey] ?? 0) >= 1, `the log counts ${hitKey}`);
	}
	// «Клещи»: under the target and where it runs to (a standing one gets one circle); a pool stays and bites.
	{
		const [r, lord] = fresh(1);
		const h = hero(r, 1);
		h.x = lord.x + 250; h.y = lord.y;
		tough(h);
		// Running up: the second circle lies ahead by lead s of its speed (≤ maxLead).
		h.movedT = r.time; h.mvx = 0; h.mvy = 1;
		const n0 = fxOf(r, 'warn').length;
		force(r, lord, [['pincer']]);
		run(r, dt, null, true);
		const zs = fxOf(r, 'warn').slice(n0).filter((f) => f[4] === A.pincer.r);
		const lead = Math.min(A.pincer.maxLead, A.pincer.lead * h.speed * h.mods.speedMul);
		assert.equal(zs.length, 2, 'two circles for a runner');
		assert.ok(zs.some((f) => Math.abs(f[2] - Math.round(h.x)) <= 1 && Math.abs(f[3] - Math.round(h.y + lead)) <= 2), `ahead by ${lead}: ${JSON.stringify(zs)}`);
		assert.ok(zs.every((f) => f[5] >= WARN_MIN));
		const got = dmgHits(r);
		h.y += lead; // ran straight on: caught by the second
		run(r, A.pincer.warn + 0.05, null, true);
		assert.ok(got.length === 1 && got[0][1] === 'boss:pincer', 'ran straight into it');
		assert.equal(fxOf(r, 'ldark').length, 2, 'two pools');
		assert.equal(r.fin.pools.length, 2);
		// Standing in a pool: a bite every tick s, restPct of max hp; gone after rest s.
		h.iframes = 0;
		got.length = 0;
		run(r, 1.05, () => { h.iframes = 0; }, true);
		assert.ok(got.length >= 2 && got.every((g) => g[1] === 'boss:dark' && close(g[2], pctOf(r, h, A.pincer.restPct), 1e-6)), `bites ${got.length}`);
		run(r, A.pincer.rest, null, true);
		assert.equal(r.fin.pools.length, 0, 'the pools dry up');
		// A standing hero gets one circle; the fallen first (online), the dropped never.
		const [q, lq] = fresh(4);
		const hs = [1, 2, 3, 4].map((p) => hero(q, p));
		hs.forEach((x, i) => { x.x = lq.x + Math.cos(i * 1.6) * 330; x.y = lq.y + Math.sin(i * 1.6) * 330; x.movedT = -9; });
		q.downHero(hs[1], 'boss');
		q.setOffline(4, true);
		q.fin.phase = 2;
		const m0 = fxOf(q, 'warn').length;
		force(q, lq, [['pincer']]);
		run(q, dt);
		const zq = fxOf(q, 'warn').slice(m0).filter((f) => f[4] === A.pincer.r);
		const on = (x) => zq.some((f) => Math.hypot(f[2] - x.x, f[3] - x.y) < 2);
		assert.ok(zq.length === A.pincer.targets[1] && on(hs[1]) && !on(hs[3]), 'one circle over the fallen, one under a living hero');
		assert.ok(A.pincer.r > REVIVE_RADIUS, 'a rescuer stands inside it');
	}
	// «Три шага»: lanes at the farthest hero; without the wall three charges and the heart; into the wall — a stun, the
	// window from anywhere, the rest skipped. The charge bites a share of the hero's hp.
	{
		const [r, lord] = fresh(2);
		const [a, b] = [hero(r, 1), hero(r, 2)];
		r.fin.r1 = r.fin.r = 5000; // no wall in reach
		a.x = lord.x + 100; a.y = lord.y; b.x = lord.x - 400; b.y = lord.y; // b is the farthest
		a.movedT = b.movedT = -9;
		force(r, lord, [['steps']]);
		run(r, dt, null, true);
		const lane = fxOf(r, 'bline').at(-1);
		assert.ok(lane && lane[4] < lane[2] && lane[6] === ENEMIES.boss.r * 2 && lane[7] >= WARN_MIN && close(lane[2] - lane[4], A.steps.len, 0.01), `lane ${lane}`);
		const l0 = fxOf(r, 'bline').length;
		run(r, 3 * (A.steps.warn + A.steps.len / A.steps.speed) + 0.3, null, true);
		assert.equal(fxOf(r, 'bline').length - l0, A.steps.n - 1, 'three lanes in all');
		assert.ok(lord.bs === 'open' && lord.bonusR === O.r && r.runLog.fin.crash === 0, 'no wall: the heart');
		// Into the wall: the lane is cut by it, he stands stunned, ×crashMul from anywhere.
		const [q, lq] = fresh(1);
		const h = hero(q, 1);
		h.x = q.fin.cx + q.fin.r1 - 30; h.y = q.fin.cy; h.movedT = -9;
		tough(h);
		const got = dmgHits(q);
		const q0 = fxOf(q, 'bline').length; // lanes of the horde before the fight
		force(q, lq, [['steps']]);
		run(q, dt, null, true);
		const cut = fxOf(q, 'bline').at(-1);
		assert.equal(fxOf(q, 'bline').length, q0 + 1);
		assert.ok(close(cut[4] - cut[2], q.fin.r1 - ENEMIES.boss.r, 0.02), `cut by the wall: ${cut}`);
		run(q, A.steps.warn + A.steps.len / A.steps.speed, () => got.length > 0, true);
		assert.ok(got.some((g) => g[1] === 'boss:dash' && close(g[2], pctOf(q, h, A.steps.pct), 1e-6)), `the charge bites a share: ${JSON.stringify(got)}`);
		h.y += 200; // knocked aside, out of his way
		run(q, A.steps.len / A.steps.speed, () => lq.bs === 'stun', true);
		assert.ok(lq.bs === 'stun' && fxOf(q, 'lcrash').length === 1 && q.runLog.fin.crash === 1, 'stunned at the wall');
		h.x = lq.x - 600; h.y = lq.y; // far away: the stun window is from anywhere
		h.dawnT = 0;
		assert.ok(close(q.hurtEnemy(lq, 100, h), 100 * O.crashMul, 0.01), 'the stun window from anywhere');
		run(q, O.crash + 0.1, null, true);
		assert.ok(lq.bs === 0 && fxOf(q, 'bline').length === q0 + 1, 'the rest of the steps skipped; he walks again');
	}
	// A combo: the next beat is warned `step` s after the previous one lands, the heart only after the last beat.
	{
		const [r, lord] = fresh(1);
		hero(r, 1).x = lord.x + 260; hero(r, 1).y = lord.y;
		r.fin.phase = 2;
		force(r, lord, [['ebb'], ['flood']]);
		run(r, A.ebb.warn + 0.05);
		assert.ok(lord.bs === 'wind' && fxOf(r, 'lring').length === 0, 'no window between beats');
		run(r, W.step);
		assert.equal(fxOf(r, 'lring').length, 1, 'the second beat is warned');
		run(r, A.flood.warn + 0.05);
		assert.ok(lord.bs === 'open' && r.fin.shown === 1, 'one combo shown, then the heart');
	}
	// Phases: each threshold stops the hp until the phase's combos are danced; a stance; the rage opens with Midnight.
	{
		const [r, lord] = fresh(1);
		const h = hero(r, 1);
		assert.equal(r.snapshot().fin[6], 1);
		r.hurtEnemy(lord, lord.maxHp * 0.9, h);
		assert.ok(close(lord.hp, lord.maxHp * FINALE.phases[0], 1e-6), `the hp stops at the threshold: ${lord.hp / lord.maxHp}`);
		assert.equal(r.hurtEnemy(lord, 100, h), 0, 'nothing more until the next phase');
		let shownAt = -1;
		assert.ok(run(r, 25, () => { if (r.fin.phase === 1) shownAt = r.fin.shown; return r.fin.phase === 2; }), 'phase 2');
		assert.equal(shownAt, FINALE.minCombo[0], 'not before he has danced his phase');
		assert.ok(lord.speed === W.speed[1], 'quicker in phase 2');
		const ph = fxOf(r, 'finph');
		assert.ok(ph.length === 1 && ph[0][2] === 2 && ph[0][3] >= 1, 'a roar fx');
		assert.ok(lord.immuneT > r.time && r.hurtEnemy(lord, 100, h) === 0, 'immune in the stance');
		assert.equal(r.snapshot().fin[0], 2, 'the older clients still read «the fight»');
		run(r, FINALE.phaseHold + 0.1);
		r.hurtEnemy(lord, lord.maxHp, h);
		assert.ok(close(lord.hp, lord.maxHp * FINALE.phases[1], 1e-6));
		assert.ok(run(r, 25, () => r.fin.phase === 3), 'phase 3');
		assert.ok(r.fin.rage && fxOf(r, 'fin').filter((f) => f[2] === 3).length === 1 && fxOf(r, 'finph').length === 2, 'the rage once');
		assert.ok(run(r, FINALE.phaseHold + 1, () => fxOf(r, 'mid').length > 0), 'the rage opens with Midnight');
		r.hurtEnemy(lord, lord.maxHp, h);
		assert.ok(!lord.dead && close(lord.hp, lord.maxHp * FINALE.killFloor, 1e-6), 'the last sliver waits for the last waltz');
		assert.deepEqual(r.runLog.fin.phases.map((p) => p[0]), [2, 3], 'phases in the log');
	}
	// Phases by time: a group that does not scratch him still sees the second phase at phaseAt[mode] s and the third.
	for (const mode of ['night', 'lunch']) {
		const [q, lq] = fresh(2, mode);
		const [p2, p3] = FINALE.phaseAt[mode];
		run(q, q.fin.fightAt + p2 - q.time - 0.5);
		assert.equal(q.fin.phase, 1, `${mode}: phase 1 before`);
		assert.ok(run(q, 6, () => q.fin.phase === 2), `${mode}: phase 2 by time`);
		assert.ok(lq.hp === lq.maxHp && q.time - q.fin.fightAt >= p2, 'untouched, at its time');
		assert.ok(run(q, p3 - p2 + 6, () => q.fin.phase === 3), `${mode}: phase 3 by time`);
	}
	// «Полночь»: islands of light — 2 solo, ⌈n/2⌉+1 in a group, near..far from each hero; inside an island with ≤ cap
	// heroes is safe, outside or one too many — pct.
	{
		const [r, lord] = fresh(1);
		const h = hero(r, 1);
		h.x = r.fin.cx + 100; h.y = r.fin.cy;
		tough(h);
		const got = dmgHits(r);
		force(r, lord, [['midnight']]);
		run(r, dt, null, true);
		const isl = fxOf(r, 'light');
		const mid = fxOf(r, 'mid').at(-1);
		assert.ok(mid && mid[2] >= A.midnight.warn - 0.01 && isl.length === 2, `solo: two islands ${isl.length}`);
		assert.ok(isl.every((f) => f[4] === A.midnight.r && f[5] >= WARN_MIN && f[6] === A.midnight.cap));
		const d = isl.map((f) => Math.hypot(f[2] - h.x, f[3] - h.y));
		assert.ok(d.some((x) => x >= A.midnight.near - 1 && x <= A.midnight.far + 1), `one at near..far: ${d}`);
		assert.ok(isl.every((f) => Math.hypot(f[2] - r.fin.cx, f[3] - r.fin.cy) <= r.fin.r1 - A.midnight.r), 'inside the arena');
		h.x = isl[0][2]; h.y = isl[0][3]; // ran to the light
		run(r, A.midnight.warn + 0.05, null, true);
		assert.equal(got.length, 0, 'safe in the light');
		const [q, lq] = fresh(5);
		const hs = [1, 2, 3, 4, 5].map((p) => hero(q, p));
		hs.forEach((x, i) => { x.x = q.fin.cx + (i - 2) * 40; x.y = q.fin.cy + 80; });
		tough(...hs);
		const qg = dmgHits(q);
		force(q, lq, [['midnight']]);
		run(q, dt, null, true);
		const qi = fxOf(q, 'light');
		assert.equal(qi.length, Math.ceil(5 / 2) + 1, 'a group of five: four islands');
		// Three crowd one island (one too many), one stands alone in another, one stays in the dark.
		for (const x of hs.slice(0, 3)) { x.x = qi[0][2]; x.y = qi[0][3]; }
		hs[3].x = qi[1][2]; hs[3].y = qi[1][3];
		hs[4].x = q.fin.cx + 9999; hs[4].y = q.fin.cy; // dragged back by the wall, far from the light
		run(q, A.midnight.warn + 0.05, null, true);
		assert.deepEqual(qg.map((g) => g[0]).sort(), [1, 2, 3, 5], `overcrowded and dark hurt: ${JSON.stringify(qg)}`);
		assert.ok(qg.every((g) => g[1] === 'boss:night' && close(g[2], 0.55 * hs[0].maxHp * q.finDmg, 1e-6)));
	}
	// «Последний вальс»: at the kill floor after the rage's combos (or `before` s to the dawn): Midnight, out, in, then a
	// long window from anywhere; the floor is lifted and he can fall.
	{
		const [r, lord] = fresh(1);
		const h = hero(r, 1);
		r.fin.phase = 3; r.fin.rage = true; r.fin.midnight = 1; r.fin.shown = FINALE.minCombo[2];
		lord.hp = lord.maxHp * FINALE.killFloor;
		lord.bs = 0; lord.atkAt = r.time; lord.immuneT = 0;
		run(r, dt);
		assert.ok(r.fin.lastWaltz === 1 && fxOf(r, 'mid').length === 1, 'the last waltz begins with Midnight');
		// #264: it is named once, right after its Midnight (whose banner it must not cut).
		const order = [...r.msgs.filter((m) => m.t === 's').flatMap((m) => m.fx), ...r.fx].map((f) => f[0]).filter((k) => k === 'mid' || k === 'lastw');
		assert.deepEqual(order, ['mid', 'lastw'], 'named after its Midnight');
		assert.equal(fxOf(r, 'lfloor').length, 0, 'nothing held back yet');
		assert.equal(r.hurtEnemy(lord, lord.maxHp, h), 0, 'the floor holds while it is danced');
		assert.equal(r.hurtEnemy(lord, lord.maxHp, h), 0);
		assert.equal(fxOf(r, 'lfloor').length, 1, '#264: the floor says why, once a fight');
		assert.ok(run(r, 12, () => r.fin.lastWaltz === 2), 'danced');
		assert.ok(fxOf(r, 'lring').length === 1 && lord.bonusR === 0 && lord.bonusMul === O.lastMul, 'out, in, then the long window');
		h.x = lord.x + 700; h.y = lord.y;
		assert.ok(lord.hp > 0 && r.hurtEnemy(lord, lord.maxHp, h) > 0 && lord.dead, 'and now he falls, from anywhere');
		// By time: it begins while it and its window still fit before the dawn (PR #217: begun at 71–74 s of 75 it ate the
		// last blow), with every beat warned in full; the window ends before the dawn.
		const late = (setup) => {
			const [q, lq] = fresh(1);
			q.fin.phase = 3; q.fin.rage = true; q.fin.midnight = 1;
			lq.hp = lq.maxHp * 0.5; lq.bs = 0; lq.immuneT = 0;
			setup(q, lq);
			lq.atkAt = q.time;
			run(q, dt);
			return [q, lq];
		};
		const end = (q) => q.fin.fightAt + q.finPlan.fight;
		{
			const [q, lq] = late((q) => { q.time = end(q) - q.lastWaltzNeed() - W.last.before - 0.05; });
			assert.equal(q.fin.lastWaltz, 1, 'the last waltz by time');
			const mid = fxOf(q, 'mid').at(-1);
			assert.ok(mid && close(mid[2], A.midnight.warn, 0.01), 'its Midnight warned in full');
			assert.ok(run(q, 12, () => q.fin.lastWaltz === 2), 'danced');
			assert.ok(lq.bonusT <= end(q) + 1e-6 && lq.bonusT - q.time >= O.last - 0.05, `its window ends by the dawn: ${end(q) - lq.bonusT}`);
		}
		// A combo that would overrun that moment is not begun: the waltz comes instead (the longest, «Три шага»).
		{
			const [q, lq] = late((q, lq) => {
				lq.atkI = W.combos[2].findIndex((c) => c[0][0] === 'steps');
				q.time = end(q) - q.lastWaltzNeed() - W.last.before - q.comboTime(W.combos[2][lq.atkI]) + 0.5;
			});
			assert.ok(q.fin.lastWaltz === 1 && fxOf(q, 'bline').every((l) => l[0] < q.time - 1), 'the waltz instead of the steps');
		}
		// Too late for it (a stance, a crash): no waltz, the floor is lifted — the last blow is the team's at once.
		{
			const [q, lq] = late((q, lq) => { q.time = end(q) - q.lastWaltzNeed() + 1; lq.hp = lq.maxHp * FINALE.killFloor; });
			assert.equal(q.fin.lastWaltz, 0, 'no waltz that cannot end before the dawn');
			assert.equal(fxOf(q, 'lastw').length, 0, 'none named');
			assert.ok(q.hurtEnemy(lq, lq.maxHp, hero(q, 1)) > 0 && lq.dead, 'and he falls to the next blow');
		}
		// The usual path is untouched: early in the rage, at full hp, he keeps dancing his combos.
		{
			const [q] = late((q) => { q.time = q.fin.fightAt + 50; });
			assert.ok(q.fin.lastWaltz === 0 && q.fin.combos === 1, 'a usual combo');
			assert.equal(fxOf(q, 'lastw').length, 0, 'not named a last waltz');
		}
	}
	// A group's rage closes the ring to rageRing; the wall brings everyone in; a solo arena keeps its size.
	{
		const r = room(3);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		const r1 = r.fin.r1;
		hero(r, 2).x = r.fin.cx + r1 - 30; hero(r, 2).y = r.fin.cy;
		r.fin.phase = 2;
		r.fin.shown = 9;
		lord.hp = lord.maxHp * FINALE.phases[1];
		assert.ok(run(r, 12, () => r.fin.phase === 3));
		assert.equal(r.fin.r1, Math.round(r1 * FINALE.rageRing), 'the ring closes in the rage');
		assert.equal(fxOf(r, 'finph').at(-1)[6], 1, 'the roar says so');
		run(r, (r1 - r.fin.r1) / FINALE.ring.shrink + 0.2);
		assert.ok(r.fin.r === r.fin.r1 && Math.hypot(hero(r, 2).x - r.fin.cx, hero(r, 2).y - r.fin.cy) <= r.fin.r1 - PLAYER_RADIUS + 0.01, 'the wall walked in');
		assert.equal(r.snapshot().fin[5], r.fin.r1, 'sent as the final radius');
		const s = room(1);
		const l = toFight(s);
		run(s, FINALE.lordSpawnWarn + 0.1);
		s.fin.phase = 2; s.fin.shown = 9; l.hp = l.maxHp * FINALE.phases[1];
		assert.ok(run(s, 12, () => s.fin.phase === 3));
		assert.ok(s.fin.r1 === finaleRingR(1) && fxOf(s, 'finph').at(-1)[6] === 0, 'solo: the arena keeps its size');
		// Lunch threes: a tighter ring and a quicker rhythm; lunch pairs (#151 wave 2), night and lunch fours keep the common numbers.
		for (const [mode, n, ring, gap] of [['lunch', 2, 0.7, 1], ['lunch', 3, 0.45, 0.5], ['lunch', 4, 0.7, 1], ['night', 2, 0.7, 1]]) {
			const q = room(n, mode);
			const lq = toFight(q);
			run(q, FINALE.lordSpawnWarn + 0.1);
			const before = q.fin.r1;
			q.fin.phase = 2; q.fin.shown = 9; lq.hp = lq.maxHp * FINALE.phases[1];
			assert.ok(run(q, 12, () => q.fin.phase === 3));
			assert.equal(q.fin.r1, Math.round(before * ring), `${mode} ${n}: ring`);
			assert.ok(close(q.finPress('gap', 1), gap), `${mode} ${n}: rhythm`);
		}
	}
	// «Светает» makes the rage if he is still in phase 1.
	{
		const q = room(1);
		toFight(q);
		q.time = q.runLength - 14;
		assert.ok(run(q, 8, () => q.fin.phase === 3), 'dawn: straight to the rage');
		assert.ok(q.fin.last && fxOf(q, 'fin').some((f) => f[2] === 3) && fxOf(q, 'finph').length === 1);
	}
	// The ray of dawn (groups, once) comes with the rage, not the second phase; the dropped stay down; solo gets none.
	const r = room(3);
	const [a, b, c] = [hero(r, 1), hero(r, 2), hero(r, 3)];
	const lord = toFight(r);
	run(r, FINALE.lordSpawnWarn + 0.2);
	r.setOffline(3, true);
	assert.equal(c.st, 1);
	r.downHero(b, 'boss');
	a.hp = a.maxHp = 1e6;
	const revives = a.revives;
	r.hurtEnemy(lord, lord.maxHp * 0.5, a);
	assert.ok(run(r, 25, () => r.fin.phase === 2, true));
	run(r, dt, null, true);
	assert.ok(fxOf(r, 'ray').length === 0 && b.st === 1, 'no ray at the second phase');
	run(r, FINALE.phaseHold + 0.2, null, true);
	r.hurtEnemy(lord, lord.maxHp, a);
	assert.ok(run(r, 25, () => r.fin.phase === 3, true));
	run(r, dt, null, true);
	const ray = fxOf(r, 'ray');
	assert.ok(ray.length === 1 && ray[0][2] === 1, 'the ray with one hero lifted ' + JSON.stringify([ray, r.fin.phase, a.st, b.st, c.st, r.state]));
	assert.ok(b.st === 0, 'the downed one rises');
	assert.equal(c.st, 1, 'the dropped one stays down');
	assert.equal(a.revives, revives, 'nobody is credited with the revive');
	r.downHero(b, 'boss');
	run(r, 2, null, true);
	assert.ok(b.st === 1 && fxOf(r, 'ray').length === 1, 'the ray comes once');
	const s = room(1);
	const l3 = toFight(s);
	run(s, FINALE.lordSpawnWarn + 0.2);
	s.hurtEnemy(l3, l3.maxHp * 0.5, hero(s, 1));
	run(s, 25, () => s.fin.phase === 2);
	run(s, FINALE.phaseHold + 0.2);
	s.hurtEnemy(l3, l3.maxHp, hero(s, 1));
	run(s, 25, () => s.fin.phase === 3);
	run(s, 1);
	assert.ok(s.fin.phase === 3 && fxOf(s, 'ray').length === 0, 'solo: no ray');
	// v23: a big group in phase 1 still gets the ray at the middle, with the first down.
	const m = room(3);
	toFight(m);
	run(m, m.fin.fightAt + m.finPlan.fight * FINALE.rayAt - m.time + 1);
	assert.equal(fxOf(m, 'ray').length, 0, 'a healthy group keeps the ray');
	m.downHero(hero(m, 2), 'boss');
	run(m, 0.2, null, true);
	assert.ok(fxOf(m, 'ray').length === 1 && hero(m, 2).st === 0, 'the ray at the middle');
	// The log: the waltz counters.
	const F = r.runLog.fin;
	assert.ok(F.combos > 0 && Object.keys(F.exposed).length > 0 && F.window.sec > 0, 'combos, exposures and windows are logged');
	console.log('7 duel (waltz): OK');
}

// --- 7b. #208 wave 2: «Капкан» (caught, tearing free A⇄D, an ally, rust, the punishment), «Цепь», «Метка», «Двойник»,
// «Рассветная метка» ---
{
	const A = FINALE.atk, W = FINALE.waltz, D = FINALE.dawnMark;
	for (const k of ['trap', 'chain', 'mark']) assert.ok(A[k].warn >= WARN_MIN, `${k} warned`);
	const fresh = (n = 1, phase = 2) => {
		const r = room(n);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		lord.x = r.fin.cx; lord.y = r.fin.cy;
		r.fin.phase = phase;
		for (const h of r.heroes.values()) { h.hp = h.maxHp = 9999; h.iframes = 0; h.verb.off = true; }
		return [r, lord];
	};
	const froms = (r) => {
		const out = [], hurt = r.hurtPlayer.bind(r);
		r.hurtPlayer = (h, dmg, from, ...rest) => { out.push([h.pid, from, dmg]); return hurt(h, dmg, from, ...rest); };
		return out;
	};
	// «Капкан»: grey teeth under him; stayed — bitten and caught: stands, no dash; the caught are in the snapshot.
	{
		const [r, lord] = fresh(1);
		const h = hero(r, 1);
		h.x = lord.x + 250; h.y = lord.y;
		const got = froms(r);
		force(r, lord, [['trap']]);
		run(r, dt, null, true);
		const t = fxOf(r, 'ltrap').at(-1);
		assert.ok(t && t[4] === A.trap.r && t[5] >= WARN_MIN, `the teeth ${t}`);
		run(r, A.trap.warn + 0.05, null, true);
		assert.ok(h.trap && got.some((g) => g[1] === 'boss:trap'), 'caught and bitten');
		assert.ok(h.trap.need === A.trap.need[1] && fxOf(r, 'ltrapped').length === 1, 'needs the phase\'s changes of side');
		const x0 = h.x;
		r.handle(1, { t: 'pos', x: h.x + 40, y: h.y, fx: 1, fy: 0 });
		run(r, dt, null, true);
		assert.equal(h.x, x0, 'he stands while caught');
		r.handle(1, { t: 'dash', x: 1, y: 0, run: r.runLog.id, request: 99, expiresAt: Date.now() + 1000 });
		assert.ok(!h.dash, 'no dash out of it');
		const snap = r.snapshot();
		assert.ok(snap.trap?.[0]?.[0] === 1 && snap.trap[0][4] === A.trap.need[1], `sent: ${JSON.stringify(snap.trap)}`);
		// Tearing free: only a change of side counts, at most `rate` a second.
		r.handle(1, { t: 'tug', d: -1 });
		r.handle(1, { t: 'tug', d: -1 });
		assert.equal(h.trap.done, 1, 'the same side again does not count');
		r.handle(1, { t: 'tug', d: 1 });
		assert.equal(h.trap.done, 1, 'not faster than the rate');
		for (let i = 0; h.trap && i < 60; i++) { run(r, 1 / A.trap.rate + 0.001, null, true); r.handle(1, { t: 'tug', d: i % 2 ? -1 : 1 }); }
		assert.ok(!h.trap && fxOf(r, 'ltrapx').at(-1)[3] === 'escaped', 'torn free');
		assert.ok(r.runLog.fin.trap.caught === 1 && r.runLog.fin.trap.escaped === 1, 'logged');
		r.handle(1, { t: 'pos', x: h.x + 5, y: h.y, fx: 1, fy: 0 });
		run(r, dt, null, true);
		assert.ok(h.x > x0, 'he moves again');
	}
	// It rusts away by itself in `rust` s (solo: no guaranteed death); stepping out of the teeth in time — not caught.
	{
		const [r, lord] = fresh(1);
		const h = hero(r, 1);
		h.x = lord.x + 250; h.y = lord.y;
		force(r, lord, [['trap']]);
		run(r, A.trap.warn + 0.05, null, true);
		assert.ok(h.trap);
		run(r, A.trap.rust + 0.1, null, true);
		assert.ok(!h.trap && r.runLog.fin.trap.rust === 1, 'rusted away ' + JSON.stringify([!!h.trap, r.runLog.fin.trap, fxOf(r, 'ltrapx').map((f) => f[3])]));
		const [q, lq] = fresh(1);
		const g = hero(q, 1);
		g.x = lq.x + 250; g.y = lq.y;
		force(q, lq, [['trap']]);
		run(q, dt, null, true);
		g.x += A.trap.r + PLAYER_RADIUS + 5;
		run(q, A.trap.warn + 0.05, null, true);
		assert.ok(!g.trap && g.dawnN === 1, 'stepped out: free, and a «Рассветная метка» for it');
	}
	// A group: never all of them; an ally standing next to the caught one frees him; the next beat punishes him.
	{
		const [r, lord] = fresh(2, 3);
		const [a, b] = [hero(r, 1), hero(r, 2)];
		a.x = lord.x + 250; a.y = lord.y; b.x = lord.x - 250; b.y = lord.y;
		force(r, lord, [['trap'], ['pincer']]);
		run(r, dt, null, true);
		assert.equal(fxOf(r, 'ltrap').length, 1, 'a pair: one trap (never both)');
		run(r, A.trap.warn + 0.05, null, true);
		const c = a.trap ? a : b, ally = c === a ? b : a;
		assert.ok(c.trap, 'one is caught');
		run(r, W.step + 0.05, null, true);
		const zs = fxOf(r, 'warn').filter((f) => f[4] === A.pincer.r);
		assert.ok(zs.some((f) => Math.hypot(f[2] - c.x, f[3] - c.y) < 2), 'the next beat — darkness on the caught one');
		ally.x = c.x + 40; ally.y = c.y;
		run(r, A.trap.freeT + 0.1, null, true);
		assert.ok(!c.trap && fxOf(r, 'ltrapx').at(-1)[3] === 'freed' && r.runLog.fin.trap.freed === 1, 'the ally broke the chain');
	}
	// Heroes who closed up for «Цепь» stand in one circle: a pair — one caught, a four — two, always one left free; then
	// the free one breaks the chain (PR #259 review).
	for (const [n, phase, held] of [[2, 2, 1], [4, 3, 2], [4, 2, 2]]) {
		const [r, lord] = fresh(n, phase);
		const hs = [...r.heroes.values()];
		hs.forEach((h, i) => { h.x = lord.x + 250 + (i % 2) * 20; h.y = lord.y + Math.floor(i / 2) * 20; });
		force(r, lord, [['chain'], ['trap'], ['pincer']]);
		run(r, A.chain.warn + W.step + A.trap.warn + 0.1, null, true);
		const caught = hs.filter((h) => h.trap);
		assert.ok(fxOf(r, 'ltrap').length >= 1, `${n}: a trap was thrown`);
		assert.equal(caught.length, Math.min(held, n - 1), `${n} heroes close together: ${caught.length} caught`);
		assert.ok(hs.some((h) => !h.trap && h.st === 0), `${n}: one is left free`);
		const free = hs.find((h) => !h.trap), c = caught[0];
		free.x = c.x + 30; free.y = c.y;
		run(r, A.trap.freeT + 0.1, null, true);
		assert.ok(!c.trap, `${n}: the free one broke the chain`);
	}
	// «Цепь»: farther than max apart when it lands — both hurt; close — nobody.
	for (const [gap, hurt] of [[A.chain.max + 80, true], [A.chain.max - 80, false]]) {
		const [r, lord] = fresh(2);
		const [a, b] = [hero(r, 1), hero(r, 2)];
		a.x = lord.x + 200; a.y = lord.y; b.x = a.x; b.y = a.y + gap;
		const got = froms(r);
		force(r, lord, [['chain']]);
		run(r, dt, null, true);
		const c = fxOf(r, 'lchain').at(-1);
		assert.ok(c && [c[2], c[3]].sort().join() === '1,2' && c[4] >= WARN_MIN && c[5] === A.chain.max, `the chain ${c}`);
		run(r, A.chain.warn + 0.05, null, true);
		assert.deepEqual(got.filter((g) => g[1] === 'boss:chain').map((g) => g[0]).sort(), hurt ? [1, 2] : [], `apart ${gap}`);
	}
	// «Метка»: the marked bursts — an ally close by takes pct, the marked selfPct, one far away nothing; never all marked.
	{
		const [r, lord] = fresh(3);
		const hs = [1, 2, 3].map((p) => hero(r, p));
		hs.forEach((h, i) => { h.x = lord.x + 300; h.y = lord.y + i * 60; });
		hs[2].y = lord.y + 600;
		const got = froms(r);
		force(r, lord, [['mark']]);
		run(r, dt, null, true);
		const m = fxOf(r, 'lmark');
		assert.ok(m.length === 1 && m[0][3] === A.mark.r && m[0][4] >= WARN_MIN, `one mark of three ${m}`);
		const marked = hero(r, m[0][2]);
		for (const h of hs) if (h !== marked && h !== hs[2]) { h.x = marked.x + 60; h.y = marked.y; }
		if (marked === hs[2]) for (const h of hs.slice(0, 2)) { h.x = marked.x + 60 * (h.pid); h.y = marked.y; }
		run(r, A.mark.warn + 0.05, null, true);
		const mk = got.filter((g) => g[1] === 'boss:mark');
		const mine = mk.find((g) => g[0] === marked.pid);
		assert.ok(mine && close(mine[2], A.mark.selfPct * marked.maxHp * r.finDmg, 1e-6), 'the marked: selfPct');
		assert.ok(mk.some((g) => g[0] !== marked.pid && close(g[2], A.mark.pct * 9999 * r.finDmg, 1e-6)), 'an ally close by: pct');
	}
	// «Двойник» (solo, phase 2+): «Поклон» again from the far side of the hero, delay s later; not in phase 1 or a group.
	for (const [n, phase, want] of [[1, 2, 2], [1, 1, 1], [2, 2, 1]]) {
		const [r, lord] = fresh(n, phase);
		const h = hero(r, 1);
		h.x = lord.x + 150; h.y = lord.y;
		if (n > 1) { hero(r, 2).x = lord.x + 400; hero(r, 2).y = lord.y; }
		const n0 = fxOf(r, 'lcone').length;
		force(r, lord, [['bow']]);
		run(r, dt, null, true);
		const cs = fxOf(r, 'lcone').slice(n0);
		assert.equal(cs.length, want, `${n} heroes, phase ${phase}: ${cs.length} cones`);
		if (want === 2) {
			const d = cs.find((f) => Math.abs(f[2] - (2 * h.x - lord.x)) <= 1);
			assert.ok(d && close(d[7], A.bow.warn + W.double.delay, 0.02) && fxOf(r, 'ldouble').length === 1, `the shadow's cone on the far side, later: ${d}`);
		}
	}
	// «Рассветная метка»: each clean step out of a strike — +per to his damage on the Lord for life s, up to max stacks.
	{
		const [r, lord] = fresh(1);
		const h = hero(r, 1);
		for (let i = 0; i < D.max + 1; i++) {
			h.x = lord.x + 100; h.y = lord.y; // in its way when it is warned…
			force(r, lord, [['ebb']]);
			run(r, dt, null, true);
			h.x = lord.x + 400; // …and stepped out in time
			run(r, FINALE.atk.ebb.warn + 0.1, null, true);
		}
		// #292: each stack gained is told (fx `ldawn pid stacks`), a refresh at the cap is not.
		assert.deepEqual(fxOf(r, 'ldawn').map((f) => f.slice(2)), [[h.pid, 1], [h.pid, 2], [h.pid, 3]], 'told 1, 2, 3 — not the refresh at the cap');
		// Far away from the start it is no dodge: no stack.
		const n0 = h.dawnN;
		h.dawnT = 0;
		force(r, lord, [['ebb']]);
		run(r, FINALE.atk.ebb.warn + 0.2, null, true);
		assert.ok(!(h.dawnT > r.time), 'not in its way — no mark');
		h.dawnN = n0; h.dawnT = r.time + D.life;
		assert.equal(h.dawnN, D.max, 'capped');
		lord.bonusT = 0;
		assert.ok(close(r.hurtEnemy(lord, 100, h), 100 * (1 + D.per * D.max), 0.01), 'stronger hits');
		assert.ok(r.snapshot().dawn?.[0]?.[1] === D.max && r.runLog.fin.dawn >= D.max, 'sent and logged');
		run(r, D.life + 0.1, null, true);
		h.dawnT = Math.min(h.dawnT, r.time - 0.01);
		assert.ok(close(r.hurtEnemy(lord, 100, h), 100, 0.01), 'gone after life s');
		// Gained again after it ran out: from one, and told.
		r.dawnMark(h);
		assert.ok(h.dawnN === 1 && fxOf(r, 'ldawn').at(-1)[3] === 1, 'a new mark after it ran out starts at ×1 and is told');
	}
	console.log('7b wave 2: OK');
}

// --- 8. the Lord is slain: dawn at once, grade 2 ---
{
	const r = room(2);
	const lord = toFight(r);
	run(r, 10);
	const a = hero(r, 1), b = hero(r, 2);
	lord.bonusT = 0; // a plain hit, not one in the window after his attack
	b.dawnT = 0; // …and without a «Рассветная метка»
	r.hurtEnemy(lord, lord.maxHp * 0.3, b);
	assert.ok(slay(r, lord, a), 'slain through the three phases');
	assert.equal(r.state, 'play', 'the run ends at the end of the tick');
	run(r, dt);
	const o = over(r);
	assert.ok(r.state === 'over' && o, 'over');
	assert.ok(o.win === true && o.grade === 2);
	assert.ok(o.time < o.len - 5, `ends before the dawn: ${o.time}`); // #208: the waltz is danced first (~50 s)
	const iDawn = r.msgs.findIndex((m) => m.t === 's' && m.fx.some((f) => f[0] === 'dawn')), iOver = r.msgs.indexOf(o);
	assert.ok(iDawn >= 0 && iDawn < iOver, 'dawn fx before over');
	const last = r.msgs[iDawn].fx;
	assert.ok(last.findIndex((f) => f[0] === 'lorddie') >= 0 && last.findIndex((f) => f[0] === 'lorddie') < last.findIndex((f) => f[0] === 'dawn'), 'lorddie, then dawn');
	assert.equal(last.find((f) => f[0] === 'lorddie')[1], 1, 'last hit pid');
	assert.equal(fxOf(r, 'chest').length, 0, 'no chest');
	assert.ok(!r.msgs.some((m) => m.t === 'lvl' && m.spin), 'no boss chest offer');
	assert.ok(o.stats.every((s) => s.ach.lords === 1 && s.ach.wins === 1));
	assert.ok(o.fin && o.fin.killedAt !== null && o.fin.hpLeft === 0 && o.fin.lastHit === 'P1' && o.fin.sec > 9);
	const shares = Object.fromEntries(o.fin.by.map((x) => [x.pid, x.share]));
	assert.ok(close(shares[1], 0.7, 0.02) && close(shares[2], 0.3, 0.02), `shares ${JSON.stringify(shares)}`);
	assert.ok(o.log.grade === 2 && o.log.win && o.log.finale.grade === 2 && o.log.finale.lastHit === 'P1' && o.log.finale.lordHp === Math.round(lord.maxHp));
	assert.ok(o.log.summary.some((l) => l.startsWith('Финал') && l.includes('Владыка повержен')), 'summary line');
	assert.ok(o.log.summary[0].includes('Владыка повержен'));
	assert.equal(mergeAchStats({ lords: 2 }, o.stats[0].ach).lords, 3, 'the crown counter adds up');
	console.log('8 kill: OK');
}

// --- 9. lived to the dawn: grade 1 ---
{
	const r = room(1, 'lunch');
	const lord = toFight(r);
	run(r, 5);
	lord.bonusT = 0; // a plain hit, not one in the window after his attack
	hero(r, 1).dawnT = 0;
	r.hurtEnemy(lord, lord.maxHp * 0.25, hero(r, 1));
	run(r, 70);
	const o = over(r);
	assert.ok(o && o.win === true && o.grade === 1 && o.time >= o.len - 0.1);
	assert.ok(o.fin.hpLeft > 0 && o.fin.hpLeft <= 1 && close(o.fin.hpLeft, 0.75, 0.01) && o.fin.killedAt === null && o.fin.lastHit === null);
	assert.ok(o.stats[0].ach.lords === 0 && o.stats[0].ach.wins === 1);
	assert.ok(fxOf(r, 'dawn').length === 1 && fxOf(r, 'lorddie').length === 0);
	assert.ok(fxOf(r, 'fin').some((f) => f[2] === 4), '«Светает» phase');
	assert.ok(fxOf(r, 'peak').length >= 1);
	assert.ok(o.log.finale.grade === 1 && o.log.summary.some((l) => l.startsWith('Финал') && l.includes('дожили')));
	// «Светает»: the pause between his attacks is shorter.
	const q = room(1);
	const l2 = toFight(q);
	q.time = q.runLength - 14;
	run(q, 4, () => q.fin.phase === 3);
	assert.ok(q.fin.last && q.peak?.id === 'dawn');
	run(q, FINALE.phaseHold + 0.1);
	l2.bs = 'open'; l2.openT = q.time + dt / 2; q.fin.lastWaltz = 2;
	hero(q, 1).x = l2.x + 200; hero(q, 1).y = l2.y;
	run(q, dt);
	assert.ok(close(l2.atkAt - q.time, FINALE.waltz.gap[2] * FINALE.lastCd, 0.05), `pause in «Светает»: ${l2.atkAt - q.time}`);
	console.log('9 survive: OK');
}

// --- 10. the group falls in the finale: grade 0, the finale is in the log ---
{
	const r = room(1);
	const lord = toFight(r);
	run(r, FINALE.lordSpawnWarn + 0.5);
	const h = hero(r, 1);
	h.x = lord.x; h.y = lord.y;
	h.hp = 1; h.iframes = 0;
	run(r, 1, null, true);
	const o = over(r);
	assert.ok(o && o.win === false && o.grade === 0);
	assert.ok(o.fin && o.fin.hpLeft === 1 && o.fin.killedAt === null);
	assert.ok(o.log.finale && o.log.finale.at !== null && o.log.finale.grade === 0 && o.log.finale.downs.P1 === 1);
	assert.equal(o.log.finale.downsBy.contact, 1);
	assert.equal(o.stats[0].ach.lords, 0);
	// Falling in the prelude: the section says the Lord never came.
	const q = room(1);
	toPrelude(q);
	run(q, 2);
	q.downHero(hero(q, 1), 'bat');
	run(q, dt, null, true);
	assert.ok(q.lastLog.finale && q.lastLog.finale.at === null && over(q).fin === null);
	assert.ok(q.lastLog.summary.some((l) => l.startsWith('Финал: кольцо сомкнулось')));
	console.log('10 loss: OK');
}

// --- 11. solo pause and a reconnect in the finale ---
{
	const r = room(1);
	toFight(r);
	run(r, 5);
	const before = r.snapshot().fin;
	r.setPaused(true);
	assert.ok(r.frozen);
	const t = r.time;
	for (let i = 0; i < 30; i++) r.tick(dt);
	assert.equal(r.time, t, 'the fight waits');
	r.setPaused(false);
	run(r, dt);
	const after = r.snapshot().fin;
	assert.deepEqual(after.slice(2), before.slice(2), 'the same ring');
	assert.equal(after[0], before[0]);
	// Reconnect: `start`, then a key snapshot that carries `fin`.
	const n0 = r.msgs.length;
	r.resync(1);
	run(r, 0.5);
	const fresh = r.msgs.slice(n0);
	assert.equal(fresh[0].t, 'start');
	assert.ok(fresh.some((m) => m.t === 's' && Array.isArray(m.fin) && m.fin[0] === 2 && m.fin[5] === finaleRingR(1) && m.fin[6] === 1 && m.fin.length === 10 && m.fin[9] === after[9]));
	// #208: a reconnect in the middle of «Полночь» gets its islands and the time left (CEO on PR #217: the islands were
	// lost and a hero outside the light took the hit). A pause keeps the time left; the strike lands once; a finished
	// warning does not come back.
	{
		const q = room(1);
		const lq = toFight(q);
		run(q, FINALE.lordSpawnWarn + 0.1);
		const h = hero(q, 1);
		h.x = q.fin.cx + 100; h.y = q.fin.cy;
		h.hp = h.maxHp = 9999; h.iframes = 0;
		const got = [], hurt = q.hurtPlayer.bind(q);
		q.hurtPlayer = (x, dmg, from, ...rest) => { got.push(from); return hurt(x, dmg, from, ...rest); };
		force(q, lq, [['midnight']]);
		run(q, 0.4, null, true);
		const isl = q.fin.tele.filter((t) => t.ev[0] === 'light').map((t) => t.ev);
		q.setPaused(true);
		const n1 = q.msgs.length;
		q.resync(1);
		const tele = q.msgs.slice(n1).find((m) => m.t === 'tele');
		assert.ok(tele, 'the reconnect gets the telegraphs under way');
		const left = FINALE.atk.midnight.warn - (q.time - q.fin.tele.find((t) => t.ev[0] === 'mid').at);
		const mid = tele.fx.find((f) => f[0] === 'mid'), lights = tele.fx.filter((f) => f[0] === 'light');
		assert.ok(mid && close(mid[1], left, 0.01) && left > 1.5, `Midnight with the time left: ${mid} vs ${left}`);
		assert.deepEqual(lights.map((f) => [f[1], f[2], f[3], f[5]]), isl.map((f) => [f[1], f[2], f[3], f[5]]), 'the same islands');
		assert.ok(lights.every((f) => close(f[4], left, 0.01)), 'their time left');
		for (let i = 0; i < 30; i++) q.tick(dt);
		const n2 = q.msgs.length;
		q.resync(1);
		const again = q.msgs.slice(n2).find((m) => m.t === 'tele');
		assert.ok(close(again.fx.find((f) => f[0] === 'mid')[1], left, 0.01), 'a pause keeps the time left');
		q.setPaused(false);
		h.x = isl[0][1]; h.y = isl[0][2]; // the reconnected hero runs to the light he sees again
		run(q, left + 0.1, null, true);
		assert.ok(!got.includes('boss:night'), 'safe in the resent light; the strike lands once and spares him');
		assert.equal(q.runLog.fin.exposed.midnight, 1, 'one Midnight, not two');
		const n3 = q.msgs.length;
		run(q, 0.2, null, true);
		q.resync(1);
		const late = q.msgs.slice(n3).find((m) => m.t === 'tele');
		assert.ok(!late || !late.fx.some((f) => f[0] === 'mid' || f[0] === 'light'), 'a finished warning does not come back');
	}
	// A pair: the dropped hero is dragged along and the run goes on.
	const p = room(2);
	toFight(p);
	p.setOffline(2, true);
	run(p, 1);
	assert.ok(p.state === 'play' && hero(p, 2).st === 1 && !p.frozen);
	p.setOffline(2, false);
	console.log('11 pause / resync: OK');
}

// --- 12. load: eight armed heroes, the whole fight ---
{
	const r = room(8, 'night', true);
	toPrelude(r, 8);
	// Reference: the tick of the regular horde right before the prelude, on this machine under its current load.
	run(r, 7.5);
	const tRef = performance.now();
	const n0 = r.tickNo;
	run(r, 0.4);
	const refAvg = (performance.now() - tRef) / Math.max(1, r.tickNo - n0);
	run(r, FINALE.prelude + 1, () => r.fin?.lord);
	let maxAll = 0;
	run(r, MODES.night.seconds, () => {
		let all = 0;
		for (const e of r.enemies) if (!e.dead) all++;
		maxAll = Math.max(maxAll, all);
	});
	const L = r.lastLog.finale.load;
	assert.ok(maxAll <= 1, `enemies on the field ${maxAll}`);
	// The fight is not heavier than the horde before it (the 3 ms budget holds on an idle machine; a busy one scales both).
	assert.ok(L.tickAvg < Math.max(3, refAvg * 1.5), `tick avg ${L.tickAvg} ms vs ${refAvg.toFixed(2)} ms before the finale`);
	console.log(`12 load: OK (8 players: enemies max ${maxAll}, tick avg ${L.tickAvg} ms, max ${L.tickMs} ms; before the finale ${refAvg.toFixed(2)} ms)`);
}
console.log('finale-test: OK');

// #42: Midnight itself downs the second player, after an empty ray. The heart starts in that same tick.
{
	const r = room(2, 'lunch'), lord = toFight(r), a = hero(r, 1), b = hero(r, 2);
	r.time = 570;
	r.lordPhase(lord, 3);
	assert.ok(run(r, 2, () => r.fin.ray));
	assert.equal(r.fin.revived, 0);
	const { cx, cy } = r.fin;
	r.lightIslands = () => [[cx + 173.25, cy], [cx - 173.25, cy]];
	Object.assign(lord, { x: cx, y: cy });
	Object.assign(a, { x: cx + 230, y: cy, iframes: 0 });
	Object.assign(b, { x: cx + 270, y: cy, iframes: 0, hp: 1 });
	force(r, lord, [['midnight']]);
	assert.ok(run(r, 4, () => b.st === 1, true));
	assert.equal(lord.openKind, 'heart');
	assert.ok(close(b.rev, 100 / 90));
	run(r, 52 * dt, null, true);
	assert.equal(b.st, 1);
	run(r, dt, null, true);
	assert.equal(b.st, 0, '54 contacts, including the opening hit');
	assert.equal(a.revives, 1);
	assert.equal(fxOf(r, 'up').length, 1);
	run(r, 20 * dt, null, true);
	assert.equal(a.hp, a.maxHp);
	assert.equal(fxOf(r, 'lcue').filter(f => f[2] === 'slap').length, 1);
}
