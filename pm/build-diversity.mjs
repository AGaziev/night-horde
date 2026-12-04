// #18: build repetition across consecutive runs of the same bot seat in pm/run-sim.mjs output.
// node pm/build-diversity.mjs <label>=<sim.json> [...] > table.md
// A build is the set of base weapons at the end of the run (a duo counts as its parts, an evolution as its source).
// «Repeat» = share of picked weapons (not the hero's starting one) that were in the same seat's previous two runs.
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { DUOS, EVOS, HEROES } = await import(APP + '/public/shared/content.js');
import fs from 'node:fs';

const pct = (x) => (x * 100).toFixed(1).replace('.', ',');
function wilson(k, n, z = 1.96) {
	const p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
	return `${pct(c - h)}–${pct(c + h)}`;
}
const base = (id) => DUOS[id]?.parts ?? (EVOS[id] ? [EVOS[id].from] : [id]);
const jaccard = (a, b) => { const u = new Set([...a, ...b]); return u.size ? [...a].filter((x) => b.has(x)).length / u.size : 1; };

const rows = ['| Серия | Забегов (терминальных) | Победы, % [Wilson 95%] | Повтор оружия из 2 прошлых забегов места | Jaccard соседних забегов, ср. | Уникальных наборов | Топ-1 оружие, доля забегов-мест |',
	'|---|---|---|---|---|---|---|'];
for (const arg of process.argv.slice(2)) {
	const [label, file] = arg.split('=');
	const sim = JSON.parse(fs.readFileSync(file, 'utf8'));
	const ok = sim.logs.filter((l, i) => sim.completion[i]?.terminal);
	const seats = new Map();
	let rep = 0, picked = 0, jac = 0, jn = 0;
	const sets = new Set(), count = {};
	let seatRuns = 0;
	for (const log of sim.logs) log.team.forEach((p, seat) => {
		const build = new Set(p.build.weapons.map((w) => w.replace(/\d+$/, '')).flatMap(base));
		const hist = seats.get(seat) ?? [];
		const recent = new Set(hist.slice(-2).flatMap((b) => [...b]));
		const start = HEROES[p.hero]?.weapon;
		for (const id of build) if (id !== start) { picked++; if (recent.has(id)) rep++; }
		if (hist.length) { jac += jaccard(build, hist.at(-1)); jn++; }
		hist.push(build); seats.set(seat, hist);
		sets.add([...build].sort().join('+'));
		for (const id of build) count[id] = (count[id] ?? 0) + 1;
		seatRuns++;
	});
	const wins = ok.filter((l) => l.win).length;
	const [topId, topN] = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
	rows.push(`| ${label} | ${sim.logs.length} (${ok.length}) | ${wins}/${ok.length} (${pct(wins / ok.length)}%) [${wilson(wins, ok.length)}] | ${rep}/${picked} (${pct(rep / picked)}%) | ${(jac / jn).toFixed(3).replace('.', ',')} | ${sets.size}/${seatRuns} | ${topId} ${pct(topN / seatRuns)}% |`);
}
console.log(rows.join('\n'));
