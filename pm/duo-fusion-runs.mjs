// Fusion moment in run logs (#147): what happens to a player's dps around a duo fusion.
// node pm/duo-fusion-runs.mjs <run-sim output or run log json>...   (run-sim {logs:[…]}, one log or an array of logs)
// For every fusion: its level and part levels at that moment (from the weapon picks), the player's total dps in the full
// minute before and the full minute after the fusion minute, and the ratio. Control: the same 2-minute step in minutes
// without a fusion nearby — enemies grow and players level up, so the fusion ratio is read against it.
import { readFileSync } from 'node:fs';

const logs = process.argv.slice(2).flatMap((f) => {
	const j = JSON.parse(readFileSync(f, 'utf8'));
	return Array.isArray(j) ? j : j.logs ?? [j];
});
const sum = (row) => Object.values(row ?? {}).reduce((s, v) => s + v, 0);
const q = (xs, f) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) * f)] : NaN; };

const fusions = [], control = [];
let players = 0;
for (const log of logs) {
	for (const p of log.team ?? []) {
		players++;
		const rows = p.dpsByMin ?? [];
		const lvls = new Map(), picks = [];
		for (const [t, , act, id, kind, level] of p.picks ?? []) {
			if (act !== 'pick') continue;
			if (kind === 'weapon') lvls.set(id, level);
			if (kind === 'duo') picks.push({ t, id, level, lv: new Map(lvls) });
		}
		const near = new Set();
		for (const [t, id] of p.duos ?? []) {
			const m = Math.floor(t / 60);
			near.add(m - 1).add(m).add(m + 1);
			if (m < 1 || m + 1 >= rows.length) continue;
			const ev = picks.find((x) => x.id === id && Math.abs(x.t - t) < 1);
			const before = sum(rows[m - 1]), after = sum(rows[m + 1]);
			if (before <= 0) continue;
			fusions.push({ t, id, level: ev?.level ?? null, before, after, k: after / before,
				duoShare: after > 0 ? (rows[m + 1][id] ?? 0) / after : 0 });
		}
		for (let m = 1; m + 1 < rows.length; m++) {
			if (near.has(m)) continue;
			const before = sum(rows[m - 1]), after = sum(rows[m + 1]);
			if (before > 0) control.push({ m, k: after / before });
		}
	}
}
const line = (name, xs) => `| ${name} | ${xs.length} | ×${q(xs.map((f) => f.k), 0.5).toFixed(2)} | ×${q(xs.map((f) => f.k), 0.25).toFixed(2)} | ${xs.filter((f) => f.k < 1).length} |`;
console.log(`Логов: ${logs.length}, игроков: ${players}, слияний: ${fusions.length}`);
console.log('| Окно | N | медиана dps после/до | нижний квартиль | падений (×<1) |');
console.log('|---|---|---|---|---|');
console.log(line('слияние, все', fusions));
for (const lv of [1, 2, 3]) console.log(line(`слияние, ур. ${['I', 'II', 'III'][lv - 1]}`, fusions.filter((f) => f.level === lv)));
console.log(line('контроль (без слияния рядом)', control));
console.log(`\nДоля урона связки в минуте после слияния: медиана ${(q(fusions.map((f) => f.duoShare), 0.5) * 100).toFixed(0)}%`);
if (process.env.JSON) console.log(JSON.stringify({ fusions, control }));
