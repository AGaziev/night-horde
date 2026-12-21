import { castArt, paintFlags, MOTION } from '../public/shared/living-enchants.js';
import { mastery, burnHit, burnSplash, fracture, freeze, lightning, staticCharge, venom, instantTicks } from '../public/shared/living-schools.js';
import { HEROES } from '../public/shared/content.js';

export const pos = p => ({ x: p.x, y: p.y });
export const distance2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const available = (room, e) => e && !e.dead && !(e.immuneT > room.time);
// The common case in a full room is an empty centre surrounded by an
// incoming wave. A conservative empty disk avoids thousands of grid scans.
const empty = Object.freeze([]);
export function clearRadius(room, h) {
	if (room.enemies.length < 80 || h.build.pull) { room.liveClear = null; return; }
	let min = Infinity;
	for (const e of room.enemies) if (available(room, e)) min = Math.min(min, distance2(h, e));
	room.liveClear = { x: h.x, y: h.y, r: Math.sqrt(min) - room.maxEnemyR, at: room.time };
}
export function near(room, p, r) {
	const clear = room.liveClear;
	if (clear?.at === room.time && clear.r > r && distance2(clear, p) < (clear.r - r) ** 2) return empty;
	return room.grid.query(p.x, p.y, r + room.maxEnemyR, []);
}

export function nearest(room, p, range, skip) {
	let best, d = range * range;
	for (const e of near(room, p, range)) {
		if (!available(room, e) || skip?.has(e)) continue;
		const l = distance2(e, p);
		if (l <= d) { best = e; d = l; }
	}
	return best;
}

export function fx(root, kind, a, b, r, life = 0.18, count = 1, start = root.room.time, flags = 0, stroke = '') {
	const { room, h } = root;
	const art = paintFlags(root.art ??= castArt(root.b), kind, stroke);
	// Snapshot budget is visual only. Keep at least one sample per kind and
	// accumulate identical fan/return events in the representative geometry.
	if (h.liveFx?.batch !== room.fx) h.liveFx = { batch: room.fx, count: 0, last: Object.create(null) };
	const cache = h.liveFx, prev = cache.last[kind], ms = Math.round(start * 1000);
	if (prev && (cache.count >= 16 || (!flags && (prev[11] & ~MOTION) === art && prev[10] === ms && prev[3] === Math.round(a.x) && prev[4] === Math.round(a.y)
		&& prev[5] === Math.round(b.x) && prev[6] === Math.round(b.y) && prev[7] === Math.round(r)))) {
		prev[9] += count;
		return;
	}
	const row = ['living', h.pid, kind, Math.round(a.x), Math.round(a.y), Math.round(b.x),
		Math.round(b.y), Math.round(r), Math.round(life * 1000), count, ms, flags | art];
	cache.last[kind] = row;
	cache.count++;
	room.fx.push(row);
	return row;
}

export function livingHeal(room, h, amount, leech = false) {
	if (h.st !== 0 || amount <= 0) return 0;
	const actual = Math.min(amount, h.maxHp - h.hp);
	h.hp += actual;
	if (amount > actual && (leech || h.build.bloodshield)) {
		if (h.guardUntil <= room.time) h.guard = 0;
		const maxGuard = 8 + 4 * (h.build.bloodshield || 0);
		h.guard = Math.min(maxGuard, h.guard + (amount - actual));
		h.guardUntil = room.time + 5;
	}
	return actual;
}

export function deal(root, e, base, cause, periodic = false) {
	const { h, room, b } = root;
	if (!available(room, e) || base <= 0) return 0;
	const chance = 0.05 + (b.crit || 0) * 0.10 + (periodic ? (b.galvanism || 0) * 0.08 : 0);
	const tiers = Math.floor(chance) + Number(Math.random() < chance % 1);
	let damage = base * (1 + tiers * (1 + (b.ferocity || 0) * 0.30));
	if (b.close && distance2(h, e) < 120 ** 2) damage *= 1 + b.close * 0.2;
	if (b.aim && e === root.toughest) damage *= 1 + b.aim * 0.15;
	if (b.finish) damage *= 1 + b.finish * 0.30 * (1 - e.hp / e.maxHp);
	// Time on the ground or an indefinitely refreshed burn must not compound forever.
	if (b.weight) damage *= 1 + b.weight * (0.08 + 0.10 * Math.min(1.5, room.time - root.at));
	const source = { weapon: HEROES[h.hero].weapon, living: true, cause, crit: tiers > 0, perk: true, react: true, tags: [] };
	const hp = e.hp;
	const amount = room.hurtEnemy(e, damage, h, source);
	if (amount > 0) {
		root.targets.add(e);
		root.damage += Math.min(hp, amount);
		const n = root.targets.size, best = h.livingBest;
		if (!best || n > best.targets || (n === best.targets && root.damage > best.damage))
			h.livingBest = { targets: n, damage: root.damage };
	}
	return tiers;
}

export const areaScale = root => root.g.width / root.g.baseWidth || 1;

function marks(h, e) {
	h.liveMarks ??= new Map();
	let s = h.liveMarks.get(e);
	if (!s) {
		s = { dots: [], charges: [], x: e.x, y: e.y };
		h.liveMarks.set(e, s);
	}
	return s;
}

// A continuation inherits the budget at contact time, independent of the still moving front.
export function inherit(p) {
	return { root: p.root, kind: p.kind, power: p.power, jump: p.jump, ricochet: p.ricochet, back: p.back,
		limited: p.limited, shard: p.shard, returning: p.returning, pass: p.pass, angle: p.angle };
}

function glass(path, e) {
	const { root } = path;
	if (!root.b.glass || path.limited || path.shard) return;
	root.glass ??= new Set();
	if (root.glass.has(e)) return;
	root.glass.add(e);
	root.fan?.(path, e, root.b.glass + (root.b.shards || 0));
}

export function splash(path, p, radius, power, cause) {
	const { root } = path, r = radius * areaScale(root);
	if (!(power > 0)) return;
	fx(root, 'blast', p, p, r);
	for (const e of near(root.room, p, r)) {
		if (!available(root.room, e) || distance2(p, e) > (r + e.r) ** 2) continue;
		deal(root, e, power, cause);
		glass(path, e);
	}
}

function explode(path, e, power, cause) {
	if (path.root.b.fuse && path.pass && !path.pass.done) {
		path.pass.stored += power;
		if (path.limited || path.shard) path.pass.limited = true;
	} else splash(path, e, 60, power, cause);
}

function tickCount(d) {
	return Math.max(0, 1 + Math.floor((d.end - d.next + 1e-8) / d.step));
}

export function reserve(s) {
	let left = 0;
	for (const d of s.dots) left += Math.max(0, tickCount(d) * d.damage - d.spent);
	return left;
}

// Detonation is a debit on upcoming ticks, never another copy of the full status.
export function expireDamage(s, fraction) {
	let total = 0;
	for (const d of s.dots) {
		const debit = Math.max(0, tickCount(d) * d.damage - d.spent) * fraction;
		d.spent += debit;
		total += debit;
	}
	return total;
}

// A burning target flares on the next contact. Multiple nearby flares
// from the same volley can scorch a bystander only once. No new statuses.
function flare(path, e, rank) {
	const { root, power } = path;
	deal(root, e, power * burnHit[rank] / 100, 'flare');
	if (!burnSplash[rank]) return;
	const seen = root.scorched ??= new Set();
	if (seen.has(e)) return;
	seen.add(e);
	const r = 76 * areaScale(root);
	fx(root, 'ember', e, e, r, .28);
	for (const o of near(root.room,e,r)) {
		if (o === e || seen.has(o) || !available(root.room,o) || distance2(e,o) > (r+o.r)**2) continue;
		seen.add(o);
		deal(root, o, power * burnSplash[rank] / 100, 'scorch');
	}
}

function status(path, e, s, type, seconds, damage, movement = 0) {
	const { room, g, b } = path.root;
	const end = room.time + seconds, step = 0.5 / g.clock;
	if (type === 'poison') {
		const rank = path.root.mastery.poison;
		damage *= 1 + venom[rank] / 100;
		if (instantTicks[rank]) {
			deal(path.root, e, damage * instantTicks[rank], 'toxin', true);
			if (!s.bubbleAt || room.time >= s.bubbleAt) {
				fx(path.root, 'toxin', e, e, 23, .36);
				s.bubbleAt = room.time + .32;
			}
		}
	}
	const prev = type !== 'poison' && s.dots.find(d => d.type === type && !d.transferred);
	if (prev) {
		if (type === 'burn') {
			const instant = Math.max(0, tickCount(prev) * prev.damage - prev.spent) * 0.20;
			prev.spent += instant;
			deal(path.root, e, instant, 'ignite');
			if (path.root.mastery.fire) flare(path, e, path.root.mastery.fire);
		}
		prev.end = Math.max(end, prev.end);
		prev.damage = Math.max(damage, prev.damage);
		prev.movement = Math.max(movement, prev.movement);
		prev.path.limited ||= path.limited || path.shard;
		return;
	}
	s.dots.push({ type, damage, step, end, movement, next: room.time + step, spent: 0, ticks: 0,
		path: inherit(path), visited: b.contagion ? new Set([e]) : null });
}

function accept(h, e, d) {
	d.visited.add(e);
	marks(h, e).dots.push({ ...d, transferred: true });
}

function transfer(room, h, e, s) {
	h.liveMarks.delete(e);
	if (!s.dots.some(d => d.visited)) return;
	const candidates = near(room, e, 200).filter(o => available(room, o) && distance2(o, e) <= 200 ** 2)
		.sort((a, b) => distance2(a, e) - distance2(b, e));
	for (const d of s.dots) {
		if (!d.visited || d.end <= room.time || !tickCount(d)) continue;
		let n = 0;
		for (const o of candidates) {
			if (d.visited.has(o)) continue;
			accept(h, o, d);
			if (++n >= d.path.root.b.contagion) break;
		}
		if (!n) (h.liveCarry ??= []).push(d);
	}
}

export function discharge(path, e, power) {
	const { root } = path, { room, b } = root;
	const rank = (root.mastery ??= mastery(b)).shock;
	const branches = 1 + (b.static || 0), reach = (rank >= 2 ? 245 : 165) * areaScale(root);
	const others = near(room, e, reach).filter(o => o !== e && available(room, o) && distance2(e, o) <= reach ** 2)
		.sort((a, c) => distance2(e, a) - distance2(e, c));
	// A lone target already receives its entire discharge below. No other
	// enemy can be reached through the potentially large network of pools.
	const alone = room.enemies.length === 1 && room.enemies[0] === e;
	const network = new Set(alone ? undefined : root.network?.(e));
	network.add(e);
	for (let i = 0; i < Math.min(branches, others.length); i++) network.add(others[i]);
	power *= (1 + (b.conductor || 0) * 0.20) * (1 + lightning[rank] / 100);
	const empty = Math.max(0, branches - others.length);
	for (const o of network) {
		if (!available(room, o)) continue;
		deal(root, o, power * (o === e ? 1 + empty * 0.4 : 0.75), 'discharge');
		fx(root, 'storm', e, o, 7);
		glass(path, o);
	}
}

function charge(path, e, s, power) {
	const q = s.charges, now = path.root.room.time;
	while (q.length && q[0].end <= now) q.shift();
	q.push({ end: now + 3, power, limited: path.limited || path.shard });
	if (q.length === 3) {
		const power = q[0].power + q[1].power + q[2].power;
		const limited = q.some(t => t.limited);
		q.length = 0;
		discharge(limited ? { ...path, limited } : path, e, power);
	}
}

function trigger(path, e, s, crit, marksAllowed) {
	const { b, h } = path.root, p = path.power;
	if (marksAllowed) {
		if (b.tar) {
			s.tar = !s.tar;
			if (s.tar) s.tarLimited = path.limited || path.shard;
			else explode(s.tarLimited ? { ...path, limited: true } : path, e, p * 0.55 * b.tar, 'tar');
		}
		const cold = path.root.mastery.cold;
		if (b.frost || cold) {
			s.frost = !s.frost;
			if (s.frost) s.frostLimited = path.limited || path.shard;
			else {
				if (cold) {
					deal(path.root, e, p * fracture[cold] / 100, 'fracture');
					if (freeze[cold] && !e.boss && !e.champion)
						e.rootT = Math.max(e.rootT || 0, path.root.room.time + freeze[cold]);
					fx(path.root,'ice',e,e,30,.26);
				}
				if (b.frost) splash(s.frostLimited ? { ...path, limited: true } : path, e, 70,
					p * b.frost * (0.45 + 0.15 * (b.permafrost || 0)), 'frost');
			}
		}
		if (b.static) charge(path, e, s, p * staticCharge(b.static) / 100);
		if (b.winding) charge(path, e, s, p * 0.12 * b.winding);
		if (b.conductor && (h.conductorHits = (h.conductorHits || 0) + 1) % 4 === 0)
			discharge(path, e, p * b.conductor * 0.24);
	}
	if (crit && b.galvanism) charge(path, e, s, p * 0.12 * b.galvanism);
}

function dotHit(d, e, s, damage, movement) {
	if (damage <= 1e-10) return;
	const path = d.path;
	const crit = deal(path.root, e, damage, movement ? 'movement' : d.type, true);
	if ((crit && path.root.b.galvanism) || (!movement && path.root.b.repeat)) {
		trigger({ ...path, power: damage }, e, s, crit, !movement && ++d.ticks <= (path.root.b.repeat || 0));
	}
}

export function tickEffects(room, h) {
	if (h.liveCarry?.length) h.liveCarry = h.liveCarry.filter(d => d.end > room.time);
	if (h.liveVein && h.liveVein.at <= room.time) {
		const { root, e, damage } = h.liveVein;
		deal(root, e, damage, 'vein');
		h.liveVein = null;
	}
	if (!h.liveMarks) return;
	for (const [e, s] of h.liveMarks) {
		if (e.dead) { transfer(room, h, e, s); continue; }
		// Enemy motion is measured at simulation ticks. A warp never earns bleed.
		const length = Math.sqrt(distance2(e, s));
		s.x = e.x;
		s.y = e.y;
		let n = 0;
		for (const d of s.dots) {
			if (d.movement && length && length < 160 && !e.dashMotion?.warped && d.end >= room.time)
				dotHit(d, e, s, d.movement * length, true);
			while (!e.dead && d.next <= Math.min(d.end, room.time) + 1e-8) {
				d.next += d.step;
				const used = Math.min(d.spent, d.damage);
				d.spent -= used;
				dotHit(d, e, s, d.damage - used, false);
			}
			if (d.end > room.time + 1e-8) s.dots[n++] = d;
		}
		s.dots.length = n;
		if (e.dead) transfer(room, h, e, s);
	}
}

function addStatuses(path, e, s, critical) {
	const { root, power: p } = path, { room, h, b } = root;
	if (b.detonator && critical && !path.cross) {
		const limited = s.dots.some(d => d.path.limited || d.path.shard);
		const spent = expireDamage(s, b.detonator / (4 + b.detonator));
		explode(limited ? { ...path, limited } : path, e, p * 0.18 * b.detonator + spent, 'detonator');
	}
	trigger(path, e, s, critical, true);
	if (path.cross) return;
	if (b.heat || b.furnace) status(path, e, s, 'burn', 2, p * (0.10 * (b.heat || 0) + 0.06 * (b.furnace || 0)));
	if (b.poison || b.vitriol) {
		// One count per contact, shared by weapon and secondary paths in
		// this volley. Preserve the full native three-knife burst.
		if (e.finLord) root.lordDoses = (root.lordDoses || 0) + 1;
		const dose = e.finLord && root.lordDoses > 3 ? p * .4 : p;
		if (b.poison) status(path, e, s, 'poison', 4, dose * 0.04 * b.poison);
		if (b.vitriol) status(path, e, s, 'poison', 4, dose * 0.027 * b.vitriol * (1 + 0.25 * (b.poison || 0)));
	}
	if (b.bleed || b.repeat) status(path, e, s, 'bleed', (b.bleed ? 3 : 0.5) + 0.5 * (b.repeat || 0),
		p * (0.08 * (b.bleed || 0) + (b.repeat ? 0.04 : 0)), p * 0.0015 * (b.bleed || 0));
	if (h.liveCarry?.length) h.liveCarry = h.liveCarry.filter(d => {
		if (d.visited.has(e)) return true;
		accept(h, e, d);
		return false;
	});
	if (b.contagion && !s.infected) {
		status(path, e, s, 'poison', 4, p * 0.02);
		s.infected = true;
	}
	if (e.dead) transfer(room, h, e, s);
}

export function contact(path, e) {
	const { root } = path, { room, h, b } = root;
	if (!available(room, e)) return;
	root.mastery ??= mastery(b);
	// Copies, shards, turns and the return all belong to one volley.
	// Every new target takes full damage. Later contacts still apply marks,
	// but their doses, explosions and charges inherit the weaker hit too.
	// A shard or patch of ground must not spend a full-strength weapon hit.
	const hits = path.limited || path.shard ? (root.secondaryHits ??= new Map()) : (root.contacts ??= new Map());
	const previous = hits.get(e) || 0;
	hits.set(e, previous + 1);
	if (previous) {
		const focus = path.focus === e ? b.vise || 0 : 0;
		path = { ...path, power: path.power / (1 + previous / ((e.boss ? 2 : 5) + focus)) };
	}
	const p = path.power;
	const critical = deal(root, e, p, path.kind);
	if (!path.cross) root.react?.(path, e, critical);
	const s = marks(h, e);
	if (b.fuse && path.pass && !path.pass.done && !path.cross) path.pass.stored += 0.09 * p * b.fuse;
	addStatuses(path, e, s, critical);
	if (path.cross) return;
	if (b.bloodshield) {
		const old = h.guard * 0.5;
		h.guard -= old;
		if (old > 0) splash(path, e, 65, old * 2 * b.bloodshield, 'shield');
		if (!root.healed) {
			root.healed = true;
			livingHeal(room, h, 1.5 * b.bloodshield);
		}
	}
	if (b.leech && room.time >= (h.leechReady ?? 0)) {
		h.liveLeech = (h.liveLeech || 0) + 1;
		if (h.liveLeech >= 6) {
			h.liveLeech = 0;
			h.leechReady = room.time + 2;
			livingHeal(room, h, 1.5 * b.leech, true);
		}
	}
	if (b.vein) {
		const other = h.liveVein, damage = p * 0.20 * b.vein;
		if (other && !other.e.dead && other.e !== e) {
			deal(other.root, e, other.damage, 'vein');
			deal(root, other.e, damage, 'vein');
			h.liveVein = null;
		} else {
			if (other) deal(other.root, other.e, other.damage, 'vein');
			h.liveVein = { root, e, damage, at: room.time + 0.25 };
		}
	}
}
