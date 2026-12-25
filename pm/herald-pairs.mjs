// #759 Paired terminal runs of the ringer, the solo «Полная ночь» first of all: did the new moves cost him his life?
//   node pm/herald-pairs.mjs run <out dir> <old app> <new app> [jobs=2] [pairs=60] [first=0]     an existing file is kept
//   node pm/herald-pairs.mjs report <out dir>
// NEW_CARDS=<csv> asks for other cards on the new side: which of them costs the life.
// One process per run, K0=0, the same --random-seed and bot on both sides, the hands of herald-hand.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url)), [mode, out, ...rest] = process.argv.slice(2);
const CELLS = [['1-human-night', 'human', 7592000], ['1-smart-night', 'smart', 7596000]];
if (mode === 'run') {
	const [oldApp, newApp, jobs = '2', pairs = '60', first = '0'] = rest, plan = [];
	const SIDES = { old: [oldApp, 'heraldHat,heraldBrood,heraldRide,heraldRink,heraldTail,heraldPile'], new: [newApp, process.env.NEW_CARDS ?? 'heraldCall,heraldPeal,heraldAlarm,heraldStrikes,heraldStreet,heraldSquare'] };
	for (let i = +first; i < +first + +pairs; i++) for (const [name, bot, seed] of CELLS.filter(q => !process.env.BOT || q[1] === process.env.BOT)) for (const side of (process.env.SIDES ?? 'old,new').split(',')) plan.push({ side, bot, seed: seed + i, file: path.join(out, `${name}-${i}-${side}.json`) });
	fs.mkdirSync(out, { recursive: true });
	const attempt = async p => {
		if (fs.existsSync(p.file)) return;
		while (os.loadavg()[0] > 15 && !process.env.ANY_LOAD) await sleep(20000);
		const [app, SIM_WANT] = SIDES[p.side], SIM_HAND_OUT = p.file + '.hand';
		const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(root, 'pm/herald-hand.mjs')).href, `--random-seed=${p.seed}`, path.join(root, 'pm/run-sim.mjs'), '1', '1', p.bot, '900', 'herald'],
			{ cwd: root, env: { ...process.env, APP: path.resolve(app), SIM_WANT, SIM_HAND_OUT, MODE: 'night', K0: '0' } });
		let text = '', err = '';
		child.stdout.on('data', d => { text += d; });
		child.stderr.on('data', d => { err += d; });
		const exit = await new Promise(done => child.on('close', done));
		let result = null, hand = null;
		try { result = JSON.parse(text); hand = JSON.parse(fs.readFileSync(SIM_HAND_OUT, 'utf8')); fs.rmSync(SIM_HAND_OUT); } catch { /* a failed attempt is kept as it is */ }
		fs.writeFileSync(p.file, JSON.stringify({ seed: p.seed, side: p.side, exit, stderr: err.slice(-1500), hand, result }));
	};
	let next = 0, done = 0;
	const worker = async () => { while (next < plan.length && !fs.existsSync(path.join(out, 'STOP'))) { await attempt(plan[next++]); if (++done % 20 === 0) console.log(`${done}/${plan.length}`); } };
	await Promise.all(Array.from({ length: +jobs }, worker));
	console.log('готово', done);
} else {
	const runs = new Map(), broken = [];
	for (const file of fs.readdirSync(out).filter(f => f.endsWith('.json'))) {
		const { result, hand } = JSON.parse(fs.readFileSync(path.join(out, file), 'utf8')), log = result?.logs?.[0], me = log?.team[0];
		if (!log || !hand || !result.completion[0].terminal) { broken.push(file); continue; }
		const lord = log.bosses.find(b => b.type === 'boss'), at = lord?.at ?? Infinity, min = log.time / 60;
		runs.set(file.slice(0, -5), { win: +log.win, early: +(!log.win && !lord), downs: me.downs.filter(d => d[0] < at).length, taken: me.takenTotal / min, kills: me.kills / min, dmg: me.dmg / min, time: min, dashes: hand.dashes, street: hand.street ?? 0, stats: hand.stats, got: Object.keys(hand.got).length });
	}
	const mean = l => l.reduce((a, b) => a + b, 0) / l.length, f = (v, d = 1) => v.toFixed(d).replace('.', ',').replace('-', '−');
	let seed = 759;
	const rnd = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32;
	const range = (list, of) => { const b = Array.from({ length: 2000 }, () => of(list.map(() => list[Math.floor(rnd() * list.length)]))).sort((a, c) => a - c); return [of(list), b[50], b[1949]]; };
	console.log(`Незавершённых: ${broken.length} ${broken.join(' ')}\n\n| Бот | Пар | Победы | Разница, п. п. | Урон по герою в минуту | Отношение | Падений до Владыки | Поражений до Владыки | Весь урон |\n|---|---|---|---|---|---|---|---|---|`);
	const all = [];
	const line = (name, l) => {
		const m = k => ['old', 'new'].map(s => mean(l.map(p => p[s][k]))), d = range(l, x => 100 * (mean(x.map(p => p.new.win)) - mean(x.map(p => p.old.win)))), t = range(l, x => mean(x.map(p => p.new.taken)) / mean(x.map(p => p.old.taken))), g = range(l, x => mean(x.map(p => p.new.dmg)) / mean(x.map(p => p.old.dmg)));
		console.log(`| ${name} | ${l.length} | ${m('win').map(v => f(v * 100, 0) + ' %').join(' → ')} | ${f(d[0])} [${f(d[1])}; ${f(d[2])}] | ${m('taken').map(v => f(v)).join(' → ')} | ×${f(t[0], 2)} [${f(t[1], 2)}; ${f(t[2], 2)}] | ${m('downs').map(v => f(v, 2)).join(' → ')} | ${m('early').map(v => f(v * 100, 0) + ' %').join(' → ')} | ×${f(g[0], 2)} [${f(g[1], 2)}; ${f(g[2], 2)}] |`);
	};
	for (const [name] of CELLS) {
		const l = [...runs].filter(([k]) => k.startsWith(name) && k.endsWith('-old') && runs.has(k.slice(0, -3) + 'new')).map(([k, old]) => ({ old, new: runs.get(k.slice(0, -3) + 'new') }));
		if (l.length) line(name, l);
		all.push(...l);
	}
	if (all.length) line('вместе', all);
	for (const side of ['old', 'new']) {
		const l = all.map(p => p[side]), keys = [...new Set(l.flatMap(r => Object.keys(r.stats)))].filter(k => k.startsWith('herald'));
		console.log(`\n${side}: рывков ${f(mean(l.map(r => r.dashes)))} за забег, взята хоть одна карта в ${f(100 * mean(l.map(r => +(r.got > 0))), 0)} %, ударов «Улицы» на рывок ${f(mean(l.map(r => r.street)) / Math.max(.01, mean(l.map(r => r.stats.heraldStreet ?? 0))))}`);
		console.log(keys.map(k => `${k} ${f(mean(l.map(r => r.stats[k] ?? 0)))}`).join(', '));
	}
}
