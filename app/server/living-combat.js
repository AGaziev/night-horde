import { cast, advance, recall } from './living-combat-paths.js';
import { HERO_VERBS as V } from '../public/shared/content.js';
import { geometry } from '../public/shared/living-geometry.js';
import { heroVerbTick, verbDash, doublePos } from './hero-verbs.js';
import { available, near, distance2, nearest, tickEffects } from './living-effects.js';

function attack(room, h) {
	const b = { ...h.build }, g = geometry(h.hero, b);
	const root = { room, h, b, g, at: room.time, targets: new Set(), damage: 0 };
	root.intercepts = b.mirror || 0;
	if (b.vise) root.focus = nearest(room, h, g.range);
	if (b.pulse) root.pulse = (h.livePulse = (h.livePulse || 0) + 1) % 4 === 0;
	if (b.aim) {
		for (const e of near(room, h, g.range)) {
			if (available(room, e) && distance2(h, e) <= (g.range + e.r) ** 2 &&
				(!root.toughest || e.maxHp > root.toughest.maxHp)) root.toughest = e;
		}
	}
	return root;
}

export function livingTick(room, h, dt) {
	tickEffects(room, h);
	if (h.hero === 'knight' || h.hero === 'witch' || h.hero === 'herald') heroVerbTick(room, h, dt);
	if (h.guardUntil <= room.time) h.guard = 0;
	h.livingCd = (h.livingCd ?? 0) - dt;
	h.livePaths ??= [];
	if (h.livingCd > 0) return advance(room, h, dt);
	const root = attack(room, h);
	cast(root, h, 1);
	if (h.hero === 'witch') cast(root, doublePos(room, h), V.witch.damage, false);
	advance(room, h, dt);
	h.livingCd += 1 / root.g.rate;
}

export function livingDash(room, h) {
	recall(h);
	if (h.hero === 'witch' || h.hero === 'herald') verbDash(room, h);
}

export function livingHurt(room, h) {
	if (h.hero === 'smith') h.verb.heat += V.smith.perHit;
}
