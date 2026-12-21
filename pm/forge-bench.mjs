// Compare weapons in a controlled encounter, independently of levelling and random rewards.
// node pm/forge-bench.mjs [output.json] [seconds=20] [random decks=8]. APP can select a different revision.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const app = process.env.APP ?? fileURLToPath(new URL('../app', import.meta.url));
const { Room } = await import(app + '/server/game.js');
const { HEROES, TICK_HZ, forgeItemsEnabled } = await import(app + '/public/shared/content.js');
const { initSmithy } = await import(app + '/server/smithy.js');
const enabled = forgeItemsEnabled?.(process.env.HORDE_FORGE_ITEMS) ?? false;
const { itemOptions } = enabled ? await import(app + '/public/shared/forge-items.js') : {};
const [file, duration = '20', decks = '8'] = process.argv.slice(2);
const seconds = Number(duration), n = Number(decks);
assert.ok(seconds > 0 && seconds <= 30 && n >= 0 && n <= 64);
const seed = 670;
const rng = (state) => () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296;
const sets = enabled ? {
	plain: [], tar: ['back', 'tar', 'width', 'chain'], frost: ['fan', 'frost', 'field', 'lock'],
	spark: ['echo', 'spark', 'stand', 'wheel'], venom: ['cord', 'venom', 'boots', 'clock'],
} : { plain: [], recommended: ['auto'] };
for (let i = 0; enabled && i < n; i++) {
	const random = rng(seed + i), items = [], hands = [];
	while (items.length < 8) {
		const { options } = itemOptions(items, hands, random);
		hands.push(options);
		items.push(options[Math.floor(random() * 3)]);
	}
	sets['random' + i] = items;
}

function measure(hero, layout, moving, items) {
	// Equal time, levels, HP and incoming lanes. Count damage actually removed (no overkill).
	// A boss is an unlimited single-target dummy with boss resistance. No AI or loot changes the build.
	const original = Math.random;
	Math.random = rng(seed);
	try {
		const r = new Room('BENCH', () => {}, { smithy: true, forgeItems: enabled });
		r.setMode('lunch');
		r.addPlayer(1, 'Hero', hero);
		r.start();
		const h = r.heroes.get(1);
		h.x = h.y = 0;
		h.level = 19;
		h.iframes = 999;
		r.time = 208;
		// Freeze the schedule for comparisons at equal level. v93 gets its recommended pair
		// and all upgrades. v94 gets exactly the listed items, including an empty loadout.
		r.smithyClock.gear = 2;
		if (enabled) {
			h.smithy.stage = items.length;
			h.smithy.items = [...items];
			r.smithyClock.stage = 8;
			h.forgeGrowth = 2;
		} else {
			r.smithyClock.stage = items.length ? 5 : 0;
			initSmithy(r, h);
			r.smithyClock.stage = 5;
		}
		r.recalcMods(h);
		r.spawn = r.addXp = r.dropGem = r.breakAround = () => {};
		r.events.next = r.nextEliteT = r.nextInvasionT = Infinity;
		r.peaks = [];
		r.bossAt = [];
		r.enemies.length = 0;
		const boss = layout === 'boss', pack = layout === 'pack';
		const lanes = rng(seed + 11);
		let touches = 0, controlled = 0, total = 0, attacks = 0;
		const spawn = () => {
			const a = (lanes() - .5) * (pack ? 1.15 : 2 * Math.PI);
			const d = 150 + 160 * lanes();
			const e = r.spawnEnemy('brute', [h], 1, [h.x + d * Math.cos(a), h.y + d * Math.sin(a)]);
			e.hp = e.maxHp = boss ? 1e9 : 680;
			e.speed = 84;
			e.boss = boss;
			e.dmg = 0;
			e.shotT = Infinity;
			return e;
		};
		const count = boss ? 1 : 24;
		const enemies = Array.from({ length: count }, spawn);
		r.moveEnemies = dt => {
			for (let i = 0; i < count; i++) {
				let e = enemies[i];
				if (e.dead) e = enemies[i] = spawn();
				if (boss) { e.x = h.x + 82; e.y = h.y; continue; }
				total++;
				if (e.frozenT > r.time || e.rootT > r.time) { controlled++; continue; }
				const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 1;
				let step = e.speed * dt;
				if (e.slowT > r.time) { controlled++; step *= 1 - e.slow; }
				if (d < 26) {
					touches++;
					const a = (lanes() - .5) * (pack ? 1.15 : 2 * Math.PI);
					e.x = h.x + Math.cos(a) * 230;
					e.y = h.y + Math.sin(a) * 230;
				} else {
					e.x += step * dx / d;
					e.y += step * dy / d;
				}
			}
		};
		const w = h.weapons.get(h.startWeapon);
		for (let i = 0; i < seconds * TICK_HZ; i++) {
			if (moving) {
				const a = i / TICK_HZ * 1.6;
				h.fx = h.mvx = -Math.sin(a);
				h.fy = h.mvy = Math.cos(a);
				h.x = 75 * (Math.cos(a) - 1);
				h.y = 75 * Math.sin(a);
				h.movedT = r.time;
			}
			const before = w.t;
			r.tick(1 / TICK_HZ);
			if (w.t > before && w.t > .1) attacks++;
			r.fx.length = 0;
		}
		assert.ok(Number.isFinite(h.dmg));
		assert.deepEqual([...h.weapons.keys()], [HEROES[hero].weapon]);
		if (enabled) assert.deepEqual(h.smithy.items, items);
		return { dps: Math.round(h.dmg / seconds), hitsTaken: touches, kills: h.kills, control: total ? Math.round(100 * controlled / total) : 0, attacks };
	} finally { Math.random = original; }
}
const rows = [];
for (const [set, items] of Object.entries(sets)) {
	for (const layout of ['pack', 'circle', 'boss']) for (const moving of [false, true]) {
		for (const hero in HEROES) {
			if (process.env.BENCH_HEROES && !process.env.BENCH_HEROES.split(',').includes(hero)) continue;
			rows.push({ set, layout, moving, hero, ...measure(hero, layout, moving, items) });
		}
	}
	if (file) writeFileSync(file, JSON.stringify({ seed, seconds, sets, rows }) + '\n');
}
if (!file) console.log(JSON.stringify({ seed, seconds, sets, rows }));
