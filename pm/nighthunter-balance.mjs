// #436 addressed balance: pm/balance-matrix.mjs output of two revisions run with SIM_WANT=sickle,traps,nighthunter (seat 1
// builds «Ночной ловчий»). Per cell and in total over the attempts where seat 1 fused the duo in a revision: wins, the
// seat-1 downs within 30 s after the fusion, and the share of seat-1 downs whose last 10 s were led by a Громила.
// node pm/nighthunter-balance.mjs <baseline dir> <candidate dir>
import fs from 'node:fs';
import path from 'node:path';

const [baseDir, candDir] = process.argv.slice(2);
const load = (dir) => {
	const out = new Map();
	for (const cell of fs.readdirSync(dir)) {
		if (!fs.statSync(path.join(dir, cell)).isDirectory()) continue;
		for (const f of fs.readdirSync(path.join(dir, cell))) {
			const j = JSON.parse(fs.readFileSync(path.join(dir, cell, f), 'utf8'));
			const c = j.result?.completion?.[0], l = j.result?.logs?.[0];
			out.set(`${cell}/${f}`, { cell, terminal: !!(c?.terminal && c.state === 'over' && c.finishCalls === 1), log: l });
		}
	}
	return out;
};
const seat = (l) => l.team.find((p) => p.pid === 1);
const fusedAt = (l) => seat(l).duos?.find((d) => d[1] === 'nighthunter')?.[0] ?? null;
const lead = (d) => Object.entries(d.last10 ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0];
function stats(runs) {
	const s = { n: 0, wins: 0, nh: 0, nhWins: 0, down30: 0, downsAfter: 0, bruteLed: 0 };
	for (const r of runs) {
		if (!r.terminal) continue;
		s.n++; s.wins += r.log.win ? 1 : 0;
		const t = fusedAt(r.log);
		if (t === null) continue;
		s.nh++; s.nhWins += r.log.win ? 1 : 0;
		for (const d of seat(r.log).deaths ?? []) {
			if (d.t < t) continue;
			s.downsAfter++;
			if (d.t - t <= 30) s.down30++;
			if (lead(d) === 'brute') s.bruteLed++;
		}
	}
	return s;
}
const wilson = (k, n) => {
	if (!n) return '—';
	const z = 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
	return `${(100 * (c - h)).toFixed(1)}–${(100 * (c + h)).toFixed(1)}`;
};
const pct = (k, n) => n ? `${(100 * k / n).toFixed(1)} %` : '—';
const B = load(baseDir), C = load(candDir);
const cells = [...new Set([...B.values()].map((r) => r.cell))].sort();
console.log('| Ячейка | main: победы [Wilson 95 %] | кандидат: победы [Wilson 95 %] | пар, +/− | Собрали связку main / канд. | Победы с связкой main / канд. | Падения ≤30 с после связки main / канд. | Падений после связки, где вёл Громила, main / канд. |');
console.log('|---|---|---|---|---|---|---|---|');
const rows = [...cells, 'всего'];
for (const cell of rows) {
	const keys = [...B.keys()].filter((k) => cell === 'всего' || B.get(k).cell === cell);
	const b = stats(keys.map((k) => B.get(k))), c = stats(keys.filter((k) => C.has(k)).map((k) => C.get(k)));
	let plus = 0, minus = 0, pairs = 0;
	for (const k of keys) {
		const x = B.get(k), y = C.get(k);
		if (!x?.terminal || !y?.terminal) continue;
		pairs++;
		if (!x.log.win && y.log.win) plus++;
		if (x.log.win && !y.log.win) minus++;
	}
	console.log(`| ${cell} | ${b.wins}/${b.n} (${pct(b.wins, b.n)}) [${wilson(b.wins, b.n)}] | ${c.wins}/${c.n} (${pct(c.wins, c.n)}) [${wilson(c.wins, c.n)}] | ${pairs}, +${plus}/−${minus} | ${b.nh} / ${c.nh} | ${b.nhWins}/${b.nh} / ${c.nhWins}/${c.nh} | ${b.down30} / ${c.down30} | ${b.bruteLed}/${b.downsAfter} / ${c.bruteLed}/${c.downsAfter} |`);
}
const nt = (m) => [...m.values()].filter((r) => !r.terminal).length;
console.log(`\nНезавершённых попыток: main ${nt(B)}, кандидат ${nt(C)}.`);
