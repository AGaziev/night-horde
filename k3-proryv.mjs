// The addressed set of #730: one dense crowd, the same seeds before and after. APP=<dir>/app node breach.mjs > out.json
// Both sides get the same keys: a dash into the crowd at .5 s, then straight on. A mate of 100 hp follows 70 px behind.
const APP = process.env.APP, N = +(process.env.N ?? 40);
const { Room } = await import(APP + '/server/game.js');
const { gearOf } = await import(APP + '/public/shared/arsenal.js');
const { TICK_HZ } = await import(APP + '/public/shared/content.js');
const dt = 1 / TICK_HZ, out = [];
const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hurt = Room.prototype.hurtEnemy;
let tap = null;
Room.prototype.hurtEnemy = function (e, dmg, h, src = {}) {
	const was = e.dead ? 0 : Math.max(0, e.hp), r = hurt.call(this, e, dmg, h, src), took = Math.max(0, was - (e.dead ? 0 : Math.max(0, e.hp)));
	if (tap && h?.pid === 1 && took) {
		const sword = src.arsenalEffect === 'ride' || src.tapKind === 'ride';
		tap[sword ? 'sword' : 'weapon'] += took;
		if (e.boss && sword) { tap.bossCuts++; tap.bossSword += took; }
		if (e.boss) tap.bossDmg += took;
	}
	return r;
};
function scene(hero, rank, minute, seed, { boss = false, seconds = 6, again = false, flip = false } = {}) {
	Math.random = rng(seed);
	const room = new Room('BREACH', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'A', hero); room.addPlayer(2, 'B', 'ranger');
	if (!room.start()) throw Error('start');
	room.time = minute * 60;
	room.spawn = () => {};
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity; room.peaks = []; room.bossAt = []; room.enemies.length = 0;
	const h = room.heroes.get(1), m = room.heroes.get(2);
	h.arsenal = gearOf(['teeth', 'edge', 'edge', 'width', ...Array(rank).fill('dash')]);
	m.weapons.clear();
	h.x = h.y = 0; m.x = -70; m.y = 0;
	const kinds = ['ghoul', 'skel', 'ghoul', 'bat', 'skel', 'ghoul', 'brute'];
	const crowd = (from, sign = 1) => { for (let i = 0; i < 110; i++) room.spawnEnemy(kinds[i % 7], [h], 1, [from + sign * (150 + Math.floor(i / 10) * 44 + Math.random() * 12), h.y + (i % 10 - 4.5) * 40 + Math.random() * 12]); room.rebuildGrid(); };
	crowd(0);
	let lord = null;
	if (boss) { lord = room.spawnEnemy('brute', [h], 1, [330, 60]); lord.boss = true; lord.hp = lord.maxHp = 1e7; }
	tap = { sword: 0, weapon: 0, bossDmg: 0, bossSword: 0, bossCuts: 0 };
	const t0 = room.time, hp = [h.hp, m.hp], res = { hero, rank, minute, seed, boss, again, passed: null, matePassed: null, fell: null, mateFell: null, dashes: 0, saddle: 0, turns: 0 };
	let request = 0, taken = [0, 0], side = 0, dir = 1;
	const row = (o, vx, vy) => {
		const speed = o.speed * o.mods.speedMul * (o.mount?.gallop && o.mount.until > room.time ? o.mount.speed : 1);
		room.handle(o.pid, { t: 'pos', epoch: o.moveEpoch ?? 0, x: o.x + vx * speed * dt, y: o.y + vy * speed * dt, fx: vx || 1, fy: vy });
	};
	while (room.time - t0 < seconds) {
		const s = room.time - t0;
		if (again && (h.x > 620 && dir > 0 || h.x < -100 && dir < 0)) { dir = -dir; if (room.enemies.filter(e => !e.dead && !e.boss).length < 60) crowd(h.x, dir); }
		if (s > .5 && (!res.dashes || again) && h.st === 0 && !h.dash && room.time >= (h.dashReadyAt ?? 0)) {
			room.handle(1, { t: 'dash', x: dir, y: 0, run: room.runLog.id, request: ++request, expiresAt: Date.now() + 1400 });
			if (h.dash) res.dashes++;
		}
		if (s > .5 && h.st === 0 && !h.dash) row(h, dir, 0);
		if (s > .5 && m.st === 0) { const dx = h.x - 70 * dir - m.x, dy = h.y - m.y, l = Math.hypot(dx, dy); if (l > 4) row(m, dx / l, dy / l); }
		const was = [h.hp, m.hp];
		room.tick(dt);
		[h, m].forEach((o, i) => { taken[i] += Math.max(0, was[i] - o.hp); });
		if (h.mount?.gallop && h.mount.until > room.time && h.st === 0) { res.saddle += dt; if (side && side !== h.mount.gallop) { res.turns++; (res.flips ??= []).push(+s.toFixed(2)); } side = h.mount.gallop; } else side = 0;
		if (h.st && res.fell === null) res.fell = s;
		if (m.st && res.mateFell === null) res.mateFell = s;
		if (!again && res.passed === null && h.st === 0 && h.x > 700) res.passed = s;
		if (!again && res.matePassed === null && m.st === 0 && m.x > 700) res.matePassed = s;
		if (s < 3) res.first3 = { ...tap };
		if (room.state !== 'play') break;
	}
	Object.assign(res, { hp, taken, ...tap, stats: { ...h.arsenalStats }, killed: 110 - room.enemies.filter(e => !e.dead && !e.boss).length });
	out.push(res); tap = null;
}
for (let k = 0; k < N; k++) for (const minute of [3, 8]) for (const rank of [1, 5]) {
	for (const hero of ['witch', 'alchemist', 'smith']) scene(hero, rank, minute, 9000 + k);
	scene('witch', rank, minute, 9000 + k, { boss: true });
	scene('spearmaiden', rank, minute, 9000 + k, { again: true, seconds: 20 });
}
console.log(JSON.stringify(out));
