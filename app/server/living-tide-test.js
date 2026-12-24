import assert from 'node:assert/strict';
import { Room } from './game.js';
import { FINALE, PLAYER_RADIUS, TICK_HZ } from '../public/shared/content.js';
import { tideRadius } from '../public/shared/lord-tide.js';
import { waveContact } from './lord-tide.js';

const dt = 1 / TICK_HZ;
function duel(kind, offsets, living = true) {
	const contacts = [], tele = [];
	const room = new Room('WAVE', (pid, msg) => {
		if (msg.t === 's' && pid === 1) contacts.push(...msg.fx.filter(f => f[0] === 'lcontact'));
		if (msg.t === 'tele') tele.push(msg);
	});
	if (living) room.setRuleset('living');
	offsets.forEach((_, i) => room.addPlayer(i + 1, 'Hero' + i, 'smith'));
	assert(room.start());
	room.time = room.finPlan.lord;
	room.bossIdx = room.bossAt.length;
	const heroes = [...room.heroes.values()], lord = room.finaleLord(heroes, 4);
	room.time = lord.immuneT;
	room.fin.r = room.fin.r1;
	lord.x = room.fin.cx = -55.25;
	lord.y = room.fin.cy = 123.625;
	heroes.forEach((h, i) => {
		h.iframes = 0;
		h.x = lord.x + offsets[i];
		h.y = lord.y;
	});
	const start = room.time;
	room.startCombo(lord, [[kind]]);
	function ticks(n) { for (let i = 0; i < n; i++) room.tick(dt); }
	return { room, lord, heroes, contacts, tele, ticks, start };
}

for (const kind of ['ebb', 'flood']) {
	const out = kind === 'ebb';
	const { room, lord, heroes: [near, far, safe, shield], contacts, tele, ticks, start } =
		duel(kind, out ? [100, 195, 260, -145] : [370, 210, 135, -280]);
	const warn = FINALE.atk[kind].warn;
	const duration = room.beatTime([kind]);
	shield.ward = 1;
	ticks(Math.round(warn * TICK_HZ));
	for (const h of [near, far, safe, shield]) assert.equal(h.hp, h.maxHp);
	ticks(10);
	assert(near.hp < near.maxHp);
	assert.equal(far.hp, far.maxHp);
	assert.equal(lord.bs, 'wind');
	room.resync(1);
	room.resync(2);
	assert.equal(tele.length, 2);
	assert.deepEqual(tele[0], tele[1]);
	const ev = tele[0].fx[0];
	assert.deepEqual(ev.at(-1), { kind, x: lord.x, y: lord.y, born: start, duration });
	assert(Math.abs(ev.at(-2) - (duration - (room.time - start))) < .001);
	const hp = near.hp;
	near.iframes = 0;
	// Return through the crest during the same attack.
	near.x = far.x;
	ticks(Math.round((duration - warn) * TICK_HZ) - 10);
	room.snapshot();
	assert.equal(near.hp, hp);
	assert(far.hp < far.maxHp);
	assert.equal(safe.hp, safe.maxHp);
	assert.equal(shield.ward, 0);
	assert.equal(shield.hp, shield.maxHp);
	assert.equal(contacts.length, 2);
	for (const [, x, y, at] of contacts) {
		const r = tideRadius(kind, at - start);
		assert(Math.abs(Math.hypot(x - lord.x, y - lord.y) - r - (out ? PLAYER_RADIUS : -PLAYER_RADIUS)) < .2);
	}
	assert.equal(lord.bs, 'open');
	assert.deepEqual(room.finTeleNow(), []);
	assert.equal(room.fin.wave, null);

	const solo = duel(kind, [out ? 180 : 225]);
	const [h] = solo.heroes;
	solo.ticks(10);
	solo.room.handle(1, { t: 'pos', x: solo.lord.x + (out ? 260 : 145), y: h.y, seq: 1 });
	solo.ticks(Math.round(duration * TICK_HZ));
	assert.equal(h.hp, h.maxHp);
	assert.equal(h.dawnN, 1);

	const cancel = duel(kind, [out ? 200 : 205]);
	cancel.ticks(Math.round(warn * TICK_HZ) + 2);
	cancel.room.lordPhase(cancel.lord, 2);
	assert.deepEqual(cancel.room.finTeleNow(), []);
	cancel.ticks(30);
	assert.equal(cancel.heroes[0].hp, cancel.heroes[0].maxHp);

	const classic = duel(kind, [out ? 100 : 265], false);
	assert.equal(classic.room.beatTime([kind]), warn);
	assert.equal(classic.room.fin.wave, undefined);
	classic.ticks(Math.round(warn * TICK_HZ));
	assert(classic.heroes[0].hp < classic.heroes[0].maxHp);
}
console.log('PASS timed wave entry, 4 heroes, shield, rejoin, walking dodge, phase cancellation and classic isolation');

{
	const wave = { x: 0, y: 0, kind: 'ebb', born: 0, end: 1.8 };
	// A 40 px dash and the crest cross within one tick. Neither endpoint overlaps.
	const hero = { x: 90, y: 0, dashPath: { x: 130, y: 0, moveX: -40, moveY: 0, duration: dt } };
	const hit = waveContact(wave, hero, 1.55, dt);
	assert(hit && hit.x > 90 && hit.x < 130);
	assert(Math.abs(hit.x - PLAYER_RADIUS - tideRadius('ebb', hit.at)) < 1e-6);
	assert.equal(waveContact(wave, { x: 85, y: 0 }, 1.7, dt), null, 'behind the wave');
	assert.equal(waveContact(wave, { x: 210 + PLAYER_RADIUS, y: 0 }, 1.8, dt), null, 'tangent');
	// Two endpoints outside, the middle inside.
	assert(waveContact(wave, { x: 175, y: 0, hostilePos: { x: -175, y: 0 } }, 1.55, dt));
}
console.log('PASS swept dash, segment crossing, spent ground and tangent');

for (const d of [300, 301]) {
	const { room, lord, heroes, ticks, contacts } = duel('chain', [-210, 210]);
	ticks(65);
	assert(heroes.every(h => h.hp === h.maxHp));
	heroes[1].x = lord.x - 210 + d;
	ticks(1);
	room.snapshot();
	assert.equal(contacts.length, d === 300 ? 0 : 2);
	assert(heroes.every(h => (h.hp < h.maxHp) === (d > 300)));
}
console.log('PASS chain uses both live positions at the deadline, including equality');
