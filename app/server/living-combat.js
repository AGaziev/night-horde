import { bindZones, tickZones } from './living-effects-zones.js';
import { cast, advance, recall, fan, segmentDistance, aimedTarget } from './living-combat-paths.js';
import { geometry } from '../public/shared/living-geometry.js';
import { available, near, distance2, pos, tickEffects, splash, clearRadius, areaScale, contact, fx } from './living-effects.js';

function radial(root, center, radius, factor, kind) {
	const r = radius * areaScale(root);
	const path = { root, limited: true, kind, power: root.g.damage * factor };
	fx(root, 'wave', center, { x: center.x + r, y: center.y }, 12);
	for (const e of near(root.room, center, r)) {
		if (!available(root.room, e) || distance2(e, center) > (r + e.r) ** 2) continue;
		contact(path, e);
	}
}

function attack(room, h) {
	const b = { ...h.build }, g = geometry(h.hero, b, h.liveThrust);
	const root = { room, h, b, g, at: room.time, targets: new Set(), damage: 0, fan };
	g.width *= h.mods.areaMul || 1;
	bindZones(root);
	root.intercepts = b.mirror || 0;
	root.aim = pos(h.liveAim);
	if (h.hero === 'knight') h.liveThrust = !h.liveThrust;
	if (b.vise) root.focus = aimedTarget(root, h);
	if (b.pulse) root.pulse = (h.livePulse = (h.livePulse || 0) + 1) % 4 === 0;
	if (b.rush) {
		g.width *= 1 + b.rush * (h.liveRush || 0) * 0.40;
		h.liveRush = 0;
	}
	if (b.risk) {
		const missing = 1 - h.hp / h.maxHp;
		g.rate *= 1 + b.risk * (h.liveRisk > room.time ? 0.60 : 0.45 * missing);
	}
	if (b.aim) {
		for (const e of near(room, h, g.range)) {
			if (available(room, e) && distance2(h, e) <= (g.range + e.r) ** 2 &&
				(!root.toughest || e.maxHp > root.toughest.maxHp)) root.toughest = e;
		}
	}
	if (h.cracker) {
		root.cracker = h.cracker;
		h.cracker = 0;
	}
	root.first = (path, e) => {
		if (b.shards) fan(path, e, 1 + b.shards);
		if (root.firstDone) return;
		root.firstDone = true;
		if (b.glass) fan(path, e, b.glass, true);
		if (root.cracker) splash(path, e, 180, g.damage * 6 * root.cracker, 'cracker');
		if (b.ripple) for (let i = 1; i <= b.ripple; i++) radial(root, e, 52 + 20 * i, 0.30, 'ripple');
	};
	if (b.reap) root.reap = e => radial(root, e, 62 + 20 * b.reap, 0.42 * b.reap, 'reap');
	return root;
}

function launch(root, origin, scale, primary, ambush) {
	const { b, g } = root;
	cast(root, origin, scale, primary, 0, true);
	if (ambush) cast(root, origin, scale * 0.35 * b.ambush, false);
	if (b.vise && g.count === 1) cast(root, origin, scale * 0.45, false, 0.08);
	if (!b.counter) for (let i = 1; i <= b.echo; i++) cast(root, origin, scale * 0.50, false, i * g.delay);
}

export function livingTick(room, h, dt) {
	h.livePaths ??= [];
	clearRadius(room, h);
	tickEffects(room, h);
	if (h.guardUntil <= room.time) h.guard = 0;
	if (h.build.rush && room.time - h.movedT <= dt) h.liveRush = Math.min(1, (h.liveRush || 0) + dt);
	h.livingCd = (h.livingCd ?? 0) - dt;
	if (!h.liveAim) h.livingCd = Math.max(0, h.livingCd);
	while (h.liveAim && h.livingCd <= 0) {
		const root = attack(room, h);
		const ambush = h.build.ambush && room.time - h.movedT >= 0.4 && h.liveAmbush !== h.movedT;
		if (ambush) h.liveAmbush = h.movedT;
		if (h.hero === 'witch') {
			const { x, y } = root.aim;
			launch(root, { x: h.x + y * 12, y: h.y - x * 12 }, 0.6, true, ambush);
			launch(root, { x: h.x - y * 12, y: h.y + x * 12 }, 0.6, true, ambush);
		} else launch(root, h, 1, true, ambush);
		h.livingCd += 1 / root.g.rate;
	}
	advance(room, h, dt);
	tickZones(room, h);
}

export function livingDash(room, h) {
	recall(h);
	if (h.build.rush) h.liveRush = 1;
	if (h.build.risk && h.hp === h.maxHp && h.dash) {
		const end = { x: h.x + h.dash.x * 180, y: h.y + h.dash.y * 180 };
		if (near(room, h, 200).some(e => available(room, e) && segmentDistance(h, end, e) < (e.r + 18) ** 2) ||
			room.hostile.some(s => s.life > 0 && segmentDistance(h, end, s) < 20 ** 2)) h.liveRisk = room.time + 1.2;
	}
}
