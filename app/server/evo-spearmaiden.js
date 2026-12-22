// #685. A single lowered spear follows the direction of accepted travel.
// It opens space in front of the runner, independently of ranged auto-aim.
import { PIKE } from '../public/shared/evolutions.js';
import { gemTier } from '../public/shared/content.js';
import { distance, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';

const RUN = 52, TIP = PIKE.reach, BEAM = PIKE.half, STAGGER = .96;

export function dash(room, h) {
	if (h.arsenalState) h.arsenalState.evo = null;
}

function hook(room, h, v) {
	if (!h.arsenal.hook || v.collectAt > room.time) return;
	let left, right, scoreL = Infinity, scoreR = Infinity;
	for (const g of room.gems) {
		if (g.caught || g.pull) continue;
		const x = g.x - h.x, y = g.y - h.y;
		const along = x * v.x + y * v.y, cross = y * v.x - x * v.y;
		if (along < 0 || along > TIP || Math.abs(cross) > TIP - along * .5) continue;
		const d = x * x + y * y;
		if (cross < 0 && d < scoreL) { left = g; scoreL = d; }
		if (cross >= 0 && d < scoreR) { right = g; scoreR = d; }
	}
	v.collectAt = room.time + (left || right ? .52 : .12);
	for (const g of [left, right]) {
		if (!g) continue;
		// The shared collector handles XP, cooling, ownership and flint exactly once.
		g.caught = h;
		count(h, 'hook');
		const tier = gemTier(g.base ?? g.xp, g.gold) + (g.cool ? 4 : 0);
		room.fx.push(['forgefx', h.pid, 3, round(room.time * 100), round(g.x), round(g.y), tier]);
	}
}

function part(c, v) {
	const { room, h } = c, now = room.time;
	let sparks = 0;
	const near = room.grid.query(h.x, h.y, TIP + room.maxEnemyR, []);
	for (const e of near) {
		if (e.dead || e.boss || e.bk || e.elite || e.ai || e.champion || e.chain || e.def.body || e.def.special ||
			e.outpost || e.caravan || e.bs || e.windT > 0 || e.statueUntil > now || e.goldUntil > now ||
			e.frozenT > now || e.rootT > now) continue;
		const x = e.x - h.x, y = e.y - h.y;
		const along = x * v.x + y * v.y, cross = y * v.x - x * v.y;
		if (along < -e.r || along > TIP + e.r ||
			Math.abs(cross) > e.r + BEAM - Math.max(0, along) * (BEAM - 9) / TIP) continue;
		if (e.pikeUntil > now) continue;
		e.pikeUntil = now + STAGGER;
		const side = Math.sign(cross) || (e.id & 1 ? 1 : -1);
		const width = BEAM + 12 + e.r - Math.abs(cross);
		const px = e.x, py = e.y;
		// knock() vetoes displacement toward a teammate. In that case the
		// same short stagger lets the party walk past the enemy in place.
		room.knock(e, px + v.y * side, py - v.x * side, width);
		room.stun(e, STAGGER);
		room.hurtEnemy(e, c.power * .45, h, effectSource(c.src, 'ranks'));
		count(h, 'ranks');
		if (sparks++ < 2) room.fx.push(['forgefx', h.pid, 2, round(now * 100), round(px), round(py), side, round(Math.atan2(v.y, v.x) * 1000)]);
	}
}

export function step(c, dt, old) {
	const { room, h, s } = c;
	if (!c.b.ranks || !room.forgeLevels || h.hero !== 'spearmaiden' || c.id !== 'spear') return;
	const len = distance(h, old);
	// A fresh stationary sample is a stop. A delayed packet is not evidence
	// that the player released a key, but never retain the stance indefinitely.
	const waiting = h.lastPosT > 0 && !h.lastPosStill && h.lastPosT === s.evo?.posAt;
	const changed = s.evo && (s.evo.epoch !== h.moveEpoch || s.evo.finale !== !!room.fin);
	if (len > 120 || h.dash || h.dashPath || changed || s.still >= (waiting ? .38 : .16)) {
		s.evo = null;
		return;
	}
	// Two ticks can share one position packet. A pause between packets
	// neither breaks the run nor generates another contact or pickup.
	if (len < .01) return;
	const v = s.evo ??= { epoch: h.moveEpoch, finale: !!room.fin, x: 0, y: 0, run: 0, collectAt: 0 };
	const x = (h.x - old.x) / len, y = (h.y - old.y) / len;
	if (x * v.x + y * v.y < .86) v.run = 0;
	v.x = x;
	v.y = y;
	v.posAt = h.lastPosT;
	v.run = Math.min(RUN, v.run + len);
	if (v.run < RUN) return;
	part(c, v);
	hook(room, h, v);
}

export function row(h, room) {
	const v = h.arsenalState?.evo;
	if (!room.forgeLevels || !h.arsenal?.ranks || !v?.run || h.st || h.offline) return null;
	return [+!!h.arsenal.hook, round(Math.atan2(v.y, v.x) * 1000), Math.floor(v.run / RUN * 100)];
}
