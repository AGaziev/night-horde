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
// #208: makes the Lord dance this combo (beats of strikes) right now.
function force(r, lord, beats) {
	lord.immuneT = 0;
	lord.bs = 0;
	lord.atkAt = Infinity;
	r.startCombo(lord, beats);
}

assert.equal(GAME_VERSION, 'v100');
assert.equal(PROTO, 59); // #730 the gallop
