// #155: what the hero sees at the moment the director's weapons down them; 1280×800 and 320×568.
// PLAYWRIGHT_MODULE=... APP=<app dir> TAG=before|after OUT=<dir> node down-shots.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const here = path.dirname(new URL(import.meta.url).pathname), out = process.env.OUT, TAG = process.env.TAG;
fs.mkdirSync(out, { recursive: true });
const VIEWS = [['desk-1280', { width: 1280, height: 800 }, false], ['phone-320', { width: 320, height: 568 }, true]];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
const report = [];
let port = 35155 + (TAG === 'after' ? 10 : 0);
const enter = async (p, url, name) => {
	await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
	await p.locator('#menu-name').fill(name); await p.locator('#menu-name').blur();
};
try {
	for (const [name, viewport, touch] of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'down155-'));
		const child = spawn(process.execPath, [path.join(here, 'down-scene.mjs')], { env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: ['ignore', 'ignore', 'inherit'] });
		const exited = once(child, 'exit');
		const errors = [];
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			if (!ready) throw new Error('server down');
			const dctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
			const d = await dctx.newPage();
			await enter(d, url, 'Сергей');
			await d.locator('#menu-create').click(); await d.waitForFunction(() => __nh.state.lobby?.code);
			await d.evaluate(() => __nh.net.send({ t: 'ruleset', id: 'horde' }));
			await d.waitForFunction(() => __nh.state.lobby?.ruleset === 'horde');
			const code = await d.evaluate(() => __nh.state.lobby.code);
			const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
			await enter(p, url, 'Алан');
			await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click();
			await d.waitForFunction(() => (__nh.state.lobby?.players ?? []).length === 2);
			await d.locator('#lobby-start').scrollIntoViewIfNeeded(); await d.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running, null, { timeout: 30000, polling: 50 });
			await p.waitForFunction(() => __nh.game.latest()?.pMap.get(__nh.state.me)?.[__nh.P?.st ?? 99] === 1 || document.querySelector('#banner')?.textContent?.includes('пал'), null, { timeout: 40000, polling: 30 });
			await wait(350);
			await p.screenshot({ path: path.join(out, `${name}-${TAG}.png`) });
			let banner = await p.evaluate(() => [...document.querySelectorAll('.banner, #banner, .toast')].map((n) => n.innerText).filter(Boolean));
			if (touch) { // a phone shows toasts after the banner (#128): the second frame catches the toast
				await wait(2600);
				await p.screenshot({ path: path.join(out, `${name}-${TAG}-toast.png`) });
				banner = banner.concat(await p.evaluate(() => [...document.querySelectorAll('.toast')].map((n) => n.innerText).filter(Boolean)));
			}
			report.push({ view: name, tag: TAG, banner, errors });
			await ctx.close(); await dctx.close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser.close(); }
fs.writeFileSync(path.join(out, `report-${TAG}.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
