// #42: one stationary capsule, not two enemies. All coordinates stay unrounded.
import { FINALE, PLAYER_RADIUS, TICK_HZ } from '../public/shared/content.js';
import { MIRE_SLOW } from '../public/shared/maps.js';

const A = FINALE.atk.guards;
const reach = A.r + PLAYER_RADIUS + 10;

function distance(p, a, b) {
	const dx = b.x - a.x, dy = b.y - a.y;
	const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
	return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
}

// Test the whole route, including the slowest ground it can cross. A pool may
// cover one exit without blocking the other. Past a cap one can also go radially.
function canLeave(room, h, lord, ux, uy) {
	if (h.trap) return false;
	const speed = h.speed * h.mods.speedMul * (room.runMap === 'mire' ? MIRE_SLOW : 1);
	const dx = h.x - lord.x, dy = h.y - lord.y;
	const along = dx * ux + dy * uy, across = dy * ux - dx * uy;
	const over = Math.max(0, Math.abs(along) - A.half);
	const side = Math.sqrt(reach ** 2 - over ** 2);
	const clear = (x, y) => {
		if (Math.hypot(x, y) > speed * (A.warn - 0.45)) return false;
		const to = { x: h.x + x, y: h.y + y };
		if (distance(lord, h, to) < lord.r + PLAYER_RADIUS) return false;
		return !room.fin.pools.some(p => p.until > room.time && distance(p, h, to) < FINALE.atk.pincer.r + PLAYER_RADIUS);
	};
	if (over > 0) {
		const k = reach / Math.hypot(over, across) - 1, out = Math.sign(along) * over;
		if (clear((ux * out - uy * across) * k, (uy * out + ux * across) * k)) return true;
	}
	return [side - across, -side - across].some(d => clear(-uy * d, ux * d));
}

export function prepareGuards(room, lord, alive) {
	const f = room.fin, log = { figures: 0 };
	if (room.runLog?.fin) room.runLog.fin.guards = log;
	function skip(reason) { log.skip = reason; return null; }
	if (alive.length < 2) return skip('online');
	if (room.time + A.warn > room.runLength + 1e-9) return skip('time');
	const range = h => Math.hypot(h.x - lord.x, h.y - lord.y);
	const near = alive.reduce((a, b) => range(a) < range(b) || (range(a) === range(b) && a.pid < b.pid) ? a : b);
	const len = range(near);
	if (!len) return skip('axis');
	const ux = (near.x - lord.x) / len, uy = (near.y - lord.y) / len;
	const [a, b] = [-A.half, A.half].map(s => ({ x: lord.x + ux * s, y: lord.y + uy * s }));
	if ([a, b].some(p => Math.hypot(p.x - f.cx, p.y - f.cy) + reach > f.r - PLAYER_RADIUS)) return skip('wall');
	const test = h => distance(h, a, b) < A.r + PLAYER_RADIUS;
	const inside = alive.filter(test);
	if (!inside.length) return skip('empty');
	if (!inside.every(h => canLeave(room, h, lord, ux, uy))) return skip('exit');
	Object.assign(log, { figures: 2, tick: room.tickNo, start: inside.map(h => h.pid),
		entries: [], exits: [], marks: [], hits: [], blocks: [], hp: [], downs: [] });
	return { a, b, test, log, inside: new Set(log.start), ep: lord.ep, id: room.tickNo };
}

export function trackGuards(room, g) {
	for (const h of room.heroes.values()) {
		if (h.st !== 0 || h.offline) continue;
		const inside = g.test(h);
		if (inside === g.inside.has(h.pid)) continue;
		if (inside) g.inside.add(h.pid);
		else g.inside.delete(h.pid);
		(inside ? g.log.entries : g.log.exits).push([h.pid, room.tickNo - g.id]);
	}
}

export function guardRow(room) {
	const g = room.fin?.guards;
	if (!g) return;
	const left = Math.round(A.warn * TICK_HZ) - (room.tickNo - g.id);
	if (left > -Math.round(FINALE.waltz.step * TICK_HZ)) return [g.id, g.ep, g.a.x, g.a.y, g.b.x, g.b.y, A.r, left];
}
