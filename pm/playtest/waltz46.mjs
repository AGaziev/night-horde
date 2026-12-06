// v46 «Полночный вальс» on one stand: the finale from the Lord's prelude with the stand's mid build (scene of the stand:
// layout, telegraphs, texts and counters, not balance). Every strike, telegraph, window, island and sound cue is counted
// on the server (server.mjs → LOG) and in the page (lcue cues, telegraph lists, banners and toasts seen).
// . pm/playtest/env.sh; VIEWS=desk,p390,p320,land MODE=night GOD=1 PORT=35601 TAG=w46a node pm/playtest/waltz46.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'w46', VIEWS = (process.env.VIEWS || 'desk').split(','), MODE = process.env.MODE || 'night';
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length);
const heroes = (process.env.HEROES || 'Страж,Ведьма,Звонарь,Кузнец').split(',');
const SHOT_S = +(process.env.SHOT_S || 1.5), MAX_S = +(process.env.MAX_S || 130);
const issues = [], facts = {};
const S = await stand(TAG, +(process.env.PORT || 35601));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const watch = (p) => p.evaluate(() => {
	const { game, sound } = window.__nh;
	const W = window.__ptW = { cues: {}, fx: {}, texts: {}, tele: {}, banners: [], cueAt: [] };
	let lastB = '';
	const pf = sound.fx.bind(sound);
	sound.fx = (ev, g) => { if (ev[0] === 'lcue') { W.cues[ev[1]] = (W.cues[ev[1]] ?? 0) + 1; W.cueAt.push([+game.time?.toFixed?.(1) || document.getElementById('hud-time').innerText, ev[1]]); } return pf(ev, g); };
	const seen = (k, t) => { if (t) W.texts[k + ': ' + t] = (W.texts[k + ': ' + t] ?? 0) + 1; };
	const mo = new MutationObserver(() => {
		const b = document.getElementById('banner'); const bt = b && !b.hidden ? b.innerText.replace(/\s+/g, ' ') : ''; if (bt) seen('баннер', bt);
		if (bt !== lastB) { lastB = bt; W.banners.push([document.getElementById('hud-time').innerText, +(performance.now() / 1000).toFixed(2), bt || '—']); }
		for (const t of document.querySelectorAll('#toasts > *')) seen('тост', t.innerText.replace(/\s+/g, ' '));
	});
	mo.observe(document.body, { subtree: true, childList: true, characterData: true });
	setInterval(() => {
		for (const k of ['lordBands', 'lordCones', 'lordWhirls', 'lordDarks', 'lordLights', 'lordNight', 'warns', 'blines', 'spokes']) {
			const n = (game[k] ?? []).length; W.tele[k] = Math.max(W.tele[k] ?? 0, n);
		}
	}, 100);
});
const state = (p) => p.evaluate(() => { const q = (id) => document.getElementById(id), vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	return { bossBar: vis(q('hud-boss')) ? q('hud-boss-fill').style.width || getComputedStyle(q('hud-boss-fill')).width : null, time: q('hud-time').innerText, boss: vis(q('hud-boss')) ? q('hud-boss-name').innerText : null, peak: vis(q('hud-peak')) ? q('hud-peak').innerText : null, over: !q('screen-over').hidden, hp: q('hud-hp-text')?.innerText }; });
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: MODE });
	for (const p of pages) await watch(p);
	if (process.env.GOD) for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 40 + i });
	if (process.env.STILL) for (const p of pages) await p.evaluate(() => { clearInterval(window.__ptBot); });
	await wait(3000);
	S.cmd(['finale']);
	if (process.env.BUILD) for (const n of names) S.cmd(['build', n, process.env.BUILD]);
	const t0 = Date.now(); let k = 0; const line = [];
	while ((Date.now() - t0) / 1000 < MAX_S) {
		await wait(SHOT_S * 1000);
		const st = await Promise.all(pages.map(state));
		line.push(st.map((s) => [s.time, s.boss, s.peak, s.hp, s.bossBar]));
		k++;
		// HONEST_LORD: god until the Lord shows, then honest from full health (hits to fall are counted from there).
		if (process.env.HONEST_LORD && !line.honest && st.some((s) => s.boss)) { line.honest = true; for (const n of names) S.cmd(['god', n, 0], ['heal', n]); }
		// LORD_HP=0.03: in phase 3 the Lord is put at this share once (kill floor, «Последний вальс», the kill).
		if (process.env.LORD_HP && !line.lordSet && st.some((s) => /фаза 3/.test(s.boss || ''))) { line.lordSet = true; S.cmd(['lordhp', +process.env.LORD_HP]); }
		if (st.some((s) => s.boss)) for (const p of pages) await shot(p, `${TAG}-${String(k).padStart(3, '0')}-${p.tagName}-${p.view}`);
		if (st.some((s) => s.over)) break;
	}
	await wait(2000);
	for (const p of pages) {
		facts[p.view] = await p.evaluate(() => window.__ptW);
		await shot(p, `${TAG}-end-${p.tagName}-${p.view}`);
		facts[`${p.view} over`] = await p.evaluate(() => document.getElementById('screen-over').hidden ? null : document.getElementById('screen-over').innerText.split('\n').filter(Boolean).slice(0, 40));
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts, line }, null, 1));
	console.log(JSON.stringify(facts).slice(0, 3000));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 10)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
