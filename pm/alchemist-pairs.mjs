// #758 Paired terminal runs of the alchemist, alone in the full night: node pm/alchemist-pairs.mjs <out dir> <old app> <new app> [jobs=2] [pairs=60]
// One process per run, K0=0, the same --random-seed on both sides, the same simulator and hands (alchemist-hand.mjs).
// Files <bot>-<i>-<old|new>.json, an existing one is kept, so a stopped series goes on from where it was.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [out, oldApp, newApp, jobs = '2', pairs = '60'] = process.argv.slice(2);
const both = 'quicksilver,gild,fuel,alchemistSalamander,';
const SIDES = { old: [oldApp, both + 'alchemistTiny,alchemistGiant'], new: [newApp, both + 'alchemistGlass,alchemistShatter'] };
const plan = [];
for (let i = 0; i < +pairs; i++) ['human', 'smart'].forEach((bot, c) => { for (const side of ['old', 'new']) plan.push({ side, bot, seed: 7580100 + 1000 * (c + 1) + i, file: path.join(out, `${bot}-${i}-${side}.json`) }); });
fs.mkdirSync(out, { recursive: true });

const run = p => fs.existsSync(p.file) ? Promise.resolve() : new Promise(resolve => {
	const [app, SIM_WANT] = SIDES[p.side], handFile = p.file + '.hand';
	const args = ['--import', pathToFileURL(path.join(root, 'pm/alchemist-hand.mjs')).href, `--random-seed=${p.seed}`, path.join(root, 'pm/run-sim.mjs'), '1', '1', p.bot, '900', 'alchemist'];
	const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, APP: path.resolve(app), SIM_WANT, SIM_VERB_DASH: undefined, SIM_HAND_OUT: handFile, MODE: 'night', K0: '0' } });
	let text = '', err = '';
	child.stdout.on('data', d => { text += d; });
	child.stderr.on('data', d => { err += d; });
	child.on('close', exit => {
		let result = null, hand = null;
		try { result = JSON.parse(text); } catch { /* a failed attempt is kept as it is */ }
		try { hand = JSON.parse(fs.readFileSync(handFile, 'utf8')); fs.rmSync(handFile); } catch { /* the same */ }
		fs.writeFileSync(p.file, JSON.stringify({ ...p, file: undefined, exit, stderr: err.slice(-1500), hand, result }));
		resolve();
	});
});

let next = 0, done = 0;
const worker = async () => { while (next < plan.length) { await run(plan[next++]); if (++done % 20 === 0) console.log(`${done}/${plan.length}`); } };
await Promise.all(Array.from({ length: +jobs }, worker));
console.log('готово', plan.length);
