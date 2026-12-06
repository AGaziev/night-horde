// Why do co-op heroes go down as "offline" with no WebSocket close seen by the page? Two clients (desk + phone 390),
// bots, no damage, DUR s; every client net status change, page visibility and the stand's offline downs are logged.
// . pm/playtest/env.sh; PORT=35181 DUR=150 node pm/playtest/netdiag.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, wait, OUT } from './lib.mjs';
const DUR = +(process.env.DUR || 150), issues = [];
const S = await stand('netdiag', +(process.env.PORT || 35181));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
	const views = (process.env.VIEWS || 'desk,p390').split(',');
	const pages = [];
	for (const [i, v] of views.entries()) pages.push(await client(browser, S.url, ['Анна', 'Боб', 'Вера'][i], v, issues, 'netdiag'));
	for (const p of pages) await p.evaluate(() => {
		window.__ptNet = []; const t0 = performance.now(), net = window.__nh.net;
		net.on('status', (s) => window.__ptNet.push({ at: +((performance.now() - t0) / 1000).toFixed(1), ...s }));
		document.addEventListener('visibilitychange', () => window.__ptNet.push({ at: +((performance.now() - t0) / 1000).toFixed(1), hidden: document.hidden }));
		let last = performance.now();
		setInterval(() => { const n = performance.now(); if (n - last > 1500) window.__ptNet.push({ at: +((n - t0) / 1000).toFixed(1), timerGap: Math.round(n - last) }); last = n; }, 250);
	});
	await room(pages, { heroes: ['Страж', 'Ведьма', 'Звонарь'], mode: 'lunch' });
	for (const n of ['Анна', 'Боб', 'Вера']) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 40 + i });
	await wait(DUR * 1000);
	const nets = await Promise.all(pages.map((p) => p.evaluate(() => window.__ptNet)));
	const downs = S.log().filter((x) => x.k === 'down');
	const res = { nets, downs, issues: issues.filter((i) => !i.kind.startsWith('console.warning')) };
	fs.writeFileSync(path.join(OUT, 'netdiag.json'), JSON.stringify(res, null, 1));
	console.log(JSON.stringify(res, null, 1).slice(0, 3000));
} finally { await S.stop(); await browser.close(); }
