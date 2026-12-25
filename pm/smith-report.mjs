// #750 The tables for the paired runs of smith-pairs.mjs: node pm/smith-report.mjs <out dir>
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2], CELLS = ['1-human-lunch', '1-human-night', '2-human-night', '4-human-lunch', '1-smart-lunch', '1-smart-night'];
const runs = new Map(), broken = [];
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
	const [, cell, i, side] = file.match(/^(.*)-(\d+)-(old|new)\.json$/) ?? [];
	if (!cell) continue;
	const { result, hand } = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')), log = result?.logs?.[0];
	if (!log || !hand || !result.completion[0].terminal) { broken.push(file); continue; }
	const [me, ...rest] = log.team, lord = log.bosses.find(b => b.type === 'boss'), at = lord?.at ?? Infinity, name = me.name;
	const early = list => list.filter(d => d[0] < at).length;
	const prior = log.bosses.filter(b => b !== lord && b.sec > 0), got = hand.got, life = (id, end = log.time) => (got[id] === undefined ? 0 : Math.max(0, end - got[id]) / 60);
	const rate = (id, ...cards) => { const t = Math.max(...cards.map(c => life(c))); return t > .5 ? (hand.stats[id] ?? 0) / t : null; };
	runs.set(file.slice(0, -5), { cell, i: +i, side, win: +log.win, lostEarly: +(!log.win && !lord), downs: early(me.downs), allyDowns: rest.length ? rest.reduce((a, m) => a + early(m.downs), 0) / rest.length : null,
		taken: me.takenTotal / (log.time / 60), bossDmg: prior.reduce((a, b) => a + (b.by[name] ?? 0), 0), bossSec: prior.reduce((a, b) => a + b.sec, 0),
		lordDmg: lord?.by[name] ?? 0, lordSec: lord?.sec ?? 0, any: +(got.whirl !== undefined || got.smithNails !== undefined || got.smithAccordion !== undefined || got.smithBlow !== undefined || got.smithAnvil !== undefined),
		whirl: rate('whirl', 'whirl'), stop: side === 'old' ? rate('smithSlam', 'smithNails') : rate('smithBlow', 'smithBlow'), dash: side === 'old' ? rate('smithAnvil', 'smithAccordion') : rate('smithAnvil', 'smithAnvil'),
		iron: +((side === 'old' ? got.smithAccordion : got.smithAnvil) !== undefined), rung: hand.boss.anvil ?? 0, allBoss: (hand.boss.anvil ?? 0) + (hand.boss.other ?? 0), sawBoss: +(log.bosses.some(b => b.at > (got.smithAnvil ?? Infinity))),
		dashes: hand.dashes, kills: me.kills, dmg: me.dmg });
}
const pairs = [...runs].filter(([k]) => k.endsWith('-old') && runs.has(k.slice(0, -3) + 'new')).map(([k, old]) => ({ cell: old.cell, old, new: runs.get(k.slice(0, -3) + 'new') }));
const mean = l => l.reduce((a, b) => a + b, 0) / l.length, median = l => { const s = l.filter(v => v !== null).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const diff = (list, k) => { const d = list.filter(p => p.old[k] !== null).map(p => p.new[k] - p.old[k]), m = mean(d), se = Math.sqrt(mean(d.map(x => (x - m) ** 2)) / Math.max(1, d.length - 1)); return [m, m - 1.96 * se, m + 1.96 * se]; };
// Ratio of sums with a bootstrap over the pairs, the same draw for every call.
function ratio(list, top, under) {
	let seed = 750;
	const rnd = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32, of = l => { const s = side => l.reduce((a, p) => a + p[side][top], 0) / (under ? l.reduce((a, p) => a + p[side][under], 0) : l.length); return s('new') / s('old'); };
	const boot = Array.from({ length: 2000 }, () => of(list.map(() => list[Math.floor(rnd() * list.length)]))).sort((a, b) => a - b);
	return [of(list), boot[50], boot[1949]];
}
const n = (v, d = 2) => (v > 0 ? '+' : '') + v.toFixed(d).replace('.', ',').replace('-', '−'), x = v => '×' + v.toFixed(2).replace('.', ','), pc = v => (v * 100).toFixed(0) + '%';
const show = ([m, a, b], f) => `${f(m)} | ${f(a)} … ${f(b)}`;
console.log(`Пар: ${pairs.length}. Незавершённых забегов: ${broken.length} ${broken.join(' ')}\n`);
console.log('| Ячейка | Пар | Победы: было | стало | Разница, п. п. | 95% |\n|---|---|---|---|---|---|');
for (const c of CELLS) { const l = pairs.filter(p => p.cell === c); if (l.length) { const w = s => l.reduce((a, p) => a + p[s].win, 0); console.log(`| ${c} | ${l.length} | ${w('old')} (${pc(w('old') / l.length)}) | ${w('new')} (${pc(w('new') / l.length)}) | ${show(diff(l, 'win').map(v => v * 100), v => n(v, 0))} |`); } }
for (const [title, list] of [['Все пары', pairs], ['Пары, где обе стороны взяли приём от рывка', pairs.filter(p => p.old.iron && p.new.iron)]]) {
	console.log(`\n**${title}: ${list.length}**\n\n| Показатель | Новые против прежних | 95% |\n|---|---|---|`);
	console.log(`| Победы, п. п. | ${show(diff(list, 'win').map(v => v * 100), v => n(v, 1))} |`);
	console.log(`| Поражения до Владыки, п. п. | ${show(diff(list, 'lostEarly').map(v => v * 100), v => n(v, 1))} |`);
	console.log(`| Падения Кузнеца до Владыки | ${show(diff(list, 'downs'), v => n(v))} |`);
	console.log(`| Падения напарников до Владыки, на героя | ${show(diff(list, 'allyDowns'), v => n(v))} |`);
	console.log(`| Полученный урон за минуту | ${show(ratio(list, 'taken'), x)} |`);
	console.log(`| Урон по боссам до Владыки в секунду | ${show(ratio(list, 'bossDmg', 'bossSec'), x)} |`);
	console.log(`| Урон по Владыке в секунду | ${show(ratio(list, 'lordDmg', 'lordSec'), x)} |`);
	console.log(`| Весь урон | ${show(ratio(list, 'dmg'), x)} |`);
}
console.log('\n| Срабатывания | Прежние | Новые |\n|---|---|---|');
const both = f => ['old', 'new'].map(s => f(pairs.map(p => p[s]))).join(' | ');
console.log(`| Взята хотя бы одна первая карта | ${both(l => pc(mean(l.map(r => r.any))))} |`);
for (const [t, k] of [['«Раскрутка» в минуту, медиана', 'whirl'], ['Удар с остановки в минуту, медиана', 'stop'], ['Приём от рывка в минуту, медиана', 'dash']]) console.log(`| ${t} | ${both(l => median(l.map(r => r[k])).toFixed(1))} |`);
console.log(`| Рывков за забег | ${both(l => mean(l.map(r => r.dashes)).toFixed(1))} |`);
const iron = pairs.map(p => p.new).filter(r => r.sawBoss);
console.log(`\nЗвон ранил босса в ${iron.filter(r => r.rung > 0).length} из ${iron.length} забегов, доля звона в уроне Кузнеца по боссам ${pc(iron.reduce((a, r) => a + r.rung, 0) / iron.reduce((a, r) => a + r.allBoss, 0))}.`);
