// #672. A cast snapshots its gear and source. Only a native attack can leave an
// anchor, start a return or copy itself. Secondary strikes can still light powder.
import { armRicochet, knifeSlot } from './ranger-path.js';
import { ENEMIES, FORGE_BOSS_DAMAGE, HEROES, PLAYER_IFRAMES, TICK_HZ } from '../public/shared/content.js';
import { GUARD, specs, HAMMER_REACH } from '../public/shared/arsenal.js';
import { castCdMul, fullChase } from './hero-verbs.js';
import { angle, position, point, round, distance, shotKind, ring, hitCircle, spearKick, zap } from './smithy-native.js';
import { castLamp, count, effectSource, inheritOrigin, lampPower, later, tickBarbs, usable } from './arsenal-effects.js';

import { recordBossAttack } from './boss-items.js';
import { mountRow } from './evo-puppet.js';
import * as ranger from './evo-ranger.js';
import * as witch from './evo-witch.js';
import * as spearmaiden from './evo-spearmaiden.js';
import { chainStrike, shapedStorm, stormRoutes } from './chain-storm.js';
import * as stormcaller from './evo-stormcaller.js';
import { brewRanks, brewVolley } from './alchemist-paths.js';
import * as alchemist from './evo-alchemist.js';
import { loosen } from './evo-alchemist-glass.js';
import * as knight from './evo-knight.js';
import * as smith from './evo-smith.js';
import * as herald from './evo-herald.js';

// Each native weapon can override its aim/cast and own a short-lived state.
// Shared strikes retain the launch-time gear, including flag and spring copies.
const weapons = { knight, alchemist, stormcaller, spearmaiden, witch, ranger, smith, herald };
const api = { fire, whirlSides, missile, sourceFor, lineStrike, fromImpact, radial, nearLine, edge, targetFor, afterStorm };

const lane = [1, 1.14, 1.45, 1.78, 2.1, 2.36, 2.63, 2.9];
const lord = [2.13, 2.05, 2.6, 3.2, 3.4, 3.45, 3.4, 3.35];

// Fixed protection against wave contacts and shots. The Lord, elite hazards
// and map events keep their own damage. Never scales with level.
// Solo and group waves have different damage curves. Use the current
// party size, never the number of survivors or which allies they picked.
const packTaken = {
	stormcaller: [0.6, 0.54],
	witch: [0.67, 0.6],
	ranger: [0.67, 0.6],
	alchemist: [0.67, 0.6],
	spearmaiden: [0.85, 0.77],
};
export function arsenalIncoming(hero, from, players) {
	const taken = packTaken[hero]?.[players > 1 ? 1 : 0];
	if (!taken || typeof from !== 'string') return 1;
	const enemy = ENEMIES[from.split(':', 1)[0]];
	// Small parties lose ranged heroes to intermediate bosses. This replaces
	// the wave modifier for these hits, so protection never stacks.
	if (players >= 2 && players <= 4 && enemy?.boss && enemy.bk !== 'lord') return 0.85;
	return enemy && !enemy.boss ? taken : 1;
}

// Wave HP previously assumed all of the automatic v94 attack bonuses. Keep
// the opening wave intact, and scale later spawns without changing hero stats.
export function arsenalPackHp(nt, players) {
	const late = Math.min(1, Math.max(0, (nt - 140) / 540));
	return 1 - late * [0.46, 0.48, 0.48, 0.4, 0.31, 0.24, 0.19, 0.14][players - 1];
}
// Each group gets a fixed coefficient, with separate budgets for packs and bosses.
// No multiplier depends on time, earned levels or the number of items.
function build(room, h, source, scale = 1) {
	const id = h.startWeapon,
		b = h.arsenal;
	const s = (h.arsenalState ??= {
		old: position(h),
		spent: 0,
		stored: 0,
		guard: 0,
		casts: 0,
		still: 0,
		lines: [],
		needles: [],
		flint: 0,
	});
	if (s.gear !== b) {
		if (!s.gear?.flag && b.flag) {
			s.still = 0;
			s.placed = false;
		}
		s.gear = b;
		s.k = specs(h.hero, b);
	}
	const k = s.k,
		n = room.heroes.size - 1;
	const lamp = lampPower(h);
	const factor = h.mods.dmgMul * scale * lane[n] * lamp;
	const src = {
		...source,
		...(lamp > 1 ? { lampBoost: true } : {}),
		smithy: {
			// Four-player waves can bury ranged attacks under the mob count.
			// Keep the extra clear off both boss budgets.
			pack: (id === 'lightning' ? 1.35 : 1) * (n === 3 && packTaken[h.hero] ? 1.35 : 1),
			boss: FORGE_BOSS_DAMAGE[n] / lane[n],
			lord: (lord[n] / lane[n]) * (n === 0 && id === 'aura' ? 1.25 : 1),
		},
	};
	if (h.mods.pathPackMul) src.smithy.pack *= h.mods.pathPackMul;
	if (h.mods.pathBossMul) {
		src.smithy.boss *= h.mods.pathBossMul;
		src.smithy.lord *= h.mods.pathBossMul;
	}
	const area = k.area * h.mods.areaMul * lamp,
		power = k.harm * factor;
	if (h.smithy?.paths || h.bossItems?.ids?.includes('lamp')) {
		src.emberPower = power;
		src.emberArea = area;
	}
	if (!src.echo) {
		h.arsenalLamp = lamp;
		h.arsenalPower = power;
		h.arsenalArea = area;
	}
	return { room, h, id, s, b, lamp, k: lamp === 1 ? k : { ...k, range:k.range * lamp }, src, area, power, base: k.power * factor };
}
const passive = (room, h) => build(room, h, room.srcOf(h.startWeapon));
export function nativeItemStrike(room, h) {
	const { power, src } = passive(room, h);
	return { power, src: inheritOrigin({ raw: true, weapon: 'ward', tags: [], bossItem: true, smithy: src.smithy }, src) };
}
const side = (a, p, e) => (p.x - a.x) * (e.y - a.y) - (p.y - a.y) * (e.x - a.x);
const along = (a, p, e) =>
	((e.x - a.x) * (p.x - a.x) + (e.y - a.y) * (p.y - a.y)) / Math.max(0.0001, (p.x - a.x) ** 2 + (p.y - a.y) ** 2);
function edge(a, p, e) {
	const u = Math.max(0, Math.min(1, along(a, p, e)));
	return Math.hypot(e.x - a.x - u * (p.x - a.x), e.y - a.y - u * (p.y - a.y));
}
function nearLine(room, a, p, pad) {
	// Avoid a quadratic scan of empty grid cells when a player leaves a flag far behind.
	const len = distance(a, p);
	if (len > 960) return room.enemies.slice();
	return room.grid.query((a.x + p.x) / 2, (a.y + p.y) / 2, len / 2 + room.maxEnemyR + pad, []);
}
function wire(room, p, q, cut) {
	room.fx.push(['wire', round(p.x), round(p.y), round(q.x), round(q.y), Number(cut)]);
}

// #710. A standing thread is state, see threadRow(). Events only sound: 0, just strung, 1, it cut someone.
function twang(room, x, y, cut) {
	room.fx.push(['thread', round(x), round(y), cut]);
}

function sourceFor(c, first) {
	const { b, area, base, power, src } = c;
	return { ...src, arsenalHit: { b, area, base, power, onFirst: first, own: c.own } };
}

function radial(c, spot, r, power, reason, color) {
	ring(c, spot, r, color);
	const src = effectSource(c.src, reason);
	src.emberPower = c.power;
	hitCircle(c, spot, r, power, src);
	count(c.h, reason);
}

function lineStrike(c, from, to, r, dmg) {
	const src = sourceFor(c);
	wire(c.room, from, to, true);
	for (const e of nearLine(c.room, from, to, r)) {
		if (!e.dead && edge(from, to, e) < e.r + r) c.room.hurtEnemy(e, dmg, c.h, src);
	}
	count(c.h, 'special');
}

function strand(at, h, lamp, until = Infinity) {
	return { ...position(at), from: position(h), old: position(h), lamp, until, hit: new Set(), armed: false };
}

function fromImpact(c, e) {
	const { room, h, b, s, area, kind, p, a, power, mul } = c;
	const at = position(e);
	weapons[h.hero]?.impact?.(c, e, api);
	if (kind === 'main') {
		if (b.cord && distance(at, h) >= 10) {
			s.lines.push(strand(at, h, c.lamp, room.time + c.k.coil));
			if (s.lines.length > b.cord) s.lines.shift();
			twang(room, at.x, at.y, 0);
		}
		if (b.scythe)
			later(c, 0.31, () => {
				// Starts on the first victim, never when the weapon reaches its owner.
				const dir = angle(at, h),
					r = (b.scythe === 2 ? 19 : 10) * area;
				const src = sourceFor(c);
				const shot = room.addProjectile(
					h,
					'sickle',
					dir,
					635,
					power * (b.scythe === 2 ? 0.75 : 0.5),
					Infinity,
					1.95,
					null,
					0.001,
					{ ...at, r, src }
				);
				shot.spool = !!b.spool;
				count(h, 'scythe');
			});
	}
	if (b.special && c.id === 'spear') {
		const cross = a + Math.PI / 2;
		later(c, 0.115, () =>
			lineStrike(c, point(at, cross, -95 * area), point(at, cross, 95 * area), 9 * area, power * mul * 0.67)
		);
	}
	if (c.id === 'bolt') {
		const r = 44 * area;
		ring(c, at, r, 0);
		hitCircle(c, at, r, other => (other === e ? 0 : power * mul * 0.5), effectSource(c.src, 'flare'));
		if (b.special) {
			const used = [e],
				src = sourceFor(c);
			let from = e;
			for (let i = 0; i < 2; i++) {
				const to = room.nearestFrom(from, used, 131 * area);
				if (!to) break;
				used.push(to);
				zap({ ...c, src }, from, to, power * mul * 0.5);
				from = to;
				count(h, 'special');
			}
		}
	}
}

function missile(c, start, dir, mul, primary) {
	const { room, h, id, b, s, area, range } = c;
	const rank = id === 'knives' && h.smithy?.paths?.ricochet;
	if (rank && !knifeSlot(room, h)) return null;
	const spear = id === 'spear',
		bolt = id === 'bolt';
	const speed = spear ? 700 : bolt ? 453 : 600;
	const src = sourceFor(c, e => fromImpact({ ...c, a: dir, mul, kind: primary ? c.kind : 'side' }, e));
	const r = (spear ? 10 : bolt ? 9 : 5) * area;
	const shot = room.addProjectile(
		h,
		shotKind[id],
		dir,
		speed,
		c.power * mul,
		spear ? Infinity : 1,
		range / speed + (bolt ? 0.31 : 1 / TICK_HZ),
		bolt ? c.target : null,
		0,
		{ ...start, src, r }
	);
	if (spear)
		shot.onHit = (q, e) => {
			if (!e.dead) spearKick({ ...c, L: { kb: 40 } }, q, e);
		};
	if (id === 'knives' && b.special && c.kind === 'main') {
		const lodge = q => {
			if (s.needles.length >= 24) s.needles.shift();
			s.needles.push({ ...position(q), from: start, lamp: c.lamp, a: dir, until: room.time + 3 });
		};
		shot.onEnd = lodge;
		shot.onHit = lodge;
	}
	if (rank) armRicochet(room, shot, rank, area);
	return shot;
}

function storm(c, src) {
	const { room, target, p, power, mul, area } = c;
	if (shapedStorm(c.h.smithy?.paths) || c.kind === 'path') {
		const end = chainStrike(c, src, stormRoutes(c));
		if (end) afterStorm(c, end);
		return;
	}
	const visited = [];
	let next = target,
		prev = p;
	for (let j = 0; j < 3 && next; j++) {
		visited.push(next);
		zap({ ...c, src }, prev, next, power * mul);
		prev = position(next);
		next = room.nearestFrom(prev, visited, 116 * area);
	}
	if (c.h.bossItems?.ids.includes('pipes')) c.chain = visited.map(e => e.id);
	afterStorm(c, prev);
}

// What the attack cards add where the lightning went out.
function afterStorm(c, end) {
	const { h, target, b, power, mul, area } = c;
	if (b.teeth)
		later(c, 0.2, () => {
			if (target.dead) return;
			zap({ ...c, src: sourceFor(c) }, end, target, power * mul * 0.7);
			count(h, 'teeth');
		});
	if (b.special) later(c, 0.4, () => radial(c, end, 59 * area, power * mul * 0.74, 'special', 0));
}

function flask(c, spot, small) {
	const { room, h, b, p, area, power, mul } = c;
	const r = (small ? 37 : 51) * area,
		dmg = power * mul * (small ? 0.5 : 1);
	const id = room.nextId++, dose = alchemist.pour(c, small);
	const appearance = dose?.charge ? (dose.charge.gold ? 2 : 1) : 0;
	room.fx.push(['lob', id, round(p.x), round(p.y), round(spot.x), round(spot.y), 0.24, round(room.time * 1000) / 1000, 4 + appearance]);
	later(c, 0.24, () => {
		const src = sourceFor(c, small ? null : e => fromImpact(c, e));
		hitCircle(c, spot, r, dmg, src);
		// One contact on the first tick per victim per pool. Overlapping pools do
		// not multiply periodic damage and disappearing pools cannot explode twice.
		const wet = sourceFor(c);
		const z = room.addPatch(h, spot.x, spot.y, r, 1.65, dmg * 0.29, 0.43, effectSource(c.src, 'potion'), 0, 'mixture', 15, {
			wet: true,
			slow: 0.18,
			zk: 5 + appearance,
			firstTick: { src: wet, seen: new Set() },
		});
		z.t = z.tick;
		alchemist.land(c, dose, z, dmg);
		if (b.special) z.onEmpty = () => radial(c, spot, r, dmg, 'special', 3);
	});
}

// Reach of the weapons that count the body of a target. 0 for those aiming at its centre.
function bodyReach(c, range) {
	const { id, b, area, h } = c;
	if (id === 'whip') return knight.targetReach(c, range);
	if (id === 'aura') return range + [0, 78, 158, 158][h?.smithy?.paths?.greatBell ?? 0] + 24 * (area - 1) + (b.teeth ? 76 * area : 0);
	if (id === 'orbit') return range + HAMMER_REACH + (h?.smithy?.paths?.longChain ? 119 : 0);
	return 0;
}

// #676. The answer for the HUD: would targetFor find anyone from here? It has the same limits, but
// chooses nobody and touches neither the shared scratch arrays nor the RNG, so asking changes nothing.
function hasTarget(c, p, range) {
	const { id, room } = c,
		reach = bodyReach(c, range),
		heavy = id === 'spear' || id === 'lightning';
	// densestPoints takes the nearest enemies from the live list. An invasion can arrive after rebuildGrid.
	if (id === 'flask') return room.nearestEnemies(p.x, p.y, 1, range).length > 0;
	return room.grid.query(p.x, p.y, (reach || range) + room.maxEnemyR, []).some(e => {
		if (e.dead) return false;
		if (reach) return distance(p, e) <= reach + (id === 'aura' ? e.r * 0.5 : e.r);
		const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
		return d < range * range || (heavy && d === range * range && !!(e.boss || e.elite));
	});
}

// Aim using the same edge as the actual swing, bell or hammer. Large targets
// (especially the Lord) can be hit well before their centre enters the circle.
function targetFor(c, p, range) {
	const reach = bodyReach(c, range);
	if (reach) {
		const { id, room } = c;
		let nearest = null,
			best = Infinity;
		for (const e of room.grid.query(p.x, p.y, reach + room.maxEnemyR, [])) {
			if (e.dead) continue;
			const d = distance(p, e) + (e.hold?.debt ? 1000 : 0); // a body on a lace is the last target
			if (d < best && d <= reach + (e.hold?.debt ? 1000 : 0) + (id === 'aura' ? e.r * 0.5 : e.r)) {
				nearest = e;
				best = d;
			}
		}
		return nearest;
	}
	if (c.id === 'flask') return c.room.densestPoints(p, 1, range)[0];
	if (c.id === 'spear' || c.id === 'lightning') {
		const best = c.room.toughest(p, range);
		if (best?.boss || best?.elite) return best;
	}
	return c.room.nearestFrom(p, [], range);
}

function aim(c, p, kind, range) {
	const target = weapons[c.h.hero]?.aim?.(c, p, kind, range, api);
	// Занятое оружие, установленный колокол и копии атак завершают свой приём.
	if (kind === 'main' && target !== null && c.id !== 'aura' && !target?.boss) {
		const reach = bodyReach(c, range);
		let nearest = null, best = Infinity;
		for (const boss of c.room.bosses) {
			if (boss.dead || !boss.focusTarget) continue;
			const d = distance(p, boss);
			if (d < best && (reach ? d <= reach + boss.r : d < range)) {
				nearest = boss;
				best = d;
			}
		}
		if (nearest) return nearest;
	}
	return target === undefined ? targetFor(c, p, range) : target;
}

function fire(model, from, kind, mul = 1) {
	const { room, h, id, k, b, s } = model;
	const p = position(from),
		range = k.range + (kind === 'flag' ? 23 * (b.silk || 0) : 0);
	if (s !== h.arsenalState || !usable(room, h)) return false;
	const target = aim(model, p, kind, range);
	if (!target) return false;
	const a = angle(p, target);
	const c = { ...model, p, a, kind, mul, range, target };
	const src = sourceFor(c, e => fromImpact(c, e));
	count(h, kind);
	if (kind === 'main') {
		if (b.shutter && ++s.casts % (6 - b.shutter) === 0) later(c, 0.2, () => fire(c, p, 'shutter', 0.74));
		if (activeFlag(c)) {
			const at = position(s.flag);
			later(c, 0.09, () => fire(c, at, 'flag', 0.45 + (b.flag - 1) * 0.18));
		}
	}
	if (weapons[h.hero]?.fire?.(c, src, api)) {
		if (kind === 'main') recordBossAttack(c);
		return true;
	}
	switch (id) {
		case 'spear':
			if (b.teeth) {
				for (const j of [-1, 1]) missile(c, point(p, a + Math.PI / 2, 13 * j), a - j * 0.042, mul * 0.68, j < 0);
			} else missile(c, p, a, mul, true);
			break;
		case 'knives': {
			const sides = b.teeth ? 2 : 1;
			for (let j = -sides; j <= sides; j++) missile(c, p, a + j * 0.22, mul * (b.teeth ? 0.78 : 1), j === 0);
			break;
		}
		case 'bolt':
			if (b.teeth) {
				for (const j of [-1, 1]) missile(c, point(p, a + Math.PI / 2, j * 19), a + j * 0.25, mul * 0.67, j < 0);
			} else missile(c, p, a, mul, true);
			break;
		case 'lightning':
			storm(c, src);
			break;
		case 'flask': {
			const spot = position(target);
			const ranks = brewRanks(h);
			if (ranks) {
				const dose = alchemist.pour(c, false);
				brewVolley(c, spot, ranks, c.power * mul, {
					hit: src, first: sourceFor(c), appearance: dose?.charge ? (dose.charge.gold ? 2 : 1) : 0,
					landed: z => alchemist.land(c, dose, z, c.power * mul),
				});
				break;
			}
			flask(c, spot, false);
			if (b.teeth) for (const j of [-1, 1]) flask(c, point(spot, a + Math.PI / 2, 58 * j), true);
			break;
		}
	}
	if (kind === 'main') recordBossAttack(c);
	return true;
}

// Отделившиеся плечи коромысла идут по направлению уже начатого броска.
function whirlSides(c, target) {
	const cast = { ...c, p: position(c.h), target, a: angle(c.h, target), kind: 'whirlSides', range: c.k.range, mul: 1 };
	smith.fire(cast, sourceFor(cast), api);
}

// Тень воспроизводит обычное движение оружия из сохранённой точки.
// Урон помечен источником предмета, у такого удара нет обратного вызова попадания.
export function replayMelee(room, h, attack, src) {
	const model = passive(room,h);
	const c = { ...model, ...attack, room, h, b:{ teeth:attack.teeth }, kind:'face', mul:.35, src };
	return weapons[h.hero].fire(c,src,{ ...api, sourceFor:() => src });
}

function activeFlag(c) {
	return c.b.flag && c.s.flag && distance(c.h, c.s.flag) >= c.k.link;
}

// Compare once with the same tolerance for the weapon and the witch's double.
export function arsenalReady(t, dt) {
	return t - dt <= 1e-9;
}

export function castArsenal(room, h, id, w, dt, scale, source) {
	if (id !== HEROES[h.hero].weapon) return false;
	if (!arsenalReady(w.t, dt)) {
		w.t -= dt;
		return true;
	}
	const carry = w.t > 0 ? Math.max(0, dt - w.t) : 0;
	const c = build(room, h, source, scale);
	if (id === 'orbit') {
		if (h.verb.reforge) {
			h.verb.reforge = 0;
			h.verb.stats.reforged = (h.verb.stats.reforged ?? 0) + 1;
			w.anvilT = room.time + 1.5;
		}
		if (w.anvilT > room.time) c.power *= 1.6;
	}
	let cast = fire(c, h, source.echo ? 'echo' : 'main');
	if (!cast && !source.echo && activeFlag(c)) cast = fire(c, c.s.flag, 'flag', 0.45 + (c.b.flag - 1) * 0.18);
	// Preserve the fractional tick across consecutive shots. An empty field
	// polls for targets, never banks attacks while waiting for one.
	w.t = cast ? (c.k.tempo * h.mods.cdMul * castCdMul(room, h, id)) / c.k.rate - carry : 0.08;
	return true;
}

function cut(c, line, flag) {
	c = castLamp(c, line.lamp);
	const { room, h, b, area, power, s } = c;
	const before = line.old;
	const armedNow = !line.armed && (flag || Math.abs(side(line, line.from, h)) / Math.max(1, distance(line, line.from)) >= 22);
	if (armedNow) line.armed = true;
	let cut = false;
	if (line.armed && (flag || armedNow || distance(before, h) > 0.02)) {
		const width = 4 * area;
		const src = sourceFor(c);
		const dmg = power * (flag ? 0.72 : 0.94 + 0.22 * (b.cordWeight || 0));
		for (const e of nearLine(room, line, h, width + Math.min(190, distance(before, h)))) {
			if (e.dead || line.hit.has(e.id)) continue;
			// A swept segment covers only the triangle between its two positions.
			// A zero-length previous segment cannot cut across the whole screen.
			const turn = side(line, before, h);
			const crossed =
				Math.abs(turn) > 1e-6 &&
				side(line, before, e) * turn >= 0 &&
				side(before, h, e) * turn >= 0 &&
				side(h, line, e) * turn >= 0;
			if (!crossed && edge(line, h, e) > e.r + width && (!armedNow || flag || edge(line, line.from, e) > e.r + width))
				continue;
			if (!(room.hurtEnemy(e, dmg, h, src) > 0)) continue;
			line.hit.add(e.id);
			cut = true;
			count(h, flag ? 'two' : 'cord');
			// The hexagon around the hero shows a ready shield. A ring of this size belongs to the volley.
			if (flag && s.guard < GUARD) s.guard++;
			else if (!flag && b.spindle && line.hit.size === 1) {
				later(c, 0.1, () => fire(c, line, 'spindle', 0.58));
			}
		}
	}
	if (cut) twang(room, (line.x + h.x) / 2, (line.y + h.y) / 2, 1);
	line.old = position(h);
}

function release(c) {
	const { h, s, k, b } = c;
	if (!s.stored || !aim(c, h, 'spring', k.range)) return;
	const qty = s.stored,
		at = position(h),
		from = s.loadedAt;
	s.spent = 0;
	s.stored = 0;
	s.loadedAt = null;
	ring(c, h, 44, 1);
	count(h, 'release');
	for (let i = 0; i < qty; i++) later(c, 0.115 * i, () => fire(c, at, 'spring', 0.77));
	if (b.double && qty === k.cap && from) later(c, 0.14, () => fire(c, from, 'double', 0.95));
}

function plant(c) {
	c.s.flag = strand(c.h, c.h, c.lamp);
	c.s.placed = true;
	ring(c, c.h, 32, 1);
	if (c.b.two) twang(c.room, c.h.x, c.h.y, 0);
	count(c.h, 'plant');
}

function movement(c, dt) {
	const { h, s, b, k } = c,
		old = s.old,
		len = distance(old, h);
	// Only accepted player movement can wind the spring. Ignore a spawn, a
	// respawn or the finale teleport. Normally two 30 Hz steps share a 15 Hz input.
	s.old = position(h);
	if (len > 120) {
		s.lines = [];
		s.flag = null;
		s.still = 0;
		s.placed = false;
		s.vx = s.vy = 0;
		return;
	}
	if (len > 0.01) {
		const vx = (h.x - old.x) / len,
			vy = (h.y - old.y) / len;
		if (b.stop && s.stored && s.vx * vx + s.vy * vy < -0.55) release(c);
		s.vx = vx;
		s.vy = vy;
		s.still = 0;
		s.placed = false;
		if (b.spring && s.stored < k.cap) {
			s.loadedAt ??= old;
			s.spent += len;
			while (s.spent >= k.wind && s.stored < k.cap) {
				s.stored++;
				s.spent -= k.wind;
			}
			if (s.stored === k.cap) s.spent = 0;
		}
	} else {
		s.still += dt;
		if (b.spring && s.stored && s.still + 1e-8 >= 0.2) release(c);
		if (b.flag && !s.placed && s.still + 1e-8 >= 0.6) plant(c);
	}
}

export function tickArsenal(room, dt) {
	if (room.glass?.size) loosen(room); // #758
	for (const h of room.heroes.values()) {
		if (!h.arsenal) continue;
		if (!usable(room, h)) {
			h.arsenalState = null;
			if (h.hero === 'knight' && h.verb) h.verb.riposte = false;
			h.arsenalBarbs?.clear();
			continue;
		}
		const c = passive(room, h),
			{ s, b } = c;
		const old = s.old;
		movement(c, dt);
		weapons[h.hero]?.step?.(c, dt, old, api);
		if (s.needles.length) {
			s.needles = s.needles.filter(q => {
				if (q.until <= room.time) return false;
				const lateral = Math.abs((h.x - q.from.x) * Math.sin(q.a) - (h.y - q.from.y) * Math.cos(q.a));
				if (lateral < 46) return true;
				const cast = castLamp(c, q.lamp);
				const target = room.nearestFrom(q, [], cast.k.range);
				if (!target) return true;
				const dir = angle(q, target);
				missile({ ...cast, p: q, a: dir, range: cast.k.range, kind: 'needle', target }, q, dir, 0.64, false);
				count(h, 'needle');
				return false;
			});
		}
		if (s.lines.length) {
			s.lines = s.lines.filter(a => a.until > room.time);
			for (const a of s.lines) cut(c, a, false);
		}
		if (b.two && s.flag) {
			if (activeFlag(c)) cut(c, s.flag, true);
			else s.flag.old = position(h);
		}
		tickBarbs(room, h);
	}
}

// #687. A move that eats enemy shots says where and when, on the shot's own clock:
// shot(room, h, shot, radius, start, step, ox, oy) => { at, resolve() } or null. The shot
// flies from (ox, oy) for `step` seconds from `start`. resolve() runs only if nothing
// stopped it earlier, returns whether it is really gone.
export function shotImpacts(room, shot, radius, start, step, ox, oy, events) {
	for (const h of room.heroes.values()) {
		const cut = weapons[h.hero]?.shot;
		if (!cut || !usable(room, h)) continue;
		const hit = cut(room, h, shot, radius, start, step, ox, oy);
		if (hit) events.push({ resolve: () => true, ...hit, s: shot, h, id: shot.id, kind: -2 });
	}
}

export function afterVerbDash(room, h, cast) {
	weapons[h.hero]?.dash?.(room, h, h.smithy?.paths ? cast : undefined);
}

export function arsenalDash(room, h) {
	const c = passive(room, h),
		b = c.b;
	if (b.spur) fire(c, h, 'spur', 0.20 + 0.15 * b.spur);
	if (b.buckle) {
		plant(c);
		fire(c, h, 'buckle', 0.35);
	}
	return c;
}

export function arsenalGem(room, h, g) {
	if (!h.arsenal.flint || !usable(room, h)) return;
	const c = passive(room, h),
		{ s, b } = c;
	if (++s.flint < 5 - b.flint) return;
	s.flint = 0;
	const start = g.from ?? position(g);
	// Firing synchronously here could insert a new gem during array compaction.
	later(c, 0, () => fire(c, start, 'flint', 1));
}

export function sweepGems(room, shot, before) {
	const h = shot.owner;
	if (!usable(room, h)) return;
	for (const g of room.gems) {
		if (g.caught || edge(before, shot, g) > shot.r + 12) continue;
		g.caught = h;
	}
}

export function blockWithLine(room, h) {
	const s = h.arsenalState;
	if (!h.arsenal?.two || s?.guard !== GUARD) return false;
	s.guard = 0;
	h.iframes = Math.max(h.iframes, PLAYER_IFRAMES);
	count(h, 'blocks');
	// Closes inward, so losing the shield never looks like an expanding volley.
	ring({ room }, h, 45, 0, true);
	return true;
}

// #676. Bits: 1, a stop now would release the spring; 2, the chase is exactly full (its gauge is rounded).
function readyBits(room, h, s) {
	let bits = h.verb && fullChase(h) ? 2 : 0;
	if (s?.gear.spring && s.stored) {
		const c = { room, h, id: h.startWeapon, b: s.gear, area: s.k.area * h.mods.areaMul };
		if (hasTarget(c, h, s.k.range)) bits |= 1;
	}
	return bits;
}

// #710. Every thread that hangs right now: [1 when a string runs to the flag, then x, y of each cord].
// The other end is the hero, so the row changes only when a thread appears or goes.
function threadRow(s) {
	const string = s.gear.two && s.flag ? 1 : 0;
	return string || s.lines.length ? [string, ...s.lines.flatMap(q => [round(q.x), round(q.y)])] : null;
}

// [stored, guard, flag state, flag x, flag y] and an optional tail: lodged knives or 0, ready bits,
// server time of the next planting. The time stays the same for the whole stop, so the row is not resent
// each snapshot. Gaps between two position packets are shorter than 0.1 s and must not announce a stop.
export function arsenalRow(h, room = null) {
	const s = h.arsenalState,
		f = s?.flag;
	const row = [s?.stored || 0, s?.guard || 0, f ? (distance(h, f) >= s.k.link ? 2 : 1) : 0, round(f?.x ?? 0), round(f?.y ?? 0)];
	const live = room && usable(room, h);
	const bits = live ? readyBits(room, h, s) : 0;
	const plantAt = live && s?.gear.flag && !s.placed && s.still + 1e-8 >= 0.1 ? round((room.time + 0.6 - s.still) * 100) / 100 : 0;
	// Only the ranger has lodged knives. Send compact stable positions, not projectile objects.
	if (s?.needles.length) row.push(s.needles.map(q => [round(q.x), round(q.y), round(q.a * 100)]));
	else if (bits || plantAt) row.push(0);
	if (bits || plantAt) row.push(bits);
	if (plantAt) row.push(plantAt);
	// Keep the original move at 8. Its HUD, the witch's double and the
	// renderer can still read it when only a different move is active.
	const module = live ? weapons[h.hero] : null;
	const weapon = module?.row?.(h, room);
	const extra = module?.extraRow?.(h, room);
	const ride = live ? mountRow(h, room.time) : null;
	const threads = live && s ? threadRow(s) : null;
	const tail = [weapon, extra, ride, threads];
	while (tail.length && !tail.at(-1)) tail.pop();
	if (tail.length) {
		while (row.length < 8) row.push(0);
		row.push(...tail.map(q => q || 0));
	}
	return row;
}

export function arsenalRadius(h, id) {
	const k = h.arsenalState?.k ?? specs(h.hero, h.arsenal);
	return (id === 'aura' ? k.range + 9 * (k.area - 1) : k.range * 0.78) / 70;
}
