import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const sum = xs => xs.reduce((a, b) => a + b, 0);
const mean = xs => sum(xs) / xs.length;
const fmt = x => x.toFixed(1).replace('.', ',');
const range = (xs, scale) => {
	const m = mean(xs), n = xs.length;
	const margin = 1.96 * Math.sqrt(sum(xs.map(x => (x - m) ** 2)) / (n * (n - 1)));
	return [m, m - margin, m + margin].map(x => fmt(x * scale));
};

export function transitions(rows) {
	const table = Array.from({ length: 3 }, () => [0, 0, 0]);
	for (const { standard, dance } of rows) table[standard.grade][dance.grade]++;
	return table;
}

export function paired(rows, value, scale = 1) {
	const a = rows.map(x => value(x.standard)), b = rows.map(x => value(x.dance));
	assert.ok([...a, ...b].every(Number.isFinite));
	return range(b.map((v, i) => v - a[i]), scale);
}

// Exact two-sided McNemar test, conditioning on discordant pairs.
export function exactTime(rows) {
	const gains = rows.filter(r => r.standard.grade !== 1 && r.dance.grade === 1).length;
	const losses = rows.filter(r => r.standard.grade === 1 && r.dance.grade !== 1).length;
	const n = gains + losses;
	let term = 2 ** -n, tail = term;
	for (let i = 1; i <= Math.min(gains, losses); i++) {
		term *= (n - i + 1) / i;
		tail += term;
	}
	return Math.min(1, 2 * tail);
}

function report(rows) {
	assert.equal(rows.length, 120);
	assert.equal(new Set(rows.map(r => r.seed)).size, 120);
	for (const mode of ['night', 'lunch']) {
		const all = rows.filter(r => r.mode === mode);
		assert.equal(all.length, 60);
		const fights = all.filter(r => r.standard.fight !== null);
		const killed = fights.filter(r => r.standard.grade === 2 && r.dance.grade === 2);
		console.log(mode, 'prelude', all.filter(r => r.pre !== null).length, 'fights', fights.length,
			'direct', all.filter(r => r.direct).length, 'transitions', transitions(all));
		console.log('time p', exactTime(all));
		for (const [label, fn] of Object.entries({
			time: x => +(x.grade === 1), kill: x => +(x.grade === 2), win: x => +(x.grade > 0),
		})) {
			console.log(label, ...['standard', 'dance'].map(arm => sum(all.map(r => fn(r[arm])))), paired(all, fn, 100));
		}
		for (const [key, cohort] of [['hpLost', fights], ['falls', fights], ['killSec', killed]]) {
			console.log(key, cohort.length, ...['standard', 'dance'].map(arm => {
				const values = cohort.map(r => r[arm][key]);
				return key === 'falls' ? sum(values) : fmt(mean(values));
			}), cohort.length > 1 ? paired(cohort, x => x[key], key === 'falls' ? 100 : 1) : '—');
		}
		for (const arm of ['standard', 'dance']) {
			const times = fights.filter(r => r[arm].grade === 2).map(r => r[arm].killSec).sort((a, b) => a - b);
			console.log(arm, 'kills', times.length, 'mean', fmt(mean(times)), 'median', mean([times[(times.length - 1) >> 1], times[times.length >> 1]]));
		}
	}
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	report(readFileSync(process.argv[2] ?? new URL('pairs.jsonl', import.meta.url), 'utf8').trim().split('\n').map(line => JSON.parse(line)));
}
