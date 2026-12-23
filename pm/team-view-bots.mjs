// Bots for the fights of pm/team-view-scenes.mjs. They run from the crowd in arcs, turn sharply, stop now and then and dash,
// so that every evolution gets its reason to go off. Loaded into the server by team-view-server.mjs.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const src = (p) => pathToFileURL(path.join(process.cwd(), p)).href;
const { allowed, common, generator } = await import(src('public/shared/arsenal.js'));
const { requestDash } = await import(src('server/mobility.js'));

// A usual deck of the fifth minute with the wanted evolution on top.
export function squadDeck(hero, pid, extra) {
	const random = generator(100 + pid), out = [], have = {};
	const plain = Object.keys(common).filter((id) => Array.isArray(common[id]) && common[id][1] < 5);
	while (out.length < 26 - extra.length) {
		const open = plain.filter((id) => allowed(have, id, hero));
		if (!open.length) break;
		const id = open[Math.floor(random() * open.length)];
		have[id] = (have[id] || 0) + 1;
		out.push(id);
	}
	return [...out, ...extra];
}

let request = 0;
export function squadBots(room, scene, t, dt) {
	const me = room.heroes.get(1);
	for (const [at, pid] of scene.falls) {
		const h = room.heroes.get(pid);
		if (t < at) continue;
		if (h.st === 0) { h.x = me.x + (pid % 2 ? 210 : -190); h.y = me.y + (pid % 2 ? 90 : -110); room.downHero(h, 'other'); }
		h.rev = Math.min(h.rev, 40); // nobody is lifted before the end of the scene
	}
	for (const h of room.heroes.values()) {
		if (h.st !== 0) continue;
		let x = 0, y = 0, close = 0;
		for (const e of room.grid.query(h.x, h.y, 420, [])) {
			if (e.dead) continue;
			const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 1;
			if (d > 200) continue;
			const k = (1 - d / 200) ** 2;
			x += dx / d * k; y += dy / d * k;
			if (d < 70) close++;
		}
		// Each keeps an own place in the squad; the own hero stays about where the run began.
		const beat = Math.floor(t / 1.3 + h.pid * 0.37), side = beat % 2 ? 1 : -1;
		const hx = h === me ? scene.home?.x ?? (scene.home = { x: me.x, y: me.y }).x : me.x + Math.cos(h.pid * 1.6) * 230;
		const hy = h === me ? scene.home.y : me.y + Math.sin(h.pid * 1.6) * 170;
		const back = Math.hypot(hx - h.x, hy - h.y);
		if (back > 60) { x += (hx - h.x) / back * Math.min(1.4, back / 220); y += (hy - h.y) / back * Math.min(1.4, back / 220); }
		const l = Math.hypot(x, y) || 1, cx = x / l, cy = y / l;
		let wx = cx - cy * 0.9 * side, wy = cy + cx * 0.9 * side;
		if (l < 0.05) { wx = Math.cos(t + h.pid); wy = Math.sin(t + h.pid); }
		if (beat % 5 === h.pid % 5 && (t / 1.3 + h.pid * 0.37) % 1 < 0.55) { wx = 0; wy = 0; } // a stop
		const w = Math.hypot(wx, wy);
		if ((close >= 2 || scene.dasher === h.pid && l > 0.2) && w && room.time >= (h.dashReadyAt ?? 0) && !h.dash)
			requestDash(room, h.pid, { run: room.runLog?.id, request: ++request, expiresAt: Date.now() + 1000, x: wx, y: wy });
		if (h.dash) continue;
		const v = w ? h.speed * h.mods.speedMul * dt / w : 0;
		room.onPos(h.pid, { x: h.x + wx * v, y: h.y + wy * v, fx: wx || h.fx, fy: wy || h.fy, epoch: h.moveEpoch ?? 0 });
	}
}
