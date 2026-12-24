// #752 Paired terminal runs of the witch: node pm/witch-pairs.mjs <out dir> <old app> <new app> [jobs=2]
// One process per run, K0=0, the same --random-seed and heroes on both sides, the same simulator (SIM_WITCH=1).
// Files <cell>-<i>-<old|new>.json, an existing one is kept. The fifth argument: `repeat` runs the first pair of every cell
// again, `back` goes from the end, to help another process.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const [out, oldApp, newApp, jobs = '2', repeat] = process.argv.slice(2);
const others = ['knight', 'ranger', 'herald', 'smith', 'stormcaller', 'alchemist', 'spearmaiden'];
export const CELLS = [ // name, players, bot, mode, pairs
	['1-human-lunch', 1, 'human', 'lunch', 60], ['1-human-night', 1, 'human', 'night', 60], ['2-human-night', 2, 'human', 'night', 84],
	['4-human-lunch', 4, 'human', 'lunch', 60], ['1-smart-lunch', 1, 'smart', 'lunch', 60], ['1-smart-night', 1, 'smart', 'night', 60]];
const SIDES = { old: [oldApp, 'witchBroom,witchThief,witchHat,witchToad'], new: [newApp, 'witchFlight,witchVirage,witchCircle,witchTsar'] };
const plan = [];
CELLS.forEach(([name, n, bot, mode, pairs], c) => {
	for (let i = 0; i < (repeat === 'repeat' ? 1 : pairs); i++) for (const side of ['old', 'new']) {
		const team = ['witch', ...Array.from({ length: n - 1 }, (_, k) => others[(i + k * 2) % 7])].join();
		plan.push({ i, c, side, file: path.join(out, `${name}-${i}-${side}.json`), seed: 7520000 + 1000 * (c + 1) + i, args: [String(n), '1', bot, mode === 'lunch' ? '600' : '900', team], mode });
	}
});
plan.sort((a, b) => a.i / CELLS[a.c][4] - b.i / CELLS[b.c][4] || a.c - b.c); // every cell grows evenly
if (repeat === 'back') plan.reverse();
fs.mkdirSync(out, { recursive: true });
const attempt = p => fs.existsSync(p.file) ? Promise.resolve() : new Promise(resolve => {
	const [APP, SIM_WANT] = SIDES[p.side], args = [`--random-seed=${p.seed}`, path.join(root, 'pm/run-sim.mjs'), ...p.args];
	const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, APP, SIM_WANT, SIM_WITCH: '1', MODE: p.mode, K0: '0' } });
	let text = '', err = '';
	child.stdout.on('data', d => { text += d; });
	child.stderr.on('data', d => { err += d; });
	child.on('close', exit => {
		let result = null;
		try { result = JSON.parse(text); } catch { /* a failed attempt is kept as it is */ }
		fs.writeFileSync(p.file, JSON.stringify({ seed: p.seed, side: p.side, team: p.args[4], exit, stderr: err.slice(-1500), result }));
		resolve();
	});
});
let next = 0, done = 0;
const worker = async () => { while (next < plan.length) { await attempt(plan[next++]); if (++done % 40 === 0) console.log(`${done}/${plan.length}`); } };
await Promise.all(Array.from({ length: +jobs }, worker));
console.log('готово', plan.length);
