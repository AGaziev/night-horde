// Fusion moment bench (#147): a duo right after fusion vs its two parts at the same levels, for every reachable start.
// node pm/duo-fusion-bench.mjs [seconds=30] [duo ids csv] [seeds csv=1,2,3]   APP=<dir> picks a code variant.
// The duo keeps the real lineage (parts at their fusion levels → duoLineagePower) and its «Слаженность» (+4% team damage),
// exactly as Room.fuseDuo leaves them. Layouts: target (1 dummy), few (3), crowd (50), boss — immortal, harmless dummies,
// as in pm/duo-bench.mjs. Per run: mean dps, p10 of 1-second windows and the longest pause without damage.
// Also «duo + free slot»: the freed slot holding a new level-1 weapon (bolt/knives/aura, the first that is not a part).
// Output: markdown summary to stdout, full JSON to $OUT (default: none).
import { writeFileSync } from 'node:fs';

const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const C = await import(APP + '/public/shared/content.js');
const { TICK_HZ, DUOS, duoStartLevel } = C;

const [secS = '30', only = '', seedS = '1,2,3'] = process.argv.slice(2);
const SECS = +secS, dt = 1 / TICK_HZ;
const SEEDS = seedS.split(',').map(Number);
const ids = only ? only.split(',') : Object.keys(DUOS);
const LAYOUTS = (process.env.LAYOUTS ?? 'target,few,crowd,boss').split(',');
// Reachable part levels at fusion (both ≥ 3, max 5). 4+5 → II, 5+5 → III; asymmetric pairs in both orders,
// because the duo takes the first part's slot and some duos care which part is stronger (e.g. Ward).
const STARTS = [[3, 3], [3, 4], [4, 3], [4, 4], [3, 5], [5, 3], [4, 5], [5, 4], [5, 5]];

function seeded(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// weapons: [[id, lvl, parts?]]; parts — [[partId, lvl], …] for a duo.
function run(weapons, layout, seed) {
	const rnd = seeded(seed);
	const orig = Math.random;
	Math.random = rnd;
	try {
		const r = new Room('BENCH', () => {});
		r.addPlayer(1, 'B', 'knight');
		r.start();
		r.spawn = () => {};
		r.nextEliteT = r.nextInvasionT = Infinity;
		r.peaks = [];
		r.bossAt = [];
		const h = r.heroes.get(1);
		h.weapons = new Map(weapons.map(([id, lvl, parts]) => [id, { lvl, t: 0.2,
			...(parts ? { parts: parts.map(([p, l]) => ({ id: p, lvl: l, t: 0.3 })) } : {}) }]));
		r.updateSynergy();
		h.hp = h.maxHp = 1e9;
		const home = [];
		const add = (type, x, y) => {
			const e = r.spawnEnemy(type, [h], 1);
			e.hp = e.maxHp = 1e9;
			e.x = x; e.y = y; e.speed = 60; e.dmg = 0; e.shotT = 1e9;
			home.push(e);
		};
		if (layout === 'boss') { add('brute', 200, 0); home[0].boss = true; home[0].bk = null; home[0].r = 38; }
		else if (layout === 'target') add('ghoul', 200, 0);
		else if (layout === 'few') for (let i = 0; i < 3; i++) add('ghoul', 180 * Math.cos(i * 2.1), 180 * Math.sin(i * 2.1));
		else for (let i = 0; i < 50; i++) {
			const a = rnd() * Math.PI * 2, d = 40 + Math.sqrt(rnd()) * 280;
			add('ghoul', Math.cos(a) * d, Math.sin(a) * d);
		}
		let a = 0, last = 0, gap = 0, gapMax = 0, sec = 0;
		const windows = [];
		const perSec = TICK_HZ;
		for (let i = 0; i < SECS * TICK_HZ; i++) {
			a += (120 / 60) * dt;
			const nx = Math.cos(a) * 60, ny = Math.sin(a) * 60;
			h.fx = nx - h.x || 1; h.fy = ny - h.y;
			const l = Math.hypot(h.fx, h.fy); h.fx /= l; h.fy /= l;
			h.mvx = h.fx; h.mvy = h.fy; h.movedT = r.time;
			h.x = nx; h.y = ny;
			r.tick(dt);
			for (const e of home) {
				e.dead = false; e.hp = 1e9;
				if ((e.x - h.x) ** 2 + (e.y - h.y) ** 2 < (e.r + 16) ** 2) {
					const b = rnd() * Math.PI * 2, d = 300 + rnd() * 40;
					e.x = h.x + Math.cos(b) * d; e.y = h.y + Math.sin(b) * d;
				}
			}
			r.fx.length = 0;
			// The first 2 s are wind-up for every build (first casts, orbiting setup); rhythm is measured after it.
			if (i >= 2 * TICK_HZ) {
				if (h.dmg > last + 1e-9) { gapMax = Math.max(gapMax, gap); gap = 0; } else gap += dt;
				if ((i + 1) % perSec === 0) { windows.push(h.dmg - sec); sec = h.dmg; }
			} else if ((i + 1) % perSec === 0) sec = h.dmg;
			last = h.dmg;
		}
		gapMax = Math.max(gapMax, gap);
		windows.sort((x, y) => x - y);
		return { dps: h.dmg / SECS, p10: windows[Math.floor(windows.length * 0.1)] ?? 0, gap: gapMax };
	} finally {
		Math.random = orig;
	}
}

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
function avg(weapons, layout) {
	const rs = SEEDS.map((s) => run(weapons, layout, s));
	return { dps: mean(rs.map((r) => r.dps)), p10: mean(rs.map((r) => r.p10)), gap: Math.max(...rs.map((r) => r.gap)) };
}
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;

const rows = [];
const partsCache = new Map();
for (const id of ids) {
	const [pa, pb] = DUOS[id].parts;
	const free = ['bolt', 'knives', 'aura'].find((w) => !DUOS[id].parts.includes(w));
	for (const [la, lb] of STARTS) {
		const lvl = duoStartLevel(la + lb);
		const parts = [[pa, la], [pb, lb]];
		const row = { id, name: DUOS[id].name, start: `${la}+${lb}`, lvl, free, layouts: {} };
		for (const layout of LAYOUTS) {
			const key = `${pa}:${la}|${pb}:${lb}|${layout}`;
			if (!partsCache.has(key)) partsCache.set(key, avg([[pa, la], [pb, lb]], layout));
			const two = partsCache.get(key);
			const duo = avg([[id, lvl, parts]], layout);
			const plus = avg([[id, lvl, parts], [free, 1]], layout);
			row.layouts[layout] = {
				duo: r1(duo.dps), parts: r1(two.dps), k: r2(duo.dps / Math.max(two.dps, 1e-9)),
				kFree: r2(plus.dps / Math.max(two.dps, 1e-9)),
				p10: [r1(duo.p10), r1(two.p10)], gap: [r2(duo.gap), r2(two.gap)],
			};
		}
		rows.push(row);
	}
	process.stderr.write(`${id} `);
}
process.stderr.write('\n');

const out = { runtime: process.version, APP: process.env.APP ?? 'app', seconds: SECS, seeds: SEEDS, layouts: LAYOUTS, rows };
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));

// Summary: per start, share of duos weaker than their parts (k < 1) and the median ratio, per layout.
const med = (xs) => { const s = [...xs].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
console.log(`| Старт | ур. | ${LAYOUTS.map((l) => `${l}: медиана ×, слабее частей`).join(' | ')} |`);
console.log(`|---|---|${LAYOUTS.map(() => '---').join('|')}|`);
for (const [la, lb] of STARTS) {
	const rs = rows.filter((r) => r.start === `${la}+${lb}`);
	console.log(`| ${la}+${lb} | ${rs[0]?.lvl} | ${LAYOUTS.map((l) => {
		const ks = rs.map((r) => r.layouts[l].k);
		return `×${med(ks)}, ${ks.filter((k) => k < 1).length}/${ks.length}`;
	}).join(' | ')} |`);
}
const weak = rows.flatMap((r) => LAYOUTS.filter((l) => r.layouts[l].k < 1).map((l) => `${r.name} ${r.start} ${l} ×${r.layouts[l].k}`));
console.log(`\nСлабее частей (${weak.length}):\n${weak.join('\n')}`);
