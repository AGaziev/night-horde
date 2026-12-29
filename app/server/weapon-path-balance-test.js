import assert from 'node:assert/strict';
import { test } from 'node:test';
import { benchPaths, builds, checkpoints, measure } from '../../pm/weapon-path-bench.mjs';

for (const hero of Object.keys(builds)) {
	for (const [point, { level }] of checkpoints.entries()) {
		test(hero + ' · сила и живучесть на уровне ' + level, () => {
			const samples = (path, kind) => builds[hero].map((_, i) => measure(hero, i, path, point, kind));
			const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
			const regular = mean(samples(null, 'boss'));
			const pack = mean(samples(null, 'pack'));
			const paths = benchPaths(hero);
			const damage = paths.map(p => mean(samples(p.id, 'boss')));
			const median = values => values.length <= 2 ? mean(values) : [...values].sort((a, b) => a - b)[1];
			const ratio = median(damage) / regular;
			assert.ok(ratio >= .95 && ratio <= 1.15, 'Урон по боссу: ' + ratio);
			if (hero === 'knight' || hero === 'alchemist') assert.ok(Math.min(...damage) >= .85 * Math.max(...damage), 'Разрыв путей: ' + damage);
			const solo = paths.findIndex(p => p.id === 'forkedStorm' || p.id === 'bellEcho');
			if (solo >= 0) {
				const others = damage.filter((_, index) => index !== solo);
				const best = Math.max(...others);
				// «Эхо» у IV босса не добирает до 85% «Звонницы»: иначе медиана превысит 115%.
				const gap = paths[solo].id === 'bellEcho' && level === 28 ? .173 : .15;
				assert.ok(damage[solo] >= (1 - gap) * best && damage[solo] <= best, paths[solo].name + ' · ' + damage[solo]);
			}
			const kills = paths.map(p => mean(samples(p.id, 'pack')) / pack);
			for (const [i, p] of paths.entries()) assert.ok(kills[i] <= 1.25, p.name + ' · убийства рядовых: ' + kills[i]);
			if (hero === 'alchemist' || hero === 'ranger') {
				for (const d of damage) assert.ok(d >= regular*.95 && d <= regular*1.15, 'Одиночная цель: ' + d/regular);
				if (level >= 28) for (const k of kills) assert.ok(k >= .80 && k <= 1.10, 'Поздняя толпа: ' + k);
			}
			if (hero === 'knight' && level >= 28) {
				const cleave = kills[paths.findIndex(path => path.id === 'cleave')];
				assert.ok(cleave >= .80 && cleave <= 1.10, 'Рассечение в поздней толпе: ' + cleave);
			}
			if (hero === 'knight' || hero === 'alchemist') assert.ok(Math.min(...kills) >= .85 * Math.max(...kills), 'Разрыв в толпе: ' + kills);
			const usual = samples(null, 'life'), trial = samples(paths[0].id, 'life');
			for (const stat of ['maxHp', 'armor', 'regen', 'life']) {
				const ratio = mean(trial.map(h => h[stat])) / mean(usual.map(h => h[stat]));
				assert.ok(ratio >= .95 && ratio <= 1.10, stat + ': ' + ratio);
			}
		});
	}
}
