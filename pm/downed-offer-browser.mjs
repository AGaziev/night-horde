// Issue #225: a hero who is down with a level-up open can read the downed panel and use «‹ ›» and «К себе»: the cards
// wait out of the way, the panel says a choice waits, the card keys do nothing; after the revive the same cards come
// back and take a pick. Real server (pm/downed-offer-scene.mjs) and clients: the host on the viewport, two allies.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/downed-offer [UI_BASE=origin/main] node pm/downed-offer-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'downed-offer');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js', 'js/main.js', 'index.html'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true], ['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true]];
let browser; const results = [], errors = [];
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34225);
	for (const [name, viewport, touch] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'downed-offer-'));
		const child = spawn(process.execPath, ['pm/downed-offer-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const open = async (who, vp, t) => {
				const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
				const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name} ${who}: ${e.message}`));
				if (base) for (const f of BASE_FILES) await p.route(f === 'index.html' ? `${url}/` : `${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : 'text/javascript', body: base[f] }));
				await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
				await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
				return p;
			};
			const pages = [await open('Анна', viewport, touch), await open('Боб', { width: 1280, height: 800 }, false), await open('Вера', { width: 1280, height: 800 }, false)];
			const [A] = pages;
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			for (const p of pages.slice(1)) { await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click(); }
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 3, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of pages) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			// Down with an open level-up.
			await A.waitForFunction(() => !document.getElementById('hud-down').hidden && __nh.game.offer, null, { timeout: 20000, polling: 50 });
			await wait(800);
			const tap = (sel) => (touch ? A.locator(sel).tap() : A.locator(sel).click());
			const hitAt = (sel) => A.evaluate((sel) => { const n = document.querySelector(sel); if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const b = n.getBoundingClientRect(); return n.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); }, sel);
			const down = { prev: await hitAt('#spectate-prev'), next: await hitAt('#spectate-next') };
			await A.screenshot({ path: path.join(out, `${name}-down.png`) });
			let watched = null;
			if (down.next) { await tap('#spectate-next'); await wait(200); watched = await A.evaluate(() => __nh.game.spectate); down.self = await hitAt('#spectate-self'); }
			if (down.self) { await tap('#spectate-self'); await wait(200); }
			const back = await A.evaluate(() => __nh.game.spectate);
			const cardsShown = await A.evaluate(() => document.getElementById('levelup').getClientRects().length > 0);
			const waitLine = await A.evaluate(() => { const n = document.getElementById('hud-down-offer'); return n && !n.hidden ? n.textContent : null; });
			// A card key does nothing while down.
			const sent = await A.evaluate(() => { const s = []; const o = __nh.net.send.bind(__nh.net); __nh.net.send = (m) => { s.push(m.t); return o(m); }; window.__sent = s; return true; });
			await A.keyboard.press('Digit1'); await wait(200);
			const picksWhileDown = await A.evaluate(() => (window.__sent || []).filter((t) => t === 'pick').length);
			// Lifted: the cards come back and take a pick.
			await A.waitForFunction(() => document.getElementById('hud-down').hidden, null, { timeout: 30000, polling: 100 });
			await wait(600);
			const after = await A.evaluate(() => ({ cards: document.querySelectorAll('#levelup-cards .card').length, shown: document.getElementById('levelup').getClientRects().length > 0, offer: !!__nh.game.offer }));
			await A.screenshot({ path: path.join(out, `${name}-up.png`) });
			if (after.shown) { await A.keyboard.press('Digit1'); await wait(300); }
			const picksAfter = await A.evaluate(() => (window.__sent || []).filter((t) => t === 'pick').length);
			results.push({ view: name, down, watched: watched !== null, back: back === null, cardsShown, waitLine, picksWhileDown, after, picksAfter });
			console.log(name, JSON.stringify(results.at(-1)));
			for (const p of pages) await p.context().close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.deepEqual({ prev: r.down.prev, next: r.down.next, self: r.down.self }, { prev: true, next: true, self: true }, `${r.view}: «‹ ›» and «К себе» take taps`);
		assert.ok(r.watched && r.back, `${r.view}: «›» watches an ally, «К себе» comes back`);
		assert.equal(r.cardsShown, false, `${r.view}: the cards wait while down`);
		assert.match(r.waitLine ?? '', /ждёт подъёма/, `${r.view}: the panel says a choice waits`);
		assert.equal(r.picksWhileDown, 0, `${r.view}: a card key does nothing while down`);
		assert.ok(r.after.shown && r.after.cards >= 1 && r.after.offer, `${r.view}: the same offer comes back after the revive`);
		assert.equal(r.picksAfter, 1, `${r.view}: the offer takes a pick after the revive`);
	}
	console.log('Downed offer: the downed panel and its buttons stay usable, the cards wait and come back after the revive: OK');
}
