// Issue #190: the level-up panel during a boss fight on small screens, 3 players (the measured one on the viewport, two
// allies on desktop). Real server (pm/levelup-fit-scene.mjs: full build, three queued offers once the boss is up) and
// client. Checks that the title is not under the boss bar, the boss name or a banner, and that every card, «Изгнать»,
// «Перебросить» and «Отказаться» is inside the screen and the panel's visible area, or the panel shows that it scrolls.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/levelup-fit [UI_BASE=origin/main] node pm/levelup-fit-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'levelup-fit');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true],
	['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true], ['568x320', { width: 568, height: 320 }, true]];
const ONLY = process.env.VIEWS?.split(','), SCENES = (process.env.SCENES ?? 'boss,lord').split(',');
const hit = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
let browser; const results = [], errors = [];
async function server(scene, port) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'levelup-fit-'));
	const child = spawn(process.execPath, ['pm/levelup-fit-scene.mjs'], { cwd: root, env: { ...process.env, SCENE: scene, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	return async () => { child.kill(); await once(child, 'exit').catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); };
}
async function client(url, name, view, tag) {
	const [, viewport, touch] = view;
	const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
	const p = await ctx.newPage();
	p.on('pageerror', (e) => errors.push(`${tag} ${name}: ${e.message}`));
	if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
	await p.goto(url);
	await p.waitForFunction(() => window.__nh?.net.connected);
	await p.locator('#menu-name').fill(name);
	await p.locator('#menu-name').blur();
	return p;
}
// The box of #levelup::after through the DevTools protocol (a pseudo-element has no DOM rect), or null.
async function cueBox(page) {
	const cdp = await page.context().newCDPSession(page);
	try {
		await cdp.send('DOM.enable');
		const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
		const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#levelup' });
		const { node } = await cdp.send('DOM.describeNode', { nodeId, depth: 0 });
		const after = node.pseudoElements?.find((e) => e.pseudoType === 'after');
		if (!after) return null;
		const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: after.backendNodeId });
		const q = model.border, xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
		return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
	} catch { return null; } finally { await cdp.detach().catch(() => {}); }
}
async function cueCheck(page) {
	const panel = () => page.evaluate(() => { const p = document.getElementById('levelup'), b = p.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, bottom: b.bottom, more: p.classList.contains('more'), max: p.scrollHeight - p.clientHeight }; });
	// Sticky keeps the cue at the lower edge; near the end of a short scroll it rises with the content by a few px.
	const fit = (c, p, slack = 2) => c && Math.abs(c.x + c.w / 2 - (p.x + p.w / 2)) <= 2 && c.w >= p.w - 13 && c.y + c.h >= p.bottom - slack && c.y + c.h <= p.bottom + 20 && Math.min(c.y + c.h, p.bottom) - c.y >= 24;
	const p0 = await panel();
	if (!p0.more) return { more: false };
	const c0 = await cueBox(page);
	await page.evaluate(() => { const p = document.getElementById('levelup'); p.scrollTop = Math.max(0, Math.min(24, p.scrollHeight - p.clientHeight - 8)); });
	await wait(150);
	const p1 = await panel(), c1 = await cueBox(page);
	await page.evaluate(() => { const p = document.getElementById('levelup'); p.scrollTop = p.scrollHeight; });
	await wait(200);
	const end = await panel(), c2 = await cueBox(page);
	await page.evaluate(() => { document.getElementById('levelup').scrollTop = 0; });
	await wait(150);
	const r = (b) => b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) };
	// A scroll shorter than a step may already reach the end: then the cue has left, which is right.
	return { more: true, fit: fit(c0, p0), fitScrolled: p1.more ? fit(c1, p1, 10) : !c1, gone: !end.more && !c2, cue: r(c0), scrolled: { cue: r(c1), more: p1.more, bottom: Math.round(p1.bottom), max: p0.max }, panel: { x: Math.round(p0.x), w: Math.round(p0.w), bottom: Math.round(p0.bottom) } };
}
const measure = (page) => page.evaluate(() => {
	const r = (n) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const b = n.getBoundingClientRect(); return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
	const text = (n) => { if (!n || n.closest('[hidden]')) return null; const g = document.createRange(); g.selectNodeContents(n); const b = g.getBoundingClientRect(); return b.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
	const panel = document.getElementById('levelup'), pb = panel.getBoundingClientRect();
	const view = { x: 0, y: Math.max(0, pb.top), w: innerWidth, h: Math.min(innerHeight, pb.bottom) - Math.max(0, pb.top) };
	const inside = (b) => b && b.y >= view.y - 0.5 && b.y + b.h <= view.y + view.h + 0.5 && b.x >= -0.5 && b.x + b.w <= innerWidth + 0.5;
	const parts = { cards: [...document.querySelectorAll('#levelup-cards .card')].map(r), bans: [...document.querySelectorAll('#levelup-cards .card-ban')].map(r),
		reroll: r(document.getElementById('levelup-reroll')), skip: r(document.getElementById('levelup-skip')) };
	const hidden = Object.entries(parts).flatMap(([k, v]) => (Array.isArray(v) ? v.map((b, i) => [`${k}${i + 1}`, b]) : [[k, v]])).filter(([, b]) => b && !inside(b)).map(([k]) => k);
	// The title reads clean when the panel under it is opaque and nothing is drawn above it.
	const bg = getComputedStyle(panel).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
	const t = document.getElementById('levelup-title-text').getBoundingClientRect();
	const onTop = [[0.1, 0.5], [0.5, 0.5], [0.9, 0.5]].every(([fx, fy]) => panel.contains(document.elementFromPoint(t.x + t.width * fx, t.y + t.height * fy)));
	return { opaque: (bg.length < 4 ? 1 : bg[3]) >= 0.9 && onTop, title: text(document.getElementById('levelup-title-text')), bossName: text(document.getElementById('hud-boss-name')), bossBar: r(document.querySelector('.hud-boss-bar')),
		banner: text(document.querySelector('#banner:not([hidden])')), panel: { y: pb.top, h: pb.height, scroll: panel.scrollHeight - panel.clientHeight },
		cue: panel.classList.contains('more') && getComputedStyle(panel, '::after').content !== 'none', hidden, cards: parts.cards.filter(Boolean).length };
});
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34190);
	for (const scene of SCENES) for (const view of VIEWS) {
		if (ONLY && !ONLY.includes(view[0])) continue;
		const tag = `${scene}-${view[0]}`, url = `http://127.0.0.1:${++port}`;
		const stop = await server(scene, port);
		try {
			const pages = [];
			for (let i = 0; i < 3; i++) pages.push(await client(url, ['Анна', 'Боб', 'Вера'][i], i === 0 ? view : VIEWS[0], tag));
			const [A] = pages;
			await A.locator('#menu-create').click();
			await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			for (const p of pages.slice(1)) { await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click(); }
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 3, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of pages) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await A.waitForFunction(() => !document.getElementById('levelup').hidden && !document.getElementById('hud-boss').hidden && document.querySelectorAll('#levelup-cards .card').length >= 3, null, { timeout: 60000, polling: 50 });
			await wait(700); // the rise animation and the card reveal
			const m = await measure(A);
			// #248: the «▾ ещё ниже» cue (the panel's ::after) spans the panel and sits at its lower edge, before and after a
			// short scroll; at the end of the scroll it is gone.
			const cue = await cueCheck(A);
			await A.screenshot({ path: path.join(out, `${tag}.png`) });
			// Covered: the title crosses the boss bar, its name or a banner, and they show through the panel.
			const covered = m.opaque ? [] : ['bossName', 'bossBar', 'banner'].filter((k) => m[k] && m.title && hit(m.title, m[k]));
			// Under the boss: the title crosses the boss bar or its name at all (with #189 the bar keeps its place).
			const underBoss = ['bossName', 'bossBar'].filter((k) => m[k] && m.title && hit(m.title, m[k]));
			results.push({ tag, view: view[0], touch: view[2], cueCheck: cue, opaque: m.opaque, covered, underBoss, hidden: m.hidden, scroll: Math.round(m.panel.scroll), cue: m.cue, cards: m.cards, panel: { y: Math.round(m.panel.y), h: Math.round(m.panel.h) } });
			console.log(tag, JSON.stringify(results.at(-1)));
			for (const p of pages) await p.context().close();
		} finally { await stop(); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.ok(r.cards >= 3, `${r.tag}: three cards`);
		assert.deepEqual(r.covered, [], `${r.tag}: the title is clear`);
		if (r.touch) assert.deepEqual(r.underBoss, [], `${r.tag}: the title below the boss bar`);
		if (r.hidden.length) assert.ok(r.cue && r.scroll > 0, `${r.tag}: ${r.hidden.join(', ')} below the fold without a scroll cue`);
		if (r.cueCheck?.more) assert.deepEqual({ fit: r.cueCheck.fit, fitScrolled: r.cueCheck.fitScrolled, gone: r.cueCheck.gone }, { fit: true, fitScrolled: true, gone: true }, `${r.tag}: the scroll cue spans the panel at its lower edge and leaves at the end ${JSON.stringify(r.cueCheck)}`);
		if (r.view === '568x320') assert.ok(r.cueCheck?.more, `${r.tag}: the panel must scroll for the cue to be checked`);
	}
	// The cards are random: on 844×390 at least one scene's panel scrolls, so the cue is checked there too.
	if (results.some((r) => r.view === '844x390')) assert.ok(results.some((r) => r.view === '844x390' && r.cueCheck?.more), '844x390: no scene scrolled to check the cue');
	console.log('Level-up panel: title clear of the boss bar and banners; cards and actions visible or the panel shows it scrolls: OK');
}
