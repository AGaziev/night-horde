// Balance summary from the stand logs (OUT/*.server.jsonl): boss lifetimes, downs with the top damage sources, finishes.
// . pm/playtest/env.sh; node pm/playtest/summary.mjs > $OUT/summary.md
import fs from 'node:fs'; import path from 'node:path';
const OUT = process.env.OUT;
const rows = [], downs = [], fins = [];
for (const f of fs.readdirSync(OUT).filter((f) => f.endsWith('.server.jsonl')).sort()) {
	const name = f.replace('.server.jsonl', ''), L = fs.readFileSync(path.join(OUT, f), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
	const ticks = L.filter((x) => x.k === 'tick'), boss = L.filter((x) => x.k === 'boss');
	let warpedUntil = 0; for (const t of ticks) if (t.warp > 1) warpedUntil = t.t;
	for (const b of boss) {
		const alive = ticks.filter((t) => t.room === b.room && t.t >= b.t && t.bosses.some((s) => s.endsWith('/' + b.hp)));
		const last = alive.at(-1), end = L.find((x) => x.k === 'finish' && x.room === b.room);
		const gone = last ? (end && end.t - last.t < 6 ? null : last.t + 5) : null;
		const players = ticks.find((t) => t.room === b.room)?.heroes.length;
		rows.push({ run: name, players, mode: ticks[0]?.mode, type: b.name ?? b.type, at: b.t, hp: b.hp, life: gone ? Math.round(gone - b.t) : `не убит (≥${Math.round((last?.t ?? b.t) - b.t)})`, left: last?.bosses.find((s) => s.endsWith('/' + b.hp))?.split(':')[1].split('/')[0], warp: b.t < warpedUntil ? 'ускор.+бессм.' : 'честно' });
	}
	// Real combat downs set st directly (game.js hurtPlayer), so only stand commands and disconnects reach downHero;
	// those are not balance data. Damage sources are in the finish rows.
	for (const d of L.filter((x) => x.k === 'fall')) downs.push({ run: name, ...d, top: Object.entries(d.hurt ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(', ') });
	for (const x of L.filter((x) => x.k === 'finish')) fins.push({ run: name, mode: x.mode, t: x.t, win: x.win, grade: x.grade, heroes: x.heroes.map((h) => `${h.n}/${h.hero} ур.${h.lvl} ${h.st ? 'лежит' : 'на ногах'} ${h.w}${h.items ? ' предметы: ' + h.items : ''} · урон по герою: ${Object.entries(h.hurt ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(', ')}`).join('<br>') });
}
console.log('## Боссы\n\n| забег | игроков | режим | босс | появился, с | hp | прожил, с | осталось hp | время |\n|---|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.run} | ${r.players} | ${r.mode} | ${r.type} | ${r.at} | ${r.hp} | ${r.life} | ${r.left ?? ''} | ${r.warp} |`);
console.log('\n## Падения в бою\n\n| забег | t, с | кто | ур. | врагов рядом | боссы | больше всего урона за забег |\n|---|---|---|---|---|---|---|');
for (const d of downs) console.log(`| ${d.run} | ${d.t} | ${d.n}/${d.hero} | ${d.lvl} | ${d.near} | ${(d.bosses ?? []).join(', ')} | ${d.top} |`);
console.log('\n## Концы забегов\n\n| забег | режим | t, с | победа | оценка | герои |\n|---|---|---|---|---|---|');
for (const x of fins) console.log(`| ${x.run} | ${x.mode} | ${x.t} | ${x.win} | ${x.grade} | ${x.heroes} |`);
