import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builds, checkpoints, measure } from '../../pm/weapon-path-bench.mjs';
import { weaponPaths } from '../public/shared/weapon-paths.js';

for (const hero of Object.keys(builds)) {
	for (const [point, { level }] of checkpoints.entries()) {
		test(hero + ' · сила и живучесть на уровне ' + level, () => {
			const samples = (path, kind) => builds[hero].map((_, i) => measure(hero, i, path, point, kind));
			const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
			const regular = mean(samples(null, 'boss'));
			const pack = mean(samples(null, 'pack'));
			const paths = weaponPaths[hero].filter(p => !p.move);
			const damage = paths.map(p => mean(samples(p.id, 'boss')));
			const median = values => [...values].sort((a, b) => a - b)[1];
			const ratio = median(damage) / regular;
			assert.ok(ratio >= .95 && ratio <= 1.15, 'Урон по боссу: ' + ratio);
			const solo = paths.findIndex(p => p.id === 'forkedStorm' || p.id === 'bellEcho');
			if (solo >= 0) {
				const others = damage.filter((_, index) => index !== solo);
				const best = Math.max(...others), target = .85 * best;
				// Если 85% лидера вытесняют медиану за верхний предел,
				// подтягиваем путь хотя бы до второго соседнего оружия.
				const floor = median([...others, target]) <= 1.15 * regular ? target : Math.min(...others);
				assert.ok(damage[solo] >= floor && damage[solo] <= best, paths[solo].name + ' · ' + damage[solo]);
			}
			for (const p of paths) {
				const kills = mean(samples(p.id, 'pack')) / pack;
				assert.ok(kills <= 1.25, p.name + ' · убийства рядовых: ' + kills);
			}
			const usual = samples(null, 'life'), trial = samples(paths[0].id, 'life');
			for (const stat of ['maxHp', 'armor', 'regen', 'life']) {
				const ratio = mean(trial.map(h => h[stat])) / mean(usual.map(h => h[stat]));
				assert.ok(ratio >= .95 && ratio <= 1.10, stat + ': ' + ratio);
			}
		});
	}
}
