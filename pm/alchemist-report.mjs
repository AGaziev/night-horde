// #758 The tables for the paired runs of alchemist-pairs.mjs: node pm/alchemist-report.mjs <out dir>
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2], runs = new Map(), broken = [];
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
	const { bot, side, seed, hand, result } = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')), log = result?.logs?.[0];
	if (!log || !hand || !result.completion[0].terminal) { broken.push(file); continue; }
	const me = log.team[0], lord = log.bosses.find(b => b.type === 'boss'), at = lord?.at ?? Infinity, prior = log.bosses.filter(b => b !== lord && b.sec > 0);
	const got = hand.got.alchemistGlass ?? hand.got.alchemistTiny, mins = got === undefined ? 0 : (log.time - got) / 60, by = (...k) => k.reduce((a, q) => a + (hand.by[q] ?? 0), 0) / (log.time / 60);
	runs.set(`${bot}-${seed}-${side}`, { bot, win: +log.win, taken: me.takenTotal / (log.time / 60), downs: me.downs.filter(d => d[0] < at).length, time: log.time,
		bossDmg: prior.reduce((a, b) => a + (b.by[me.name] ?? 0), 0), bossSec: prior.reduce((a, b) => a + b.sec, 0), lordDmg: lord?.by[me.name] ?? 0, lordSec: lord?.sec ?? 0,
		dmg: me.dmg / (log.time / 60), kills: me.kills / (log.time / 60), card: +(got !== undefined), rate: mins > .5 ? ((hand.stats.alchemistGlass ?? 0) + (hand.stats.alchemistTiny ?? 0)) / mins : null,
		glazed: hand.stats.alchemistGlass ? hand.stats.glazed / hand.stats.alchemistGlass : null, inAct: by('standTouch', 'standShot', 'stompTouch', 'stompShot'), touch: by('walkTouch', 'standTouch', 'stompTouch'), shot: by('walkShot', 'standShot', 'stompShot'), stood: hand.stood / log.time });
}
const pairs = [...runs].filter(([k]) => k.endsWith('-old') && runs.has(k.slice(0, -3) + 'new')).map(([k, old]) => ({ bot: old.bot, old, new: runs.get(k.slice(0, -3) + 'new') }));
let seed = 758;
const rnd = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32;
// Every interval is a bootstrap over the pairs.
const boot = (list, of) => { const s = Array.from({ length: 4000 }, () => of(list.map(() => list[Math.floor(rnd() * list.length)]))).sort((a, b) => a - b); return [of(list), s[100], s[3899]]; };
const sum = (l, side, k) => l.reduce((a, p) => a + p[side][k], 0), mean = l => l.reduce((a, b) => a + b, 0) / l.length;
const diff = (l, k, m = 1) => boot(l, q => m * (sum(q, 'new', k) - sum(q, 'old', k)) / q.length);
const ratio = (l, k, u) => boot(l, q => { const s = side => sum(q, side, k) / (u ? sum(q, side, u) : q.length); return s('new') / s('old'); });
const n = (v, d = 1) => (v > 0 ? '+' : '') + v.toFixed(d).replace('.', ',').replace('-', '−'), x = v => '×' + v.toFixed(2).replace('.', ','), d1 = v => v.toFixed(1).replace('.', ',');
const show = ([m, a, b], f) => `${f(m)} [${f(a)}; ${f(b)}]`;
const GROUPS = [['обычный бот', pairs.filter(p => p.bot === 'human')], ['умелый бот', pairs.filter(p => p.bot === 'smart')], ['вместе', pairs]].filter(g => g[1].length);
console.log(`Пар: ${pairs.length}. Незавершённых забегов: ${broken.length} ${broken.join(' ')}\n`);
const table = (title, rows) => { console.log(`| ${title} | ${GROUPS.map(g => g[0]).join(' | ')} |\n|---|${'---|'.repeat(GROUPS.length)}`); for (const [t, f] of rows) console.log(`| ${t} | ${GROUPS.map(g => f(g[1])).join(' | ')} |`); console.log(); };
const plain = (k, f = d1) => l => ['old', 'new'].map(s => f(mean(l.map(p => p[s][k]).filter(v => v !== null)))).join(' → ');
table('Стало против прежнего, 95%', [
	['Победы, п. п.', l => show(diff(l, 'win', 100), v => n(v, 0))], ['Урон по Алхимику в минуту', l => show(ratio(l, 'taken'), x)],
	['Падения до Владыки, на забег', l => show(diff(l, 'downs'), v => n(v, 2))], ['Урон по боссам до Владыки в секунду', l => show(ratio(l, 'bossDmg', 'bossSec'), x)],
	['Урон по Владыке в секунду', l => show(ratio(l, 'lordDmg', 'lordSec'), x)], ['Весь урон в минуту', l => show(ratio(l, 'dmg'), x)]]);
table('Было → стало', [
	['Победы', plain('win', v => Math.round(v * 100) + '%')], ['Урон по Алхимику в минуту', plain('taken')], ['из него касания', plain('touch')], ['из него выстрелы', plain('shot')], ['из него во время приёма', plain('inAct')],
	['Карту взяли', plain('card', v => Math.round(v * 100) + '%')], ['Срабатываний в минуту с картой', plain('rate')], ['Врагов на бросок', l => d1(mean(l.map(p => p.new.glazed).filter(v => v !== null)))], ['Доля времени в стойке', plain('stood', v => Math.round(v * 100) + '%')], ['Убито в минуту', plain('kills', v => v.toFixed(0))]]);
