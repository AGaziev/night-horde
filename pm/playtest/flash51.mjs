// v51: the weapon row with «Планетарий» (orrery) in a fight. The snapshot's weapon entry of orrery carries its spark mask
// (game.js snapshot: orreryMask), the HUD rebuilds the row whenever the JSON of the entries changes (ui.js cache.weapons),
// and a row that once flashed keeps the class `duo-flash` (ui.js flashWeapons), so every rebuilt icon replays the 0.9 s
// scale(1.5) animation. Per screen: the row rebuilds (added nodes in 3 s), the icons' transform every 100 ms and their
// overlaps — before and after ui.flashWeapons() (the call main.js makes on the own «duo» / «evo» / «ovr» event), with
// enemies near (the finale) and with a plain build for the control. Runs on any tag (v50 for the comparison).
// . pm/playtest/env.sh; VIEWS=p320,desk,land320 PORT=37901 TAG=f51 node pm/playtest/flash51.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'f51', VIEWS = (process.env.VIEWS || 'p320,desk').split(',');
const names = ['Анна', 'Боб', 'Вера'].slice(0, VIEWS.length), heroes = ['Ведьма', 'Кузнец', 'Звонарь'];
const ORRERY = 'orrery:3,molotov:3,lantern:5:2,frost:5,prism:5:1,spear:5:2', PLAIN = 'whip:5,bolt:5,frost:5,prism:5,spear:5,lantern:5';
const issues = [], out = [];
const S = await stand(TAG, +(process.env.PORT || 37901));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const probe = (p) => p.evaluate(async () => {
	const box = document.getElementById('hud-weapons');
	let adds = 0; const mo = new MutationObserver((m) => { for (const x of m) adds += x.addedNodes.length; }); mo.observe(box, { childList: true, subtree: true });
	const scale = []; let overlapReads = 0;
	for (let i = 0; i < 30; i++) {
		const icons = [...box.querySelectorAll('.hud-icon')];
		scale.push(+(icons[0] ? (getComputedStyle(icons[0]).transform.match(/matrix\(([^,]+)/)?.[1] ?? 1) : 1));
		const R = icons.map((e) => e.getBoundingClientRect());
		if (R.some((a, k) => R.some((b, l) => l > k && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2))) overlapReads++;
		await new Promise((r) => setTimeout(r, 100));
	}
	mo.disconnect();
	const mask = window.__nh.game.latest().pMap.get(window.__nh.game.me)[window.__nh.P.w].find((w) => w[0] === 'orrery')?.[3] ?? null;
	return { flashClass: box.classList.contains('duo-flash'), adds, maxScale: Math.max(...scale), scaledReads: scale.filter((s) => s > 1.05).length, overlapReads, of: 30, orreryMask: mask };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'night' });
	for (const p of pages) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	S.cmd(['finale'], ['traptargets', '0,0,0']);
	await pages[0].waitForFunction(() => !document.getElementById('hud-boss').hidden, null, { timeout: 90000 }).catch(() => {});
	await wait(8000);
	for (const [label, build, flash] of [['orrery', ORRERY, false], ['orrery+flash', ORRERY, true], ['plain+flash', PLAIN, true]]) {
		for (const n of names) S.cmd(['build', n, build]);
		await wait(2500);
		for (const p of pages) {
			if (flash) { await p.evaluate(() => window.__nh.ui.flashWeapons()); await wait(1500); } // past the 0.9 s flash itself
			const r = await probe(p);
			out.push({ label, view: p.view, ...r });
			await shot(p, `${TAG}-${label}-${p.view}`);
			console.log(label.padEnd(13), p.view.padEnd(8), JSON.stringify(r));
		}
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, out }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 6)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, out }, null, 1)); }
finally { await S.stop(); await browser.close(); }
