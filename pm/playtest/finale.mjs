// The finale duel played honestly: the room jumps to 1 s before the Lord's prelude with a mid build (lvl 3 × 4 weapons),
// the bot plays, heroes take damage, a shot every SHOT_S s until «Конец забега» or MAX_S.
// . pm/playtest/env.sh; NAME=fin-solo VIEWS=desk HEROES=Страж MODE=lunch PORT=35121 node pm/playtest/finale.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, hudState, overflow, wait, OUT } from './lib.mjs';
const NAME = process.env.NAME || 'fin', VIEWS = (process.env.VIEWS || 'desk').split(','), HEROES = (process.env.HEROES || '').split(',');
const MODE = process.env.MODE || 'lunch', MAX_S = +(process.env.MAX_S || 150), SHOT_S = +(process.env.SHOT_S || 2);
const names = ['Анна', 'Боб', 'Вера', 'Гоша'], issues = [], timeline = [];
const S = await stand(NAME, +(process.env.PORT || 35121));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, NAME));
	await room(pages, { heroes: HEROES, mode: MODE });
	for (let i = 0; i < pages.length; i++) await bot(pages[i], { seed: i + 3 });
	await wait(1500);
	S.cmd(['finale']);
	if (process.env.GOD) for (const n of names) S.cmd(['god', n, 1]);
	const t0 = Date.now(); let k = 0;
	while ((Date.now() - t0) / 1000 < MAX_S) {
		await wait(SHOT_S * 1000);
		const st = await Promise.all(pages.map(hudState));
		const extra = await pages[0].evaluate(() => { const g = window.__nh.game, f = g.finale?.(); return f ? { duel: f.duel, phase: f.phase, open: f.open, left: f.left, r: f.r, warns: g.warns?.length, spokes: g.spokes?.length, blines: g.blines?.length } : null; });
		timeline.push({ real: Math.round((Date.now() - t0) / 1000), st, extra });
		const tag = String(++k).padStart(3, '0');
		for (const p of pages) await shot(p, `${NAME}-t${tag}-${p.tagName}-${p.view}`);
		console.log(tag, JSON.stringify(extra), JSON.stringify(st.map((s) => [s.time, s.hp, s.boss, s.banner, s.down])));
		if (st.some((s) => s.over)) break;
	}
	await wait(1500);
	for (const p of pages) {
		await shot(p, `${NAME}-end-${p.tagName}-${p.view}`);
		if (await p.evaluate(() => !document.getElementById('screen-over').hidden)) fs.writeFileSync(path.join(OUT, `${NAME}-over-${p.tagName}.json`), JSON.stringify({ text: await p.locator('#screen-over').innerText(), overflow: await overflow(p, '#screen-over') }, null, 1));
	}
	fs.writeFileSync(path.join(OUT, `${NAME}.json`), JSON.stringify({ issues, timeline, stats: await Promise.all(pages.map((p) => p.evaluate(() => window.__ptStats).catch(() => null))) }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 20)));
} finally { await browser.close(); await S.stop(); }
