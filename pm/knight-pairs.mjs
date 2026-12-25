// #761 Paired terminal runs of the knight, alone in the full night.
//   node pm/knight-pairs.mjs run <out dir> <old app> <new app> [jobs=2] [pairs=60] [first seed]     an existing file is kept
//   node pm/knight-pairs.mjs report <out dir>
// LOAD=15 waits while the machine is busier than that. One process per run, the same --random-seed, simulator and hands (knight-hand.mjs) on both sides. `plain` never plays
// a card on purpose, it only dashes out of a ring; `skilled` does what the card says, once in four seconds at most.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [what, out, oldApp, newApp, jobs = '2', pairs = '60', first = '7610000'] = process.argv.slice(2);
const CELLS = [['human-plain', 'human', '0'], ['smart-plain', 'smart', '0'], ['human-skilled', 'human', '4'], ['smart-skilled', 'smart', '4']];
const SIDES = { old: [oldApp, 'outpost,knightDoor,knightOle,knightHares,knightSpringboard,knightAcrobats'],
	new: [newApp, 'outpost,knightAvalanche,knightAnswer,knightRepay,knightRam,knightOnrush'] };

async function run() {
	const plan = [];
	for (let i = 0; i < +pairs; i++) CELLS.forEach(([name, bot, every], c) => { for (const side of ['old', 'new']) plan.push({ side, bot, every, file: path.join(out, `${name}-${i}-${side}.json`), seed: +first + 1000 * (c % 2 + 1) + i }); });
	fs.mkdirSync(out, { recursive: true });
	const attempt = p => fs.existsSync(p.file) ? Promise.resolve() : new Promise(resolve => {
		const [app, SIM_WANT] = SIDES[p.side], APP = path.resolve(app), handFile = p.file + '.hand';
		const args = ['--import', pathToFileURL(path.join(root, 'pm/knight-hand.mjs')).href, `--random-seed=${p.seed}`, path.join(root, 'pm/run-sim.mjs'), '1', '1', p.bot, '900', 'knight'];
		const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, APP, SIM_WANT, SIM_KNIGHT_EVERY: p.every, SIM_HAND_OUT: handFile, MODE: 'night', K0: '0' } });
		let text = '', err = '';
		child.stdout.on('data', d => { text += d; });
		child.stderr.on('data', d => { err += d; });
		child.on('close', exit => {
			let result = null, hand = null;
			try { result = JSON.parse(text); } catch { /* a failed attempt is kept as it is */ }
			try { hand = JSON.parse(fs.readFileSync(handFile, 'utf8')); fs.rmSync(handFile); } catch { /* the same */ }
			fs.writeFileSync(p.file, JSON.stringify({ seed: p.seed, side: p.side, exit, stderr: err.slice(-1500), hand, result }));
			resolve();
		});
	});
	let next = 0, done = 0;
	const worker = async () => { while (next < plan.length) { while (os.loadavg()[0] >= +(process.env.LOAD ?? Infinity)) await sleep(15000); await attempt(plan[next++]); if (++done % 40 === 0) console.log(`${done}/${plan.length}`); } };
	await Promise.all(Array.from({ length: +jobs }, worker));
	console.log('готово', plan.length);
}

function report() {
	const read = (cell, i, side) => {
		const file = path.join(out, `${cell}-${i}-${side}.json`);
		if (!fs.existsSync(file)) return null;
		const { result, hand } = JSON.parse(fs.readFileSync(file, 'utf8')), log = result?.logs?.[0];
		if (!log || !hand || !result.completion[0].terminal) { console.log('не закончен', file); return null; }
		const lord = log.bosses.find(b => b.type === 'boss'), at = lord?.at ?? log.time, me = log.team[0], prior = log.bosses.filter(b => b !== lord && b.sec > 0);
		const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
		return { win: +log.win, early: +(!log.win && !lord), taken: me.takenTotal, min: log.time / 60, before: sum(hand.taken), beforeMin: at / 60, boss: prior.reduce((a, b) => a + (b.by[me.name] ?? 0), 0), bossSec: prior.reduce((a, b) => a + b.sec, 0),
			dmg: me.dmg, downs: me.downs.filter(d => d[0] < at).length, dashes: hand.dashes, hand };
	};
	const mean = l => l.reduce((a, b) => a + b, 0) / l.length, n = (v, d = 1) => v.toFixed(d).replace('.', ',').replace('-', '−');
	const boot = (l, of) => { let q = 761; const rnd = () => (q = Math.imul(q, 1664525) + 1013904223 >>> 0) / 2 ** 32, all = Array.from({ length: 2000 }, () => of(l.map(() => l[Math.floor(rnd() * l.length)]))).sort((a, b) => a - b); return [of(l), all[50], all[1949]]; };
	const ratio = (l, top, under) => { const [m, a, b] = boot(l, k => { const s = side => k.reduce((x, p) => x + p[side][top], 0) / (under ? k.reduce((x, p) => x + p[side][under], 0) : 1); return s('new') / s('old'); }); return `×${n(m, 2)} [${n(a, 2)}; ${n(b, 2)}]`; };
	const shift = (l, k) => { const [m, a, b] = boot(l, q => 100 * mean(q.map(p => p.new[k] - p.old[k]))); return `${n(m, 0)} [${n(a, 0)}; ${n(b, 0)}]`; };
	console.log('| Ячейка | Пар | Победы: было → стало | Сдвиг, п. п. | Поражения до Владыки, п. п. | Полученный урон в минуту до Владыки | За весь забег | Урон по боссам до Владыки |\n|---|---|---|---|---|---|---|---|');
	const cells = CELLS.map(([cell]) => [cell, Array.from({ length: 400 }, (_, i) => ({ old: read(cell, i, 'old'), new: read(cell, i, 'new') })).filter(p => p.old && p.new)]).filter(c => c[1].length);
	for (const [cell, l] of cells) {
		const w = s => `${n(100 * mean(l.map(p => p[s].win)), 0)}%`;
		console.log(`| ${cell} | ${l.length} | ${w('old')} → ${w('new')} | ${shift(l, 'win')} | ${shift(l, 'early')} | ${ratio(l, 'before', 'beforeMin')} | ${ratio(l, 'taken', 'min')} | ${ratio(l, 'boss', 'bossSec')} |`);
	}
	for (const [cell, l] of cells) for (const side of ['old', 'new']) {
		const r = l.map(p => p[side]), total = {}, taken = {}, spent = {}, add = (to, from) => { for (const [k, v] of Object.entries(from)) if (typeof v === 'number') to[k] = (to[k] ?? 0) + v / r.length; };
		for (const x of r) { add(total, x.hand.stats); add(taken, x.hand.taken); add(spent, x.hand.spent); }
		const show = (o, d = 1) => Object.entries(o).map(([k, v]) => `${k} ${n(v, d)}`).join(', ');
		console.log(`\n${cell}, ${side}: рывков ${n(mean(r.map(x => x.dashes)))}, падений до Владыки ${n(mean(r.map(x => x.downs)), 2)}; урон ${show(taken, 0)}; секунд ${show(spent, 0)}; срабатываний ${show(total)}`);
	}
}
await (what === 'run' ? run() : report());
