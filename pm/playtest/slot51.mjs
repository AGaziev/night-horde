// v51: the weapon slot row of a phone HUD with the honest finale builds of the trio night (night3-phones: two fused duos
// at level 3, overclocks ⚙, 6/6 artifacts) — the icon boxes of #hud-weapons against each other, the «6/6» label and the
// rest of the HUD; two reads 1.5 s apart (role p. 10), in a run and in the finale. Builds from the run log's `build`.
// Runs on any tag (v50 for the comparison, p. 25).
// . pm/playtest/env.sh; VIEWS=p320,p375,p390 PORT=37601 TAG=s51 node pm/playtest/slot51.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 's51', VIEWS = (process.env.VIEWS || 'p320,p375,p390').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length), heroes = ['Кузнец', 'Ведьма', 'Следопыт', 'Страж'];
const BUILDS = [
	['Боб', 'orrery:3,molotov:3,lantern:5:2,frost:5,prism:5:1,spear:5:2', 'ember,magnet,counterweight,area,mail,coil'],
	['Анна', 'whirlwind:3,rockets:3,sickle:5:1,whip:5:1,traps:4,knives:5:2', 'frostcore,bond,counterweight,crit,lens,regen'],
	['Вера', 'fanback:3,flask:5:2,prism:5:2,orbit:5:1,aurora:3,bolt:5:1', 'lens,crit,might,ashseal,regen,hourglass'],
];
const issues = [], out = [];
const S = await stand(TAG, +(process.env.PORT || 37601));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const read = (p) => p.evaluate(() => {
	const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
	const cross = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 2 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 2;
	const icons = [...document.querySelectorAll('#hud-weapons > *')].filter((e) => e.getClientRects().length).map((e) => ({ cls: String(e.className), tf: getComputedStyle(e).transform, title: e.title?.slice(0, 30), ...R(e) }));
	const pairs = [];
	for (let i = 0; i < icons.length; i++) for (let j = i + 1; j < icons.length; j++) if (cross(icons[i], icons[j])) pairs.push([i, j]);
	const label = document.querySelector('.hud-left .hud-count, #hud-weapons-count, .hud-slots-count');
	const row = document.getElementById('hud-weapons'), rowBox = row && R(row);
	const next = document.getElementById('hud-passives'), nextBox = next && R(next);
	return { vw: innerWidth, icons, pairs, row: rowBox, rowCss: row && { display: getComputedStyle(row).display, wrap: getComputedStyle(row).flexWrap, gap: getComputedStyle(row).gap, cls: row.className }, passives: nextBox, rowOverPassives: rowBox && nextBox ? rowBox.b > nextBox.y + 2 : null };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'night' });
	for (const p of pages) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	for (const phase of ['run', 'fin']) {
		if (phase === 'fin') { S.cmd(['finale'], ['traptargets', '0,0,0']); await wait(20000); }
		for (const [bn, build, passives] of BUILDS) {
			for (const n of names) { S.cmd(['build', n, build]); for (const x of passives.split(',')) S.cmd(['passive', n, x + ':5']); }
			await wait(2500);
			for (const p of pages) {
				const a = await read(p); await wait(1500); const b = await read(p);
				const steady = b.pairs.filter(([i, j]) => a.pairs.some(([k, l]) => k === i && l === j));
				out.push({ phase, build: bn, view: p.view, steady, a, b });
				await shot(p, `${TAG}-${phase}-${bn}-${p.view}`);
				console.log(phase, bn.padEnd(5), p.view.padEnd(5), 'icons', b.icons.length, 'sizes', b.icons.map((i) => `${i.w}x${i.h}@${i.x},${i.y}`).join(' '), 'overlap', JSON.stringify(steady), 'row>passives', b.rowOverPassives, b.icons.some((i) => i.tf !== 'none') ? 'TF' : '');
			}
		}
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, out }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 6)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, out }, null, 1)); }
finally { await S.stop(); await browser.close(); }
