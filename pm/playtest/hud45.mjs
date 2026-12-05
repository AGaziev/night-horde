// v45: HUD with 6 weapons + 6 artifacts on phones, measured at rest (role p. 10): every left-column line and the side
// buttons (sound, menu), two samples 1.5 s apart with their transforms. Scene of the stand — layout only.
// . pm/playtest/env.sh; PORT=35501 node pm/playtest/hud45.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const VIEWS = (process.env.VIEWS || 'p320,p390,land320,land').split(','), names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length);
const issues = [], out = {};
const S = await stand('hud45', +(process.env.PORT || 35501));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const measure = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const content = (e) => { const g = document.createRange(); g.selectNodeContents(e); return e.firstChild ? g.getBoundingClientRect() : e.getBoundingClientRect(); };
	const R = (b) => [b.left, b.top, b.right, b.bottom].map(Math.round);
	const lines = [...document.querySelectorAll('.hud-left *, #hud-support, #hud-syn, .hud-challenge > *')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => ({ id: e.id || e.className.split(' ')[0], txt: e.innerText.replace(/\s+/g, ' ').slice(0, 50), box: R(content(e)), tf: getComputedStyle(e).transform }));
	const btns = [...document.querySelectorAll('#snd, #hud-menu, .hud-side button, button')].filter((b) => vis(b) && b.getBoundingClientRect().left < innerWidth / 3 && b.getBoundingClientRect().top < innerHeight * 0.7).map((b) => ({ id: b.id || b.className.split(' ')[0], label: b.getAttribute('aria-label') || b.innerText.trim(), box: R(b.getBoundingClientRect()), tf: getComputedStyle(b).transform }));
	const hits = [];
	for (const l of lines) for (const b of btns) if (l.box[0] < b.box[2] && l.box[2] > b.box[0] && l.box[1] < b.box[3] && l.box[3] > b.box[1]) hits.push({ line: l.txt, lineBox: l.box, lineTf: l.tf, btn: b.label || b.id, btnBox: b.box, btnTf: b.tf });
	return { vw: innerWidth, vh: innerHeight, hits, lines, btns };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, 'hud45'));
	await room(pages, { heroes: ['Страж', 'Ведьма', 'Звонарь', 'Следопыт'].slice(0, pages.length), mode: 'night' });
	for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 90 + i });
	for (const p of pages) await p.evaluate(() => { window.__ptNoPick = true; });
	for (const n of names) {
		S.cmd(['build', n, 'arclaser:3,stormlight:3,bladestorm:3,whip:5,frost:5,ward:5']);
		for (const id of ['mail', 'luck', 'clover', 'ember', 'counterweight', 'frostcore']) S.cmd(['passive', n, id + ':5']);
	}
	// support lines (Блок, Контроль) fill up while the build fights; heroes kept together for «Слаженность»
	for (let i = 0; i < 12; i++) { await wait(2500); for (const n of names.slice(1)) S.cmd(['moveto', n, names[0]]); }
	for (const p of pages) await p.evaluate(() => { const L = document.getElementById('levelup'); if (!L.hidden) document.getElementById('levelup-skip').click(); });
	await wait(1500);
	for (const p of pages) {
		const a = await measure(p); await shot(p, `hud45-a-${p.view}`);
		await wait(1500);
		const b = await measure(p); await shot(p, `hud45-b-${p.view}`);
		out[p.view] = { a, b };
		console.log(p.view, JSON.stringify({ a: a.hits, b: b.hits }).slice(0, 900));
	}
	fs.writeFileSync(path.join(OUT, 'hud45.json'), JSON.stringify({ issues, out }, null, 1));
	console.log('issues', issues.length);
} catch (e) { console.log('RUN ERROR', e.stack); }
finally { await S.stop(); await browser.close(); }
