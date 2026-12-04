// Planned balance matrix: one pm/run-sim.mjs process per attempt, so every attempt has its own V8 seed.
// node pm/balance-matrix.mjs <out dir> [jobs=2] [cells csv] [runs=60]
// Cells: "<players>-<bot>-<mode>", default human 1–4 and smart 1 in night and lunch.
// APP=<app dir> selects the code variant (default ../app); the simulator itself always comes from this checkout.
// Attempt i of a cell uses K0=i and --random-seed=SEED0+cellIndex*1000+i, identical for every revision.
// Each attempt is written as <cell>/<i>.json ({seed,k0,cmd,exit,stderr,result}); an existing file is kept (resume).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [outDir, jobsS = '2', cellsS, runsS = '60'] = process.argv.slice(2);
if (!outDir) { console.error('usage: node pm/balance-matrix.mjs <out dir> [jobs] [cells] [runs]'); process.exit(2); }
const DEFAULT = ['1-human-night', '2-human-night', '3-human-night', '4-human-night', '1-smart-night',
	'1-human-lunch', '2-human-lunch', '3-human-lunch', '4-human-lunch', '1-smart-lunch'];
const cells = cellsS ? cellsS.split(',') : DEFAULT;
const RUNS = +runsS, JOBS = Math.max(1, +jobsS), SEED0 = +(process.env.SEED0 ?? 150000);
const APP = process.env.APP ?? path.join(root, 'app');

const plan = [];
for (const cell of cells) {
	const [players, bot, mode] = cell.split('-');
	const ci = DEFAULT.indexOf(cell) >= 0 ? DEFAULT.indexOf(cell) : 20 + cells.indexOf(cell);
	fs.mkdirSync(path.join(outDir, cell), { recursive: true });
	for (let i = 0; i < RUNS; i++) plan.push({ cell, players, bot, mode, i, k0: i, seed: SEED0 + ci * 1000 + i });
}
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({ app: APP, node: process.version, seed0: SEED0, runs: RUNS, cells }, null, 2) + '\n');

function attempt(p) {
	const file = path.join(outDir, p.cell, `${p.i}.json`);
	if (fs.existsSync(file)) return Promise.resolve();
	const args = [`--random-seed=${p.seed}`, path.join(root, 'pm/run-sim.mjs'), p.players, '1', p.bot];
	const env = { ...process.env, APP, MODE: p.mode, K0: String(p.k0) };
	return new Promise((resolve) => {
		const child = spawn(process.execPath, args, { env, cwd: root });
		let out = '', err = '';
		child.stdout.on('data', (d) => { out += d; });
		child.stderr.on('data', (d) => { err += d; });
		child.on('close', (code) => {
			let result = null;
			try { result = JSON.parse(out); } catch { /* recorded as a failed attempt */ }
			fs.writeFileSync(file, JSON.stringify({ seed: p.seed, k0: p.k0, cmd: `MODE=${p.mode} K0=${p.k0} node ${args.join(' ')}`, exit: code, stderr: err.slice(-2000), result }));
			resolve();
		});
	});
}

let next = 0, done = 0;
const started = Date.now();
async function worker() {
	while (next < plan.length) {
		const p = plan[next++];
		await attempt(p);
		if (++done % 20 === 0) console.error(`${done}/${plan.length} ${Math.round((Date.now() - started) / 1000)}s`);
	}
}
await Promise.all(Array.from({ length: JOBS }, worker));
console.error(`done ${plan.length} attempts in ${Math.round((Date.now() - started) / 1000)}s`);
