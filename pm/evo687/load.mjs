// A squad of the same hero with every evolution in a big crowd: how long a tick takes and what goes over the wire.
//   APP=/path/to/app node pm/evo687/load.mjs <hero> <players> <card,card,...|->
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const app = process.env.APP ?? fileURLToPath(new URL('../../app', import.meta.url));
const imp = p => import(pathToFileURL(path.join(app, p)).href);
const { Room } = await imp('server/game.js'), { TICK_HZ } = await imp('public/shared/content.js'), { gearOf } = await imp('public/shared/arsenal.js');
const { requestDash } = await imp('server/mobility.js');
const [hero, players, list] = process.argv.slice(2), extra = list === '-' ? [] : list.split(','), dt = 1 / TICK_HZ;
let s = 759;
Math.random = () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296);
let bytes = 0, on = false;
const room = new Room('LOAD', (pid, msg, json) => { if (on && pid === 1) bytes += Buffer.byteLength(json ?? JSON.stringify(msg)); }, { smithy: true, forgeItems: true, forgeLevels: true });
room.setMode('lunch');
for (let i = 1; i <= +players; i++) room.addPlayer(i, 'Бот ' + i, hero);
room.start();
const items = ['edge', 'gear', 'width', ...extra];
for (const h of room.heroes.values()) { h.smithy.items = items; h.smithy.stage = items.length; h.arsenal = gearOf(items); room.recalcMods(h); }
room.time = 300;
const ticks = [], crowd = [], req = {};
for (let i = 0; i < 40 * TICK_HZ; i++) {
	on = i >= 10 * TICK_HZ;
	for (const h of room.heroes.values()) {
		h.hp = h.maxHp;
		// Runs in a ring of its own, stands for half a second out of four and dashes when it may.
		const a = h.pid * 1.3 + i / TICK_HZ * .7, still = (i / TICK_HZ + h.pid) % 4 < .5, x = still ? 0 : Math.cos(a), y = still ? 0 : Math.sin(a);
		if (!still && room.time >= (h.dashReadyAt ?? 0)) requestDash(room, h.pid, { run: room.runLog?.id, request: req[h.pid] = (req[h.pid] ?? 0) + 1, expiresAt: Date.now() + 1000, x, y });
		if (!h.dash) { const v = h.speed * h.mods.speedMul * dt; room.onPos(h.pid, { x: h.x + x * v, y: h.y + y * v, fx: x || 1, fy: y, epoch: h.moveEpoch ?? 0 }); }
	}
	const t = performance.now();
	room.tick(dt);
	if (on) { ticks.push(performance.now() - t); crowd.push(room.enemies.length); }
}
ticks.sort((a, b) => a - b);
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
console.log(players, 'игроков', (list + ' ').slice(0, 24).padEnd(24), 'врагов', Math.round(mean(crowd)), 'такт', mean(ticks).toFixed(2), 'p95', ticks[Math.floor(ticks.length * .95)].toFixed(2), 'мс; игроку', (bytes / 30 / 1024).toFixed(1), 'КБ/с');
process.exit(0);
