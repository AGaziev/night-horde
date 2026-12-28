// #670. One native weapon per hero. A cast fans out, repeats from the original point,
// and/or comes back. Effects belong to contacts, not to an ordered pair of items.
import { BLADE_MEND, HEROES, TICK_HZ } from '../public/shared/content.js';
import { stanceBack } from './hero-verbs.js';
import { makeVolley, forgePass, forgePath } from './forge-effects.js';
import { round, distance, angle, point, position, shotKind, waves, boss, lord, aim, ring, hitCircle, spearKick, zap } from './smithy-native.js';

// Native power and the single-target budget are separate: being good at holding a
// crowd should not buy a second copy of the same bonus in the duel with the Lord.
const strength = { whip: 1.4, bolt: 1.2, knives: .92, aura: 1, orbit: 1.05, lightning: 1.45, flask: 1.42, spear: 1.18 };
const duel = { whip: 1.3, bolt: .87, knives: .84, aura: 1.4, orbit: 1.45, lightning: .84, flask: 1.28, spear: .61 };
// Per-contact power before direct-damage tradeoffs. Slow, heavy attacks and fast native ticks differ.
const effects = { whip: .7, bolt: .85, knives: .75, aura: .62, orbit: .6, lightning: .65, flask: 2, spear: .55 };
const volleyPower = [1, 1, 1, 1.05, 1.12, 1.2, 1.27, 1.4, 1.55];

export const forgeArea = h => h.mods.areaMul * (h.smithy.items?.includes('width') ? 1.35 : 1);

export function forgeHaste(h, t) {
	const idle = h.dash ? 0 : t - h.movedT, items = h.smithy.items;
	return 1 + (items.includes('wheel') ? .75 : 0)
		+ (items.includes('stand') && idle >= .55 ? 1.2 : 0)
		+ (items.includes('boots') ? (idle < .12 ? .9 : -.25) : 0);
}

function missile(c, a, scale, target) {
	const { h, id, L, room, area, origin, back, pass } = c;
	const bolt = id === 'bolt', spear = id === 'spear';
	const reach = Math.max(175, distance(origin, target) + (bolt ? 28 : 76));
	const range = back ? reach : Math.max(reach, spear ? 525 : bolt ? 550 : 420);
	const fly = range / L.speed;
	const r = ((L.width ?? 14) / 2 + (spear ? 5 : 0)) * area;
	const path = {};
	const src = forgePath(c.src, pass, path);
	const p = room.addProjectile(h, shotKind[id], a, L.speed, c.dmg * scale, back || spear ? Infinity : L.pierce,
		back ? fly * 2 + 1.2 : fly + .5 / TICK_HZ, bolt ? target : null, back ? fly : 0, { ...origin, src, r });
	if (back) p.backSrc = forgePath(c.src, back, path);
	if (spear) p.onHit = (shot, e) => { if (!e.dead) spearKick(c, shot, e); };
}

function missiles(c, a, side, used) {
	const { room, target, origin, L, id } = c;
	if (id === 'knives') {
		for (const i of [0, -1, 1]) missile(c, a + i * .21, i ? .68 : 1, target);
	} else if (id === 'bolt') {
		const t = side ? room.nearestFrom(point(origin, a, distance(origin, target)), used, 220) ?? target : target;
		used.push(t);
		missile(c, a, 1, t);
		if (!side && L.count > 1) {
			const other = room.nearestFrom(t, used, 220);
			if (other) { used.push(other); missile(c, angle(origin, other), .78, other); }
		}
	} else missile(c, a, 1, target);
}

// Pick unused neighbours first across all paths. If there is only one enemy,
// all three bolts may still hit it, but only one contact advances the counters.
function storm(c, a, side, used) {
	const { room, target, origin, dmg, L, area, pass, back } = c;
	const start = side ? point(origin, a, distance(origin, target)) : target;
	const first = side ? room.nearestFrom(start, used, 240) ?? target : target;
	const row = [first];
	used.push(first);
	for (let j = 0; j < L.chain + 1; j++) {
		const from = row.at(-1), range = 170 * area;
		const next = room.nearestFrom(from, used, range) ?? room.nearestFrom(from, row, range);
		if (!next) break;
		used.push(next);
		row.push(next);
	}
	const path = {};
	const forward = { ...c, src: forgePath(c.src, pass, path) };
	let prev = point(first, -Math.PI / 2 + side * .6, 300);
	for (const to of row) {
		zap(forward, prev, to, dmg);
		prev = to;
	}
	if (back) room.after(.28, () => {
		const reverse = { ...c, src: forgePath(c.src, back, path) };
		let from = point(row.at(-1), a, 70);
		for (const to of row.reverse()) {
			zap(reverse, from, to, dmg * .81);
			from = to;
		}
	});
}

function flask(c, a, side) {
	const { room, h, area, origin, target, L, pass, back } = c;
	const p = side ? point(origin, a, distance(origin, target)) : position(target);
	const r = L.radius * area, id = room.nextId++, path = {};
	room.fx.push(['lob', id, round(origin.x), round(origin.y), round(p.x), round(p.y), .3, round(room.time * 1000) / 1000, 1]);
	room.after(.3, () => {
		// Native wet pools feed the laboratory. Only the impact can cast a new field.
		const src = forgePath(c.src, pass, path);
		hitCircle(c, p, r, c.dmg * 3, src);
		// Standing in a single pool is one contact. Its ticks keep doing damage.
		// An enemy entering after impact can still pick up its first dose or mark.
		const wet = { ...c.src, perk: true, forgeHit: { pass } };
		room.puddles.push({ id, owner: h, ...p, r, dmg: c.dmg * .75, life: L.duration * h.mods.durMul,
			tick: L.tick, t: L.tick, wet: true, src: wet, tag: 'mixture' });
		if (back) {
			const returnSrc = forgePath(c.src, back, path);
			const shot = room.addProjectile(h, 'bolt', angle(p, h), 515, c.dmg * 3, Infinity, 2, null, .001,
				{ ...p, src: returnSrc, r: 12 * area });
			shot.backSrc = returnSrc;
		}
	});
}

function blade(c, a, origin, src, returning, side) {
	const { room, h, dmg, L, area } = c;
	const r = L.range * area;
	const targets = returning || side ? null : new Set();
	const slash = (angle, arc) => room.bladeArc(h, angle, arc, r, dmg, src, returning ? 1 : 0, null, null, origin, null, targets);
	slash(a, L.arc);
	if (!side) slash(a + Math.PI, stanceBack(h, L.back));
	if (targets && targets.size >= BLADE_MEND.hits && h.st === 0 && room.time >= (h.mendT ?? 0)) {
		h.mendT = room.time + BLADE_MEND.every;
		h.hp = Math.min(h.maxHp, h.hp + BLADE_MEND.hp);
	}
}

function wave(c, a, side) {
	const { h, room, id, dmg, L, area, pass, back, origin } = c;
	const path = {};
	const r = L.radius * area;
	const center = side && id !== 'whip' ? point(origin, c.a + side * Math.PI / 2, r * .83) : origin;
	function sweep(returning) {
		const src = forgePath(c.src, returning ? back : pass, path);
		if (id === 'whip') return blade(c, a, origin, src, returning, side);
		const hammer = id === 'orbit';
		if (id === 'aura' && !returning && !side && !c.repeat) room.fx.push(['apulse', h.pid, round(r)]);
		else ring(c, center, r, hammer ? 3 : 1, returning);
		hitCircle(c, center, r, e => {
			if (hammer) {
				if (distance(center, e) < r * .4 - e.r) return 0;
				if (h.mods.armor > 0) h.guard = Math.min(3, h.guard + 1);
				return dmg;
			}
			const key = h.pid + ':aura', prev = e.auraContact?.[key];
			const held = prev && room.time - prev.last <= L.tick + .15 ? Math.min(2, prev.held + room.time - prev.last) : 0;
			(e.auraContact ??= {})[key] = { held, last: room.time };
			return dmg * (1 + held * .25);
		}, src);
	}
	sweep(false);
	if (back) room.after(.38, () => sweep(true));
}

function fire(c) {
	const { volley, id, a } = c;
	const used = [];
	// The witch's double shares the salvo's contact and anchor budgets, including delayed echoes.
	const leg = c.repeat ? 'repeat' : 'primary';
	const common = c.twins ? (c.twins[leg] ??= {}) : {};
	c.pass = forgePass(volley, common.out ??= new Set());
	c.back = volley.mods.back ? forgePass(volley, common.back ??= new Set()) : null;
	const spread = id === 'knives' ? .44 : id === 'whip' ? .94 : .39;
	for (const side of volley.mods.fan ? [0, -1, 1] : [0]) {
		const dir = a + spread * side;
		if (id === 'lightning') storm(c, dir, side, used);
		else if (id === 'flask') flask(c, dir, side);
		else if (shotKind[id]) missiles(c, dir, side, used);
		else wave(c, dir, side);
	}
}

export function castForgeWeapon(room, h, id, w, dt, damageScale, source, twins) {
	if (id !== HEROES[h.hero].weapon) return false;
	w.t -= dt;
	if (w.t > 0) return true;
	const L = room.levelOf(h, id, w);
	const items = h.smithy.items;
	const area = forgeArea(h);
	const target = aim({ room, h, id, L, area });
	if (!target && !['orbit', 'aura', 'whip'].includes(id)) { w.t = .1; return true; }
	const n = room.heroes.size - 1;
	const late = Math.min(1, Math.max(0, (room.nt - 180) / 390));
	const crowd = 1 + (waves[n] - 1) * late;
	const smithy = { boss: boss[n] * duel[id] / crowd, lord: lord[n] * duel[id] / crowd };
	const src = { ...source, smithy };
	const origin = position(h), a = target ? angle(origin, target) : Math.atan2(h.fy, h.fx);
	const tempo = items.includes('clock') ? Math.max(1, forgeHaste(h, room.time)) : 1;
	let power = L.dmg * h.mods.dmgMul * damageScale * volleyPower[h.smithy.stage] * strength[id] * crowd;
	// Keep the clock in seconds so the existing hero-verb cooldown adjustment remains in force.
	w.t = (L.cd ?? L.tick ?? L.hitCd) * h.mods.cdMul * (id === 'spear' ? .82 : 1);
	if (id === 'orbit') {
		if (h.verb.reforge) {
			h.verb.reforge = 0;
			h.verb.stats.reforged = (h.verb.stats.reforged ?? 0) + 1;
			w.anvilT = room.time + 1 / L.rps;
		}
		if (w.anvilT > room.time) power *= 1.6;
	}
	const volley = makeVolley(src, items, power * effects[id], area, tempo);
	if (twins) volley.anchors = twins.anchors ??= volley.anchors;
	const b = volley.mods;
	const dmg = power * (b.back ? .75 : 1) * (b.fan ? .52 : 1) * (b.wheel ? .5 : 1);
	const cast = { room, h, id, src, L, area, dmg, origin, a, target, volley, twins };
	fire(cast);
	if (b.echo) room.after(.48 / tempo, () => {
		ring(cast, origin, 22, 0);
		fire({ ...cast, dmg: dmg * .5, repeat: true });
	});
	return true;
}
