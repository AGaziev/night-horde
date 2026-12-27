// #752 The report of pm/witch-pairs.mjs: node pm/witch-pairs-report.mjs <dir> [dir of the repeated runs]
// The thresholds were written down in the Issue before the runs. Differences are "new minus old" over the pairs.
import fs from 'node:fs';
import path from 'node:path';
const [dir, again] = process.argv.slice(2), pairs = new Map(), broken = [];
for (const f of fs.readdirSync(dir)) {
	const m = /^(.+)-(\d+)-(old|new)\.json$/.exec(f);
	if (!m) continue;
	const j = JSON.parse(fs.readFileSync(path.join(dir, f))), c = j.result?.completion?.[0];
	if (!c?.terminal) { broken.push([f, j.exit, j.stderr.slice(-160)]); continue; }
	const key = m[1] + '-' + m[2];
	if (!pairs.has(key)) pairs.set(key, { cell: m[1] });
	pairs.get(key)[m[3]] = read(j.result.logs[0], c, m[1]);
}
function read(log, c, cell) {
	const lord = log.finale?.at ?? Infinity, team = log.team, w = team.find(p => p.pid === 1), rest = team.filter(p => p.pid !== 1), move = c.moves.find(m => m.pid === 1), st = move.stats, hand = move.hand;
	const before = p => p.downs.filter(d => d[0] < lord), [from, to] = /lunch/.test(cell) ? [4, 9] : [6, 12], since = hand.got.witchHat ?? c.time;
	const end = c.time, first = before(w)[0]?.[0] ?? Math.min(end, lord === Infinity ? end : lord);
	return { win: +c.win, early: +(!c.win && lord === Infinity), downs: before(w).length, mates: rest.length ? rest.reduce((a, p) => a + before(p).length, 0) / rest.length : null, first,
		shot: before(w).filter(d => /:shot$/.test(d[1])).length, why: before(w).map(d => d[1]),
		taken: log.minutes.filter(m => m.m >= from && m.m <= to).reduce((a, m) => a + m.taken, 0), minutes: log.minutes.filter(m => m.m >= from && m.m <= to).length,
		lord: log.finale?.sec ? (log.finale.by?.[w.name] ?? 0) / log.finale.sec : null, dmg: w.dmg / c.time, time: c.time, got: hand.got, tries: hand.tries, answered: hand.answered, flights: hand.flights, st,
		perHat: end - since > 60 ? (st.witchHat ?? 0) * 60 / (end - since) : null, raw: JSON.stringify([c.time, log.kills, st, w.dmg]) };
}
const all = [...pairs.values()].filter(p => p.old && p.new), mean = v => v.reduce((a, b) => a + b, 0) / v.length;
const median = v => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
let seed = 752;
const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
function range(list, f) { // paired bootstrap
	const out = [];
	for (let k = 0; k < 4000; k++) out.push(f(list.map(() => list[Math.floor(random() * list.length)])));
	out.sort((a, b) => a - b);
	return [out[100], out[3899]];
}
const show = (name, unit, k, f, list, digits, limit, ok) => {
	const at = f(list), [lo, hi] = range(list, f), x = v => (v * k).toFixed(digits);
	console.log(`| ${name} | ${x(at)}${unit} [${x(lo)}; ${x(hi)}] | ${limit} | ${ok(at) ? 'да' : '**нет**'} |`);
};
const diff = key => l => mean(l.map(p => p.new[key] - p.old[key])), ratio = key => l => mean(l.map(p => p.new[key])) / mean(l.map(p => p.old[key]));
console.log(`Пар: ${all.length}. Незавершённых запусков: ${broken.length}`, broken.slice(0, 5));
if (again) {
	let same = 0, n = 0;
	for (const f of fs.readdirSync(again)) { const [a, b] = [dir, again].map(d => { const j = JSON.parse(fs.readFileSync(path.join(d, f))); return read(j.result.logs[0], j.result.completion[0], f).raw; }); n++; same += a === b; }
	console.log(`Повтор: совпало ${same} из ${n}`);
}
const side = s => all.map(p => p[s]), add = (l, f) => l.reduce((a, r) => a + (f(r) ?? 0), 0), pct = v => (100 * v).toFixed(1) + '%', n = side('new'), o = side('old');
const line = (name, limit, v, ok, text) => console.log(`| ${name} | ${limit} | ${text ?? v} | ${ok ? 'да' : '**нет**'} |`);
console.log('\n| Проверка | Порог | Получилось | Итог |\n|---|---|---|---|');
for (const [name, l, ids] of [['прежние', o, ['witchBroom', 'witchHat']], ['новые', n, ['witchFlight', 'witchCircle']]]) { const v = mean(l.map(r => +ids.some(id => r.got[id] !== undefined))); line(`Взята первая карта, ${name}`, '≥ 95%', 0, v >= .95, pct(v)); }
const flew = n.filter(r => r.st.witchFlight), grown = n.filter(r => r.got.witchTsar !== undefined);
{ const v = add(n, r => r.flights) / add(n, r => r.st.witchFlight); line('Рывок с картой стал полётом', '≥ 90%', 0, v >= .9, pct(v)); }
{ const v = median(flew.map(r => (r.st.witchSwept ?? 0) / r.st.witchFlight)); line('Сбитых за полёт, медиана', '≥ 2', 0, v >= 2, v.toFixed(1)); }
{ const v = add(n, r => r.answered.circle) / add(n, r => r.tries.circle); line('Начатый круг дал жабу', '≥ 70%', 0, v >= .7, pct(v)); }
{ const v = mean(grown.map(r => +((r.st.witchTsar ?? 0) > 0))); line('Жаба выросла от нового круга', '≥ 80% забегов с картой', 0, v >= .8, pct(v)); }
{ const v = add(o, r => r.answered.broom) / add(o, r => r.tries.broom); line('Добежала до метлы', '≥ 70%', 0, v >= .7, pct(v)); }
{ const v = median(o.map(r => r.perHat).filter(x => x !== null)); line('Шляпа села на врага, раз в минуту', '≥ 2', 0, v >= 2, v.toFixed(1)); }
console.log('\n| Показатель | Разница, 95% | Допуск | Итог |\n|---|---|---|---|');
const co = all.filter(p => p.new.mates !== null), waves = all.filter(p => p.new.minutes && p.old.minutes), lords = all.filter(p => p.new.lord && p.old.lord);
show('Победы', ' п. п.', 100, diff('win'), all, 1, 'от −7 до +10', v => v >= -.07 && v <= .10);
show('Поражения до Владыки', ' п. п.', 100, diff('early'), all, 1, 'не больше +5', v => v <= .05);
show('Падения Ведьмы до Владыки', '', 1, diff('downs'), all, 3, 'не больше +0,12', v => v <= .12);
show(`Падения напарников, ${co.length} пар`, '', 1, diff('mates'), co, 3, 'не больше +0,12', v => v <= .12);
show('Первое падение Ведьмы', ' с', 1, diff('first'), all, 1, 'не раньше чем на 30', v => v >= -30);
show('Падения Ведьмы от выстрелов', '', 1, diff('shot'), all, 3, 'не больше +0,06', v => v <= .06);
show(`Урон по отряду в волнах, ${waves.length} пар`, '×', 1, ratio('taken'), waves, 3, '×0,85–1,15', v => v >= .85 && v <= 1.15);
show(`Урон Ведьмы по Владыке в секунду, ${lords.length} пар`, '×', 1, ratio('lord'), lords, 3, '×0,80–1,25', v => v >= .8 && v <= 1.25);
show('Урон Ведьмы за забег в секунду (справочно)', '×', 1, ratio('dmg'), all, 3, '—', () => true);
console.log('\n| Ячейка | Пар | Победы: прежние | новые | Разница | Падений Ведьмы | Первое падение, с |\n|---|---|---|---|---|---|---|');
for (const cell of [...new Set(all.map(p => p.cell))]) {
	const l = all.filter(p => p.cell === cell), v = (s, k) => mean(l.map(p => p[s][k])), [lo, hi] = range(l, diff('win'));
	console.log(`| ${cell} | ${l.length} | ${pct(v('old', 'win'))} | ${pct(v('new', 'win'))} | ${(100 * diff('win')(l)).toFixed(1)} [${(100 * lo).toFixed(0)}; ${(100 * hi).toFixed(0)}] | ${v('old', 'downs').toFixed(2)} → ${v('new', 'downs').toFixed(2)} | ${v('old', 'first').toFixed(0)} → ${v('new', 'first').toFixed(0)} |`);
}
for (const [name, l] of [['прежние', o], ['новые', n]]) {
	const why = {}; for (const r of l) for (const k of r.why) why[k] = (why[k] ?? 0) + 1;
	const stat = {}; for (const r of l) for (const [k, v] of Object.entries(r.st)) if (/^(witch|toad|broom|hat)/.test(k)) stat[k] = (stat[k] ?? 0) + v;
	console.log(`\n${name}: причины падений ${JSON.stringify(Object.fromEntries(Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 10)))}\nсрабатываний за забег ${JSON.stringify(Object.fromEntries(Object.entries(stat).map(([k, v]) => [k, +(v / l.length).toFixed(1)])))}`);
}
