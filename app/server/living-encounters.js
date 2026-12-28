import { Events } from './events.js';
import { WANDERERS, HUNTS } from '../public/shared/living-encounters.js';
import { MAX_ENEMIES, WARN_MIN, enemyHpScale, EVENTS, ELITE_R_MUL, spawnRateScale, xpForNext } from '../public/shared/content.js';

// Visit every entry before a reshuffle. Never repeat across a bag boundary.
export function rotation(ids) {
	let remaining = [], last;
	return () => {
		if (!remaining.length) remaining = ids.slice();
		const available = remaining.filter(id => id !== last);
		last = available[Math.floor(Math.random() * available.length)];
		remaining.splice(remaining.indexOf(last), 1);
		return last;
	};
}

export function spawnChampion(room, hunt, alive, position) {
	const e = room.spawnEnemy(hunt.unit, alive, enemyHpScale(room.nt, room.heroes.size), position);
	e.champion = hunt;
	e.r *= ELITE_R_MUL;
	e.hp = e.maxHp *= 6;
	return e;
}

export class LivingEncounters extends Events {
	constructor(room) {
		super(room, [...EVENTS, ...HUNTS], [19, 26]);
		this.next = 42 + Math.random() * 10;
		this.pickHunt = rotation(HUNTS.map((_, i) => EVENTS.length + i));
		this.pickDiscovery = rotation(EVENTS.map((_, i) => i));
		this.pickUnit = rotation(Object.keys(WANDERERS));
		this.unitAt = 28;
	}

	get huntNext() {
		return this.last < EVENTS.length;
	}

	blocked() {
		if (super.blocked()) return true;
		const r = this.room;
		// Leave room for the warnings of an approaching peak. A hunt can
		// last all 24 seconds, even if the group ignores its target.
		return this.huntNext && r.peaks.some(p => r.time < p.at && p.at - r.time <= 30);
	}

	pick() {
		if (this.force) return super.pick();
		return this.huntNext ? this.pickHunt() : this.pickDiscovery();
	}

	begin(i, alive) {
		super.begin(i, alive);
		const hunt = this.catalog[i];
		if (!hunt.unit) return;
		const r = this.room, target = alive[Math.floor(Math.random() * alive.length)];
		// Aim for a visible entrance and never materialize on another player.
		let angle = Math.random() * Math.PI * 2, pos;
		for (let n = 0; n < 16; n++, angle += Math.PI / 8) {
			const x = target.x + 280 * Math.cos(angle), y = target.y + 280 * Math.sin(angle);
			if (alive.every(h => Math.hypot(x - h.x, y - h.y) >= 180)) {
				pos = [x, y];
				break;
			}
		}
		if (!pos) {
			const edge = alive.reduce((a, b) => a.x > b.x ? a : b);
			pos = [edge.x + 280, edge.y];
		}
		// No boss group or elite affix: neither reward table is consumed.
		this.cur.champion = spawnChampion(r, hunt, alive, pos);
		this.cur.end = r.time + hunt.dur;
	}

	step(alive) {
		const ev = this.cur, e = ev.champion;
		if (!e) return super.step(alive);
		if (this.room.time >= ev.end || e.dead) {
			e.dead = true;
			this.room.fx.push(['blink', Math.round(e.x), Math.round(e.y)]);
			this.finish(0);
		}
	}

	onKill(e, h) {
		if (this.cur?.champion !== e) return super.onKill(e, h);
		const r = this.room;
		this.finish(1);
		for (const hero of r.heroes.values()) {
			r.addXp(hero, .2 * xpForNext(hero.level, r.heroes.size));
			r.healLiving(hero, 12);
		}
	}

	snap() {
		const e = this.cur?.champion;
		if (e) [this.cur.x, this.cur.y] = [e.x, e.y];
		return super.snap();
	}

	// Spend a normal wave slot, never a reserve, a ring or a scripted spawn.
	waveUnit() {
		const r = this.room;
		if (r.time < this.unitAt || r.time >= (r.finPlan?.warn ?? r.runLength)) return null;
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
	e.shotT = e.def.cd * (e.champion ? .75 : 1);
	switch (e.def.id) {
		case 'cinder': {
			const a = Math.atan2(target.y - e.y, target.x - e.x);
			for (let i = 0; i < (e.champion ? 3 : 2); i++) {
				room.addBlast(target.x + Math.cos(a) * 96 * i, target.y + Math.sin(a) * 96 * i,
					45, 10 * e.dmgMul, 0, null, 9, WARN_MIN + .25 * i, undefined, (e.champion?.id ?? e.def.id) + ':blast');
			}
			break;
		}
		case 'spinner':
			room.shotRing(e, e.champion ? 8 : 4, 160, 7, 2.8, e.phase);
			e.phase += Math.PI / (e.champion ? 8 : 4);
			break;
		case 'hatcher': {
			let roomLeft = MAX_ENEMIES - room.ordinaryEnemyCount();
			const near = e.slotHunt ? alive.filter(h => Math.hypot(e.x-h.x, e.y-h.y) <= 900).length : 1;
			const count = Math.round((e.champion ? 4 : 2) * spawnRateScale(Math.max(1, near)));
			for (let i = 0; i < count && roomLeft > 0; i++) {
				const side = (i % 2 ? 1 : -1) * (1 + Math.floor(i % 4 / 2));
				const x = e.x + side * 48, y = e.y + 48 * Math.floor(i / 4);
				if (e.slotHunt && Math.max(Math.abs(x), Math.abs(y)) > 100000) continue;
				roomLeft--;
				if (alive.some(h => Math.hypot(h.x - x, h.y - y) < 70)) continue;
				const bat = room.spawnEnemy('bat', alive, enemyHpScale(room.nt, room.heroes.size), [x, y]);
				if (e.slotHunt) bat.huntOwner = e;
				room.fx.push(['blink', Math.round(x), Math.round(y)]);
			}
			break;
		}
	}
	return true;
}
