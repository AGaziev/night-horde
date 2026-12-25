// #752 Why the witch falls: node pm/witch-cause.mjs <out dir> <old app> <new app> [jobs=2]
// Solo «Полная ночь», the seeds of pm/witch-pairs.mjs. First old and new: 30 pairs per bot; up to 60 when the 95% interval of
// the victories over both bots does not lie wholly beyond −7 points. Then one thing at a time on the new code, 30 seeds per bot.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url)), [out, oldApp, newApp, jobs = '2'] = process.argv.slice(2);
const BASE = +(process.env.SEEDS ?? 7520000); // SEEDS=7530000: seeds that no series has seen
const fly = 'witchFlight,witchVirage', toad = 'witchCircle,witchTsar';
export const ARMS = {
	old: { APP: oldApp, SIM_WANT: 'witchBroom,witchThief,witchHat,witchToad' }, new: { SIM_WANT: `${fly},${toad}` },
	none: { SIM_SKIP: `${fly},${toad}` }, fly: { SIM_WANT: fly, SIM_SKIP: toad }, toad: { SIM_WANT: toad, SIM_SKIP: fly },
	calm: { SIM_WANT: `${fly},${toad}`, SIM_WITCH_FLY: 'calm' }, through: { SIM_WANT: `${fly},${toad}`, SIM_WITCH_FLY: 'through' },
	fix: { SIM_WANT: `${fly},${toad}` }, // fix, fixAware: the push of the mushrooms, tried in fa1635e and taken back
	oldAware: { APP: oldApp, SIM_WANT: 'witchBroom,witchThief,witchHat,witchToad', SIM_WITCH_AWARE: '1' },
	newAware: { SIM_WANT: `${fly},${toad}`, SIM_WITCH_AWARE: '1' }, fixAware: { SIM_WANT: `${fly},${toad}`, SIM_WITCH_AWARE: '1' },
	still: { SIM_WANT: `${fly},${toad}`, SIM_WITCH_CIRCLE: '0' },
};
fs.mkdirSync(out, { recursive: true });
const file = (bot, i, arm) => path.join(out, `${bot}-${i}-${arm}.json`);
const run = (bot, i, arm) => fs.existsSync(file(bot, i, arm)) ? null : new Promise(done => {
	const seed = (bot === 'human' ? 2000 : 6000) + BASE + i;
	const child = spawn(process.execPath, [`--random-seed=${seed}`, path.join(root, 'pm/run-sim.mjs'), '1', '1', bot, '900', 'witch'], { cwd: root, env: { ...process.env, SIM_WANT: '', APP: newApp, SIM_WITCH: '1', MODE: 'night', K0: '0', ...ARMS[arm] } });
	let text = '', err = '';
	child.stdout.on('data', d => { text += d; });
	child.stderr.on('data', d => { err += d; });
	child.on('close', exit => {
		let result = null;
		try { result = JSON.parse(text); } catch { /* a failed attempt is kept as it is */ }
		fs.writeFileSync(file(bot, i, arm), JSON.stringify({ seed, arm, exit, stderr: err.slice(-1500), result }));
		done();
	});
});
async function all(from, to, arms) {
	const plan = [];
	for (let i = from; i < to; i++) for (const arm of arms) for (const bot of ['human', 'smart']) plan.push([bot, i, arm]);
	let next = 0;
	await Promise.all(Array.from({ length: +jobs }, async () => { while (next < plan.length) await run(...plan[next++]); }));
	console.log('готово', arms.join(), from, to);
}
const win = (bot, i, arm) => +!!JSON.parse(fs.readFileSync(file(bot, i, arm))).result?.logs[0].win;
// ONLY=oldAware,newAware PAIRS=60: just these.
if (process.argv[1] === fileURLToPath(import.meta.url) && process.env.ONLY) await all(0, +(process.env.PAIRS ?? 30), process.env.ONLY.split(','));
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await all(0, 30, ['old', 'new']);
	const d = ['human', 'smart'].flatMap(bot => Array.from({ length: 30 }, (_, i) => win(bot, i, 'new') - win(bot, i, 'old')));
	const mean = d.reduce((a, b) => a + b) / d.length, se = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / (d.length - 1) / d.length);
	const clear = mean + 1.96 * se < -.07;
	console.log('победы, п. п.', (100 * mean).toFixed(1), '±', (196 * se).toFixed(1), clear ? 'провал подтверждён, дальше 30 пар не нужно' : 'неясно, до 60 пар');
	if (!clear) await all(30, 60, ['old', 'new']);
	await all(0, 30, ['none', 'fly', 'toad', 'calm', 'through', 'still']);
}
