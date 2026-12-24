// Server tick and message size: eight witches with every card of the hero in a thick wave. APP, CARDS.
import { pathToFileURL } from 'node:url';
const app = process.env.APP, imp = p => import(pathToFileURL(app + '/' + p).href);
const { Room } = await imp('server/game.js'), { gearOf } = await imp('public/shared/arsenal.js'), { requestDash } = await imp('server/mobility.js');
const rng = s => () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296);
Math.random = rng(752);
let bytes = 0;
const room = new Room('LOAD', (pid, m) => { if (pid === 1 || m === undefined) bytes += JSON.stringify(m ?? pid).length; }, { smithy: true, forgeItems: true, forgeLevels: true });
room.setMode('lunch');
const N = +(process.env.N ?? 8);
for (let i = 1; i <= N; i++) room.addPlayer(i, 'В' + i, 'witch');
room.start();
room.time = 300; room.bossAt = [];
const cards = ['blast', 'edge', 'sabbath', ...process.env.CARDS.split(',')], heroes = [...room.heroes.values()];
for (const h of heroes) { h.smithy.items = cards.slice(); h.smithy.picks = cards.slice(); h.smithy.stage = cards.length; h.arsenal = gearOf(cards); room.recalcMods(h); h.maxHp = h.hp = 1e6; }
const times = []; let req = 0;
for (let i = 0; i < 30 * 40; i++) {
	while (room.enemies.length < 400) { const h = heroes[room.enemies.length % N], a = Math.random() * 6.28, r = 180 + Math.random() * 250; room.spawnEnemy('ghoul', [h], 3, [h.x + Math.cos(a) * r, h.y + Math.sin(a) * r]); }
	for (const h of heroes) {
		h.hp = h.maxHp; h.st = 0;
		const a = i / 30 * 1.6 + h.pid, x = Math.cos(a), y = Math.sin(a);
		if (room.time >= (h.dashReadyAt ?? 0) && !h.dash) requestDash(room, h.pid, { run: room.runLog?.id, request: ++req, expiresAt: Date.now() + 1000, x, y });
		const v = h.speed * h.mods.speedMul / 30 * (h.mount?.until > room.time ? h.mount.speed : 1);
		if (!h.dash) room.onPos(h.pid, { x: h.x + x * v, y: h.y + y * v, fx: x, fy: y, epoch: h.moveEpoch ?? 0 });
	}
	const t = process.cpuUsage(); room.tick(1 / 30); const u = process.cpuUsage(t); times.push((u.user + u.system) / 1000);
	room.state = 'play';
}
times.splice(0, 150); times.sort((a, b) => a - b);
const st = {}; for (const h of heroes) for (const [k, v] of Object.entries(h.arsenalStats || {})) st[k] = (st[k] || 0) + v;
console.log(process.env.APP === process.env.NEW ? 'новые' : 'прежние', 'Ведьм', N, 'медиана', times[times.length >> 1].toFixed(2), 'p95', times[Math.floor(times.length * .95)].toFixed(2), 'мс CPU; КБ', (bytes / 1024).toFixed(0), JSON.stringify(st));
process.exit(0);
