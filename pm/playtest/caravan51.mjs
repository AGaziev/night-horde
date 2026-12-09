// v51: the caravan plate (#hud-caravan, position: absolute over the left side) against the left column of the HUD on every
// screen, with the worst column (role p. 30: 6/6 + 6/6, embers, item, «Слаженность», «Контроль»). Time ×6 until the caravan
// comes by itself (35% of the run); two reads 1.5 s apart (p. 10); what lies under the plate (boxes of .hud-left > *, #hud-support), and what
// of their text is hidden. Runs on any tag (v50 for the comparison, p. 25).
// . pm/playtest/env.sh; VIEWS=land,land320,land667,p320,p390 PORT=37701 TAG=cv51 node pm/playtest/caravan51.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'cv51', VIEWS = (process.env.VIEWS || 'land,land320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина'].slice(0, VIEWS.length), heroes = ['Кузнец', 'Ведьма', 'Звонарь', 'Страж', 'Следопыт'];
const issues = [], out = [];
const S = await stand(TAG, +(process.env.PORT || 37701));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const read = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.hidden && !e.closest('[hidden]') && e.getClientRects().length && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
	const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
	const cv = document.getElementById('hud-caravan');
	if (!vis(cv)) return { caravan: null };
	const C = R(cv);
	const cross = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1;
	const under = [...document.querySelectorAll('.hud-left > *, #hud-support, #hud-syn, #hud-evo, #hud-embers, #snd, .snd, #hud-boss, #hud-allies')].filter(vis)
		.map((e) => ({ id: e.id || String(e.className).split(' ')[0], text: e.innerText?.replace(/\s+/g, ' ').slice(0, 40), ...R(e) })).filter((b) => b.r > b.x && cross(b, C));
	return { caravan: { text: cv.innerText.replace(/\s+/g, ' ').slice(0, 80), bg: getComputedStyle(cv).backgroundColor, ...C }, under };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'night' });
	for (const p of pages) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	for (const n of names) {
		S.cmd(['build', n, 'thunderslash:1,aura:3,frost:3,ward:3,knives:3,swarm:1']);
		for (const x of ['echo:3', 'might:3', 'mail:3', 'luck:3', 'clover:3', 'frostcore:3']) S.cmd(['passive', n, x]);
		S.cmd(['embers', n, 'ember_dmg:2,ember_cd:1,ember_hp:1'], ['relic', n, 'horn']);
	}
	await wait(20000); // «Контроль» and the other support numbers come with the fight
	// the caravan comes by itself from 35% of the run (5:15 of «Полная ночь»): time ×6 until its plate shows
	S.cmd(['warp', 6]);
	await pages[0].waitForFunction(() => !document.getElementById('hud-caravan').hidden, null, { timeout: 150000 }).catch(() => {});
	S.cmd(['warp', 1]);
	await wait(2000);
	for (const p of pages) {
		const a = await read(p); await wait(1500); const b = await read(p);
		out.push({ view: p.view, a, b });
		await shot(p, `${TAG}-${p.view}`);
		console.log(p.view.padEnd(8), JSON.stringify(b.caravan && [b.caravan.x, b.caravan.y, b.caravan.r, b.caravan.b]), 'under:', (b.under ?? []).map((u) => `${u.id} [${u.x},${u.y},${u.r},${u.b}] ${u.text}`).join(' | '));
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, out }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 6)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, out }, null, 1)); }
finally { await S.stop(); await browser.close(); }
