// v51 (#324): the trap's caption «◀ тапайте ▶» and the chain icon under the caught hero against every visible layer over the
// canvas (role p. 33: boxes, not elementFromPoint — the toasts let taps through) at the moment the hint is needed (p. 34):
// two finale toasts come with the trap. Two orders: toasts first, then the trap (`pre`); the trap first, then the toasts while
// caught (`post`). Reads at +0.35 s and +1.5 s (p. 10). Also the toasts' own boxes against the bottom buttons and the screen
// edge (they now stand lower), and where they go after the release. FULL=1 — the worst column (6/6 + 6/6, embers, item).
// The hint box: renderer.trapHint (v51) or, on older tags, the drawn spots (caption +62 ± 11, chain +88 ± 16, world units).
// Runs on any tag (v50 for the comparison, p. 25). Run alone: one room, every page caught in turn.
// . pm/playtest/env.sh; VIEWS=p320,p375,p390,land320,land667 PORT=37301 TAG=cp51 node pm/playtest/cap51.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'cp51', VIEWS = (process.env.VIEWS || 'p320,p375').split(','), FULL = process.env.FULL === '1';
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина', 'Ева'].slice(0, VIEWS.length), heroes = ['Кузнец', 'Ведьма', 'Звонарь', 'Страж', 'Следопыт', 'Кузнец'];
const TOASTS = ['Тьма смыкается — арена тесная, держите строй', 'Сердце Владыки открыто — бейте из золотого круга, пока он не взмахнул'];
const issues = [], out = [];
const S = await stand(TAG, +(process.env.PORT || 37301));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const until = async (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false);
const look = (p) => p.evaluate(() => {
	const { game, renderer } = window.__nh, w = game.playerPos(game.me, {}), z = renderer.zoom;
	const s = renderer.toScreen(w.x, w.y, {});
	const H = renderer.trapHint ?? { left: s.x - 60 * z, right: s.x + 60 * z, top: s.y + 51 * z, bottom: s.y + 104 * z, approx: true };
	const hint = { x: Math.round(H.left), y: Math.round(H.top), r: Math.round(H.right), b: Math.round(H.bottom), approx: !!H.approx };
	const vis = (e) => e && !e.hidden && !e.closest('[hidden]') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none' && +getComputedStyle(e).opacity > 0.05;
	const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
	const nm = (e) => e.id || String(e.className).split(' ').filter(Boolean).join('.') || e.tagName.toLowerCase();
	const sel = '#toasts > *, #hud-support, .hud-left > *, #banner, #hud-boss, #hud-boss-dawn, .hud-center > *, #hud-marks, #hud-dash, #hud-item, #snd, .snd, #chat-toggle, #hud-allies, .fx-arrow, #hud-down, .netinfo, .fx-minimap';
	const layers = [...new Set(document.querySelectorAll(sel))].filter(vis).map((e) => ({ id: nm(e), text: e.innerText?.replace(/\s+/g, ' ').slice(0, 36), tf: getComputedStyle(e).transform, ...R(e) })).filter((b) => b.r - b.x > 1 && b.b - b.y > 1);
	const cross = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1;
	const over = layers.filter((o) => cross(o, hint));
	const toasts = layers.filter((o) => o.id.startsWith('toast'));
	const bottoms = layers.filter((o) => /hud-marks|hud-dash|hud-item|snd|chat-toggle|netinfo|fx-minimap/.test(o.id));
	const toastHits = toasts.map((t) => ({ text: t.text, box: [t.x, t.y, t.r, t.b], on: bottoms.filter((o) => cross(o, t)).map((o) => o.id), off: t.b > innerHeight || t.y < 0 || t.x < 0 || t.r > innerWidth,
		cut: (() => { const e = [...document.querySelectorAll('#toasts > *')].find((n) => n.innerText.replace(/\s+/g, ' ').startsWith(t.text.slice(0, 20))); return e ? e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1 : null; })() }));
	// the tug arrows ◀ ▶ where they are drawn (renderer.tugBox, #268) — what layer lies over each glyph box
	const T = renderer.tugBox, tug = T && T.at >= 0 ? [[T.lx, T.ly], [T.rx, T.ry]].map(([x, y]) => {
		const g = { x: Math.round(x - T.size / 2), y: Math.round(y - T.size / 2), r: Math.round(x + T.size / 2), b: Math.round(y + T.size / 2) };
		return { at: [Math.round(x), Math.round(y)], size: T.size, over: layers.filter((o) => cross(o, g)).map((o) => `${o.id} [${o.x},${o.y},${o.r},${o.b}]`) };
	}) : null;
	return { tug, hero: [Math.round(s.x), Math.round(s.y)], hint, over: over.map((o) => `${o.id}${o.tf !== 'none' ? '~tf' : ''} [${o.x},${o.y},${o.r},${o.b}] ${o.text ?? ''}`), toasts: toastHits,
		side: document.getElementById('toasts')?.dataset.side ?? null, support: document.getElementById('hud-support')?.innerText.replace(/\s+/g, ' ') };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'night' });
	for (const p of pages) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	if (FULL) for (const n of names) {
		S.cmd(['build', n, 'thunderslash:1,aura:3,frost:3,ward:3,knives:3,swarm:1']);
		for (const x of ['echo:3', 'might:3', 'mail:3', 'luck:3', 'clover:3', 'frostcore:3']) S.cmd(['passive', n, x]);
		S.cmd(['embers', n, 'ember_dmg:2,ember_cd:1,ember_hp:1'], ['relic', n, 'horn']);
	}
	S.cmd(['finale'], ['traptargets', '0,0,0'], ['beats', 'bow']);
	await until(pages[0], () => !document.getElementById('hud-boss').hidden && /Владыка/.test(document.getElementById('hud-boss-name')?.innerText || ''), null, 90000);
	await wait(9000);
	for (const order of ['pre', 'post']) for (const [i, p] of pages.entries()) {
		const me = names[i];
		// as cap50: everybody but the first hero on a 260 px circle round him (an ally next to the caught one frees him at once)
		for (const [j, n] of names.entries()) if (j) S.cmd(['pos', n, `${Math.round(260 * Math.cos(j * 1.2))},${Math.round(260 * Math.sin(j * 1.2))}`]);
		S.cmd(['clear']);
		await wait(500);
		const toast = () => p.evaluate((T) => { for (const t of T) window.__nh.ui.toast(t, 'info'); }, TOASTS);
		if (order === 'pre') { await toast(); await wait(150); }
		const t0 = Date.now();
		S.cmd(['trapnow', me]);
		if (!(await until(p, () => !!window.__nh.game.myTrap(), null, 4000))) { out.push({ page: `${me} ${p.view}`, order, error: 'not caught' }); continue; }
		if (order === 'post') await toast();
		await wait(350);
		const a = await look(p); await shot(p, `${TAG}-${order}-${p.view}-a`);
		await wait(1150);
		const caught = await p.evaluate(() => !!window.__nh.game.myTrap());
		const b = await look(p); await shot(p, `${TAG}-${order}-${p.view}-b`);
		out.push({ page: `${me} ${p.view}`, order, caughtAtB: caught, msToCaught: Date.now() - t0, a, b });
		console.log(order, p.view.padEnd(8), 'hint', JSON.stringify(a.hint), 'over a:', a.over.length, 'b:', b.over.length, a.over.slice(0, 3).join(' | '), '| toasts', JSON.stringify(a.toasts.map((t) => [t.box, t.on, t.off, t.cut])));
		await until(p, () => !window.__nh.game.myTrap(), null, 6000);
		await wait(800);
		const after = await look(p);
		out.at(-1).after = after.toasts;
		await wait(2500);
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ full: FULL, issues, out }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 8)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, out }, null, 1)); }
finally { await S.stop(); await browser.close(); }
