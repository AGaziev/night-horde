// #156: node pm/xp-probe-report.mjs <xp-probe json...> — per minute of the run: XP dropped and collected, XP lying on the
// ground (mean over the minute's seconds) by distance to the nearest hero and under the horde, levels gained, and the share
// of runs whose hero gained no level that minute. Only full minutes a hero was alive for are counted.
import fs from 'node:fs';
const r0 = (v) => Math.round(v), pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';
for (const f of process.argv.slice(2)) {
	const runs = JSON.parse(fs.readFileSync(f, 'utf8'));
	const len = Math.max(...runs.map((r) => r.min.length));
	const wins = runs.filter((r) => r.win).length;
	console.log(`\n## ${f.split('/').pop()} — ${runs.length} runs, win ${pct(wins, runs.length)}, xpMul ${runs[0].xpMul}`);
	console.log('| мин | забегов | выпало | собрано | собрано/выпало | на земле | в магните | ≤200 | ≤450 | ≤1400 | под ордой | врагов в 300 px | уровней/мин | без уровня | XP на уровень |');
	console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
	for (let m = 0; m < len; m++) {
		const rows = runs.map((r) => r.min[m]).filter((x) => x && x.secs >= 55 && x.alive >= x.secs * 0.9);
		if (!rows.length) continue;
		const n = rows.length, sum = (k) => rows.reduce((s, x) => s + (typeof k === 'function' ? k(x) : x[k]), 0);
		const ground = sum((x) => x.ground / x.secs), drop = sum('drop'), got = sum('got');
		const d = (k) => pct(sum((x) => x.dist[k] / x.secs), ground);
		const lv = sum((x) => x.lvl1 - x.lvl0), stall = rows.filter((x) => x.lvl1 === x.lvl0).length;
		console.log(`| ${m + 1} | ${n} | ${r0(drop / n)} | ${r0(got / n)} | ${pct(got, drop)} | ${r0(ground / n)} | ${d('magnet')} | ${d('r200')} | ${d('r450')} | ${d('r1400')} | ${pct(sum((x) => x.under / x.secs), ground)} | ${r0(sum((x) => x.crowd / x.secs) / n)} | ${(lv / n).toFixed(1)} | ${pct(stall, n)} | ${r0(sum('need') / n)} |`);
	}
	// Runs that ended alive vs fell; the XP left on the ground at the end.
	const fell = runs.filter((r) => !r.win);
	const left = runs.reduce((s, r) => s + r.leftXp, 0) / runs.length;
	const magnet = runs.filter((r) => r.passives.includes('magnet')).length;
	// The last third of the run, hero 1 alive, by the crowd within 300 px: how often a level came, how much XP was collected
	// and how much lay within 450 px; and the longest stretch without a level per run.
	if (runs[0].sec?.length) {
		const B = [[0, 9], [10, 19], [20, 29], [30, 49], [50, 1e9]];
		console.log('\nПоследняя треть забега до финала, герой 1 жив, по толпе в 300 px:');
		console.log('| врагов в 300 px | секунд | доля | уровней/мин | собрано XP/с | XP в 450 px | из них под ордой | здоровье |');
		console.log('|---|---|---|---|---|---|---|---|');
		let total = 0;
		const acc = B.map(() => ({ n: 0, lv: 0, got: 0, near: 0, under: 0, hp: 0 }));
		for (const r of runs) for (let i = 1; i < r.sec.length; i++) {
			const [t, lv, c, hp, near, under, got] = r.sec[i], p = r.sec[i - 1];
			if (t < r.len * 2 / 3 || c < 0 || p[2] < 0 || r.sec[i][7]) continue;
			const a = acc[B.findIndex(([lo, hi]) => c >= lo && c <= hi)];
			a.n++; a.lv += lv - p[1]; a.got += got - p[6]; a.near += near; a.under += under; a.hp += hp;
			total++;
		}
		B.forEach(([lo, hi], i) => {
			const a = acc[i];
			if (a.n) console.log(`| ${hi > 1e8 ? lo + '+' : lo + '–' + hi} | ${a.n} | ${pct(a.n, total)} | ${(a.lv / a.n * 60).toFixed(1)} | ${r0(a.got / a.n)} | ${r0(a.near / a.n)} | ${pct(a.under, a.near)} | ${pct(a.hp, a.n)} |`);
		});
		const gaps = runs.map((r) => {
			let best = 0, from = null;
			for (const [t, lv, c, , , , , fin] of r.sec) {
				if (t < r.len * 2 / 3 || c < 0 || fin) { from = null; continue; }
				if (from === null || lv !== from[1]) from = [t, lv];
				best = Math.max(best, t - from[0]);
			}
			return best;
		}).sort((a, b) => a - b);
		const q = (k) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * k))];
		console.log(`\nДольше всего без уровня в последней трети до финала (жив), с: медиана ${q(0.5)}, 90-й перцентиль ${q(0.9)}, максимум ${gaps.at(-1)}; ≥30 с — ${pct(gaps.filter((g) => g >= 30).length, gaps.length)} забегов.`);
	}
	if (runs[0].xpHot !== null && runs[0].xpHot !== undefined) {
		const hot = runs.reduce((t, r) => t + r.xpHot, 0), cool = runs.reduce((t, r) => t + r.xpCool, 0);
		console.log(`\nСобрано горячим ${pct(hot, hot + cool)}, остывшим ${pct(cool, hot + cool)}; осталось на поле в конце в среднем ${r0(runs.reduce((t, r) => t + r.xpLeft, 0) / runs.length)}.`);
	}
	console.log(`\nОпыт на земле в конце: ${r0(left)}; магнит в сборке: ${pct(magnet, runs.length)}; пали ${fell.length}.`);
}
