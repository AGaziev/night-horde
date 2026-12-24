import { Hub } from './game.js';
import { HEROES } from '../public/shared/content.js';
import assert from 'node:assert/strict';

const frames = [], bytes = [], cpu = [];
const hub = new Hub((pid, message, encoded) => {
	if (pid === 1 && message.t === 's') bytes.push(Buffer.byteLength(encoded ?? JSON.stringify(message)));
});
const heroes = Object.keys(HEROES);
let room;
for (let i = 1; i <= 8; i++) {
	hub.addPlayer(i, 'Hero' + i);
	hub.handle(i, { t: i === 1 ? 'create' : 'join', ruleset: 'living', hero: heroes[i - 1], code: room?.code });
	room = hub.players.get(i).room;
	// Keep the original eight-player stress scenario reproducible in this benchmark only.
	if (i === 1) Object.defineProperty(room, 'campSeats', { value: [0, 1, 2, 3, 4, 5, 6, 7] });
}
assert.equal(room.size, 8);
assert.equal(new Set([...room.members.values()].map(m => m.seat)).size, 8);
assert(room.start());
const team = [...room.heroes.values()];
// Keep the original load for comparisons. At equal investment, trade
// either six extra attacks or six stat cards for all new formations.
const profile = process.argv[4] ?? 'base';
assert(['base','forms','stacked'].includes(profile));
const patterns = { rear: 1, wings: 1, phalanx: 1, scissors: 1, windmill: 1, cascade: 1 };
for (const h of team) {
	h.build = { fork: 2, back: 2, echo: 2, jump: 2, orbit: 1, barb: 1, thread: 1, trail: 1, cross: 1,
		poison: 1, static: 1, conductor: 1, galvanism: 1, shards: 1, power: 13, rate: 13, width: 13, crit: 13 };
	if (profile === 'forms') Object.assign(h.build, patterns, { fork: 0, back: 1, echo: 1, jump: 1, orbit: 0 });
	if (profile === 'stacked') Object.assign(h.build, patterns, { power: 10, rate: 10 });
	assert.equal(Object.values(h.build).reduce((a, b) => a + b), 70);
}
let n = 0, paths = 0, zones = 0;
const ticks = Number(process.argv[2] || 300), dense = process.argv[3] === 'dense';
for (let i = 0; i < ticks; i++) {
	while (room.enemies.length < 350) {
		if (dense) {
			const r = 180 + Math.random() * 400, a = Math.random() * Math.PI * 2;
			room.spawnEnemy('ghoul', team, 1, [r * Math.cos(a), r * Math.sin(a)]);
		} else room.spawnEnemy('ghoul', team, 1);
		n++;
	}
	for (const h of team) {
		const target = room.enemies.find(e => !e.dead);
		if (!target) continue;
		const angle = Math.round(Math.atan2(target.y-h.y,target.x-h.x)/(Math.PI/4))*Math.PI/4;
		room.onPos(h.pid,{x:h.x,y:h.y,ax:Math.round(Math.cos(angle)),ay:Math.round(Math.sin(angle)),epoch:h.moveEpoch??0});
	}
	const start = performance.now(), before = process.cpuUsage();
	room.tick(1 / 30);
	frames.push(performance.now() - start);
	const spent = process.cpuUsage(before);
	cpu.push((spent.user + spent.system) / 1000);
	paths = Math.max(paths, team.reduce((sum, h) => sum + h.livePaths.length, 0));
	zones = Math.max(zones, team.reduce((sum, h) => sum + (h.liveZones?.length || 0), 0));
}
function metrics(data) {
	data.sort((x, y) => x - y);
	return { mean: data.reduce((a, b) => a + b, 0) / data.length, p95: data[Math.floor(data.length * 0.95)], peak: data.at(-1) };
}
console.log({ ticks, dense, profile, n, paths, zones, tickMs: metrics(frames), cpuMs: metrics(cpu), bytes: metrics(bytes) });
