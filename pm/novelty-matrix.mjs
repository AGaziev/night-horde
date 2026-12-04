// #18 soft novelty: paired base/candidate matrix with a fixed input history per attempt.
// node pm/novelty-matrix.mjs <out dir> [cells csv] [runs=60]     APP_BASE=<base app dir> (required), APP=<candidate> (default ../app)
// node pm/novelty-matrix.mjs --summary <out dir> > table.md
// Cell "<players>-<bot>-<mode>". Attempt i: one pm/run-sim.mjs process, K0=i, --random-seed=SEED0+cellIndex*1000+i.
// Its input history (SIM_RECENT) is the base build of attempt i-1 (attempt 0 takes an extra base attempt `runs`, run without
// history) and is written into the attempt file, so base and candidate play the same seed against the same history.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const DEFAULT = ['2-human-lunch', '3-human-night', '3-human-lunch', '4-human-night', '4-human-lunch', '1-smart-night', '1-smart-lunch'];
const SEED0 = +(process.env.SEED0 ?? 160000);

async function content(app) { return import(path.join(app, 'public/shared/content.js')); }
const baseIds = (C, log) => log.team.map((p) => [...new Set(p.build.weapons.map((w) => w.replace(/\d+$/, ''))
	.flatMap((id) => C.DUOS[id]?.parts ?? (C.EVOS[id] ? [C.EVOS[id].from] : [id])))]);

function attempt(app, cell, ci, i, recent) {
	const [players, bot, mode] = cell.split('-');
	const seed = SEED0 + ci * 1000 + i;
	const env = { ...process.env, APP: app, MODE: mode, K0: String(i), SIM_UID: '1' };
	delete env.SIM_RECENT;
	if (recent) env.SIM_RECENT = recent.map((ids) => ids.join(',')).join(';');
	const args = [`--random-seed=${seed}`, path.join(root, 'pm/run-sim.mjs'), players, '1', bot];
	const r = spawnSync(process.execPath, args, { env, cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
	let result = null;
	try { result = JSON.parse(r.stdout); } catch { /* a failed attempt is recorded as such */ }
	return { seed, k0: i, recent: env.SIM_RECENT ?? null, exit: r.status, stderr: (r.stderr ?? '').slice(-2000), result };
}

if (process.argv[2] === '--summary') {
	const dir = process.argv[3];
	const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
	const C = await content(m.candidate);
	const pct = (x) => (x * 100).toFixed(1).replace('.', ',');
	const num = (x, d = 2) => x.toFixed(d).replace('.', ',');
	const wil = (k, n, z = 1.96) => { const p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d; return `${pct(c - h)}–${pct(c + h)}`; };
	const pci = (d) => { const mu = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((s, x) => s + (x - mu) ** 2, 0) / Math.max(1, d.length - 1)), h = 1.96 * sd / Math.sqrt(d.length); return `${num(mu * 100, 1)} [${num((mu - h) * 100, 1)}…${num((mu + h) * 100, 1)}]`; };
	const out = ['| Ячейка | Пар (терминальных в обеих) | Победы база → кандидат, % [Wilson 95%] | Разница побед, п. п. [парный 95%] | Повтор оружия из входной истории, база → кандидат | Мест со связкой, база → кандидат | Связок на место, база → кандидат | Оружий на место, база → кандидат |',
		'|---|---|---|---|---|---|---|---|'];
	for (const cell of m.cells) {
		const load = (rev, i) => JSON.parse(fs.readFileSync(path.join(dir, cell, `${rev}-${i}.json`), 'utf8'));
		const term = (a) => a.exit === 0 && a.result?.completion?.[0]?.terminal === true && a.result.logs?.length === 1;
		const pairs = [];
		for (let i = 0; i < m.runs; i++) {
			const b = load('base', i), c = load('cand', i);
			if (b.recent !== c.recent || b.seed !== c.seed) throw Error(`${cell} ${i}: inputs differ`);
			if (term(b) && term(c)) pairs.push({ b: b.result.logs[0], c: c.result.logs[0], hist: b.recent.split(';').map((s) => new Set(s.split(','))) });
		}
		const stat = (key) => {
			let wins = 0, rep = 0, picked = 0, seats = 0, withDuo = 0, duos = 0, weapons = 0;
			for (const p of pairs) {
				const log = p[key];
				if (log.win) wins++;
				baseIds(C, log).forEach((ids, s) => {
					const start = C.HEROES[log.team[s].hero]?.weapon;
					for (const id of ids) if (id !== start) { picked++; if (p.hist[s]?.has(id)) rep++; }
					const nd = log.team[s].build.weapons.filter((w) => C.DUOS[w.replace(/\d+$/, '')]).length;
					seats++; duos += nd; if (nd) withDuo++; weapons += ids.length;
				});
			}
			return { wins, rep, picked, seats, withDuo, duos, weapons };
		};
		const b = stat('b'), c = stat('c'), n = pairs.length;
		out.push(`| ${cell} | ${n} | ${b.wins}/${n} (${pct(b.wins / n)}%) [${wil(b.wins, n)}] → ${c.wins}/${n} (${pct(c.wins / n)}%) [${wil(c.wins, n)}] | ${pci(pairs.map((p) => +p.c.win - +p.b.win))} | ${pct(b.rep / b.picked)}% → ${pct(c.rep / c.picked)}% | ${pct(b.withDuo / b.seats)}% → ${pct(c.withDuo / c.seats)}% | ${num(b.duos / b.seats)} → ${num(c.duos / c.seats)} | ${num(b.weapons / b.seats)} → ${num(c.weapons / c.seats)} |`);
	}
	console.log(out.join('\n'));
	process.exit(0);
}

const [outDir, cellsS, runsS = '60'] = process.argv.slice(2);
const APP_BASE = process.env.APP_BASE, APP = process.env.APP ?? path.join(root, 'app');
if (!outDir || !APP_BASE) { console.error('usage: APP_BASE=<dir> node pm/novelty-matrix.mjs <out dir> [cells] [runs]'); process.exit(2); }
const cells = cellsS ? cellsS.split(',') : DEFAULT, RUNS = +runsS;
const C = await content(APP_BASE);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'manifest.json'),
	JSON.stringify({ base: APP_BASE, candidate: APP, node: process.version, seed0: SEED0, runs: RUNS, cells }, null, 2) + '\n');
const started = Date.now();
for (const cell of cells) {
	const ci = DEFAULT.indexOf(cell) >= 0 ? DEFAULT.indexOf(cell) : 20 + cells.indexOf(cell);
	fs.mkdirSync(path.join(outDir, cell), { recursive: true });
	const file = (rev, i) => path.join(outDir, cell, `${rev}-${i}.json`);
	const run = (rev, app, i, recent) => {
		if (fs.existsSync(file(rev, i))) return JSON.parse(fs.readFileSync(file(rev, i), 'utf8'));
		const a = attempt(app, cell, ci, i, recent);
		fs.writeFileSync(file(rev, i), JSON.stringify(a));
		return a;
	};
	let prev = run('base', APP_BASE, RUNS, null);
	for (let i = 0; i < RUNS; i++) {
		const log = prev.result?.logs?.[0];
		const recent = log ? baseIds(C, log) : null;
		prev = run('base', APP_BASE, i, recent);
		run('cand', APP, i, recent);
	}
	console.error(`${cell} done ${Math.round((Date.now() - started) / 1000)}s`);
}
