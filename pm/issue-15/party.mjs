// Fixed 40 s melee exposure. Compare identical equipment, not hero win rates.
import assert from 'node:assert/strict';
import { Room } from '../../app/server/game.js';
import { TICK_HZ } from '../../app/public/shared/content.js';
import { verbReport } from '../../app/server/hero-verbs.js';

const hero = process.argv[2];
assert.ok(['knight', 'smith', 'herald', 'spearmaiden'].includes(hero));
const r = new Room('PARTY', () => {});
r.addPlayer(1, 'Hero', hero);
r.addPlayer(2, 'Ally', 'witch');
r.start();
r.spawn = () => {};
r.nextEliteT = r.nextInvasionT = Infinity;
r.peaks = [];
r.bossAt = [];
const [h, ally] = r.heroes.values();
h.x = h.y = ally.y = 0;
ally.x = -60;
ally.weapons.clear();
h.weapons = new Map(['whip', 'orbit', 'aura'].map(id => [id, { lvl: 3, t: 0.2 }]));
const dummies = Array.from({ length: 10 }, () => r.spawnEnemy('brute', [h], 1));
for (const e of dummies) Object.assign(e, { hp: 1e9, maxHp: 1e9, speed: 0, dmg: 0 });
for (let i = 0; i < 40 * TICK_HZ; i++) {
	for (const [k, e] of dummies.entries()) {
		const angle = Math.PI * k / 5;
		e.x = Math.cos(angle) * 74;
		e.y = Math.sin(angle) * 74;
	}
	if (i % (4 * TICK_HZ) === TICK_HZ) {
		r.hurtPlayer(h, 8, 'skel');
		r.hurtPlayer(ally, 8, 'skel');
	}
	r.tick(1 / TICK_HZ);
}
assert.ok(Math.abs(r.time - 40) < 1e-6 && !h.st && !ally.st);
console.log(hero, 'DPS', Math.round(h.dmg / 40), 'lost HP (hero / ally)',
	+(h.maxHp - h.hp).toFixed(1), +(ally.maxHp - ally.hp).toFixed(1), verbReport(r, h).line);
