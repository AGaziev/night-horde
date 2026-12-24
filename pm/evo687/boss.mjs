// One boss that never dies, damage per minute. The same boss, seeds and ordinary cards for every variant.
//   APP=/path/to/app node pm/evo687/boss.mjs <hero> <policy: circle|line|stop|all> <card,card,...|->
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const app = process.env.APP ?? fileURLToPath(new URL('../../app', import.meta.url));
const imp = p => import(pathToFileURL(path.join(app, p)).href);
const { Room } = await imp('server/game.js'), { TICK_HZ } = await imp('public/shared/content.js'), { gearOf } = await imp('public/shared/arsenal.js');
const { requestDash } = await imp('server/mobility.js');
const [hero, how, list] = process.argv.slice(2), extra = list === '-' ? [] : list.split(','), dt = 1 / TICK_HZ;
const seeds = Number(process.env.SEEDS ?? 6), seconds = Number(process.env.SECONDS ?? 60);
const rng = s => () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296);
let total = 0, stats = {};
for (let seed = 1; seed <= seeds; seed++) {
	Math.random = rng(seed * 7919);
	const room = new Room('BOSS', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	room.addPlayer(1, 'Бот', hero);
	room.start();
	const h = room.heroes.get(1), items = ['edge', 'edge', 'gear', 'width', 'width', ...extra];
	h.smithy.items = items; h.smithy.stage = items.length; h.arsenal = gearOf(items); room.recalcMods(h);
	h.mods.critChance = 0;
	room.time = 175; room.enemies.length = 0; room.spawn = () => {}; room.peaks = []; room.bossAt = [];
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
	const b = room.spawnBoss('ram', [h]);
	b.x = h.x + 220; b.y = h.y; b.hp = b.maxHp = 1e9;
	let req = 0, stop = 0, turn = 0;
	for (let i = 0; i < seconds * TICK_HZ; i++) {
		h.hp = h.maxHp;
		const dx = b.x - h.x, dy = b.y - h.y, d = Math.hypot(dx, dy) || 1, evo = h.arsenalState?.evo;
		// Everybody circles the boss at 90-130; the rest depends on what the player wants.
		const pull = d > 135 ? .9 : d < 95 ? -.9 : 0;
		let x = -dy / d + dx / d * pull, y = dx / d + dy / d * pull, dash = false;
		const bell = evo?.bell;
		if ((how === 'line' || how === 'all') && bell) {
			// Stands so that the boss is between the bells.
			const ex = b.x - bell.x, ey = b.y - bell.y, l = Math.hypot(ex, ey) || 1, reach = Math.max(l + 105, 190);
			const gx = bell.x + ex / l * reach - h.x, gy = bell.y + ey / l * reach - h.y, g = Math.hypot(gx, gy);
			if (l > 20 && l < 420) { x = gx / Math.max(1, g); y = gy / Math.max(1, g); if (g < 6) { x = -dy / d; y = dx / d; } }
		}
		if (how === 'stop' || how === 'all') {
			turn += Math.hypot(x, y) > .1 && room.time >= stop ? h.speed * dt : 0;
			if (turn > 430) { stop = room.time + (extra.includes('heraldStrikes') ? 1.5 : .3); turn = 0; }
			if (room.time < stop) x = y = 0;
		}
		if (how !== 'circle' || extra.some(id => /Street|Ride/.test(id))) dash = d < 200 && room.time >= (h.dashReadyAt ?? 0) && room.time >= stop;
		if (dash) requestDash(room, 1, { run: room.runLog?.id, request: ++req, expiresAt: Date.now() + 1000, x: dx, y: dy });
		if (!h.dash) {
			const l = Math.max(1, Math.hypot(x, y)), v = h.speed * h.mods.speedMul * dt;
			room.onPos(1, { x: h.x + x / l * v, y: h.y + y / l * v, fx: x || 1, fy: y, epoch: h.moveEpoch ?? 0 });
		}
		room.tick(dt);
		if (process.env.LOG && seed === 1 && room.time < 190 && i % 6 === 0) console.log(room.time.toFixed(2), 'run', Math.round(evo?.run ?? -1), 'stop', room.time < stop, 'still', h.arsenalState?.still?.toFixed(2), h.lastPosStill, 'd', Math.round(d), 'moved', evo?.moved.toFixed(2), h.lastPosT.toFixed(2), 'st', h.st, JSON.stringify(h.arsenalStats));
		room.fx.length = 0;
	}
	total += (1e9 - b.hp) * 60 / seconds / seeds;
	for (const [k, v] of Object.entries(h.arsenalStats ?? {})) stats[k] = (stats[k] ?? 0) + v * 60 / seconds / seeds;
}
console.log(how.padEnd(7), (list + ' ').padEnd(50), Math.round(total), Object.entries(stats).map(([k, v]) => k + ' ' + v.toFixed(1)).join(', '));
process.exit(0);
