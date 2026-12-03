// Summary of pm/balance-matrix.mjs output: wins among terminal runs, Wilson 95%, paired difference vs a baseline.
// node pm/balance-summary.mjs <candidate dir> [baseline dir] > report.md
// CSV=header|rows CSV_LABEL=<revision> node pm/balance-summary.mjs <dir> > attempts.csv — raw outcome per attempt.
// Pairs are attempts with the same cell and index that are terminal in both revisions; nothing else enters the paired CI.
import fs from 'node:fs';
import path from 'node:path';

const [candDir, baseDir] = process.argv.slice(2);
const pct = (x) => (x * 100).toFixed(1).replace('.', ',');
const num = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '—');
const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);
const median = (v) => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[s.length >> 1]; };
function wilson(k, n, z = 1.96) {
	if (!n) return [NaN, NaN];
	const p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
	return [c - h, c + h];
}

function load(dir) {
	const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
	const cells = {};
	for (const cell of manifest.cells) {
		const files = fs.readdirSync(path.join(dir, cell)).filter((f) => f.endsWith('.json'));
		cells[cell] = files.map((f) => {
			const a = JSON.parse(fs.readFileSync(path.join(dir, cell, f), 'utf8'));
			const c = a.result?.completion?.[0];
			const terminal = a.exit === 0 && c?.terminal === true && c.state === 'over' && c.finishCalls >= 1 && a.result.logs?.length === 1;
			return { i: +f.replace('.json', ''), seed: a.seed, k0: a.k0, terminal, reason: terminal ? null : (c?.error ?? c?.state ?? `exit ${a.exit}: ${a.stderr.split('\n').filter(Boolean).at(-1) ?? ''}`), log: terminal ? a.result.logs[0] : null };
		}).sort((a, b) => a.i - b.i);
	}
	return { manifest, cells };
}

function metrics(runs) {
	const t = runs.filter((r) => r.terminal), logs = t.map((r) => r.log);
	const wins = logs.filter((l) => l.win).length;
	const players = logs.flatMap((l) => l.team.map((p) => ({ l, p })));
	const mid = (l) => l.runLength / 2;
	const weaponsAtMid = players.map(({ l, p }) => {
		const ids = new Set(p.picks.filter((x) => x[0] <= mid(l) && x[2] === 'pick' && x[4] === 'weapon').map((x) => x[3]));
		return ids.size + (ids.has(p.build.weapons[0]?.replace(/\d+$/, '')) ? 0 : 1);
	});
	// Late full-slot offers are not logged with an offer list, so count picks before the midpoint and in total.
	const early = (id) => players.reduce((s, { l, p }) => s + p.picks.filter((x) => x[2] === 'pick' && x[3] === id && x[0] <= mid(l)).length, 0) / Math.max(1, players.length);
	const taken = (id) => players.reduce((s, { p }) => s + p.picks.filter((x) => x[2] === 'pick' && x[3] === id).length, 0);
	const downs = (a, b) => players.reduce((s, { p }) => s + p.downs.filter((d) => d[0] >= a && d[0] < b).length, 0);
	const bosses = logs.flatMap((l) => l.bosses ?? []);
	const fin = logs.filter((l) => l.finale);
	const dmg = {}; let tot = 0;
	for (const { p } of players) for (const d of p.dmgBy) { dmg[d.id] = (dmg[d.id] ?? 0) + d.dmg; tot += d.dmg; }
	const seen = [0, 0, 0, 0], took = [0, 0, 0, 0];
	for (const { p } of players) p.rarity.seen.forEach((v, i) => { seen[i] += v; took[i] += p.rarity.took[i]; });
	const ends = logs.map((l) => (l.win ? l.runLength : l.time) / 60);
	return {
		planned: runs.length, terminal: t.length, wins, nonTerminal: runs.filter((r) => !r.terminal).map((r) => `${r.i}:${r.reason}`),
		endMin: mean(ends), lossMin: median(logs.filter((l) => !l.win).map((l) => l.time / 60)),
		downs: [downs(0, 180), downs(180, 360), downs(360, 600), downs(600, 901)], downsPerRun: players.reduce((s, { p }) => s + p.downs.length, 0) / Math.max(1, logs.length),
		weaponsAtMid: mean(weaponsAtMid),
		bosses: { n: bosses.length, killed: bosses.filter((b) => b.sec !== null).length, sec: median(bosses.filter((b) => b.sec !== null).map((b) => b.sec)) },
		finale: { reached: fin.length, lordKilled: fin.filter((l) => l.finale.killedAt !== null).length, won: fin.filter((l) => l.win).length, lordSec: median(fin.filter((l) => l.finale.sec !== null).map((l) => l.finale.sec)) },
		heal: { early: early('heal'), perPlayer: taken('heal') / Math.max(1, players.length), allyHealing: mean(players.map(({ p }) => p.support?.healing ?? 0)), minHp0: players.filter(({ p }) => p.downs.length).length / Math.max(1, players.length) },
		forge: { early: early('forge'), perPlayerTotal: taken('forge') / Math.max(1, players.length), reforges: players.reduce((s, { p }) => s + (p.reforges?.length ?? 0), 0) / Math.max(1, players.length) },
		legend: { seen: seen[3] / Math.max(1, players.length), took: took[3] / Math.max(1, players.length) },
		share: Object.fromEntries(Object.entries(dmg).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [k, v / tot])),
		duoShare: (ids) => ids.reduce((s, id) => s + (dmg[id] ?? 0), 0) / tot,
	};
}

function paired(cand, base) {
	const byI = new Map(base.map((r) => [r.i, r]));
	const d = [];
	let up = 0, down = 0;
	for (const c of cand) {
		const b = byI.get(c.i);
		if (!c.terminal || !b?.terminal) continue;
		const x = (c.log.win ? 1 : 0) - (b.log.win ? 1 : 0);
		d.push(x); if (x > 0) up++; if (x < 0) down++;
	}
	const m = mean(d), sd = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, d.length - 1));
	const h = 1.96 * sd / Math.sqrt(Math.max(1, d.length));
	return { n: d.length, diff: m, lo: m - h, hi: m + h, up, down };
}

const cand = load(candDir), base = baseDir ? load(baseDir) : null;
if (process.env.CSV) {
	// Raw per-attempt outcomes: CSV=<label> prints rows for the first directory only.
	if (process.env.CSV === 'header') console.log('revision,cell,attempt,seed,k0,heroes,terminal,win,time,grade,downs');
	for (const cell of cand.manifest.cells) for (const r of cand.cells[cell]) {
		const l = r.log;
		console.log([process.env.CSV_LABEL ?? 'candidate', cell, r.i, r.seed, r.k0, l ? l.team.map((p) => p.hero).join('+') : '', r.terminal, l ? +l.win : '', l ? l.time : '', l ? l.grade : '', l ? l.team.reduce((s, p) => s + p.downs.length, 0) : ''].join(','));
	}
	process.exit(0);
}
const verdict = (bot, lo, hi) => (bot === 'smart' ? (lo > 0.75 ? 'выше ориентира' : hi <= 0.75 ? 'в ориентире' : 'граница') : hi < 0.25 ? 'ниже цели' : lo > 0.40 ? 'выше цели' : lo >= 0.25 && hi <= 0.40 ? 'в цели' : 'интервал пересекает границу');
const out = [];
out.push(`Кандидат: \`${cand.manifest.app}\`, Node ${cand.manifest.node}; baseline: ${base ? `\`${base.manifest.app}\`` : '—'}`, '');
out.push('| Ячейка | Baseline: победы/терминальные, % [Wilson 95%] | Кандидат: победы/терминальные, % [Wilson 95%] | Разница, п. п. [парный 95%], пар | Вывод по кандидату |', '|---|---|---|---|---|');
const M = {};
for (const cell of cand.manifest.cells) {
	const bot = cell.split('-')[1];
	const mc = metrics(cand.cells[cell]), mb = base ? metrics(base.cells[cell]) : null;
	M[cell] = { mc, mb };
	const fmt = (m) => { const [lo, hi] = wilson(m.wins, m.terminal); return `${m.wins}/${m.terminal} (${pct(m.wins / m.terminal)}%) [${pct(lo)}–${pct(hi)}]${m.planned !== m.terminal ? `, незавершённых ${m.planned - m.terminal}` : ''}`; };
	const pr = base ? paired(cand.cells[cell], base.cells[cell]) : null;
	const [lo, hi] = wilson(mc.wins, mc.terminal);
	out.push(`| ${cell} | ${mb ? fmt(mb) : '—'} | ${fmt(mc)} | ${pr ? `${num(pr.diff * 100)} [${num(pr.lo * 100)}…${num(pr.hi * 100)}], ${pr.n} (+${pr.up}/−${pr.down})` : '—'} | ${verdict(bot, lo, hi)} |`);
}
out.push('', '### Время, падения, оружие к середине, боссы, финал', '');
out.push('| Ячейка | Ревизия | Ср. конец, мин | Медиана поражения, мин | Падений на забег | Падения 0–3/3–6/6–10/10–15 мин | Оружий к середине | Боссы убиты, медиана с | Финал: дошли / Владыка убит / победа, медиана с |', '|---|---|---|---|---|---|---|---|---|');
for (const [cell, { mc, mb }] of Object.entries(M)) for (const [name, m] of [['baseline', mb], ['кандидат', mc]]) {
	if (!m) continue;
	out.push(`| ${cell} | ${name} | ${num(m.endMin)} | ${num(m.lossMin)} | ${num(m.downsPerRun)} | ${m.downs.join('/')} | ${num(m.weaponsAtMid)} | ${m.bosses.killed}/${m.bosses.n}, ${num(m.bosses.sec, 0)} | ${m.finale.reached}/${m.finale.lordKilled}/${m.finale.won}, ${num(m.finale.lordSec, 0)} |`);
}
out.push('', '### Кузня, лечение, легендарные, доли урона', '');
out.push('| Ячейка | Ревизия | Кузня на игрока: до середины / всего, перековок | Лечение на игрока: до середины / всего | Лечение союзников, ср. | Игроков с падением | Легендарных: увидено / взято на игрока | Ракетница+Коктейль+Минное+Трясина, доля урона | Топ-3 источника урона |', '|---|---|---|---|---|---|---|---|---|');
for (const [cell, { mc, mb }] of Object.entries(M)) for (const [name, m] of [['baseline', mb], ['кандидат', mc]]) {
	if (!m) continue;
	const top = Object.entries(m.share).slice(0, 3).map(([k, v]) => `${k} ${pct(v)}%`).join(', ');
	out.push(`| ${cell} | ${name} | ${num(m.forge.early, 2)} / ${num(m.forge.perPlayerTotal, 2)}, ${num(m.forge.reforges, 2)} | ${num(m.heal.early, 2)} / ${num(m.heal.perPlayer, 2)} | ${num(m.heal.allyHealing, 0)} | ${pct(m.heal.minHp0)}% | ${num(m.legend.seen, 2)}/${num(m.legend.took, 2)} | ${pct(m.duoShare(['rockets', 'molotov', 'minefield', 'quagmire']))}% | ${top} |`);
}
const bad = Object.entries(M).flatMap(([cell, { mc, mb }]) => [...mc.nonTerminal.map((x) => `кандидат ${cell} ${x}`), ...(mb?.nonTerminal ?? []).map((x) => `baseline ${cell} ${x}`)]);
out.push('', `Незавершённые попытки: ${bad.length ? bad.join('; ') : 'нет'}.`);
console.log(out.join('\n'));
