// v47: the floating buttons (sound, chat, network line) vs the results screen on every view, at several scroll
// positions (role pp. 7, 10). The Lord is finished by the stand so that the run ends with the full results.
// . pm/playtest/env.sh; VIEWS=desk,p390,p320,land,land320,land667 PORT=35781 node pm/playtest/over47.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'ov47', VIEWS = (process.env.VIEWS || 'desk,p390,p320,land,land320,land667').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина', 'Ева'].slice(0, VIEWS.length), heroes = ['Звонарь', 'Страж', 'Ведьма', 'Кузнец', 'Следопыт', 'Звонарь'];
const issues = [], facts = {};
const S = await stand(TAG, +(process.env.PORT || 35781));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const floats = (p) => p.evaluate(async () => {
	const FL = ['#snd-toggle', '#snd-more', '.chat-toggle', '#netinfo'];
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
	const box = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
	const sc = document.getElementById('screen-over');
	const scroller = [sc, ...sc.querySelectorAll('*'), document.scrollingElement].find((e) => e && e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) || sc;
	const items = '#screen-over h1, #screen-over p, #screen-over button, #screen-over .over-card > *, #screen-over [class*="tile"], #screen-over [class*="stat"], #screen-over [class*="award"], #screen-over li';
	const out = [];
	for (const f of [0, 0.5, 1]) {
		scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) * f;
		await new Promise((r) => setTimeout(r, 200));
		const fl = FL.map((s) => document.querySelector(s)).filter(vis).map((e) => ({ id: e.id || e.className.split(' ')[0], box: box(e) }));
		const lb = [...document.querySelectorAll(items)].filter(vis).map((e) => ({ what: (e.id || e.className.split(' ')[0] || e.tagName) + ':' + e.innerText.replace(/\s+/g, ' ').slice(0, 24), box: box(e) }))
			.filter((x) => x.box[3] > 0 && x.box[1] < innerHeight && x.box[2] > x.box[0]);
		const hits = [];
		for (const a of fl) for (const b of lb) {
			const w = Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]), h = Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]);
			if (w > 1 && h > 1) hits.push([a.id, b.what, w, h, b.box]);
		}
		out.push({ f, top: Math.round(scroller.scrollTop), max: scroller.scrollHeight - scroller.clientHeight, floats: fl, hits });
	}
	scroller.scrollTop = 0;
	return out;
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 10 + i });
	await wait(2000);
	S.cmd(['finale']);
	const t0 = Date.now();
	let sent = false;
	while ((Date.now() - t0) / 1000 < 200) {
		await wait(300);
		const t = await pages[0].evaluate(() => document.getElementById('hud-time')?.innerText.trim()).catch(() => '');
		if (!sent && t >= '09:57') { S.cmd(['lordhp', 0.000001]); sent = true; }
		if (await pages[0].evaluate(() => !document.getElementById('screen-over').hidden)) break;
	}
	await wait(2500);
	for (const p of pages) { facts[p.view] = await floats(p); await shot(p, `${TAG}-${p.view}`); }
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	for (const [v, l] of Object.entries(facts)) for (const s of l) console.log(v, s.f, s.top + '/' + s.max, JSON.stringify(s.hits));
} catch (e) { console.log('RUN ERROR', e.stack); }
finally { await S.stop(); await browser.close(); }
