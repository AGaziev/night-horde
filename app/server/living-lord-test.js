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
