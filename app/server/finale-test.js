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
	r.events.next = Infinity;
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
// Makes the Lord start `kind` right now (the rotation of his current phase is wound to it).
function force(r, lord, kind) {
	lord.immuneT = 0;
	lord.bs = 0;
	lord.atkAt = r.time;
	lord.atkI = FINALE.order[r.fin.phase - 1].indexOf(kind);
	assert.ok(lord.atkI >= 0, `${kind} is in phase ${r.fin.phase}`);
}

assert.equal(GAME_VERSION, 'v45');
assert.equal(PROTO, 38); // #151 items: the active item button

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

// --- 7. the duel: attacks warned ≥ WARN_MIN with honest zones, the window after each, three phases, the ray ---
{
	const A = FINALE.atk;
	// Each attack's warning matches its hit and lasts at least WARN_MIN; the Lord stands still and glows meanwhile.
	for (const W of Object.values(A)) assert.ok(W.warn >= WARN_MIN, `warn ${W.warn}`);
	assert.ok(FINALE.phaseHold >= 1 && FINALE.open >= 1.5, 'a stance and a window long enough to see');
	const lordAt = (r, lord) => { lord.x = r.fin.cx; lord.y = r.fin.cy; };
	// wave: a warn circle of A.wave.r at the Lord; inside hurts, outside not.
	{
		const r = room(2);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		const [a, b] = [hero(r, 1), hero(r, 2)];
		lordAt(r, lord);
		a.x = lord.x + A.wave.r - 40; a.y = lord.y;
		b.x = lord.x - A.wave.r - 60; b.y = lord.y;
		for (const h of [a, b]) { h.hp = h.maxHp = 9999; h.iframes = 0; }
		const got = hits(r);
		force(r, lord, 'wave');
		const n0 = fxOf(r, 'warn').length;
		run(r, dt, null, true);
		const w = fxOf(r, 'warn').slice(n0).find((f) => f[4] === A.wave.r);
		assert.ok(w && w[2] === Math.round(lord.x) && w[5] >= WARN_MIN, `wave warn ${w}`);
		assert.ok(lord.bs === 'wind' && lord.windT > 0, 'winds up standing');
		const x0 = lord.x;
		run(r, A.wave.warn - 0.1, null, true);
		assert.ok(got.length === 0 && lord.x === x0, 'nothing before the warning is over; he stands');
		run(r, 0.2, null, true);
		assert.deepEqual(got, [[1, 'boss:wave']], 'the wave hits inside only');
		// The window: he stands, takes ×openMul, starts nothing new.
		assert.ok(lord.bs === 'open' && lord.openT > r.time && r.snapshot().fin[7] > 0, 'the window is open and sent');
		const hit = r.hurtEnemy(lord, 100, null);
		assert.ok(close(hit, 100 * FINALE.openMul, 0.01), `window damage ${hit}`);
		const fx0 = r.fx.length + r.msgs.length;
		const xw = lord.x;
		const kinds = () => ['warn', 'lspk', 'bline'].reduce((s, k) => s + fxOf(r, k).length, 0);
		const k0 = kinds();
		run(r, FINALE.open - 0.2, null, true);
		assert.ok(kinds() === k0 && lord.x === xw && fx0 > 0, 'no new attack and no step in the window');
		run(r, 0.4, null, true);
		assert.ok(close(r.hurtEnemy(lord, 100, null), 100, 0.01), 'plain damage after the window');
	}
	// ring: spokes drawn at the windup start, the needles fly exactly along them; twice in the rage.
	for (const phase of [1, 3]) {
		const r = room(1);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		lordAt(r, lord);
		hero(r, 1).x = lord.x + 300; hero(r, 1).y = lord.y;
		r.fin.phase = phase;
		force(r, lord, 'ring');
		const s0 = fxOf(r, 'eshot').length;
		run(r, dt);
		const sp = fxOf(r, 'lspk').at(-1);
		assert.ok(sp && sp[4] === lord.ringA && sp[5] === A.ring.shots && sp[7] >= WARN_MIN, `spokes ${sp}`);
		assert.ok(close(sp[6], A.ring.speed * A.ring.life, 0.01), 'drawn as long as the needles fly');
		run(r, A.ring.warn - 0.1);
		assert.equal(fxOf(r, 'eshot').length, s0, 'no needle before the windup ends');
		run(r, 0.2 + (phase === 3 ? A.ring.again : 0));
		const shots = fxOf(r, 'eshot').slice(s0);
		assert.equal(shots.length, A.ring.shots * (phase === 3 ? 2 : 1), `needles in phase ${phase}`);
		const want = Array.from({ length: A.ring.shots }, (_, i) => sp[4] + (i / A.ring.shots) * Math.PI * 2);
		for (const s of shots) {
			const a = Math.atan2(s[6], s[5]);
			assert.ok(want.some((w) => Math.abs(Math.atan2(Math.sin(a - w), Math.cos(a - w))) < 0.02), `needle off its spoke: ${a}`);
		}
	}
	// zone: a circle under the chosen heroes; standing in it hurts, stepping out in time does not.
	{
		const r = room(4);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		lordAt(r, lord);
		const hs = [1, 2, 3, 4].map((p) => hero(r, p));
		hs.forEach((h, i) => { h.x = lord.x + Math.cos(i * 1.6) * 330; h.y = lord.y + Math.sin(i * 1.6) * 330; h.hp = h.maxHp = 9999; h.iframes = 0; });
		const got = hits(r);
		r.fin.phase = 2;
		force(r, lord, 'zone');
		const n0 = fxOf(r, 'warn').length;
		run(r, dt, null, true);
		const zs = fxOf(r, 'warn').slice(n0).filter((f) => f[4] === A.zone.r);
		assert.equal(zs.length, A.zone.targets[1], 'phase 2 marks two heroes');
		assert.ok(zs.every((f) => f[5] >= WARN_MIN), 'warned');
		const marked = hs.filter((h) => zs.some((f) => Math.hypot(f[2] - h.x, f[3] - h.y) < 2));
		assert.equal(marked.length, 2, 'each circle lies under a hero');
		marked[1].x += A.zone.r + 40; // steps out
		run(r, A.zone.warn + 0.1, null, true);
		assert.deepEqual(got, [[marked[0].pid, 'boss:zone']], 'stood in it — hurt; stepped out or unmarked — not');
	}
	// combo: in a group, from the second phase, every other attack drops darkness under one hero too; never solo or in phase 1.
	for (const [n, phase, want] of [[3, 2, 1], [3, 3, 2], [2, 2, 1], [2, 3, 2], [3, 1, 0], [1, 3, 0]]) {
		const r = room(n);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		r.fin.phase = phase;
		force(r, lord, 'wave');
		const n0 = fxOf(r, 'warn').length;
		run(r, dt);
		const zs = fxOf(r, 'warn').slice(n0).filter((f) => f[4] === A.zone.r);
		assert.equal(zs.length, want, `${n} players, phase ${phase}: darkness with the wave ${zs.length}`);
		assert.ok(zs.every((f) => f[5] >= WARN_MIN));
	}
	// The darkness reaches for the fallen first: a circle over the downed one (wider than the revive radius), the rest
	// under the living; a dropped hero is not a target.
	{
		const r = room(4);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		lordAt(r, lord);
		const hs = [1, 2, 3, 4].map((p) => hero(r, p));
		hs.forEach((h, i) => { h.x = lord.x + Math.cos(i * 1.6) * 330; h.y = lord.y + Math.sin(i * 1.6) * 330; });
		r.downHero(hs[1], 'boss');
		r.setOffline(4, true);
		r.fin.phase = 2;
		force(r, lord, 'zone');
		const n0 = fxOf(r, 'warn').length;
		run(r, dt);
		const zs = fxOf(r, 'warn').slice(n0).filter((f) => f[4] === A.zone.r);
		const on = (h) => zs.some((f) => Math.hypot(f[2] - h.x, f[3] - h.y) < 2);
		assert.ok(zs.length === 2 && on(hs[1]) && !on(hs[3]), 'one circle over the fallen, one under a living hero');
		assert.ok(A.zone.r > REVIVE_RADIUS, 'a rescuer stands inside it');
	}
	// charge: only from the second phase, along a lane of his diameter at the target.
	{
		const r = room(1);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		assert.ok(!FINALE.order[0].includes('charge') && FINALE.order[1].includes('charge'), 'no charge in phase 1');
		lordAt(r, lord);
		hero(r, 1).x = lord.x + 250; hero(r, 1).y = lord.y;
		r.fin.phase = 2;
		force(r, lord, 'charge');
		run(r, dt);
		const lane = fxOf(r, 'bline').at(-1);
		assert.ok(lane && lane[6] === ENEMIES.boss.r * 2 && lane[7] >= WARN_MIN && lane[4] > lane[2], `lane ${lane}`);
		run(r, A.charge.warn + ENEMIES.boss.dashTime + 0.1);
		assert.ok(lord.bs === 'open' && lord.x > r.fin.cx + 200, 'charged along the lane, then the window');
	}
	// Phases: each threshold stops the hp once, a stance of phaseHold, a banner; the third one is the rage.
	{
		const r = room(1);
		const lord = toFight(r);
		run(r, FINALE.lordSpawnWarn + 0.1);
		const h = hero(r, 1);
		assert.equal(r.snapshot().fin[6], 1);
		r.hurtEnemy(lord, lord.maxHp * 0.9, h);
		assert.ok(close(lord.hp, lord.maxHp * FINALE.phases[0], 1e-6), `the hp stops at the threshold: ${lord.hp / lord.maxHp}`);
		assert.equal(r.hurtEnemy(lord, 100, h), 0, 'nothing more until the next phase');
		// The phase holds until he has shown minAtk attacks in it, then turns once his current attack is over.
		let shownAt = -1;
		assert.ok(run(r, 25, () => { if (r.fin.phase === 1) shownAt = r.fin.shown; return r.fin.phase === 2; }), 'phase 2');
		assert.equal(shownAt, FINALE.minAtk[0], 'not before he has shown his phase');
		assert.ok(r.fin.phaseAt[0] >= 3 * (FINALE.atk.wave.warn + FINALE.open), `phase 2 at ${r.fin.phaseAt[0]} s`);
		const ph = fxOf(r, 'finph');
		assert.ok(ph.length === 1 && ph[0][2] === 2 && ph[0][3] >= 1, 'a roar fx');
		assert.ok(lord.immuneT > r.time && r.hurtEnemy(lord, 100, h) === 0, 'immune in the stance');
		assert.equal(r.snapshot().fin[6], 2);
		assert.equal(r.snapshot().fin[0], 2, 'the older clients still read «the fight»');
		run(r, FINALE.phaseHold + 0.1);
		r.hurtEnemy(lord, lord.maxHp, h);
		assert.ok(close(lord.hp, lord.maxHp * FINALE.phases[1], 1e-6));
		assert.ok(run(r, 25, () => r.fin.phase === 3), 'phase 3');
		assert.ok(r.fin.rage && fxOf(r, 'fin').filter((f) => f[2] === 3).length === 1 && fxOf(r, 'finph').length === 2, 'the rage once');
		assert.equal(r.snapshot().fin[0], 3);
		run(r, FINALE.phaseHold + 0.1);
		r.hurtEnemy(lord, lord.maxHp, h);
		assert.ok(!lord.dead && close(lord.hp, lord.maxHp * FINALE.killFloor, 1e-6), 'the last sliver waits for his rage attacks');
		assert.ok(slay(r, lord, h, 15), 'then he falls');
		assert.ok(r.fin.shown >= FINALE.minAtk[2]);
		assert.deepEqual(r.runLog.fin.phases.map((p) => p[0]), [2, 3], 'phases in the log');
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
		assert.ok(run(r, 6, () => r.fin.phase === 3));
		assert.equal(r.fin.r1, Math.round(r1 * FINALE.rageRing), 'the ring closes in the rage');
		assert.equal(fxOf(r, 'finph').at(-1)[6], 1, 'the roar says so');
		run(r, (r1 - r.fin.r1) / FINALE.ring.shrink + 0.2);
		assert.ok(r.fin.r === r.fin.r1 && Math.hypot(hero(r, 2).x - r.fin.cx, hero(r, 2).y - r.fin.cy) <= r.fin.r1 - PLAYER_RADIUS + 0.01, 'the wall walked in');
		assert.equal(r.snapshot().fin[5], r.fin.r1, 'sent as the final radius');
		const s = room(1);
		const l = toFight(s);
		run(s, FINALE.lordSpawnWarn + 0.1);
		s.fin.phase = 2; s.fin.shown = 9; l.hp = l.maxHp * FINALE.phases[1];
		assert.ok(run(s, 6, () => s.fin.phase === 3));
		assert.ok(s.fin.r1 === finaleRingR(1) && fxOf(s, 'finph').at(-1)[6] === 0, 'solo: the arena keeps its size');
		// Lunch pairs and threes: a tighter ring and a quicker rhythm; night and lunch fours keep the common numbers.
		for (const [mode, n, ring, gap] of [['lunch', 2, 0.45, 0.5], ['lunch', 3, 0.45, 0.5], ['lunch', 4, 0.7, 1], ['night', 2, 0.7, 1]]) {
			const q = room(n, mode);
			const lq = toFight(q);
			run(q, FINALE.lordSpawnWarn + 0.1);
			const before = q.fin.r1;
			q.fin.phase = 2; q.fin.shown = 9; lq.hp = lq.maxHp * FINALE.phases[1];
			assert.ok(run(q, 6, () => q.fin.phase === 3));
			assert.equal(q.fin.r1, Math.round(before * ring), `${mode} ${n}: ring`);
			assert.ok(close(q.finPress('gap', 1), gap), `${mode} ${n}: rhythm`);
		}
		// Lunch pairs and threes: the second phase also by time, with the Lord untouched; night pairs wait for the hp.
		for (const [mode, n, at] of [['lunch', 2, 0.2], ['lunch', 3, 0.3], ['lunch', 4, 0], ['night', 2, 0]]) {
			const q = room(n, mode);
			toFight(q);
			const t = q.fin.fightAt + q.finPlan.fight * (at || 0.3);
			run(q, t - q.time - 0.5);
			assert.equal(q.fin.phase, 1, `${mode} ${n}: phase 1 before`);
			run(q, 4, () => q.fin.phase === 2);
			assert.equal(q.fin.phase, at ? 2 : 1, `${mode} ${n}: phase 2 by time`);
			if (at) assert.ok(q.fin.lord.hp === q.fin.lord.maxHp && fxOf(q, 'finph').length === 1, 'untouched, with the roar');
		}
	}
	// «Светает» makes the rage if he is still in phase 1.
	{
		const q = room(1);
		toFight(q);
		q.time = q.runLength - 14;
		assert.ok(run(q, 5, () => q.fin.phase === 3), 'dawn: straight to the rage');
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
	assert.ok(r.time < r.fin.fightAt + r.finPlan.fight * FINALE.rayAt, 'precondition: before the middle of the fight');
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
	assert.ok(m.fin.phase === 1 && fxOf(m, 'ray').length === 1 && hero(m, 2).st === 0, 'the ray at the middle in phase 1');
	console.log('7 duel: OK');
}

// --- 8. the Lord is slain: dawn at once, grade 2 ---
{
	const r = room(2);
	const lord = toFight(r);
	run(r, 10);
	const a = hero(r, 1), b = hero(r, 2);
	lord.openT = 0; // a plain hit, not one in the window after his attack
	r.hurtEnemy(lord, lord.maxHp * 0.3, b);
	assert.ok(slay(r, lord, a), 'slain through the three phases');
	assert.equal(r.state, 'play', 'the run ends at the end of the tick');
	run(r, dt);
	const o = over(r);
	assert.ok(r.state === 'over' && o, 'over');
	assert.ok(o.win === true && o.grade === 2);
	assert.ok(o.time < o.len - 30, `ends early: ${o.time}`);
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
	lord.openT = 0; // a plain hit, not one in the window after his attack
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
	l2.bs = 'open'; l2.bt = dt / 2;
	hero(q, 1).x = l2.x + 200; hero(q, 1).y = l2.y;
	run(q, dt);
	assert.ok(close(l2.atkAt - q.time, FINALE.gap[2] * FINALE.lastCd, 0.05), `pause in «Светает»: ${l2.atkAt - q.time}`);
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
	assert.ok(fresh.some((m) => m.t === 's' && Array.isArray(m.fin) && m.fin[0] === 2 && m.fin[5] === finaleRingR(1) && m.fin[6] === 1 && m.fin.length === 8));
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
