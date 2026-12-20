import { Events } from './events.js';
import { WANDERERS } from '../public/shared/living-encounters.js';
import { MAX_ENEMIES, WARN_MIN, enemyHpScale } from '../public/shared/content.js';

// Visit every entry before a reshuffle. Never repeat across a bag boundary.
function rotation(ids) {
	let remaining = [], last;
	return () => {
		if (!remaining.length) remaining = ids.slice();
		const available = remaining.filter(id => id !== last);
		last = available[Math.floor(Math.random() * available.length)];
		remaining.splice(remaining.indexOf(last), 1);
		return last;
	};
}

export class LivingEncounters extends Events {
	constructor(room) {
		super(room);
		this.pickUnit = rotation(Object.keys(WANDERERS));
		this.unitAt = 28;
	}

	// Spend a normal wave slot, never a reserve, a ring or a scripted spawn.
	waveUnit() {
		const r = this.room;
		if (r.time < this.unitAt || r.time >= r.finPlan.warn) return null;
		this.unitAt = r.time + 14 + Math.random() * 8;
		if (r.enemies.filter(e => !e.dead && e.def.body).length >= 3) return null;
		return this.pickUnit();
	}
}

// A lock stops both the attack and its clock. Casts start within sight;
// after release, warned ground strikes stay on their original spots.
export function wandererCast(room, e, target, distance, dt, alive) {
	if (room.fin) return false;
	if (e.windT <= 0) {
		if ((e.shotT -= dt) > 0 || distance > 390) return false;
		e.windT = 1;
		return true;
	}
	if ((e.windT -= dt) > 0) return true;
	e.windT = 0;
	e.shotT = e.def.cd;
	switch (e.def.id) {
		case 'cinder': {
			const a = Math.atan2(target.y - e.y, target.x - e.x);
			for (let i = 0; i < 2; i++) {
				room.addBlast(target.x + Math.cos(a) * 96 * i, target.y + Math.sin(a) * 96 * i,
					45, 10 * e.dmgMul, 0, null, 9, WARN_MIN + .25 * i, undefined, 'cinder:blast');
			}
			break;
		}
		case 'spinner':
			room.shotRing(e, 4, 160, 7, 2.8, e.phase);
			e.phase += Math.PI / 4;
			break;
		case 'hatcher': {
			let roomLeft = MAX_ENEMIES - room.ordinaryEnemyCount();
			for (const side of [-1, 1]) {
				if (roomLeft-- <= 0) break;
				const x = e.x + side * 48, y = e.y;
				if (alive.some(h => Math.hypot(h.x - x, h.y - y) < 70)) continue;
				room.spawnEnemy('bat', alive, enemyHpScale(room.nt, room.heroes.size), [x, y]);
				room.fx.push(['blink', Math.round(x), Math.round(y)]);
			}
			break;
		}
	}
	return true;
}
