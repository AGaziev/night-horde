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
	assert.equal(heroes.length, size);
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
for (const size of [1, 2, 3, 4]) {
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
console.log('PASS ten distinct Living strikes in the real 1–4 player rotation, dawn victory');

for (const [kind, [shapeNames, x, y]] of Object.entries(patterns)) {
	const { room, lord, heroes } = duel(4);
	const [still, dodge] = heroes;
	room.startCombo(lord, [[kind]]);
	const signals = room.finTeleNow().map(ev => {
		assert.deepEqual(ev.at(-1), { kind, x: lord.x, y: lord.y, born: room.time, duration: ev.at(-2) });
		return ev.slice(0, -1);
	});
	assert.equal(signals.map(ev => ev[0]).join(' '), shapeNames, kind);
	assert.ok(signals.every(ev => ev.at(-1) >= 1.2 && ev.slice(1).every(Number.isFinite)));
	assert.equal(room.hostile.length, 0);
	const first = Math.min(...signals.map(ev => ev.at(-1)));
	const last = Math.max(...signals.map(ev => ev.at(-1)));
	assert.ok(Math.abs(last - room.beatTime([kind])) < 1e-6);
	const start = room.time;
	room.time += .5;
	assert.deepEqual(room.finTeleNow(), signals.map(ev => [...ev.slice(0,-1), +(ev.at(-1) - .5).toFixed(3),
		{ kind, x: lord.x, y: lord.y, born: start, duration: ev.at(-1) }]));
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
	assert.equal(room.runLog.fin.hit[kind],heroes.length - 1,kind);
	assert(room.runLog.fin.taken[kind]>0);
	assert.equal(room.runLog.fin.taken.zone,0);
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
	assert.deepEqual(room.finTeleNow(),[], 'reconnect never replays a cancelled Living strike');
	room.time += 2;
	room.updateWaltz(dt);
	assert.equal(h.hp, h.maxHp, 'no delayed damage from a cancelled phase');
	assert.equal(lord.bs, 0);
}

{
	const { room, lord, heroes: [,h] } = duel(2);
	h.x = 150; h.y = 55;
	room.startCombo(lord,[['hammer']]);
	h.y = 40;
	room.time += 1.2;
	room.updateWaltz(dt);
	assert(h.hp < h.maxHp);
	room.time += .4;
	room.updateWaltz(dt);
	assert(!h.dawnN, 'already hit during hammer, no dodge mark from its overlapping explosion');
}

// Adding extra beats leaves fewer combos per phase. Vary their endings so
// old late attacks (notably the three charges) are still played in real duels.
{
	const played = new Set();
	for (let opener = 0; opener < 10; opener++) {
		const { room, heroes: [h] } = duel();
		room.fin.livingOffset = opener;
		h.iframes = 90;
		for (let i = 0; i < 75 * TICK_HZ && room.state === 'play'; ++i) room.tick(dt);
		for (const kind of Object.keys(room.runLog.fin.atk)) played.add(kind);
	}
	for (const kind of ['bow','fan','whirl','steps','trap','pincer','ebb','flood','midnight']) {
		assert.ok(played.has(kind), `missing old attack: ${kind}`);
	}
}

// Same warning with the target pressed against the solo wall. Try inward
// and tangential exits within walking distance after a 300 ms reaction.
for (const kind of Object.keys(patterns)) {
	const { room, lord, heroes: [h] } = duel();
	lord.x = 246;
	h.x = 426;
	room.startCombo(lord, [[kind]]);
	assert.ok(room.fin.hits.some(hit => hit.test(h)), kind);
	const exits = [{ x: 365, y: 0 }, { x: 361, y: -65 }, { x: 410, y: -100 }, { x: 415, y: -75 }];
	assert.ok(exits.some(p => Math.hypot(p.x, p.y) <= 426 && Math.hypot(p.x - h.x, p.y) <= 135 * .85 * .9
		&& room.fin.hits.every(hit => !hit.test(p))), `no walking exit at wall: ${kind}`);
}
console.log('PASS legacy attack availability and wall exits for the slowest hero');

for (const kind of ['whirl', 'steps', 'hammer']) {
	const { room, lord } = duel();
	room.startCombo(lord, [[kind], ['ebb']]);
	const start = room.time;
	assert.equal(room.resumeLordPose(), undefined);
	room.time = start + (kind === 'hammer' ? 1.7 : 1.5);
	assert.deepEqual(room.finTeleNow(), []);
	const pose = room.resumeLordPose();
	assert.equal(pose.kind, kind);
	assert.equal(pose.born, start);
	assert(pose.t > pose.duration && pose.t < pose.life);
	assert.equal(pose.ev.at(-1), pose.duration);
	room.time = start + pose.life + .01;
	assert.equal(room.resumeLordPose(), undefined);
	room.time = start + pose.t;
	room.lordPhase(lord, 2);
	assert.equal(room.resumeLordPose(), undefined);
}
console.log('PASS reconnect keeps only the Living stance through the dash, spiral and hammer rest');
