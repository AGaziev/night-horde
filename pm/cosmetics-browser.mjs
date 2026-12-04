// #19 browser proof: two guests in one lobby, desktop and mobile, Chrome without sound.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> node pm/cosmetics-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const app = new URL('../app/', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'cosmetics');
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'h19-ui-')), port = 30000 + Math.floor(Math.random() * 5000), url = 'http://127.0.0.1:' + port;
const child = spawn(process.execPath, [path.join(app, 'server/server.js')], { env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const result = {};
const cosState = (page) => page.$$eval('#lobby-cosmetics [role=radio]', (bs) => bs.map((b) => ({ id: b.dataset.cos, checked: b.getAttribute('aria-checked'), disabled: b.getAttribute('aria-disabled'), text: b.textContent.trim() })));
const tags = (page) => page.$$eval('#lobby-players li', (ls) => ls.map((l) => [...l.querySelectorAll('.tag-cos')].map((t) => t.textContent).join('|')));
try {
	for (let i = 0; i < 80 && !(await fetch(url + '/health').then(r => r.ok, () => false)); i++) await wait(50);
	browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio'] });
	for (const [vp, size] of [['desktop', { width: 1280, height: 860 }], ['mobile', { width: 390, height: 844 }]]) {
		const mk = async (stats) => {
			const ctx = await browser.newContext({ viewport: size, isMobile: vp === 'mobile', hasTouch: vp === 'mobile' });
			await ctx.addInitScript((s) => { if (!localStorage.getItem('nh.ach')) localStorage.setItem('nh.ach', JSON.stringify(s)); }, stats);
			const page = await ctx.newPage(); page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
			return page;
		};
		const a = await mk({ wins: 3, revives: 4, bosses: 6 });
		await a.goto(url); await a.waitForFunction(() => window.__nh?.net?.connected);
		await a.click('#menu-create'); await a.waitForSelector('#lobby-cosmetics [role=radio]');
		const code = await a.textContent('#lobby-code');
		const b = await mk({});
		await b.goto(url + '/?room=' + code); await b.waitForFunction(() => window.__nh?.state?.lobby?.players?.length === 2);
		const r = { initialA: await cosState(a) };
		await a.tap?.('#lobby-cosmetics [data-cos="hunter"]').catch(() => {}); if (vp === 'desktop') await a.click('#lobby-cosmetics [data-cos="hunter"]');
		await b.waitForFunction(() => document.querySelector('#lobby-players .tag-cos'));
		r.afterPickA = (await cosState(a)).map((x) => x.id + ':' + x.checked).join(' ');
		r.tagsSeenByB = await tags(b);
		await a.click('#lobby-cosmetics [data-cos="keeper"]', { force: true });
		await wait(300);
		r.lockedToast = await a.evaluate(() => [...document.querySelectorAll('.toast, #toast, [class*=toast]')].map((t) => t.textContent).join(' | '));
		r.afterLockedA = (await cosState(a)).find((x) => x.checked === 'true')?.id;
		await a.locator('#lobby-cosmetics').scrollIntoViewIfNeeded();
		await a.screenshot({ path: path.join(out, `${vp}-host.png`) });
		await b.locator('#lobby-players').scrollIntoViewIfNeeded();
		await b.screenshot({ path: path.join(out, `${vp}-guest.png`) });
		r.guestButtons = (await cosState(b)).map((x) => x.id + ':' + (x.disabled ?? 'open')).join(' ');
		// keyboard: focus reaches the picker and Enter picks an open look
		await a.focus('#lobby-cosmetics [data-cos=""]'); await a.keyboard.press('Enter'); await wait(300);
		r.keyboardNone = (await cosState(a)).find((x) => x.checked === 'true')?.id;
		r.focusKeptAfterLobbyUpdate = await a.evaluate(() => document.activeElement?.dataset?.cos);
		await a.focus('#lobby-cosmetics [data-cos="dawn"]'); await a.keyboard.press('Space'); await wait(300);
		r.keyboardDawn = (await cosState(a)).find((x) => x.checked === 'true')?.id;
		// reload: the guest's choice comes back from the browser and goes with create
		await a.reload(); await a.waitForFunction(() => window.__nh?.state?.lobby);
		r.afterReload = await a.evaluate(() => ({ stored: localStorage.getItem('nh.cos'), room: window.__nh.state.lobby.players.find((p) => p.pid === window.__nh.state.me)?.cos }));
		r.overflowX = await a.evaluate(() => document.documentElement.scrollWidth > innerWidth);
		r.errors = [...a.errors, ...b.errors];
		result[vp] = r;
		await a.context().close(); await b.context().close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
console.log(JSON.stringify(result, null, 1));
