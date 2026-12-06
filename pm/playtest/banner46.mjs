// v46: the big banner (#banner) vs every line of the left HUD column («Слаженность», support line, slots, embers) on
// phones, with a full column (role pp. 17, 18). Every banner text of the final is measured at rest (transform logged).
// . pm/playtest/env.sh; VIEWS=p390,p320,land,land320 PORT=35661 node pm/playtest/banner46.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, wait, shot, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'b46', VIEWS = (process.env.VIEWS || 'p390,p320,land,land320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length), heroes = ['Звонарь', 'Кузнец', 'Страж', 'Ведьма'];
const issues = [], out = [];
const S = await stand(TAG, +(process.env.PORT || 35661));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const measure = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const content = (e) => { const g = document.createRange(); g.selectNodeContents(e); return e.firstChild ? g.getBoundingClientRect() : e.getBoundingClientRect(); };
	const R = (b) => [b.left, b.top, b.right, b.bottom].map(Math.round);
	const B = document.getElementById('banner');
	if (!vis(B)) return null;
	const bb = R(content(B)), op = getComputedStyle(B).opacity, tf = getComputedStyle(B).transform;
	const rows = [...document.querySelectorAll('.hud-left > *, #hud-support, #hud-boss, #hud-time, #hud-peak')].filter(vis).map((e) => ({ id: e.id || e.className.split(' ')[0], txt: e.innerText.replace(/\s+/g, ' ').slice(0, 30), box: R(content(e)) }));
	const hits = rows.filter((r) => r.box[0] < bb[2] && r.box[2] > bb[0] && r.box[1] < bb[3] && r.box[3] > bb[1]).map((r) => [r.id, r.txt, r.box]);
	return { vw: innerWidth, vh: innerHeight, text: B.innerText.replace(/\s+/g, ' '), box: bb, opacity: op, tf, hits, time: document.getElementById('hud-time').innerText };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 80 + i });
	await wait(3000);
	S.cmd(['finale']);
	await wait(600);
	for (const n of names) {
		S.cmd(['build', n, 'whip:5,bolt:5,knives:5,aura:5,lightning:5,frost:5']);
		for (const id of ['mail', 'luck', 'clover', 'ember', 'counterweight', 'frostcore']) S.cmd(['passive', n, id + ':5']);
		S.cmd(['embers', n, 'ember_dmg:3,ember_cd:2,ember_hp:1']);
	}
	const seen = new Set();
	const t0 = Date.now();
	while ((Date.now() - t0) / 1000 < 90) {
		await wait(350);
		for (const n of names.slice(1)) S.cmd(['moveto', n, names[0]]);
		for (const p of pages) {
			const m = await measure(p);
			if (!m) continue;
			const key = p.view + m.text;
			// at rest: 1 s after the text appeared (the pop-in animation is over)
			if (!seen.has(key)) { seen.add(key); setTimeout(async () => { const r = await measure(p).catch(() => null); if (r && r.text === m.text) { out.push({ view: p.view, ...r }); await shot(p, `${TAG}-${p.view}-${out.length}`); } }, 1000); }
		}
		if (await pages[0].evaluate(() => !document.getElementById('screen-over').hidden)) break;
	}
	await wait(1500);
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, out }, null, 1));
	for (const o of out) console.log(o.view, o.time, o.text, o.box, o.opacity, o.tf, JSON.stringify(o.hits));
} catch (e) { console.log('RUN ERROR', e.stack); }
finally { await S.stop(); await browser.close(); }
