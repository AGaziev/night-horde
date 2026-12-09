// v50 (#234): an evolution in the HUD line and in the results, «Красный туман» in its pill and «Опыт из тумана» in the
// results. Real evolutions through the game's own offer and pick (stand «evo»), a real fog (stand «event fog»), kills in
// it by the heroes' own weapons; the run ends by a wipe. Results read in every player tab on every screen.
// . pm/playtest/env.sh; VIEWS=desk,p320,land320,p390 PORT=36531 TAG=r50 node pm/playtest/res50.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'r50', VIEWS = (process.env.VIEWS || 'desk,p320,land320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length), heroes = ['Ведьма', 'Страж', 'Звонарь', 'Кузнец'];
// Анна: «Вьюга» (frost 5 + Песочные часы); Боб: no evolution; Вера: «Рой светляков» (bolt 5 + Эхо), then «Полумесяц».
const PLAN = { 'Анна': ['frost:5,whip:3', 'hourglass:1', ['blizzard']], 'Боб': ['whip:3,knives:3', '', []], 'Вера': ['bolt:5,whip:5', 'echo:1,might:1', ['swarm', 'crescent']], 'Гоша': ['aura:3', '', []] };
const issues = [], facts = { hudEvo: [], pill: [], results: [], server: null };
const S = await stand(TAG, +(process.env.PORT || 36531));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const until = async (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false);
const evoLine = (p) => p.evaluate(() => { const e = document.getElementById('hud-evo'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect();
	return { text: e.innerText.replace(/\s+/g, ' '), title: e.title, box: [r.left, r.top, r.right, r.bottom].map(Math.round), cut: e.scrollWidth > e.clientWidth + 1, off: r.right > innerWidth }; });
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	for (const n of names) {
		const [w, ps] = PLAN[n];
		S.cmd(['build', n, w]);
		for (const x of ps.split(',').filter(Boolean)) S.cmd(['passive', n, x]);
	}
	await wait(800);
	// A fourth hero leaves through the pause menu: the horde's pressure follows the group (#206: lunch 1.15 → 1.1), the
	// stand's tick shows `crowd` before and after.
	if (pages.length === 4) {
		const G = pages[3];
		facts.leave = { before: S.log().filter((l) => l.k === 'tick').at(-1)?.crowd ?? null, at: Date.now() };
		await G.evaluate(() => document.getElementById('hud-pause')?.click());
		await wait(500);
		facts.leave.menu = await G.evaluate(() => { const b = document.getElementById('pause-quit'); return b ? { hidden: b.hidden || !b.offsetParent, text: b.innerText } : null; });
		await G.evaluate(() => document.getElementById('pause-quit')?.click());
		await wait(500);
		// a confirmation, if the menu asks for one
		await G.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.offsetParent && /^(Выйти|Да, выйти|Покинуть)/.test(x.innerText.trim())); b?.click(); });
		await wait(6000);
		facts.leave.after = S.log().filter((l) => l.k === 'tick' && l.at > facts.leave.at).map((l) => [l.t, l.heroes.length, l.crowd]).slice(0, 3);
		console.log('leave', JSON.stringify(facts.leave));
		pages.pop();
	}
	// The evolution card offered by the game itself and taken by the player (the first card of the level-up panel).
	for (const [i, p] of pages.entries()) for (const evo of PLAN[names[i]][2]) {
		if (evo === 'crescent') { S.cmd(['passive', names[i], 'might:1']); }
		S.cmd(['evo', names[i], evo]);
		const shown = await until(p, () => { const c = document.querySelector('#levelup-cards button.card'); return !!(c && c.offsetParent); }, null, 5000);
		const card = shown ? await p.evaluate(() => document.querySelector('#levelup-cards button.card')?.innerText.replace(/\s+/g, ' ')) : null;
		if (shown) await p.evaluate(() => document.querySelector('#levelup-cards button.card').click());
		await wait(700);
		facts.hudEvo.push({ page: `${names[i]} ${p.view}`, evo, card, line: await evoLine(p) });
		console.log('evo', names[i], p.view, evo, JSON.stringify(facts.hudEvo.at(-1)).slice(0, 300));
	}
	for (const p of pages) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
	for (const p of pages) facts.hudEvo.push({ page: `${p.tagName} ${p.view}`, final: true, line: await evoLine(p) });
	for (const p of pages) await shot(p, `${TAG}-1-evo-${p.tagName}-${p.view}`);
	// «Красный туман» around the team: the heroes' weapons kill inside it.
	await wait(20000);
	// Another event may be running (only one at a time): try until the fog is on (at most ~60 s).
	for (let k = 0; k < 30; k++) {
		S.cmd(['event', 'fog']);
		if (await until(pages[0], () => /туман/i.test(document.getElementById('hud-event')?.innerText || ''), null, 2000)) break;
	}
	for (const [k, ms] of [[0, 800], [1, 14000]]) {
		await wait(ms);
		for (const p of pages) facts.pill.push({ page: `${p.tagName} ${p.view}`, k, ...(await p.evaluate(() => { const e = document.getElementById('hud-event'); if (!e || e.hidden) return { none: true }; const r = e.getBoundingClientRect();
			return { text: e.innerText.replace(/\s+/g, ' '), parts: [...e.children].map((c) => c.className + ': ' + c.innerText), box: [r.left, r.top, r.right, r.bottom].map(Math.round), cut: e.scrollWidth > e.clientWidth + 1 }; })) });
		for (const p of pages) await shot(p, `${TAG}-2-fog${k}-${p.tagName}-${p.view}`);
	}
	await wait(10000);
	// The wipe ends the run (fog still on or just gone).
	for (const n of names) S.cmd(['god', n, 0], ['down', n]);
	for (const p of pages) await until(p, () => !document.getElementById('screen-over').hidden, null, 30000);
	await wait(1500);
	for (const p of pages) {
		const tabs = await p.locator('.res-tab').count();
		for (let t = 0; t < Math.max(1, tabs); t++) {
			if (tabs) await p.locator('.res-tab').nth(t).click().catch(() => {});
			await wait(300);
			const r = await p.evaluate(() => {
				const vis = (e) => e && e.getClientRects().length && getComputedStyle(e).display !== 'none';
				const row = (e) => { const b = e.getBoundingClientRect(); return { text: e.innerText.replace(/\s+/g, ' '), box: [b.left, b.top, b.right, b.bottom].map(Math.round), cut: e.scrollWidth > e.clientWidth + 1, off: b.right > innerWidth + 1 || b.left < -1 }; };
				return { tab: document.querySelector('.res-tab[aria-selected="true"]')?.innerText.replace(/\s+/g, ' '), evo: [...document.querySelectorAll('.res-evo')].filter(vis).map(row), fog: [...document.querySelectorAll('.res-fog')].filter(vis).map(row),
					events: [...document.querySelectorAll('#screen-over li')].map((li) => li.innerText.replace(/\s+/g, ' ')).filter((x) => /туман|убит|не убит|поглощ/i.test(x)).slice(0, 8) };
			});
			facts.results.push({ page: `${p.tagName} ${p.view}`, ...r });
			console.log('res', p.tagName, p.view, JSON.stringify(r).slice(0, 400));
			const ev = p.locator('.res-evo:visible').first();
			if (await ev.count()) { await ev.scrollIntoViewIfNeeded().catch(() => {}); await shot(p, `${TAG}-3-res-evo-${p.tagName}-${p.view}-t${t}`); }
		}
		const fog = p.locator('.res-fog').first();
		if (await fog.count()) { await fog.scrollIntoViewIfNeeded().catch(() => {}); await shot(p, `${TAG}-3-res-fog-${p.tagName}-${p.view}`); }
	}
	// What the server counted: the fog's kills and xp, the evolutions per hero.
	facts.server = S.log().filter((l) => ['finish'].includes(l.k));
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 8)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
