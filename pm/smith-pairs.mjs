// #750 Paired terminal runs of the smith: node pm/smith-pairs.mjs <out dir> <old app> <new app> [jobs=2] [repeat]
// One process per run, K0=0, the same --random-seed and heroes on both sides, the same simulator and hands (smith-hand.mjs).
// Files <cell>-<i>-<old|new>.json, an existing one is kept. `repeat` plays the first pair of every cell.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [out, oldApp, newApp, jobs = '2', repeat] = process.argv.slice(2);
const others = ['knight', 'witch', 'ranger', 'herald', 'stormcaller', 'alchemist', 'spearmaiden'];
const CELLS = [ // name, players, bot, mode, pairs
	['1-human-lunch', 1, 'human', 'lunch', 60], ['1-human-night', 1, 'human', 'night', 60], ['2-human-night', 2, 'human', 'night', 60],
	['4-human-lunch', 4, 'human', 'lunch', 60], ['1-smart-lunch', 1, 'smart', 'lunch', 60], ['1-smart-night', 1, 'smart', 'night', 60]];
const SIDES = { old: [oldApp, 'whirl,smithTop,smithNails,smithTurnip,smithAccordion,smithDance'],
	new: [newApp, 'whirl,smithTwin,smithBlow,smithCrack,smithAnvil,smithHeat'] };
const plan = [];
CELLS.forEach(([name, n, bot, mode, pairs], c) => {
	for (let i = 0; i < (repeat ? 1 : pairs); i++) for (const side of ['old', 'new']) {
		const team = ['smith', ...Array.from({ length: n - 1 }, (_, k) => others[(i + k * 2) % 7])].join();
		plan.push({ i, c, side, file: path.join(out, `${name}-${i}-${side}.json`), seed: 7500000 + 1000 * (c + 1) + i,
			args: [String(n), '1', bot, mode === 'lunch' ? '600' : '900', team], mode });
	}
});
plan.sort((a, b) => a.i - b.i || a.c - b.c); // every cell grows evenly
fs.mkdirSync(out, { recursive: true });

const attempt = p => fs.existsSync(p.file) ? Promise.resolve() : new Promise(resolve => {
	const [app, SIM_WANT] = SIDES[p.side], APP = path.resolve(app), handFile = p.file + '.hand';
	const args = ['--import', pathToFileURL(path.join(root, 'pm/smith-hand.mjs')).href, `--random-seed=${p.seed}`, path.join(root, 'pm/run-sim.mjs'), ...p.args];
	const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, APP, SIM_WANT, SIM_VERB_DASH: undefined, SIM_HAND_OUT: handFile, MODE: p.mode, K0: '0' } });
	let text = '', err = '';
	child.stdout.on('data', d => { text += d; });
	child.stderr.on('data', d => { err += d; });
	child.on('close', exit => {
		let result = null, hand = null;
		try { result = JSON.parse(text); } catch { /* a failed attempt is kept as it is */ }
		try { hand = JSON.parse(fs.readFileSync(handFile, 'utf8')); fs.rmSync(handFile); } catch { /* the same */ }
		fs.writeFileSync(p.file, JSON.stringify({ seed: p.seed, side: p.side, team: p.args[4], exit, stderr: err.slice(-1500), hand, result }));
		resolve();
	});
});

let next = 0, done = 0;
const worker = async () => { while (next < plan.length) { await attempt(plan[next++]); if (++done % 40 === 0) console.log(`${done}/${plan.length}`); } };
await Promise.all(Array.from({ length: +jobs }, worker));
console.log('готово', plan.length);
