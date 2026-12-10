// v49: the finale's toasts read by a downed hero («Вы повержены» panel at the bottom) on every phone. The first page (desk)
// stays up with god; every other hero is downed and put 900 px away, so nobody lifts him; level-up cards are taken at once.
// Runs on any tag (the same scene on v48 for the comparison, role p. 25).
// . pm/playtest/env.sh; VIEWS=desk,land320,p375,p320,land667,land PORT=36251 TAG=dn49 node pm/playtest/down49.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'dn49', VIEWS = (process.env.VIEWS || 'desk,land320,p375,p320,land667,land').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина', 'Ева'].slice(0, VIEWS.length), heroes = ['Звонарь', 'Страж', 'Ведьма', 'Кузнец', 'Следопыт', 'Звонарь'];
const TEXTS = ['Сердце Владыки открыто — бейте из золотого круга, пока он не взмахнул', 'В островке света помещаются двое — третий гасит свет',
	'Теперь он бросается рывком — уходите с линии', 'Тьма смыкается — арена тесная, держите строй', 'Рассвет близко: добейте Владыку или продержитесь', ...(process.env.EXTRA ? process.env.EXTRA.split('|') : [])]; // v51: EXTRA='a|b' — more texts
const issues = [], out = [];
const S = await stand(TAG, +(process.env.PORT || 36251));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const read = (p) => p.evaluate(() => ({ down: !document.getElementById('hud-down')?.hidden, lines: document.getElementById('toasts')?.dataset.lines ?? null,
	toasts: [...document.querySelectorAll('#toasts > *')].filter((e) => getComputedStyle(e).display !== 'none' && e.getClientRects().length).map((e) => {
		const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
		return { text: e.innerText.replace(/\s+/g, ' '), box: [b.left, b.top, b.right, b.bottom].map(Math.round), cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, ws: cs.whiteSpace };
	}) }));
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const p of pages) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	S.cmd(['finale'], ['traptargets', '0,0,0']);
	for (const p of pages) await p.waitForFunction(() => !document.getElementById('hud-boss').hidden, null, { timeout: 90000 });
	await wait(6000);
	for (const [i, n] of names.entries()) if (i) S.cmd(['god', n, 0], ['pos', n, `${600 + i * 120},${i * 40}`], ['down', n]);
	await wait(2500);
	for (const [k, text] of TEXTS.entries()) {
		for (const [i, n] of names.entries()) if (i) S.cmd(['pos', n, `${600 + i * 120},${i * 40}`]);
		await Promise.all(pages.map((p) => p.evaluate((t) => window.__nh.ui.toast(t, 'info'), text)));
		await wait(1000);
		const rs = await Promise.all(pages.map((p) => read(p)));
		for (const [i, p] of pages.entries()) { const r = rs[i], t = r.toasts.find((x) => x.text.startsWith(text.slice(0, 12))); out.push({ view: p.view, k, down: r.down, lines: r.lines, text, ...(t ?? { missing: true, shown: r.toasts.map((x) => x.text.slice(0, 30)) }) }); }
		await Promise.all(pages.map((p) => shot(p, `${TAG}-${k}-${p.view}`)));
		await wait(3600);
	}
	for (const o of out) console.log(o.view.padEnd(8), o.k, o.down ? 'down' : 'up  ', o.missing ? 'MISS' : o.cut ? 'CUT ' : 'ok  ', o.lines, JSON.stringify(o.box), o.ws, o.text.slice(0, 26), o.shown ? JSON.stringify(o.shown) : '');
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, out }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 6)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, out }, null, 1)); }
finally { await S.stop(); await browser.close(); }
