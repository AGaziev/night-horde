// #759. How sound moves a body: it slides over the ground, away from the bell, and that is all.
import { distance, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { loose } from './evo-puppet.js';

// Bosses, elites and guards stand in the sound, a body led by another move belongs to that move.
export const pushable = (e, now) => !e.hold && loose(e, now) && !(e.windT > 0) && !(e.frozenT > now) && !(e.rootT > now);

const ROOM = 58; // nobody is pushed closer than this to a living hero

export function shove(room, e, x, y) {
	const old = { x: e.x, y: e.y };
	for (const h of room.heroes.values()) {
		if (h.st !== 0 || h.offline) continue;
		const d = Math.hypot(x - h.x, y - h.y);
		if (d < ROOM && d < distance(old, h)) return false;
	}
	e.x = x;
	e.y = y;
	room.confineGuard(e);
	room.horde?.confine(e);
	if (e.x === old.x && e.y === old.y) return false;
	room.dashContactChanged?.add(e);
	return true;
}

// Loud sound knocks down the shots of common shooters. Those of the bosses fly on, so do guards of a camp or a caravan.
export function hush(room, h, caught) {
	for (const q of room.hostile) {
		if (q.life <= 0 || q.pct || q.outpost || q.caravan || !q.from?.endsWith(':shot') || q.from.startsWith('boss') || !caught(q)) continue;
		q.life = 0;
		count(h, 'heraldHush');
		room.fx.push(['forgefx', h.pid, 46, round(q.x), round(q.y)]);
	}
}

// The feet are really still: a packet that came after the last motion says so. Silence is only a late packet.
export const stopped = (h, v, now) => h.lastPosStill === true && h.lastPosT > v.moved && now - h.lastPosT < .3 && !h.dash && !h.dashPath;
