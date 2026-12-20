import assert from 'node:assert/strict';
import { Room } from './game.js';
import { FINALE, TICK_HZ } from '../public/shared/content.js';

const dt = 1 / TICK_HZ;

function duel(size = 1, living = true) {
	const room = new Room('LORD', () => {});
	if (living) room.setRuleset('living');
	for (let pid = 1; pid <= size; pid++) room.addPlayer(pid, 'Hero' + pid, 'smith');
	assert.ok(room.start());
	room.time = room.finPlan.lord;
	room.bossIdx = room.bossAt.length;
	const heroes = [...room.heroes.values()];
	const lord = room.finaleLord(heroes, 4);
	room.time = lord.immuneT;
	lord.x = room.fin.cx = lord.y = room.fin.cy = 0;
	room.fin.r = room.fin.r1;
	for (const h of heroes) {
		h.x = 180;
		h.y = h.iframes = 0;
	}
	return { room, lord, heroes };
}

// Check distance travelled in the walking state, and the pause AFTER the full heart window.
for (const living of [true, false]) {
	const { room, lord, heroes } = duel(1, living);
	for (let phase = 1; phase <= 3; phase++) {
		if (phase > 1) room.lordPhase(lord, phase);
		room.time = lord.immuneT;
		lord.x = 0;
		room.moveEnemies(dt, heroes);
		const ratio = lord.x / dt / FINALE.waltz.speed[phase - 1];
		assert.ok(living ? ratio > 1.05 && ratio <= 1.2 : Math.abs(ratio - 1) < 1e-6,
			`living=${living}, phase ${phase}: speed ratio ${ratio}`);
		room.lordOpen(lord, 'heart');
		assert.ok(Math.abs(lord.openT - room.time - 2.4) < 1e-6);
		room.time = lord.openT;
		room.lordDuelTick(lord, heroes[0], 180, dt);
		const pause = (lord.atkAt - room.time) / FINALE.waltz.gap[phase - 1];
		assert.ok(living ? pause < .95 && pause >= .8 : Math.abs(pause - 1) < 1e-6);
	}
}
console.log('PASS Lord pace in all three phases, classic unchanged');

// A stationary slow hero at (180, 0) is exposed. Each exit is within 105 px,
// even a Smith on mire can walk there during the warning without a dash.
const patterns = {
	crosscut:   ['bline bline', 245, -65],
	comet:      ['warn warn warn', 180, -90],
	shears:     ['lcone lcone', 180, -90],
	undertow:   ['lring lring', 255, 0],
	trident:    ['bline bline bline', 180, -75],
	eclipse:    ['warn lring', 180, -90],
	clock:      ['lcone lcone lcone', 180, -90],
	hammer:     ['bline warn', 180, -100],
	crown:      ['warn warn warn warn warn', 180, -90],
	guillotine: ['bline bline bline', 255, 0],
};

// Advance a real fight with no outgoing damage. Keep the heroes invulnerable
// here so all phases play out, then resolve each attack with damage below.
for (const size of [1, 5, 6, 7, 8]) {
	const { room, heroes } = duel(size);
	for (const h of heroes) h.iframes = 90;
	const seen = [];
	for (let i = 0; i < 75 * TICK_HZ && room.state === 'play'; ++i) {
		room.tick(dt);
		for (const hit of room.fin.hits) if (hit.kind in patterns && hit.kind !== seen.at(-1)) seen.push(hit.kind);
	}
	assert.equal(room.overMsg?.grade, 1);
	assert.equal(room.overMsg.fin.killedAt, null);
	assert.ok(room.fin.midnight && room.fin.lastWaltz, 'Midnight and the Last Waltz still fit');
	assert.deepEqual(new Set(seen.slice(0, 10)), new Set(Object.keys(patterns)), `${size}: ${seen}`);
}
console.log('PASS ten distinct Living strikes in the real solo and 5–8 player rotation, dawn victory');

for (const [kind, [shapeNames, x, y]] of Object.entries(patterns)) {
	const { room, lord, heroes } = duel(8);
	const [still, dodge] = heroes;
	room.startCombo(lord, [[kind]]);
	const signals = room.finTeleNow();
	assert.equal(signals.map(ev => ev[0]).join(' '), shapeNames, kind);
	assert.ok(signals.every(ev => ev.at(-1) >= 1.2 && ev.slice(1).every(Number.isFinite)));
	assert.equal(room.hostile.length, 0);
	const first = Math.min(...signals.map(ev => ev.at(-1)));
	const last = Math.max(...signals.map(ev => ev.at(-1)));
	assert.ok(Math.abs(last - room.beatTime([kind])) < 1e-6);
	const start = room.time;
	room.time += .5;
	assert.deepEqual(room.finTeleNow(), signals.map(ev => [...ev.slice(0,-1), +(ev.at(-1) - .5).toFixed(3)]));
	dodge.x = x;
	dodge.y = y;
	room.time = start + first - .001;
	room.updateWaltz(dt);
	assert.equal(still.hp, still.maxHp);
	room.time = start + first;
	room.updateWaltz(dt);
	assert.ok(still.hp < still.maxHp, kind);
	const after = still.hp;
	if (first < last) assert.equal(lord.bs, 'wind');
	still.iframes = 0;
	room.time = start + last;
	room.updateWaltz(dt);
	assert.equal(still.hp, after, 'no stacking on overlapping shapes');
	assert.equal(dodge.hp, dodge.maxHp, kind);
	assert.equal(dodge.dawnN, 1, 'one mark for a clean dodge');
	assert.equal(lord.bs, 'open');
	assert.deepEqual(room.finTeleNow(), []);
	assert.equal(room.fin.hits.length, 0);
}
console.log('PASS visible warnings, reconnect countdowns, hits and walkable exits for ten attacks');

{
	const { room, lord, heroes: [h] } = duel();
	room.startCombo(lord, [['hammer']]);
	room.hurtEnemy(lord, lord.maxHp * .4, h);
	room.updateFinale(dt, [h]);
	assert.equal(room.fin.phase, 2);
	room.time += 2;
	room.updateWaltz(dt);
	assert.equal(h.hp, h.maxHp, 'no delayed damage from a cancelled phase');
	assert.equal(lord.bs, 0);
}
