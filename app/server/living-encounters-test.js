import assert from 'node:assert/strict';
import { Room } from './game.js';
import { enemyKey, enemyName } from './runlog.js';
import { ST, WARN_MIN, MAX_ENEMIES } from '../public/shared/content.js';

function setup(living = true, count = 1) {
	const room = new Room('HUNT', () => {});
	if (living) room.setRuleset('living');
	else room.setMode('night');
	for (let i = 1; i <= count; i++) room.addPlayer(i, 'H' + i, 'ranger');
	assert(room.start());
	return [room, [...room.heroes.values()]];
}

{
	const [r] = setup();
	r.finPlan = null;
	r.time = 29;
	assert(r.events.waveUnit(), 'short simulations have no finale cutoff');
}

// We must replace wave slots, not add a second, unbounded stream of enemies.
for (const living of [true, false]) {
	const [r, team] = setup(living);
	for (let t = 1; t <= 120; t++) {
		r.time = t;
		r.spawnAcc = 1;
		r.spawn(0, team);
	}
	assert.equal(r.enemies.length, 120);
	const units = r.enemies.filter(e => e.def.special);
	if (!living) {
		assert.equal(units.length, 0);
		continue;
	}
	assert.deepEqual(units.map(enemyKey).sort(), ['cinder', 'hatcher', 'spinner']);
	for (const unit of units) {
		assert.equal(enemyName(enemyKey(unit)), unit.def.name);
		unit.x = 100;
		const state = r.enemyState(unit);
		assert(state && !(state & ST.elite), 'ordinary specialist identifiable without elite status');
	}
}

function encounter(id) {
	const [r, team] = setup();
	const [h] = team;
	const e = r.spawnEnemy(id, team, 1, [h.x + 225, h.y]);
	const move = n => { for (let i = 0; i < n; i++) { r.time += 1 / 30; r.moveEnemies(1 / 30, team); } };
	e.frozenT = 2;
	move(56);
	assert(!r.hostile.length && !r.blasts.length && r.enemies.length === 1, 'frozen enemies cannot cast');
	e.frozenT = 0;
	return { r, team, h, e, move };
}
{
	const { r, h, move } = encounter('cinder');
	move(60);
	assert.equal(r.blasts.length, 2);
	const warnings = r.snapshot().fx.filter(f => f[0] === 'warn');
	assert.equal(warnings.length, 2);
	assert(warnings.every(f => f[4] >= WARN_MIN));
	assert.notEqual(warnings[0][1], warnings[1][1]);
	assert.deepEqual(warnings[0].slice(1, 3), [Math.round(h.x), Math.round(h.y)]);
	h.y += 150;
	r.time += 3;
	r.updateBlasts();
	assert.equal(h.hp, h.maxHp, 'the marked spots stay put when the hero sidesteps');
}
{
	const { r, e, move } = encounter('spinner');
	move(28);
	assert.equal(r.hostile.length, 0);
	assert.ok(r.enemyState(e) & ST.windup);
	move(34);
	assert.equal(r.hostile.length, 4);
	assert(r.hostile.every(s => s.shooter === e && s.from === 'spinner:shot'));
	assert(Math.abs(r.hostile[0].vx * r.hostile[1].vx + r.hostile[0].vy * r.hostile[1].vy) < .001);
	const first = r.hostile[0];
	move(160);
	assert.equal(r.hostile.length, 8);
	assert(Math.abs(first.vx * r.hostile[4].vy - first.vy * r.hostile[4].vx) > 1000, 'next cross rotates');
}
{
	const { r, team, move } = encounter('hatcher');
	move(64);
	assert.deepEqual(r.enemies.slice(1).map(enemyKey), ['bat', 'bat']);
	while (r.enemies.length < MAX_ENEMIES) r.spawnEnemy('bat', team, 1);
	r.enemies[0].shotT = 0;
	r.enemies[0].windT = .01;
	move(1);
	assert.equal(r.enemies.length, MAX_ENEMIES);
}
console.log('PASS three distinct living enemies, frozen casts, warnings, rotating shots, summoning cap and classic isolation');
