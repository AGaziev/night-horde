// #313: in the finale on 568×320, 844×390 and 320×568 the «Капкан!» banner (any banner of the finale, #banner) and the
// «Рассветная метка» line under the Lord's bar never cross — also when the mark comes while the banner is already up
// (DAWN=after, the scene's default) and when the hero has it before (DAWN=before). Two heroes, the real server and client
// (pm/banner-dawn-scene.mjs). UI_BASE=<rev> serves ui.js and style.css of that revision (frames «before»; NO_ASSERT=1).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/banner-dawn [VIEWS=568x320] [MODES=after,before] node pm/banner-dawn-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'banner-dawn');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['568x320', { width: 568, height: 320 }], ['844x390', { width: 844, height: 390 }], ['320x568', { width: 320, height: 568 }]]
	.filter(([n]) => !process.env.VIEWS || process.env.VIEWS.split(',').includes(n));
const MODES = (process.env.MODES ?? 'after,before').split(',');
let browser; const results = [], errors = [];
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34313);
	for (const mode of MODES) for (const [view, viewport] of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banner-dawn-'));
		const child = spawn(process.execPath, ['pm/banner-dawn-scene.mjs'], { cwd: root, env: { ...process.env, DAWN: mode, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const open = async (name, opts) => {
				const p = await (await browser.newContext(opts)).newPage();
				p.on('pageerror', (e) => errors.push(`${mode} ${view} ${name}: ${e.message}`));
				if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
				await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
				await p.locator('#menu-name').fill(name); await p.locator('#menu-name').blur();
				return p;
			};
			const A = await open('Анна', { viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), B = await open('Боб', { viewport: { width: 1280, height: 800 } });
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await A.waitForFunction(() => !!__nh.game.myTrap() && !document.getElementById('banner').hidden && document.getElementById('banner').textContent.startsWith('Капкан')
				&& !document.getElementById('hud-boss-dawn').hidden, null, { timeout: 60000, polling: 50 });
			await wait(250);
			const m = await A.evaluate(() => {
				const rect = (n, text) => { let b = n.getBoundingClientRect(); if (text && n.firstChild) { const r = document.createRange(); r.selectNodeContents(n); b = r.getBoundingClientRect(); } return { x: b.x, y: b.y, w: b.width, h: b.height }; };
				const banner = document.getElementById('banner'), dawn = document.getElementById('hud-boss-dawn');
				return { banner: rect(banner, true), bannerText: banner.textContent, dawn: rect(dawn, true), dawnText: dawn.textContent };
			});
			await A.screenshot({ path: path.join(out, `${view}-${mode}.png`) });
			const a = m.banner, b = m.dawn;
			const cross = a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5;
			const r = { view, mode, cross, banner: [a.x, a.y, a.w, a.h].map(Math.round), dawn: [b.x, b.y, b.w, b.h].map(Math.round), bannerText: m.bannerText, dawnText: m.dawnText };
			results.push(r); console.log(JSON.stringify(r));
			await A.context().close(); await B.context().close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) assert.equal(r.cross, false, `${r.view} (${r.mode}): the banner ${JSON.stringify(r.banner)} on the mark line ${JSON.stringify(r.dawn)}`);
	console.log('Banner and dawn mark: apart on', VIEWS.map(([n]) => n).join(', '), 'when the mark comes before and after the banner: OK');
}
