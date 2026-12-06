// v50 «Мера силы» (#199): every regular boss of the stand logs (OUT/*.server.jsonl) recomputed by hand from the changelog's
// rule — the first boss: solo × n^0.9; every next: team damage on the previous boss per second near it × sec[slot] × n^0.4
// × def.hp / 2475, kept within [0.6; 4] × solo × (n + 1) / 2 — and compared with the hp the game gave (role p. 28: a second
// point for the arithmetic). Prints which branch sized the boss (want / floor / cap) and the curve of v49 for the same spot.
// . pm/playtest/env.sh; node pm/playtest/power50.mjs > $OUT/power50.md
import fs from 'node:fs'; import path from 'node:path';
import { ENEMIES, bossHpScale, modeHpMul, timeScale, MODES } from '../../app/public/shared/content.js';
const OUT = process.env.OUT, SEC = [0, 86, 68, 68];
console.log('| забег | игроков | слот | босс | t, с | урон по прошлому / с рядом | ветка | hp по правилу | hp в игре | Δ | hp по кривой v49 |\n|---|---|---|---|---|---|---|---|---|---|---|');
for (const f of fs.readdirSync(OUT).filter((f) => f.endsWith('.server.jsonl')).sort()) {
	const L = fs.readFileSync(path.join(OUT, f), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
	const mode = L.find((x) => x.k === 'tick')?.mode ?? 'night';
	for (const b of L.filter((x) => x.k === 'boss' && x.slot >= 0 && x.slot <= 3)) {
		const E = ENEMIES[b.type], n = b.players, nt = b.t * timeScale(MODES[mode].seconds);
		// the stand logs t rounded to 0.1 s; the curve moves by minutes, so the rounding does not matter
		const solo = E.hp * bossHpScale(nt, 1, b.slot) * modeHpMul(mode, 1), base = solo * (n + 1) / 2;
		let want, branch;
		if (b.slot === 0 || !b.prev) { want = solo * n ** 0.9; branch = 'первый'; }
		else {
			const raw = b.prev.dealt / Math.max(10, b.prev.near) * SEC[b.slot] * n ** 0.4 * E.hp / 2475;
			want = Math.min(4 * base, Math.max(0.6 * base, raw));
			branch = raw < 0.6 * base ? 'пол 0,6' : raw > 4 * base ? 'потолок 4' : 'по урону';
		}
		const curve = E.hp * bossHpScale(nt, n, b.slot) * modeHpMul(mode, n);
		console.log(`| ${f.replace('.server.jsonl', '')} | ${n} | ${b.slot} | ${b.name} | ${b.t} | ${b.prev ? `${b.prev.dealt} / ${b.prev.near}` : '—'} | ${branch} | ${Math.round(want)} | ${b.hp} | ${(b.hp / want - 1) * 100 > 0.5 || (b.hp / want - 1) * 100 < -0.5 ? ((b.hp / want - 1) * 100).toFixed(1) + '%' : '0'} | ${Math.round(curve)} |`);
	}
}
