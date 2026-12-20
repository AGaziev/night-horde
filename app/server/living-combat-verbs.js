import { HERO_VERBS as V, HEROES } from '../public/shared/content.js';
import { heroVerbTick, verbDash, onVerbHit } from './hero-verbs.js';
import { near, available, areaScale, distance2, contact, fx } from './living-effects.js';
import { segmentDistance } from './living-combat-paths.js';

export function radial(root, center, radius, factor, kind, after) {
	const r = radius * areaScale(root);
	const path = { root, limited: true, kind, power: root.g.damage * factor };
	fx(root, 'wave', center, { x: center.x + r, y: center.y }, 12);
	for (const e of near(root.room, center, r)) {
		if (!available(root.room, e) || distance2(e, center) > (r + e.r) ** 2) continue;
		contact(path, e);
		if (!e.dead) after?.(e);
	}
}

export function charge(p, e) {
	const { root } = p, { h, room } = root, v = h.verb;
	if (h.hero === 'knight') {
		if (!v.stance || ++v.firm < V.knight.firm) return;
		v.firm = 0;
		v.stats.gates = (v.stats.gates || 0) + 1;
		const wave = V.knight.wave;
		radial(root, h, wave.r, 1.5, 'gate', o => { if (!o.boss) room.knock(o, h.x, h.y, wave.kb); });
	} else if (['stormcaller', 'smith', 'herald', 'spearmaiden'].includes(h.hero)) {
		// Native network, heating window, per-enemy bell interval and spear refund.
		onVerbHit(room, h, e, p.power, { weapon: HEROES[h.hero].weapon });
	}
}

function ray(root, a, angle, reach, width, factor, kind) {
	const { room, h } = root;
	const d = { x: a.x + reach * Math.cos(angle), y: a.y + reach * Math.sin(angle) };
	const r = width * areaScale(root), hits = [];
	fx(root, 'line', a, d, r);
	for (const e of near(room, a, reach + r)) {
		if (!available(room, e) || segmentDistance(a, d, e) > (r + e.r) ** 2) continue;
		hits.push(e);
	}
	hits.sort((x, y) => distance2(x, a) - distance2(y, a));
	for (let i = 0; i < hits.length; i++) {
		const power = root.g.damage * factor * (kind === 'ram' ? 1 + V.spearmaiden.ram * i : 1);
		contact({ root, limited: true, kind, power }, hits[i]);
		if (kind === 'ram' && !hits[i].boss && !hits[i].dead) room.knock(hits[i], h.x, h.y, V.spearmaiden.kb);
	}
	return hits.length;
}

export function tickVerb(room, h, dt, attack) {
	const v = h.verb;
	if (['knight', 'witch', 'herald'].includes(h.hero)) heroVerbTick(room, h, dt);
	if (h.hero === 'ranger') {
		const R = V.ranger;
		v.gauge = Math.max(0, Math.min(R.full, v.gauge + (room.time - h.movedT < R.still ? R.gain : -R.decay) * dt));
		if (h.liveAim && v.gauge >= R.full && room.time >= v.knifeAt) {
			v.knifeAt = room.time + R.knifeCd;
			const root = attack(room, h, false);
			const a = v.rear || h, angle = Math.atan2(h.liveAim.y, h.liveAim.x);
			for (let i = -1; i <= 1; i++) ray(root, a, angle + i * 0.19, root.g.range, root.g.width / (2 * areaScale(root)), 0.42, 'chase');
			v.rear = null;
		}
	}
	if (h.hero === 'smith') {
		const F = V.smith;
		let n = 0;
		for (const e of near(room, h, F.heatR)) {
			if (!e.dead && distance2(h, e) <= F.heatR ** 2 && e.forgeBy?.get(h.pid) > room.time - F.recent) n++;
		}
		v.heat += Math.min(F.cap, F.perEnemy * n) * dt;
		if (v.heat >= F.full) {
			v.heat -= F.full;
			v.stats.anvils = (v.stats.anvils || 0) + 1;
			radial(attack(room, h, false), h, F.anvil.r, 2, 'anvil', e => room.stun(e, F.anvil.stun));
		}
	}
	if (h.hero === 'stormcaller' && v.arcAt <= room.time) {
		v.arcAt = room.time + V.stormcaller.tick;
		for (const [e, until] of v.net) if (e.dead || until <= room.time) v.net.delete(e);
		if (v.net.size < 2) return;
		const root = attack(room, h, false), linked = new Set();
		for (const e of v.net.keys()) {
			let other, d = V.stormcaller.link ** 2;
			for (const o of v.net.keys()) {
				if (e !== o && !o.dead && distance2(e, o) < d) { other = o; d = distance2(e, o); }
			}
			if (!other) continue;
			fx(root, 'storm', e, other, 6);
			linked.add(e);
			linked.add(other);
		}
		for (const e of linked) contact({ root, limited: true, kind: 'arc', power: root.g.damage * 0.18 }, e);
	}
}

export function dashVerb(room, h, attack) {
	const v = h.verb;
	if (h.hero === 'witch' || h.hero === 'herald') verbDash(room, h);
	if (h.hero === 'ranger' && v.gauge >= V.ranger.full) {
		v.rear = { x: h.x, y: h.y };
		v.knifeAt = room.time;
	}
	if (h.hero === 'spearmaiden' && h.dash) {
		const root = attack(room, h, false), S = V.spearmaiden;
		v.dashAt = room.time;
		const n = ray(root, h, Math.atan2(h.dash.y, h.dash.x), S.reach, S.width, 1.75, 'ram');
		v.stats.dashes = (v.stats.dashes || 0) + 1;
		v.stats.pierced = (v.stats.pierced || 0) + n;
		v.stats.best = Math.max(v.stats.best || 0, n);
		const cut = Math.min(n * S.refund, h.dashReadyAt - room.time - S.floor);
		if (cut > 0) { h.dashReadyAt -= cut; h.dashCooldown -= cut; }
	}
	if (h.hero === 'stormcaller') {
		const root = attack(room, h, false);
		for (const [e, until] of v.net) if (e.dead || until <= room.time) v.net.delete(e);
		const power = root.g.damage * (1 + 0.2 * v.net.size);
		for (const e of v.net.keys()) {
			e.netUntil = 0;
			fx(root, 'storm', h, e, 16);
			contact({ root, limited: true, kind: 'net', power }, e);
		}
		v.net.clear();
	}
	if (h.hero === 'alchemist' && h.dash) {
		const root = attack(room, h, false);
		for (let i = 0; i < 3; i++) {
			const p = { x: h.x + i * h.dash.x * 60, y: h.y + i * h.dash.y * 60 };
			root.pool?.({ root, power: root.g.damage, limited: true, kind: 'flask' }, p);
		}
	}
}
