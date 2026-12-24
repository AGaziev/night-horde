// #156: where the run's XP goes in the last minutes. Wraps pm/run-sim.mjs (same args and env) and patches the Room the
// simulator imports: every dropped and collected gem, the gems swept from afar, and once a second of game time the gems
// on the ground by distance to the nearest living hero and whether the horde stands on them.
// PROBE_OUT=<file.json> node pm/xp-probe.mjs <players> <runs> [pick] [seconds] [heroes] > sim.json
import fs from 'node:fs';
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const { BASE_MAGNET, xpForNext } = await import(APP + '/public/shared/content.js');
const OUT = process.env.PROBE_OUT ?? 'xp-probe.json';
const UNDER_R = 50, UNDER_N = 3; // a gem with this many enemies this close is «under the horde»
const DIST = [['magnet', 0], ['r200', 200], ['r450', 450], ['r1400', 1400], ['far', Infinity]];

const runs = [];
const st = new WeakMap();
function S(room) {
	let s = st.get(room);
	if (!s) {
		s = { mode: room.mode, players: room.heroes.size, len: room.runLength, nextSec: 0, min: [], sec: [], got: 0 };
		st.set(room, s);
		runs.push(s);
	}
	return s;
}
function M(s, t) {
	const m = Math.floor(t / 60);
	while (s.min.length <= m) s.min.push({ drop: 0, got: 0, swept: 0, secs: 0, gems: 0, ground: 0, under: 0, enemies: 0, alive: 0,
		dist: Object.fromEntries(DIST.map(([k]) => [k, 0])), lvl0: null, lvl1: null, need: 0, crowd: 0 });
	return s.min[m];
}

const dropGem = Room.prototype.dropGem;
Room.prototype.dropGem = function (x, y, xp, gold) {
	if (this.state === 'play') M(S(this), this.time).drop += xp;
	return dropGem.call(this, x, y, xp, gold);
};
const collectGem = Room.prototype.collectGem;
Room.prototype.collectGem = function (h, xp, ...rest) {
	const s = S(this);
	M(s, this.time).got += xp;
	s.got += xp;
	return collectGem.call(this, h, xp, ...rest);
};
const sweep = Room.prototype.sweepFarGems;
Room.prototype.sweepFarGems = function (alive) {
	const before = new Set(this.gems);
	const r = sweep.call(this, alive);
	let moved = 0;
	for (const g of this.gems) if (!before.has(g)) moved += g.xp;
	M(S(this), this.time).swept += moved;
	return r;
};
const updateGems = Room.prototype.updateGems;
Room.prototype.updateGems = function (dt, alive) {
	const s = S(this);
	if (this.time >= s.nextSec) {
		s.nextSec = Math.floor(this.time) + 1;
		const m = M(s, this.time), live = alive.filter((h) => h.st === 0);
		const h0 = [...this.heroes.values()][0];
		if (m.lvl0 === null) m.lvl0 = h0.level;
		m.lvl1 = h0.level;
		m.need = this.xpNeed?.(h0) ?? xpForNext(h0.level, this.heroes.size);
		m.secs++;
		m.alive += live.length;
		const en = this.enemies.filter((e) => !e.dead);
		m.enemies += en.length;
		for (const h of live) { let n = 0; for (const e of en) if ((e.x - h.x) ** 2 + (e.y - h.y) ** 2 < 300 * 300) n++; m.crowd += n / live.length; }
		m.gems += this.gems.length;
		// Per second, hero 1: [t, level, enemies within 300 px (-1 down), hp share, XP within 450 px, of it under the horde,
		// XP collected so far, 1 in the fight with the Lord].
		let crowd1 = 0, near1 = 0, under1 = 0;
		if (h0.st === 0) for (const e of en) if ((e.x - h0.x) ** 2 + (e.y - h0.y) ** 2 < 300 * 300) crowd1++;
		for (const g of this.gems) {
			m.ground += g.xp;
			let bd = Infinity, mr = BASE_MAGNET;
			for (const h of live) {
				const d = Math.hypot(g.x - h.x, g.y - h.y);
				if (d < bd) { bd = d; mr = BASE_MAGNET * h.mods.magnetMul; }
			}
			const k = bd <= mr ? 'magnet' : DIST.find(([, r], i) => i > 0 && bd <= r)[0];
			m.dist[k] += g.xp;
			let n = 0;
			for (const e of en) if ((e.x - g.x) ** 2 + (e.y - g.y) ** 2 < UNDER_R * UNDER_R && ++n >= UNDER_N) break;
			if (n >= UNDER_N) m.under += g.xp;
			if (h0.st === 0 && (g.x - h0.x) ** 2 + (g.y - h0.y) ** 2 < 450 * 450) {
				near1 += g.xp;
				if (n >= UNDER_N) under1 += g.xp;
			}
		}
		s.sec.push([Math.round(this.time), h0.level, h0.st === 0 ? crowd1 : -1, Math.round((h0.hp / h0.maxHp) * 100) / 100,
			Math.round(near1), Math.round(under1), Math.round(s.got), this.fin ? 1 : 0]);
	}
	return updateGems.call(this, dt, alive);
};
const finish = Room.prototype.finish;
Room.prototype.finish = function (...a) {
	const s = S(this);
	s.end = this.time;
	s.win = !!a[0];
	s.leftXp = this.gems.reduce((t, g) => t + g.xp, 0);
	// #156: xp collected hot / cooled and swallowed by the Lord (absent in code variants without «Хвост кометы»).
	s.xpHot = this.xpHot ?? null;
	s.xpCool = this.xpCool ?? null;
	s.xpLeft = this.gems.reduce((t, g) => t + g.xp, 0) * (this.xpMul ?? 1);
	s.xpMul = this.xpMul;
	const h0 = [...this.heroes.values()][0];
	s.magnetMul = h0.mods.magnetMul;
	s.passives = [...h0.passives.keys()];
	s.weapons = [...h0.weapons.keys()];
	return finish.apply(this, a);
};

process.on('exit', () => fs.writeFileSync(OUT, JSON.stringify(runs)));
await import('./run-sim.mjs');
