// Reforges per hero in a balance-matrix dir: count by kind and source, weapon levels gained.
import fs from 'node:fs'; import path from 'node:path';
const dir = process.argv[2]; const rows = {};
for (const cell of fs.readdirSync(dir).filter(c => !c.endsWith('.json'))) {
	const s = rows[cell] = { runs: 0, heroes: 0, weapon: 0, passive: 0, levels: 0, capped: 0, bySrc: {} };
	for (const f of fs.readdirSync(path.join(dir, cell))) {
		const j = JSON.parse(fs.readFileSync(path.join(dir, cell, f)));
		for (const log of j.result?.logs ?? []) { s.runs++; for (const p of log.team) { s.heroes++; for (const r of p.reforges ?? []) {
			if (!r.kind) continue; s[r.kind]++; s.bySrc[r.source] = (s.bySrc[r.source] ?? 0) + 1;
			if (r.kind === 'weapon') { s.levels += r.to - r.from; if (r.to - r.from < 2) s.capped++; } } } }
	}
}
console.log('| Ячейка | забегов | перековок оружия на героя | артефактов на героя | уровней оружия на героя | из них с потолком | источники |');
console.log('|---|---|---|---|---|---|---|');
for (const [c, s] of Object.entries(rows)) console.log(`| ${c} | ${s.runs} | ${(s.weapon / s.heroes).toFixed(2)} | ${(s.passive / s.heroes).toFixed(2)} | ${(s.levels / s.heroes).toFixed(2)} | ${s.capped} | ${Object.entries(s.bySrc).map(([k, v]) => k + ' ' + v).join(', ')} |`);
