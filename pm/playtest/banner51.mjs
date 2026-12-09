// v51 (#313): the low banner «Капкан! Тапайте влево-вправо» against the Lord's bar and its «Рассветная метка» line, on every
// size of the LOW_BANNER rule (role p. 24): ≤360 px high, landscape 561–1000 × ≤430, portrait ≤380 wide. Per page in turn:
// `during` — caught first, the mark earned while the banner is up (the case of #313); `before` — the line is there, then
// caught. Reads at +0.15 s, +0.6 s, +1.2 s after the mark / the banner: boxes of #banner, #hud-boss, #hud-boss-dawn and
// what crosses (role p. 10: transform). Runs on any tag (v50 for the comparison, p. 25).
// . pm/playtest/env.sh; VIEWS=land320,land667,land,p375,p320,p360,p375x812,land740,land932 PORT=37501 TAG=b51 node pm/playtest/banner51.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT, VIEW } from './lib.mjs';
Object.assign(VIEW, {
	p360: { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	p375x812: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
	land740: { viewport: { width: 740, height: 360 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	land932: { viewport: { width: 932, height: 430 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
});
const TAG = process.env.TAG || 'b51', VIEWS = (process.env.VIEWS || 'land320,land667').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина', 'Ева', 'Жора', 'Зоя', 'Иван'].slice(0, VIEWS.length);
const heroes = ['Кузнец', 'Ведьма', 'Звонарь', 'Страж', 'Следопыт', 'Кузнец', 'Ведьма', 'Звонарь', 'Страж'];
const issues = [], out = [];
const S = await stand(TAG, +(process.env.PORT || 37501));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const until = async (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 30 }).then(() => true, () => false);
const read = (p) => p.evaluate(() => {
	const q = (id) => document.getElementById(id);
	const box = (e) => { if (!e || e.hidden || e.closest('[hidden]')) return null; const r = e.getBoundingClientRect(); return r.width && r.height ? { x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), tf: getComputedStyle(e).transform } : null; };
	const cross = (a, b) => a && b && Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1;
	const B = box(q('banner')), D = box(q('hud-boss-dawn')), H = box(q('hud-boss'));
	const lowRule = matchMedia('(max-height: 360px), (orientation: landscape) and (min-width: 561px) and (max-width: 1000px) and (max-height: 430px), (orientation: portrait) and (max-width: 380px)').matches;
	return { low: lowRule, banner: B && { text: q('banner').innerText.replace(/\s+/g, ' '), ...B }, dawn: D && { text: q('hud-boss-dawn').innerText, ...D }, boss: H,
		crossDawn: cross(B, D), crossBoss: cross(B, H), gap: B && D ? B.y - D.b : null };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'night' });
	for (const p of pages) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	S.cmd(['finale'], ['traptargets', '0,0,0'], ['beats', 'bow']);
	await until(pages[0], () => !document.getElementById('hud-boss').hidden && /Владыка/.test(document.getElementById('hud-boss-name')?.innerText || ''), null, 90000);
	await wait(9000);
	for (const order of ['during', 'before']) for (const [i, p] of pages.entries()) {
		const me = names[i];
		for (const [j, n] of names.entries()) if (j) S.cmd(['pos', n, `${Math.round(300 * Math.cos(j * 0.7))},${Math.round(300 * Math.sin(j * 0.7))}`]);
		S.cmd(['clear']);
		if (order === 'before') { S.cmd(['dawn', me, 1]); await wait(800); }
		await wait(300);
		S.cmd(['trapnow', me]);
		const shown = await until(p, () => /Капкан/.test(document.getElementById('banner')?.innerText || '') && !document.getElementById('banner').hidden, null, 5000);
		if (!shown) { out.push({ view: p.view, order, error: 'no banner' }); continue; }
		await wait(200);
		if (order === 'during') S.cmd(['dawn', me, 1]);
		const reads = [];
		for (const [k, ms] of [[0, 150], [1, 450], [2, 600]]) { await wait(ms); reads.push(await read(p)); if (k === 1) await shot(p, `${TAG}-${order}-${p.view}`); }
		out.push({ view: p.view, order, reads });
		console.log(order.padEnd(6), p.view.padEnd(9), reads.map((r) => `${r.low ? 'low' : 'mid'} B${JSON.stringify(r.banner && [r.banner.y, r.banner.b])} D${JSON.stringify(r.dawn && [r.dawn.y, r.dawn.b])} ${r.crossDawn ? 'CROSS-DAWN' : 'ok'}${r.crossBoss ? ' CROSS-BOSS' : ''}`).join(' | '));
		await until(p, () => !window.__nh.game.myTrap(), null, 6000);
		await wait(2500);
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, out }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 8)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, out }, null, 1)); }
finally { await S.stop(); await browser.close(); }
