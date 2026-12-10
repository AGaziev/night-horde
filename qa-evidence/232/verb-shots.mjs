// #232: lobby hero card with the verb, an own weapon card with the badge, the verb bar in play, the results line;
// 1280×800 and 320×568. PLAYWRIGHT_MODULE=... APP=<app dir> OUT=<dir> node verb-shots.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const here = path.dirname(new URL(import.meta.url).pathname), out = process.env.OUT;
fs.mkdirSync(out, { recursive: true });
const VIEWS = [['desk-1280', { width: 1280, height: 800 }, false], ['phone-320', { width: 320, height: 568 }, true]];
const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
const report = [];
let port = 34232;
try {
	for (const [name, viewport, touch] of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verb232-'));
		const child = spawn(process.execPath, [path.join(here, 'verb-scene.mjs')], { env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		const errors = [];
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			if (!ready) throw new Error('server down');
			const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
			const tap = (loc) => (touch ? loc.tap() : loc.click());
			await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill('Анна'); await p.locator('#menu-name').blur();
			await p.locator('#menu-create').click(); await p.waitForFunction(() => __nh.state.lobby?.code);
			const card = p.locator('#lobby-heroes .hero-card', { hasText: 'Страж' }).first();
			await tap(card); await wait(400); await card.scrollIntoViewIfNeeded();
			const lobbyText = await card.innerText();
			await p.screenshot({ path: path.join(out, `${name}-lobby.png`) });
			await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await tap(p.locator('#lobby-start'));
			await p.waitForFunction(() => __nh.game.running && __nh.game.offer, null, { timeout: 20000, polling: 50 });
			await wait(900);
			const badges = await p.locator('#levelup-cards .card-native').allInnerTexts();
			await p.screenshot({ path: path.join(out, `${name}-card.png`) });
			await tap(p.locator('#levelup-cards .card').first());
			await p.waitForFunction(() => !__nh.game.offer, null, { timeout: 5000 }).catch(() => {});
			await wait(2500);
			await p.screenshot({ path: path.join(out, `${name}-hud.png`) });
			await p.waitForSelector('.res-verb', { timeout: 20000 });
			await wait(600);
			const verb = await p.locator('.res-verb').first().innerText();
			await p.locator('.res-verb').first().scrollIntoViewIfNeeded();
			await p.screenshot({ path: path.join(out, `${name}-results.png`) });
			report.push({ view: name, lobbyText, badges, verb, errors });
			await ctx.close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser.close(); }
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
