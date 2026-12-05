// Issue #150: what «Уголёк» adds against real enemy toughness, compared with other artifacts of the same level.
// node pm/ember-probe.mjs [seconds=30] [report.json]   (APP=<dir> selects a code variant, default ../app)
// One hero, one weapon, a crowd of ghouls (and a brute line) with the real night-solo HP of the minute; a killed enemy
// is replaced at once, so the numbers are sustained damage, kills and the fire lines («Поджог» + «Уголёк») of the damage table.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const { TICK_HZ, enemyHpScale } = await import(APP + '/public/shared/content.js');

const seconds = Number(process.argv[2] ?? 30), reportPath = process.argv[3];
const seeds = [11, 29, 47];
// Minute → weapon level and artifact level a typical solo night has by then.
const stages = [{ m: 3, wl: 2, pl: 1 }, { m: 6, wl: 3, pl: 2 }, { m: 10, wl: 5, pl: 4 }, { m: 14, wl: 5, pl: 5 }];
const weapons = (process.env.WEAPONS ?? 'whip,knives,bolt,bomb,trail').split(',');
const builds = { none: [], ember: ['ember'], might: ['might'], crit: ['crit'], frostcore: ['frostcore'], area: ['area'],
	ashseal: ['ashseal'], 'ember+ashseal': ['ember', 'ashseal'], 'might+crit': ['might', 'crit'] };
function random(seed) { let x = seed >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }

function measure(weapon, stage, build, seed, type) {
	const original = Math.random; Math.random = random(seed);
	try {
		const r = new Room('EMBER', () => {});
		r.addPlayer(1, 'P1', 'knight'); r.start();
		r.spawn = () => {}; r.nextEliteT = r.nextInvasionT = Infinity; r.peaks = []; r.bossAt = []; r.events.next = Infinity; r.addXp = () => {};
		r.enemies.length = 0;
		const h = r.heroes.get(1);
		h.perk.readyAt = Infinity; h.baseHp = 1e7; h.hp = h.maxHp = 1e7; h.x = h.y = 0;
		h.weapons = new Map([[weapon, { lvl: stage.wl, t: 0.2 }]]);
		h.passives = new Map(build.map((id) => [id, stage.pl]));
		r.recalcMods(h);
		const hpMul = enemyHpScale(stage.m * 60, 1);
		const count = type === 'brute' ? 8 : 30;
		const place = (e, d) => { const a = Math.random() * Math.PI * 2; Object.assign(e, { x: Math.cos(a) * d, y: Math.sin(a) * d, dmg: 0, shotT: Infinity }); };
		const add = (d) => { const e = r.spawnEnemy(type, [h], hpMul); place(e, d); return e; };
		for (let i = 0; i < count; i++) add(45 + Math.random() * 250);
		let kills = 0;
		const killEnemy = r.killEnemy.bind(r);
		r.killEnemy = (e, ...rest) => { kills++; return killEnemy(e, ...rest); };
		// Keeps the native order of moveEnemies: grid, burn ticks, then the step (no AI, contact or shots).
		r.moveEnemies = (dt) => { r.rebuildGrid(); for (const e of r.enemies) {
			if (e.dead) continue;
			if (e.burnT > r.time) r.burnTick(e, dt);
			if (e.heat > 0 && !e.dead && r.heatTick) r.heatTick(e, dt);
			if (e.dead || e.frozenT > r.time || e.rootT > r.time) continue;
			const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 1;
			const speed = 60 * (e.slowT > r.time ? 1 - e.slow : 1);
			if (d > 40) { e.x += dx / d * speed * dt; e.y += dy / d * speed * dt; }
		} };
		let burning = 0, samples = 0;
		for (let frame = 0; frame < seconds * TICK_HZ; frame++) {
			const a = frame / TICK_HZ * 1.4, nx = Math.cos(a) * 55, ny = Math.sin(a) * 55;
			const dx = nx - h.x, dy = ny - h.y, d = Math.hypot(dx, dy) || 1;
			h.fx = h.mvx = dx / d; h.fy = h.mvy = dy / d; h.x = nx; h.y = ny; h.movedT = r.time;
			r.tick(1 / TICK_HZ);
			const alive = r.enemies.filter((e) => !e.dead).length;
			for (let i = alive; i < count; i++) add(240);
			if (frame % TICK_HZ === 0) { samples++; burning += r.enemies.filter((e) => !e.dead && e.burnT > r.time).length / count; }
			r.fx.length = 0;
		}
		const total = h.dmg / seconds, burn = ((h.dmgBy.burn ?? 0) + (h.dmgBy.ember ?? 0)) / seconds;
		return { dps: total, burn, kills: kills / seconds * 60, burning: burning / samples };
	} finally { Math.random = original; }
}

const avg = (xs, k) => xs.reduce((n, x) => n + x[k], 0) / xs.length;
const rows = [];
for (const type of ['ghoul', 'brute']) for (const weapon of weapons) for (const stage of stages) {
	const base = seeds.map((s) => measure(weapon, stage, [], s, type));
	for (const [name, build] of Object.entries(builds)) {
		const runs = name === 'none' ? base : seeds.map((s) => measure(weapon, stage, build, s, type));
		const row = { type, weapon, m: stage.m, wl: stage.wl, pl: stage.pl, build: name,
			dps: +avg(runs, 'dps').toFixed(1), burn: +avg(runs, 'burn').toFixed(1), kills: +avg(runs, 'kills').toFixed(1),
			burning: +avg(runs, 'burning').toFixed(2) };
		row.gain = +((row.dps / avg(base, 'dps') - 1) * 100).toFixed(1);
		row.killGain = +((row.kills / avg(base, 'kills') - 1) * 100).toFixed(1);
		row.burnShare = +(row.dps ? row.burn / row.dps * 100 : 0).toFixed(1);
		rows.push(row);
	}
}
const pad = (v, n) => String(v).padStart(n);
for (const type of ['ghoul', 'brute']) for (const weapon of weapons) {
	console.log(`\n${type} / ${weapon}: прирост урона/убийств к «без артефакта», % (поджог/с, доля поджога %)`);
	console.log('build'.padEnd(15) + stages.map((s) => pad(`${s.m} мин`, 26)).join(''));
	for (const name of Object.keys(builds)) {
		const cells = stages.map((s) => { const r = rows.find((x) => x.type === type && x.weapon === weapon && x.m === s.m && x.build === name);
			return pad(`${r.gain > 0 ? '+' : ''}${r.gain}/${r.killGain > 0 ? '+' : ''}${r.killGain} (${r.burn}/с ${r.burnShare}%)`, 26); });
		console.log(name.padEnd(15) + cells.join(''));
	}
}
const files = ['server/game.js', 'public/shared/content.js'];
const report = { revision: execFileSync('git', ['-C', APP, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), node: process.version, app: APP,
	hashes: Object.fromEntries(files.map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(APP + '/' + f)).digest('hex').slice(0, 16)])),
	seconds, seeds, stages, rows };
if (reportPath) fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
