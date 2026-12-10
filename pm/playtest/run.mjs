// One playtest run: N real clients through the lobby into a run, the in-page bot plays, a shot every SHOT_S seconds,
// HUD state and balance log kept. Ends on «Конец забега», at MAX_S real seconds, or when every hero is down.
// PLAYWRIGHT_MODULE=… OUT=<dir> NAME=solo-lunch VIEWS=desk HEROES=Страж MODE=lunch PORT=35101 [WARP=1 GOD=0 UNTIL_BOSS=0 MAX_S=660 SHOT_S=5 AGAIN=1] node pm/playtest/run.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, stopBot, shot, hudState, overflow, wait, OUT } from './lib.mjs';
const NAME = process.env.NAME || 'run', VIEWS = (process.env.VIEWS || 'desk').split(','), HEROES = (process.env.HEROES || '').split(',');
const MODE = process.env.MODE || 'lunch', MAX_S = +(process.env.MAX_S || 660), SHOT_S = +(process.env.SHOT_S || 5), WARP = +(process.env.WARP || 1);
const names = ['Анна', 'Боб', 'Вера', 'Гоша'];
const issues = [], timeline = [];
const S = await stand(NAME, +(process.env.PORT || 35101));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, NAME));
	for (const p of pages) await shot(p, `${NAME}-menu-${p.tagName}-${p.view}`);
	await room(pages, { heroes: HEROES, mode: MODE, shotPrefix: NAME });
	if (WARP > 1) S.cmd(['warp', WARP]);
	// v50: BUILD='whip:5,…' and PASSIVES='mail:5,…' — a ready build for every hero at the start (within 6/6, role p. 32).
	if (process.env.BUILD) for (const n of names.slice(0, pages.length)) {
		S.cmd(['build', n, process.env.BUILD]);
		for (const x of (process.env.PASSIVES || '').split(',').filter(Boolean)) S.cmd(['passive', n, x]);
	}
	if (process.env.GOD) for (const n of names.slice(0, pages.length)) S.cmd(['god', n, 1]);
	for (let i = 0; i < pages.length; i++) await bot(pages[i], { seed: i + 7 });
	const t0 = Date.now(); let k = 0, bossSeen = false;
	while ((Date.now() - t0) / 1000 < MAX_S) {
		await wait(SHOT_S * 1000);
		const st = await Promise.all(pages.map(hudState));
		timeline.push({ real: Math.round((Date.now() - t0) / 1000), st });
		const tag = String(++k).padStart(3, '0');
		for (const p of pages) await shot(p, `${NAME}-t${tag}-${p.tagName}-${p.view}`);
		// GOD_UNTIL=mm:ss — warp/god until that game time, then honest play (organic build for the late game and finale).
		const secs = (t) => { const m = /^(\d+):(\d+)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : 0; };
		if (process.env.GOD_UNTIL && !globalThis.godOff && st.some((s) => secs(s.time) >= secs(process.env.GOD_UNTIL))) {
			globalThis.godOff = true; S.cmd(['warp', 1]); for (const n of names) S.cmd(['god', n, 0]);
			timeline.push({ honestFrom: st[0].time });
		}
		if (st.some((s) => s.boss) && !bossSeen) {
			bossSeen = true;
			if (process.env.UNTIL_BOSS) { S.cmd(['warp', 1]); for (const n of names) S.cmd(['god', n, 0]); }
		}
		if (st.some((s) => s.over)) break;
		console.log(tag, JSON.stringify(st.map((s) => [s.time, s.lvl, s.hp, s.enemies, s.boss, s.down, s.finale])));
	}
	await wait(1500);
	for (const p of pages) {
		await shot(p, `${NAME}-end-${p.tagName}-${p.view}`);
		const over = await p.evaluate(() => !document.getElementById('screen-over').hidden);
		if (over) {
			fs.writeFileSync(path.join(OUT, `${NAME}-over-${p.tagName}.json`), JSON.stringify({ text: await p.locator('#screen-over').innerText(), overflow: await overflow(p, '#screen-over') }, null, 1));
			await p.evaluate(() => document.getElementById('over-table')?.scrollIntoView()); await shot(p, `${NAME}-end2-${p.tagName}-${p.view}`);
		}
	}
	const stats = await Promise.all(pages.map((p) => p.evaluate(() => window.__ptStats).catch(() => null)));
	for (const p of pages) await stopBot(p);
	// «Ещё раз»: the host restarts, everyone should be back in a fresh run.
	if (process.env.AGAIN && await pages[0].locator('#over-again').isVisible().catch(() => false)) {
		await pages[0].locator('#over-again').click();
		await wait(2500);
		for (const p of pages) await shot(p, `${NAME}-again-${p.tagName}-${p.view}`);
		timeline.push({ again: await Promise.all(pages.map(async (p) => ({ n: p.tagName, hud: await p.evaluate(() => !document.getElementById('hud').hidden), lobby: await p.evaluate(() => !document.getElementById('screen-lobby').hidden) }))) });
	}
	fs.writeFileSync(path.join(OUT, `${NAME}.json`), JSON.stringify({ issues, stats, timeline }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 20)));
	// v51 (#328): the server's run logs (netByMin, deaths[].rtt/sinceIn) of this stand, saved next to the scene.
	try {
		const { runs } = await fetch(S.url + 'api/runs').then((r) => r.json());
		const all = [];
		for (const r of runs ?? []) all.push(await fetch(S.url + 'api/runs/' + (r.id ?? r.runId)).then((x) => x.json()).catch((e) => ({ error: String(e) })));
		fs.writeFileSync(path.join(OUT, `${NAME}.runs.json`), JSON.stringify({ list: runs, logs: all }, null, 1));
	} catch (e) { console.log('runs fetch', e.message); }
} catch (e) { console.log('RUN ERROR', e.message); fs.writeFileSync(path.join(OUT, `${NAME}.json`), JSON.stringify({ error: e.message, issues, timeline }, null, 1)); }
finally { await S.stop(); await browser.close(); }
