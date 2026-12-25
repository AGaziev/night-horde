// #752 The report of pm/witch-cause.mjs: node pm/witch-cause-report.mjs <dir>
import fs from 'node:fs';
import path from 'node:path';
import { ARMS } from './witch-cause.mjs';
const dir = process.argv[2], runs = {}, bad = [];
for (const f of fs.readdirSync(dir)) {
	const m = /^(\w+)-(\d+)-(\w+)\.json$/.exec(f);
	if (!m) continue;
	const j = JSON.parse(fs.readFileSync(path.join(dir, f))), c = j.result?.completion?.[0], log = j.result?.logs?.[0];
	if (!c?.terminal) { bad.push([f, j.exit, j.stderr.slice(-120)]); continue; }
	const hand = c.moves[0].hand, w = log.team[0], ph = hand.phases, all = Object.values(ph), sum = k => all.reduce((a, p) => a + p[k], 0), lord = log.finale?.at ?? Infinity;
	(runs[m[3]] ??= {})[m[1] + '-' + m[2]] = { bot: m[1], win: +c.win, early: +(!c.win && lord === Infinity), downs: w.downs.filter(d => d[0] < lord).length, all: w.downs.length, end: c.time, crush: (c.moves[0].stats.toadCrush ?? 0) / (c.moves[0].stats.toadHop || 1), hurt: (sum('shot') + sum('touch')) * 60 / sum('sec'),
		shot: sum('shot') * 60 / sum('sec'), dmg: w.dmg / c.time, near: sum('near') / sum('sec'), held: sum('held') / (sum('near') || 1), ph, falls: hand.falls, tries: hand.tries, answered: hand.answered, got: hand.got };
}
const mean = v => v.reduce((a, b) => a + b, 0) / (v.length || 1);
let seed = 752;
const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
function delta(a, b, key, bot) { // b minus a over the common seeds, 95%
	const d = Object.keys(runs[a] ?? {}).filter(k => runs[b]?.[k] && (!bot || runs[a][k].bot === bot)).map(k => runs[b][k][key] - runs[a][k][key]), out = [];
	for (let i = 0; i < 4000; i++) out.push(mean(d.map(() => d[Math.floor(random() * d.length)])));
	out.sort((x, y) => x - y);
	return [mean(d), out[100], out[3899], d.length];
}
const show = ([m, lo, hi], k = 1, n = 1) => `${(m * k).toFixed(n)} [${(lo * k).toFixed(n)}; ${(hi * k).toFixed(n)}]`;
console.log('не завершены:', bad.length, bad.slice(0, 3));
console.log('\n| Вариант | Забегов | Победы, обычный | умелый | Падений до Владыки | Падений всего | Урон по Ведьме в минуту | от выстрелов | Её урон в секунду | Врагов рядом | Обезврежено рядом | Раздавлено за прыжок |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const arm of Object.keys(ARMS)) {
	const l = Object.values(runs[arm] ?? {}), v = (k, bot) => mean(l.filter(r => !bot || r.bot === bot).map(r => r[k]));
	if (l.length) console.log(`| ${arm} | ${l.length} | ${(100 * v('win', 'human')).toFixed(0)}% | ${(100 * v('win', 'smart')).toFixed(0)}% | ${v('downs').toFixed(2)} | ${v('all').toFixed(2)} | ${v('hurt').toFixed(1)} | ${v('shot').toFixed(1)} | ${v('dmg').toFixed(0)} | ${v('near').toFixed(2)} | ${(100 * v('held')).toFixed(0)}% | ${v('crush').toFixed(2)} |`);
}
console.log('\n| Сравнение | Пар | Победы, п. п. | обычный | умелый | Поражения до Владыки, п. п. | Падений до Владыки | Урон по Ведьме в минуту | Её урон в секунду |\n|---|---|---|---|---|---|---|---|---|');
for (const [a, b] of [['old', 'new'], ['old', 'none'], ['none', 'new'], ['none', 'fly'], ['none', 'toad'], ['new', 'fly'], ['new', 'toad'], ['new', 'calm'], ['new', 'through'], ['new', 'still'], ['old', 'still'], ['old', 'calm'], ['old', 'fly'], ['old', 'toad'], ['old', 'fix'], ['new', 'fix'], ['oldAware', 'newAware'], ['oldAware', 'fixAware'], ['newAware', 'fixAware'], ['old', 'oldAware'], ['new', 'newAware'], ['fix', 'fixAware']]) {
	if (!runs[a] || !runs[b]) continue;
	console.log(`| ${a} → ${b} | ${delta(a, b, 'win')[3]} | ${show(delta(a, b, 'win'), 100, 0)} | ${show(delta(a, b, 'win', 'human'), 100, 0)} | ${show(delta(a, b, 'win', 'smart'), 100, 0)} | ${show(delta(a, b, 'early'), 100, 0)} | ${show(delta(a, b, 'downs'), 1, 2)} | ${show(delta(a, b, 'hurt'))} | ${show(delta(a, b, 'dmg'), 1, 0)} |`);
}
console.log('\n| Вариант | Занятие | Доля времени | Доля урона | Урон в минуту: выстрелы | касания | Врагов рядом | Обезврежено | Падений |\n|---|---|---|---|---|---|---|---|---|');
for (const arm of Object.keys(ARMS)) {
	const l = Object.values(runs[arm] ?? {}), kinds = [...new Set(l.flatMap(r => Object.keys(r.ph)))], tot = (k, f) => l.reduce((a, r) => a + (r.ph[k]?.[f] ?? 0), 0);
	const sec = kinds.reduce((a, k) => a + tot(k, 'sec'), 0), hurt = kinds.reduce((a, k) => a + tot(k, 'shot') + tot(k, 'touch'), 0);
	for (const k of kinds) { const s = tot(k, 'sec'), near = tot(k, 'near'); console.log(`| ${arm} | ${k} | ${(100 * s / sec).toFixed(1)}% | ${(100 * (tot(k, 'shot') + tot(k, 'touch')) / hurt).toFixed(1)}% | ${(tot(k, 'shot') * 60 / s).toFixed(1)} | ${(tot(k, 'touch') * 60 / s).toFixed(1)} | ${(near / s).toFixed(2)} | ${(100 * tot(k, 'held') / (near || 1)).toFixed(0)}% | ${l.reduce((a, r) => a + r.falls.filter(f => f[1] === k).length, 0)} |`); }
}
for (const arm of Object.keys(ARMS)) { const why = {}; for (const r of Object.values(runs[arm] ?? {})) for (const f of r.falls) why[f[1] + ' ' + f[2]] = (why[f[1] + ' ' + f[2]] ?? 0) + 1; console.log(arm, JSON.stringify(Object.fromEntries(Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 7)))); }
