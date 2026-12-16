// #155: a hero downed by the director's weapons learns what did it. The run log names the weapon instead of «horde»,
// the downed hero alone gets `down-report` (what finished them and the top sources of the last 5 s), a poison tick is
// visible on the hero. Production Room, HordeCombat and RunLog. node server/horde-down-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { enemyName, summarize } from './runlog.js';
import { ENEMIES } from '../public/shared/content.js';
import { HORDE_WEAPONS } from '../public/shared/horde-content.js';

function encounter(weapons = { venom: 1 }) {
	const messages = [];
	const room = new Room('DOWN155', (pid, msg) => messages.push({ pid, msg: structuredClone(msg) }));
	room.addPlayer(1, 'Director', 'ranger'); room.setRuleset('horde');
	room.addPlayer(2, 'Alan', 'witch'); room.addPlayer(3, 'Artem', 'ranger');
	assert.equal(room.start(), true);
	room.horde.build = { packs: { swarm: 1 }, weapons: { ...weapons }, artifacts: {} };
	room.horde.resource = room.horde.resourceCap;
	room.handle(1, { t: 'horde', roundId: room.horde.roundId, seq: room.horde.lastSeq + 1, action: 'spawn', pack: 'swarm', x: -1000, y: 0 });
	room.time += 2;
	room.horde.tick(0, [...room.heroes.values()].filter((h) => h.st === 0));
	const cohort = room.enemies.filter((e) => e.hordeSource === 'manual');
	cohort.forEach((e, i) => { e.x = -1000; e.y = i * 2; });
	cohort[0].x = 0; cohort[0].y = 0;
	const hero = room.heroes.get(2), ally = room.heroes.get(3);
	hero.x = 100; hero.y = 0; ally.x = 1500; ally.y = 1000;
	return { room, combat: room.horde.combat, hero, ally, messages };
}

const reports = (f) => f.messages.filter((m) => m.msg.t === 'down-report');

test('the run log names every director weapon, the poison and the conductor discharge, never «horde»', () => {
	for (const [id, w] of Object.entries(HORDE_WEAPONS)) assert.equal(enemyName('horde:' + id), w.name);
	assert.equal(enemyName('horde:poison'), 'Яд Чумного жезла');
	assert.equal(enemyName('horde:conductor'), 'Разряд Медного проводника');
	assert.equal(enemyName('horde'), 'Орда', 'an older log without the weapon');
	assert.equal(enemyName('ghoul'), ENEMIES.ghoul.name, 'ordinary enemies keep their names');
});

test('a poison tick is a visible venom effect on the hero; a tick eaten by iframes shows nothing', () => {
	const f = encounter({ venom: 1 });
	f.combat.cast('venom', f.combat.units());
	f.combat.tickProjectiles(0.5);
	f.hero.iframes = 0;
	f.messages.length = 0;
	f.room.time += 1; f.room.tickNo++;
	f.combat.tickPoison();
	const fx = f.messages.filter((m) => m.pid === 2 && m.msg.t === 'horde-fx' && m.msg.kind === 'venom');
	assert.equal(fx.length, 1, 'one effect for the tick');
	assert.deepEqual([fx[0].msg.x, fx[0].msg.y], [f.hero.x, f.hero.y]);
	f.messages.length = 0;
	f.hero.iframes = 1;
	f.room.time += 1; f.room.tickNo++;
	f.combat.tickPoison();
	assert.equal(f.messages.filter((m) => m.msg.t === 'horde-fx').length, 0, 'no empty tick effect');
});

test('the downed hero alone gets what finished them and the top sources of the last 5 s', () => {
	const f = encounter({ venom: 1, arbalest: 1 });
	f.hero.iframes = 0; f.room.hurtPlayer(f.hero, 9, 'horde:arbalest');
	f.room.time += 6; // older than 5 s: not in the report
	f.hero.iframes = 0; f.room.hurtPlayer(f.hero, 7, 'ghoul');
	f.room.time += 1;
	f.hero.iframes = 0; f.room.hurtPlayer(f.hero, 12, 'horde:arbalest');
	f.room.time += 1;
	const before = f.hero.hp;
	f.hero.iframes = 0; f.room.hurtPlayer(f.hero, before + 50, 'horde:poison');
	assert.equal(f.hero.st, 1);
	const list = reports(f);
	assert.equal(list.length, 1, 'exactly one report');
	assert.equal(list[0].pid, 2, 'sent to the downed hero only');
	const r = list[0].msg;
	assert.equal(r.cause, 'Яд Чумного жезла');
	assert.deepEqual(r.sources.map(([name]) => name), ['Яд Чумного жезла', 'Костяной арбалет', ENEMIES.ghoul.name]);
	assert.deepEqual(r.sources.map(([, n]) => n), [Math.round(before), 12, 7]);
});

test('the finishing source stays in the list even when it took the least', () => {
	const f = encounter({ venom: 1, arbalest: 1, frost: 1, storm: 1 });
	for (const [from, n] of [['horde:poison', 20], ['horde:arbalest', 15], ['horde:frost', 10]]) { f.hero.iframes = 0; f.room.hurtPlayer(f.hero, n, from); }
	f.hero.hp = 2; f.hero.iframes = 0; f.room.hurtPlayer(f.hero, 8, 'horde:storm');
	const r = reports(f)[0].msg;
	assert.equal(r.cause, 'Грозовой тотем');
	assert.deepEqual(r.sources, [['Яд Чумного жезла', 20], ['Костяной арбалет', 15], ['Грозовой тотем', 2]]);
});

test('an ordinary enemy is named, a drop of the connection reports nothing (#80), PvE reports nothing', () => {
	const f = encounter();
	f.hero.iframes = 0; f.room.hurtPlayer(f.hero, f.hero.hp + 10, 'bloater:blast');
	assert.equal(reports(f)[0].msg.cause, `${ENEMIES.bloater.name} (взрыв)`);
	f.messages.length = 0;
	f.room.setOffline(3, true);
	assert.equal(f.ally.st, 1);
	assert.equal(reports(f).length, 0);
	const sent = [];
	const pve = new Room('PVE155', (pid, msg) => sent.push(msg));
	pve.addPlayer(1, 'A', 'ranger'); pve.addPlayer(2, 'B', 'ranger');
	assert.equal(pve.start(), true);
	const h = pve.heroes.get(1);
	h.iframes = 0; pve.hurtPlayer(h, h.hp + 10, 'ghoul');
	assert.equal(h.st, 1);
	pve.resync(h.pid);
	assert.equal(sent.filter((m) => m.t === 'down-report').length, 0);
});

test('the run summary of a down by the director names the weapon', () => {
	const f = encounter();
	f.hero.iframes = 0; f.room.hurtPlayer(f.hero, f.hero.hp + 10, 'horde:arbalest');
	const text = summarize(f.room.runLog.build(f.room, false)).join('\n');
	assert.match(text, /Костяной арбалет/);
	assert.doesNotMatch(text, /\bhorde \d/);
});
