// #672. Owners never share powder, previous-hit timestamps, hot ash or barbs.
// Only a successful weapon contact can advance a mark. Splash and damage over time
// are terminal damage sources and cannot emit another strike.
import { BLAST_RING } from '../public/shared/arsenal.js';
import { distance, position, round } from './smithy-native.js';

export function usable(room, h) {
	return room.state === 'play' && h.st === 0 && !h.offline && room.heroes.get(h.pid) === h;
}

export function later(c, delay, run) {
	const { room, h } = c;
	room.after(delay, () => {
		if (usable(room, h)) run();
	});
}

// A shot retains the selected ranks and damage multiplier it left with. Do not retain
// the entire room in a monster status: barbs expire independently of future casts.
export function inheritOrigin(source, parent) {
	if (!parent?.lampBoost && !parent?.bossItem) return source;
	return {...source, ...(parent.lampBoost && {lampBoost:true}), ...(parent.bossItem && {bossItem:true})};
}

export function effectSource(src, from) {
	return inheritOrigin({
		weapon: src.weapon, echo: src.echo, perk: true, smithy: src.smithy, tags: [], arsenalEffect: from,
		emberPower: src.emberPower, emberArea: src.emberArea, ...(src.raw && { raw: true }),
	}, src);
}

// У некоторых приёмов остальные ранги пересчитываются при каждом контакте.
// Множитель Лампады у них принадлежит тому броску, который оставил эффект.
export const lampPower = h => 1 + .12 * (h.bossItems?.flames || 0);
export function castLamp(c, lamp = c.lamp) {
	if ((lamp ?? 1) === (c.lamp ?? 1)) return c;
	const factor = lamp / (c.lamp ?? 1);
	return {...c, lamp, power:c.power*factor, base:c.base*factor, area:c.area*factor,
		k:{...c.k, range:c.k?.range*factor}, src:{...c.src, emberPower:c.power*factor, emberArea:c.area*factor, lampBoost:lamp > 1}};
}

function status(e, h) {
	const states = (e.arsenalMarks ??= new Map());
	if (!states.has(h.pid)) states.set(h.pid, {});
	return states.get(h.pid);
}

export function count(h, event, n = 1) {
	const records = (h.arsenalStats ??= {});
	records[event] = (records[event] ?? 0) + n;
}

export function strikeDamage(room, h, e, value, hit) {
	const { b, base, power } = hit;
	if (b.hammer && e.hp >= e.maxHp) value *= 1.25;
	const s = e.arsenalMarks?.get(h.pid);
	if (b.hold && room.time - s?.hit <= 1.5) value += base * 0.19 * b.hold;
	if (b.sink && s?.ice > room.time) value *= 1 + 0.09 * b.sink;
	if (b.fires && room.puddles.some(z => z.tag === 'embers' && z.owner === h && z.life > 0 && distance(e, z) <= z.r + e.r * 0.5))
		value += power * 0.5;
	return value;
}

function neighbours(room, p, r) {
	return room.grid.query(p.x, p.y, r + room.maxEnemyR, []);
}

// The marked body is always the centre. Neither an expired mark nor reaching
// the hero on the way back from a throw creates a blast.
function ignite(room, h, e, hit, src) {
	const { area, power, b } = hit,
		at = position(e),
		r = (55 + 13 * (b.stake || 0)) * area;
	const burst = effectSource(src, 'blast');
	count(h, 'blast');
	room.fx.push(['buildring', round(at.x), round(at.y), round(r), 3, BLAST_RING]);
	const damage = power * (0.65 + 0.25 * (b.blast - 1));
	// The grid can be in use by a different weapon pass. Never reuse its scratch arrays.
	const bodies = neighbours(room, at, r);
	for (const other of bodies) {
		if (other.dead || distance(other, at) > r + other.r * 0.5) continue;
		if (other !== e) {
			// A row of primed enemies detonating at once must not multiply damage to
			// the same boss by the number of bodies occupying one tile.
			const s = status(other, h);
			if (s.splash === room.tickNo) continue;
			s.splash = room.tickNo;
		}
		room.hurtEnemy(other, damage, h, burst);
		if (b.blastCord && !other.dead && other !== e) status(other, h).mark = room.time + 3;
	}
}

function barbs(room, h, e, s, hit, src, maySpread) {
	if (!(s.until > room.time)) {
		s.last = position(e);
		s.walked = 0;
		s.infect = maySpread;
	}
	s.until = room.time + 3;
	s.damage = hit.power * (0.12 + 0.08 * hit.b.pin);
	s.step = 25 - 4 * (hit.b.burr || 0);
	s.src = effectSource(src, 'pin');
	(h.arsenalBarbs ??= new Set()).add(e);
}

export function tickBarbs(room, h) {
	const list = h.arsenalBarbs;
	if (!list?.size) return;
	for (const e of list) {
		const s = e.arsenalMarks.get(h.pid);
		if (e.dead || s.until <= room.time || !usable(room, h)) {
			list.delete(e);
			continue;
		}
		// A teleport or a change of phase is not a long walk.
		const len = distance(s.last, e);
		s.last.x = e.x;
		s.last.y = e.y;
		if (len > 64) continue;
		s.walked += len;
		const steps = Math.floor(s.walked / s.step);
		if (steps > 0) {
			s.walked -= steps * s.step;
			count(h, 'pin', steps);
			room.hurtEnemy(e, steps * s.damage, h, s.src);
		}
		if (!s.infect || e.dead) continue;
		for (const other of neighbours(room, e, e.r + 3)) {
			if (other.dead || other === e || distance(e, other) > e.r + other.r + 3) continue;
			const dest = status(other, h);
			if (dest.until > room.time) continue;
			s.infect = false;
			Object.assign(dest, {
				last: position(other),
				walked: 0,
				infect: false,
				until: room.time + 3,
				damage: s.damage,
				step: s.step,
				src: s.src,
			});
			list.add(other);
			count(h, 'comb');
			break;
		}
	}
}

export function arsenalContact(room, h, e, src) {
	const hit = src.arsenalHit,
		{ b } = hit;
	if (!usable(room, h)) return;
	if (!hit.first) {
		hit.first = true;
		hit.onFirst?.(e);
	}
	if (!(b.hold || b.blast || b.ice || b.pin)) return;
	const s = status(e, h),
		now = room.time;
	s.hit = now;
	if (b.ice) {
		const chilled = s.ice > now,
			duration = 1.8 + 0.45 * (b.sink || 0);
		s.ice = now + duration;
		if (!e.dead) room.slowEnemy(e, 0.27 + 0.13 * b.ice, duration, h);
		if (b.rime && chilled) {
			const excluded = [e];
			for (let i = 0; i < b.rime + 1; i++) {
				const other = room.nearestFrom(e, excluded, 103);
				if (!other) break;
				excluded.push(other);
				const fx = ['zap', Math.round(e.x), Math.round(e.y), Math.round(other.x), Math.round(other.y)];
				if (hit.own) fx.push(h.pid);
				room.fx.push(fx);
				room.hurtEnemy(other, hit.power * 0.38, h, effectSource(src, 'rime'));
				count(h, 'rime');
			}
		}
	}
	if (b.pin && !e.dead) barbs(room, h, e, s, hit, src, !!b.comb);
	if (!b.blast) return;
	if (s.mark > now) {
		s.mark = 0;
		ignite(room, h, e, hit, src);
	} else if (!e.dead) s.mark = now + 3;
}

export function leaveEmbers(room, h, e, src) {
	const b = h.arsenal;
	if (!b.ash || e.boss || src.arsenalEffect === 'ash' || src.weapon !== h.startWeapon) return;
	const at = position(e),
		duration = 1 + 0.7 * b.ash;
	const cachedLamp = h.arsenalLamp ?? 1;
	const power = src.arsenalHit?.power ?? src.emberPower ?? (h.arsenalPower / cachedLamp);
	if (!power) return;
	const r = 41 * (src.arsenalHit?.area ?? src.emberArea ?? ((h.arsenalArea ?? 1) / cachedLamp));
	// addPatch compacts the shared list. Defer until the current puddle scan is over.
	later({ room, h }, 0, () => {
		room.addPatch(h, at.x, at.y, r, duration, power * 0.24, 0.43, effectSource(src, 'ash'), 0, 'embers', 12, {
			zk: 1,
			lab: false,
		}).t = 0.08;
		count(h, 'ash');
	});
}
