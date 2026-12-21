// #662. One native attack. Its first property owns the continuation points for the second.
// Copy the recipe and power at release. Only the hands, the aimed foe and the movement are live.
import { BLADE_MEND, HEROES, TICK_HZ, orbitAngle } from '../public/shared/content.js';
import { smithyOrbitCode, smithyOrbitRadius } from '../public/shared/smithy-weapons.js';
import { stanceBack } from './hero-verbs.js';

const round = Math.round;
const distance = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
const angle = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
const point = (p, a, r) => ({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
const position = ({ x, y }) => ({ x, y });
const arms = (tempered) => tempered ? [-1, 0, 1] : [-1, 1];
const shotKind = { spear: 'spear', knives: 'knife', bolt: 'bolt' };

// Separate levers for crowd pressure, regular boss pacing and the Lord's short openings.
// The multipliers go through the ordinary hit path, including reactions, shields and phase floors.
const power = [1, 1, 1, 1.12, 1.27, 1.6];
const strength = {
	whip: 1.4, bolt: 1, knives: 0.92, aura: 1, orbit: 1.1, lightning: 1.45, flask: 1.42, spear: 1.18,
};
// In v91.1, several independently firing weapons covered the growing packs. One throw must
// keep pace with the group HP curve after the third minute. Do not copy that curve onto bosses.
const waves = [1.12, 1.31, 1.88, 2.8, 3.35, 3.9, 4.5, 5.2];
const boss = [1, 1, 1.1, 1.2, 1.26, 1.3, 1.35, 1.4];
const lord = [1.22, 1.22, 1.68, 2.24, 2.45, 2.6, 2.77, 3];
const duel = { whip: 1.3, bolt: 0.87, knives: 0.84, aura: 1.4, orbit: 1.94, lightning: 0.84, flask: 1.28, spear: 0.61 };

function aim(c) {
	const { room, h, id, L, area } = c;
	if (id === 'spear' || id === 'lightning') {
		const target = room.toughest(h, id === 'spear' ? 500 : 600);
		if (!target || target.boss || target.elite || distance(h, target) < 260) return target;
		return room.toughest(h, 260) ?? target;
	}
	if (id === 'whip') return room.densestPoints(h, 1, L.range * area + 20)[0];
	if (id === 'flask') return room.densestPoints(h, 1, 330)[0];
	return room.nearestEnemies(h.x, h.y, 1, id === 'bolt' ? 700 : id === 'knives' ? 550 : 280)[0];
}

// Technique takes effect at the fork, so turning after the throw still changes what it covers.
function focus(c) {
	const { room, h } = c;
	if (c.technique === 'hunt') return room.toughest(h, 500);
	if (c.technique !== 'guard') return null;
	if (room.time - h.movedT > 0.3) return room.nearestFrom(h, [], 300);
	const step = { x: h.x + h.mvx * 105, y: h.y + h.mvy * 105 };
	return room.nearestFrom(step, [], 76) ?? step;
}

function ring(c, p, r, color, inward = false) {
	const fx = ['buildring', round(p.x), round(p.y), round(r), color];
	if (inward) fx.push(1);
	c.room.fx.push(fx);
}

function hitCircle(c, p, r, dmg, src = c.src, onHit = null) {
	const { room, h } = c;
	for (const e of room.grid.query(p.x, p.y, r + room.maxEnemyR, [])) {
		if (e.dead || (p.x - e.x) ** 2 + (p.y - e.y) ** 2 > (r + e.r * 0.5) ** 2) continue;
		room.hurtEnemy(e, typeof dmg === 'function' ? dmg(e) : dmg, h, src);
		if (onHit && !e.dead) onHit(e);
	}
	room.breakAround(p.x, p.y, r, h);
}

function chill(c, e) {
	const { room, h } = c;
	room.slowEnemy(e, c.frost ? 0.6 : 0.4, (c.frost ? 2 : 1.1) * c.dur, h);
	room.freeze(e, (c.frost ? 1.25 : 0.5) * c.dur * h.mods.ctrlMul, h);
}

// Keep «Таран»'s growing pierce damage (Room.updateProjectiles) and outward kick. Never knock
// on a return or push through somebody else's position, even after an ally crosses the lane.
function spearKick(c, p, e) {
	if (e.boss || e.outpost || e.caravan || (p.returns && p.outT <= 0)) return;
	const { room, h } = c, dx = e.x - h.x, dy = e.y - h.y;
	if (dx * p.vx + dy * p.vy <= 0) return;
	for (const o of room.heroes.values()) {
		if (o !== h && (e.x - o.x) * dx + (e.y - o.y) * dy < 0) return;
	}
	room.knock(e, h.x, h.y, c.L.kb * h.trait.spearKb);
}

function shoot(c, p, a, dmg, range, { back = false, cold = false, target = null, end = null, returning = false } = {}) {
	const { room, h, id, L } = c;
	const fly = range / L.speed;
	// A continuation is attached to the endpoint, not to an arbitrary number of bodies pierced.
	const life = back ? fly * 2 + 1.2 : fly + 0.5 / TICK_HZ;
	const wide = c.sickle && (back || returning);
	const r = ((L.width ?? 14) / 2 + (wide ? 10 : 0) + (id === 'spear' ? 5 : 0)) * c.area;
	const shot = room.addProjectile(h, shotKind[id], a, L.speed, dmg, end || back || id === 'spear' ? Infinity : L.pierce,
		life, target, back ? fly : 0, { x: p.x, y: p.y, src: c.src, r, onEnd: end });
	if (id === 'spear' || cold || (target && end)) shot.onHit = (s, e) => {
		if (s.target === e && end) s.life = 0;
		if (e.dead) return;
		if (cold) chill(c, e);
		if (id === 'spear' && !returning) spearKick(c, s, e);
	};
	return shot;
}

function missiles(c) {
	const { L, id, start, target, a, pair, dmg } = c;
	const d = distance(start, target);
	// The knives keep their two wings. A single central path carries the ordered change.
	if (id === 'knives') {
		for (const i of [-1, 1]) shoot(c, start, a + i * 0.21, dmg * 0.68, 420, { back: pair[0] === 'sickle', cold: pair[0] === 'frost' });
	}
	if (id === 'bolt' && L.count > 1) {
		const other = c.room.nearestFrom(target, [target], 220);
		if (other) shoot(c, start, angle(start, other), dmg * 0.78, 550, { target: other });
	}
	if (pair[0] === 'sickle') {
		const range = Math.max(190, d + 74), turn = range / L.speed;
		const s = shoot(c, start, a, dmg * (c.sickle ? 1.32 : 1), range, { back: true });
		if (pair[1]) {
			// Give the unbroken returning tip a visible leg before it divides.
			const split = pair[1] === 'prism';
			c.room.after(turn + (split ? Math.min(0.16, turn * 0.42) : turn * 0.78), () => {
				if (split) {
					// Timers run after the projectile pass. Retire the shaft in this very snapshot.
					const index = c.room.projectiles.indexOf(s);
					if (index >= 0) {
						c.room.projectiles.splice(index, 1);
						c.room.endProjectile(s);
					}
				}
				property(c, 1, position(s), angle(s, c.h), 1);
			});
		}
		return;
	}
	const end = pair.length ? p => property(c, 0, position(p), a, 1) : null;
	shoot(c, start, a, dmg, end ? Math.max(72, d) : 525, {
		target: id === 'bolt' ? target : null, cold: pair[0] === 'frost', end,
	});
}

function forkShot(c, stage, p, a, scale, goal) {
	const back = stage === 0 && c.pair[1] === 'sickle';
	const returning = c.pair[0] === 'sickle';
	const aim = back ? focus(c) : goal;
	let dir = aim && distance(p, aim) > 24 ? angle(p, aim) : a;
	if (returning) {
		// Steer the fork within the returning half-plane. Even a boss behind the tip must
		// not turn the reverse recipe into yet another pair of outbound shots.
		const turn = Math.atan2(Math.sin(dir - a), Math.cos(dir - a));
		dir = a + Math.max(-0.88, Math.min(0.88, turn));
	}
	const range = returning ? Math.max(240, distance(p, c.h) + 145) : back ? 164 : 206;
	const used = [];
	for (const i of arms(c.prism)) {
		const off = i * (aim?.boss ? 0.17 : 0.47);
		const t = c.id === 'bolt' && !back ? c.room.nearestFrom(point(p, dir + off, range * 0.64), used, 154) : null;
		if (t) used.push(t);
		const end = !stage && c.pair[1] && !back ? q => property(c, 1, position(q), dir + off, scale) : null;
		shoot(c, p, dir + off, c.dmg * scale * (back && c.sickle ? 1.3 : 1), range, { back, end, returning, target: t });
	}
}

// A charge is laid where the previous motion ended. A brief fuse precedes the blast.
// Only the two recipe slots can emit effects. No splash hit can start another branch.
function property(c, stage, origin, a, scale) {
	const { room, h, id, pair, area } = c;
	const kind = pair[stage];
	if (!kind) return;
	const goal = stage ? focus(c) : null;
	if (kind === 'prism') scale *= c.prism ? 0.66 : 0.72;
	if (kind === 'sickle' && c.sickle) scale *= 1.38;
	const dmg = c.dmg * scale;
	const next = (p, dir = a) => {
		if (stage === 0 && pair[1]) room.after(0.15, () => property(c, 1, p, dir, scale));
	};
	if (kind === 'bomb' || kind === 'frost') {
		const p = goal ? point(origin, angle(origin, goal), Math.min(194, distance(origin, goal) * 0.8)) : origin;
		const share = stage && pair[0] === 'prism' ? 0.84 : 1;
		if (kind === 'bomb') {
			const r = (c.bomb ? 144 : 110) * area * share;
			ring(c, p, r * 0.48, 3, true);
			room.after(0.24, () => {
				room.explode({ ...p, r, pdmg: 0, edmg: dmg * 1.25, kind: 0, owner: h, src: { ...c.src, tags: ['fire', 'aoe'] } });
				next(point(p, a, -r * 0.36));
			});
		} else {
			const r = (c.frost ? 108 : 79) * area * share;
			room.fx.push(['frost', h.pid, round(r), round(p.x), round(p.y)]);
			hitCircle(c, p, r, dmg * 0.84, { ...c.src, tags: ['cold', 'aoe'] }, e => chill(c, e));
			next(point(p, a, r * 0.74));
		}
		return;
	}
	const split = kind === 'prism';
	if (shotKind[id]) {
		if (split) forkShot(c, stage, origin, a, scale, goal);
		else {
			const leg = goal && distance(origin, goal) > 24 ? Math.min(225, distance(origin, goal)) : 54;
			shoot(c, origin, goal ? angle(origin, goal) : a, dmg, leg, { back: true });
		}
		return;
	}
	const dir = goal ? angle(h, goal) : a;
	if (id === 'lightning') {
		chain(c, origin, dir, dmg, split, next, goal);
		return;
	}
	for (const side of split ? arms(c.prism) : [0]) {
		const heading = dir + side * 0.81;
		if (id === 'whip') {
			const sweep = split ? (pair[0] === 'sickle' && !goal ? Math.PI : 0)
				: pair[0] === 'prism' ? Math.sin(a - c.a) * (goal ? 0.62 : -0.5) : -0.31;
			const facing = heading + sweep;
			const r = c.L.range * area * (split ? 1.19 : c.sickle ? 1.45 : 1.1);
			room.bladeArc(h, facing, split ? 98 : c.sickle ? 204 : 151, r, dmg, c.src);
			next(point(h, facing, r * 0.77), facing);
		} else if (id === 'orbit') {
			const r = c.L.radius * area * (split ? 1 + side * 0.44 : 0.52);
			const p = point(h, heading, r), width = (split ? 54 : c.sickle ? 98 : 74) * area;
			ring(c, p, width, 1, !split);
			hitCircle(c, p, width, dmg, c.src);
			next(p, heading);
		} else {
			// A bell wave moves with its bearer. A liquid wave flows back to the original pool.
			const home = id === 'aura' ? h : c.well;
			const r = c.L.radius * area;
			const center = goal ? point(origin, angle(origin, goal), Math.min(r, distance(origin, goal) * 0.75)) : origin;
			const p = split ? point(center, heading, 0.83 * r)
				: point(home, angle(home, center), Math.min(r, distance(home, center) * 0.67));
			const radius = r * (split ? 0.92 : c.sickle ? 1.62 : 1.25);
			ring(c, p, radius, id === 'aura' ? 1 : 4, !split);
			hitCircle(c, p, radius, dmg);
			next(split ? p : position(home), heading);
		}
	}
}

function zap(c, from, to, dmg) {
	c.room.fx.push(['zap', round(from.x), round(from.y), round(to.x), round(to.y)]);
	if (to.id && !to.dead) c.room.hurtEnemy(to, dmg, c.h, c.src);
}

function chain(c, p, dir, dmg, split, next, goal) {
	if (!split) {
		// If sickle comes first, retrace the actual chain. After a fork or a burst, close
		// the circuit from that new endpoint through the chosen target to the first one.
		const route = c.pair[0] === 'sickle' ? c.nodes.slice(0, -1).reverse() : [];
		if (goal && goal !== c.target) route.push(goal);
		if (!route.length || route.at(-1) !== c.target) route.push(c.target);
		let from = p;
		for (const to of route) {
			if (distance(from, to) < 14) from = point(to, dir, 74);
			zap(c, from, to, dmg);
			from = to;
		}
		if (c.sickle) {
			// A wider return can also catch a neighbour outside the original circuit.
			const side = c.room.nearestFrom(from, [...c.nodes, ...route], 160);
			if (side) zap(c, from, side, dmg * 0.7);
		}
		next(position(from), dir);
		return;
	}
	const used = [];
	for (const side of arms(c.prism)) {
		const heading = dir + side * 1.15;
		const end = point(p, heading, 144);
		const t = (goal?.id && !side ? goal : null) ?? c.room.nearestFrom(end, used, 167) ?? c.target;
		used.push(t);
		const from = distance(p, t) < 20 ? point(p, heading, 97) : p;
		zap(c, from, t, dmg);
		const branch = c.room.nearestFrom(t, used, 142);
		if (branch) {
			used.push(branch);
			zap(c, t, branch, dmg * 0.72);
		}
		next(position(branch ?? t), heading);
	}
}

function swing(c) {
	const { room, h, L, area, dmg, a, src } = c;
	const r = L.range * area;
	const n = room.bladeArc(h, a, L.arc, r, dmg, src) + room.bladeArc(h, a + Math.PI, stanceBack(h, L.back), r, dmg, src);
	if (n >= BLADE_MEND.hits && room.time >= (h.mendT ?? 0)) {
		h.mendT = room.time + BLADE_MEND.every;
		h.hp = Math.min(h.maxHp, h.hp + BLADE_MEND.hp);
	}
	if (c.pair.length) room.after(0.16, () => property(c, 0, point(h, a, r * 0.72), a, 1));
}

function bell(c) {
	const { room, h, L, area, dmg, a } = c;
	const r = L.radius * area;
	room.fx.push(['apulse', h.pid, round(r)]);
	hitCircle(c, h, r, e => {
		// Holding a target in the native halo for two seconds still raises each beat to ×1.5.
		const key = h.pid + ':aura', prev = e.auraContact?.[key];
		const held = prev && room.time - prev.last <= L.tick + 0.15 ? Math.min(2, prev.held + room.time - prev.last) : 0;
		(e.auraContact ??= {})[key] = { held, last: room.time };
		return dmg * (1 + held * 0.25);
	});
	if (c.pair.length) room.after(0.12, () => property(c, 0, position(h), a, 1));
}

function hammer(c, w) {
	const { room, h, L, area } = c;
	const width = 15 * area, key = h.pid + ':orbit';
	const positions = [];
	for (let i = 0; i < L.count; i++) {
		const r = smithyOrbitRadius(room.time, L.rps, i, L.radius * area, w.smithyOrbit);
		const p = point(h, orbitAngle(room.time, L.rps, i, L.count), r);
		positions.push(p);
		if (room.tickNo % 3 === 0) room.breakAround(p.x, p.y, width, h);
	}
	for (const e of room.grid.query(h.x, h.y, L.radius * area * 1.65 + width + room.maxEnemyR, room.q2)) {
		if (e.dead || e.oh?.[key] > room.time) continue;
		for (const p of positions) {
			if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 > (e.r + width) ** 2) continue;
			(e.oh ??= {})[key] = room.time + L.hitCd * h.mods.cdMul;
			room.hurtEnemy(e, c.dmg, h, c.src);
			if (h.mods.armor > 0) h.guard = Math.min(3, h.guard + 1);
			break;
		}
	}
}

function flask(c) {
	const { room, h, L, target, dmg, area, a } = c;
	const p = c.well = position(target), r = L.radius * area;
	const id = room.nextId++;
	room.fx.push(['lob', id, round(h.x), round(h.y), round(p.x), round(p.y), 0.3, round(room.time * 1000) / 1000, 1]);
	room.after(0.3, () => {
		// Native wet pools enter the usual laboratory cap, elemental reactions and dash rules.
		room.puddles.push({ id, owner: h, ...p, r, dmg, life: L.duration * c.dur, tick: L.tick, t: 0, wet: true, src: c.src });
		c.dmg *= 3;
		property(c, 0, p, a, 1);
	});
}

function storm(c) {
	const { target, L, dmg, room, a } = c;
	zap(c, point(target, -Math.PI / 2, 320), target, dmg);
	const hit = c.nodes = [target];
	let t = target;
	for (let i = 0; i < L.chain + 1; i++) {
		const u = room.nearestFrom(t, hit, 170);
		if (!u) break;
		zap(c, t, u, dmg);
		hit.push(u);
		t = u;
	}
	const p = position(c.pair[0] === 'sickle' ? t : target);
	if (c.pair.length) room.after(0.13, () => property(c, 0, p, a, 1));
}

export function castSmithy(room, h, id, w, dt, damageScale, src) {
	if (id !== HEROES[h.hero].weapon) return false;
	const orbit = id === 'orbit';
	w.t -= dt;
	if (w.t > 0 && !orbit) return true;
	const L = room.levelOf(h, id, w), { pair, stage, technique, temper, mastery } = h.smithy;
	const hot = key => temper === key || (mastery === 'double' && pair.includes(key));
	const n = room.heroes.size - 1;
	const late = Math.min(1, Math.max(0, (room.nt - 180) / 390));
	const crowd = 1 + (waves[n] - 1) * late;
	const smithy = { boss: boss[n] * duel[id] / crowd, lord: lord[n] * duel[id] / crowd };
	const c = {
		room, h, id, L, pair, technique, prism: hot('prism'), sickle: hot('sickle'), frost: hot('frost'), bomb: hot('bomb'),
		area: h.mods.areaMul, dur: h.mods.durMul, src: { ...src, smithy },
		dmg: L.dmg * h.mods.dmgMul * damageScale * power[stage] * strength[id] * crowd,
	};
	if (orbit && w.anvilT > room.time) c.dmg *= 1.6;
	if (w.t <= 0) {
		const t = aim(c);
		if (!t && !orbit && id !== 'aura' && id !== 'whip') { w.t = 0.1; return true; }
		if (mastery === 'reverse') {
			if (w.reverse) c.pair = [pair[1], pair[0]];
			w.reverse = !w.reverse;
		}
		c.start = position(h);
		c.target = t;
		c.a = t ? angle(h, t) : Math.atan2(h.fy, h.fx);
		w.t = (L.cd ?? L.tick ?? 1 / L.rps) * h.mods.cdMul;
		if (id === 'spear' && pair.length) w.t *= 0.78;
		if (orbit) {
			w.smithyOrbit = smithyOrbitCode(c.pair, c.prism, c.sickle);
			if (h.verb.reforge) {
				h.verb.reforge = 0;
				h.verb.stats.reforged = (h.verb.stats.reforged ?? 0) + 1;
				w.anvilT = room.time + 1 / L.rps;
				c.dmg *= 1.6;
				ring(c, h, L.radius * c.area, 3);
			}
			if (c.pair.length) property(c, 0, point(h, c.a, L.radius * c.area), c.a, 1);
		} else if (id === 'aura') bell(c);
		else if (id === 'whip') swing(c);
		else if (id === 'lightning') storm(c);
		else if (id === 'flask') flask(c);
		else missiles(c);
	}
	if (orbit) hammer(c, w);
	return true;
}
