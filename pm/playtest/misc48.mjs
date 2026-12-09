// v48 hints where the player decides (#234): the weapon card at 4 → 5 names the evolution, the artifact card (level 1)
// names it too, the evolution card says the artifact stays; «Красный туман» hint in one line. Every text measured for
// an ellipsis on every screen. Scene of the stand. . pm/playtest/env.sh; VIEWS=desk,p390,p320,land320 PORT=36141 node pm/playtest/misc48.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'm48', VIEWS = (process.env.VIEWS || 'desk,p390,p320,land320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length), heroes = ['Страж', 'Ведьма', 'Звонарь', 'Следопыт'];
const issues = [], facts = {};
const S = await stand(TAG, +(process.env.PORT || 36141));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const cards = (p) => p.evaluate(() => [...document.querySelectorAll('#levelup-cards button.card')].map((c) => ({
	name: c.querySelector('.card-name')?.innerText, hints: [...c.querySelectorAll('.card-hint')].map((h) => {
		const cut = h.scrollWidth > h.clientWidth + 1 || h.scrollHeight > h.clientHeight + 1; return { text: h.innerText, cut, lines: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight || 16)) };
	}), cardCut: c.scrollHeight > c.clientHeight + 1 })));
const toasts = (p) => p.evaluate(() => [...document.querySelectorAll('#toasts > *')].map((t) => {
	const r = t.getBoundingClientRect(); const cut = [t, ...t.querySelectorAll('*')].some((e) => e.scrollWidth > e.clientWidth + 1);
	return { text: t.innerText.replace(/\s+/g, ' '), w: Math.round(r.width), h: Math.round(r.height), cut };
}));
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	for (const n of names) S.cmd(['build', n, 'whip:4,bolt:2'], ['offer', n, 'w:whip,echo,might']);
	await wait(1500);
	for (const p of pages) { facts[`cards ${p.view}`] = await cards(p); await shot(p, `${TAG}-1-teaser-${p.tagName}-${p.view}`); }
	for (const n of names) S.cmd(['build', n, 'whip:5,bolt:2'], ['passive', n, 'might:1'], ['offer', n, 'evo:crescent']);
	await wait(1500);
	for (const p of pages) { facts[`evo ${p.view}`] = await cards(p); await shot(p, `${TAG}-2-evo-${p.tagName}-${p.view}`); }
	for (const p of pages) await p.evaluate(() => document.querySelector('#levelup-cards button.card')?.click());
	await wait(800);
	S.cmd(['event', 'fog']);
	await wait(400);
	for (let k = 0; k < 6; k++) {
		for (const p of pages) { const t = await toasts(p); for (const x of t) if (/туман/i.test(x.text)) facts[`fog ${p.view}`] = x; }
		await wait(500);
	}
	for (const p of pages) await shot(p, `${TAG}-3-fog-${p.tagName}-${p.view}`);
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	console.log(JSON.stringify(facts, null, 0).slice(0, 4000));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 8)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
