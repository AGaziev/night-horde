import { HERO_VERBS as V } from '../public/shared/content.js';
import { geometry, fanAngle } from '../public/shared/living-geometry.js';
import { heroVerbTick, verbDash, doublePos } from './hero-verbs.js';
import { fx, nearest, available, pos, near, distance2, contact, tickEffects } from './living-effects.js';

function attack(room, h) {
	const b = { ...h.build }, g = geometry(h.hero, b);
	const root = { room, h, b, g, at: room.time, targets: new Set(), damage: 0 };
	if (b.aim) {
		for (const e of near(room, h, g.range)) {
			if (available(room, e) && distance2(h, e) <= (g.range + e.r) ** 2 &&
				(!root.toughest || e.maxHp > root.toughest.maxHp)) root.toughest = e;
		}
	}
	return root;
}

function cast(root, a, scale) {
	const { h, room, g } = root;
	const target = nearest(room, a, g.range);
	const dir = target ? Math.atan2(target.y - a.y, target.x - a.x) : Math.atan2(h.mvy, h.mvx);
	for (let i = 0; i < g.count; i++) {
		const angle = dir + fanAngle(i, g.count), dx = Math.cos(angle), dy = Math.sin(angle);
		const length = target && ['flask', 'storm'].includes(g.kind) ? Math.sqrt(distance2(a, target)) : g.range;
		const end = { x: a.x + dx * length, y: a.y + dy * length }, r = g.width / 2;
		const path = { root, kind: g.kind, power: g.damage * scale, start: pos(a), end };
		fx(root, g.kind, a, end, r, 0.26);
		const hits = [];
		for (const e of near(room, a, g.range + r)) {
			if (!available(room, e)) continue;
			const x = e.x - a.x, y = e.y - a.y, dot = x * dx + y * dy, d = distance2(e, a);
			if (d > (length + r + e.r) ** 2) continue;
			if (g.kind === 'flask' && distance2(e, end) > (r + e.r) ** 2) continue;
			if (g.kind === 'arc' && dot < Math.sqrt(d) * 0.34 - r && !h.verb.stance) continue;
			if (['spark', 'line', 'storm'].includes(g.kind) && (dot < -r || Math.abs(x * dy - y * dx) > r + e.r)) continue;
			hits.push(e);
		}
		hits.sort((x, y) => distance2(x, a) - distance2(y, a));
		const limit = ['ranger', 'witch'].includes(h.hero) ? 1 + (root.b.pierce || 0) : hits.length;
		for (let j = 0; j < Math.min(hits.length, limit); j++) contact(path, hits[j]);
	}
}

export function livingTick(room, h, dt) {
	tickEffects(room, h);
	if (h.hero === 'knight' || h.hero === 'witch' || h.hero === 'herald') heroVerbTick(room, h, dt);
	if (h.guardUntil <= room.time) h.guard = 0;
	h.livingCd = (h.livingCd ?? 0) - dt;
	if (h.livingCd > 0) return;
	const root = attack(room, h);
	cast(root, h, 1);
	if (h.hero === 'witch') cast(root, doublePos(room, h), V.witch.damage);
	h.livingCd += 1 / root.g.rate;
}

export function livingDash(room, h) {
	if (h.hero === 'witch' || h.hero === 'herald') verbDash(room, h);
}

export function livingHurt(room, h) {
	if (h.hero === 'smith') h.verb.heat += V.smith.perHit;
}
