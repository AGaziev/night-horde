// v50 (#295, #268), a clean trap with nothing else from the stand: no dawn marks, no full build, the Lord on the field.
// Per page in turn: what covers the caption «◀ тапайте ▶» / «A ⇄ D» and the chain icon (elementFromPoint at their
// centres — under the hero on v50, over him on v49), the toasts' boxes, then taps exactly on the drawn ◀ ▶ until free.
// Run alone (no other scene): the escape has 3 s, a loaded machine slows the taps. Runs on any tag.
// . pm/playtest/env.sh; VIEWS=p320,p375,p390,land320,land667,land PORT=36541 TAG=c50 node pm/playtest/cap50.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'c50', VIEWS = (process.env.VIEWS || 'p320,p375').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина', 'Ева'].slice(0, VIEWS.length), heroes = ['Страж', 'Ведьма', 'Звонарь', 'Кузнец', 'Следопыт', 'Страж'];
const issues = [], out = [];
const S = await stand(TAG, +(process.env.PORT || 36541));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const until = async (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false);
const v50 = fs.readFileSync(new URL('../../app/public/js/render.js', import.meta.url), 'utf8').includes('WALTZ_HINT_DY');
const look = (p, v50) => p.evaluate((v50) => {
	const { game, renderer } = window.__nh, w = game.playerPos(game.me, {});
	const at = (dy) => { const s = renderer.toScreen(w.x, w.y + dy, {}); return [Math.round(s.x), Math.round(s.y)]; };
	const id = (e) => !e ? 'off-screen' : e === renderer.canvas ? 'canvas' : (e.id || String(e.className)).slice(0, 40);
	const top = ([x, y]) => (y < 0 || y > innerHeight ? 'off-screen' : id(document.elementFromPoint(x, y)));
	const cap = at(v50 ? 62 : -62), chain = at(v50 ? 88 : -46);
	const T = renderer.tugBox, pts = T && T.at >= 0 ? [[T.lx, T.ly], [T.rx, T.ry]] : [[innerWidth / 6, innerHeight / 2], [innerWidth * 5 / 6, innerHeight / 2]];
	return { hero: at(0), cap, chain, capUnder: [top(cap), top([cap[0] - 40, cap[1]]), top([cap[0] + 40, cap[1]])], chainUnder: top(chain),
		toasts: [...document.querySelectorAll('#toasts > *')].map((t) => { const r = t.getBoundingClientRect(); return [t.innerText.replace(/\s+/g, ' ').slice(0, 40), [r.left, r.top, r.right, r.bottom].map(Math.round)]; }),
		pts: pts.map(([x, y]) => [Math.round(x), Math.round(y)]), ptsUnder: pts.map((pt) => top(pt)) };
}, v50);
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'night' });
	for (const p of pages) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	S.cmd(['finale'], ['traptargets', '0,0,0'], ['beats', 'bow']);
	await until(pages[0], () => !document.getElementById('hud-boss').hidden && /Владыка/.test(document.getElementById('hud-boss-name')?.innerText || ''), null, 60000);
	await wait(9000); // the Lord's entrance toasts are gone
	for (const [i, p] of pages.entries()) {
		const me = names[i];
		// Nobody stands next to the caught one (an ally there frees him at once): the rest on a 260 px circle round the first hero
		// (inside the finale ring: far offsets are clamped to its edge and end up side by side)
		for (const [j, n] of names.entries()) if (j) S.cmd(['pos', n, `${Math.round(260 * Math.cos(j * 1.2))},${Math.round(260 * Math.sin(j * 1.2))}`]);
		S.cmd(['clear']);
		await wait(400);
		const t0 = Date.now();
		S.cmd(['trapnow', me]);
		if (!(await until(p, () => !!window.__nh.game.myTrap(), null, 4000))) { out.push({ page: `${me} ${p.view}`, error: 'not caught' }); continue; }
		await wait(350);
		const L = await look(p, v50);
		await shot(p, `${TAG}-${me}-${p.view}`);
		let presses = 0;
		for (; presses < 30; presses++) {
			if (!(await p.evaluate(() => !!window.__nh.game.myTrap()))) break;
			if (p.view === 'desk') { const k = presses % 2 ? 'd' : 'a'; await p.keyboard.down(k); await wait(50); await p.keyboard.up(k); }
			else await p.touchscreen.tap(...L.pts[presses % 2]);
			await wait(90);
		}
		await until(p, () => !window.__nh.game.myTrap(), null, 5000);
		const rel = S.log().filter((l) => l.k === 'trap' && l.n === me && l.how !== 'caught' && l.at >= t0)[0];
		out.push({ page: `${me} ${p.view}`, ...L, presses, release: rel && [rel.how, rel.secs, rel.msgs, rel.done, rel.need] });
		console.log(me, p.view, JSON.stringify(out.at(-1)));
		await wait(1500);
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ v50, issues, out }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 8)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, out }, null, 1)); }
finally { await S.stop(); await browser.close(); }
