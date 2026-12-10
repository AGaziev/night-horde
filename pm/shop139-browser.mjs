// Issue #139 «Лавка Свечника»: real server and client, two guests. Frames: the menu with the balance, the shop (titles,
// signs with a purchase being confirmed, plates, «Скоро»), the lobby with worn items and the chat, and the results with
// the «Огарки» block of a finished run (the server wrapper ends the run at 8:00 with 2 bosses). Playwright is installed
// outside app/ and is never added to package.json.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=qa-evidence/139 node pm/shop139-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = path.resolve(root, process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'shop139'));
fs.mkdirSync(out, { recursive: true });
const VIEWS = [['1280x800', { width: 1280, height: 800 }, false, 1], ['320x568', { width: 320, height: 568 }, true, 2]];
const port = +(process.env.PORT || 34139), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop139-'));
const imp = (p) => JSON.stringify(path.join(root, p));
// No spawns; a started run ends 1.5 s later as a fall at 8:00 with two bosses and one revive.
fs.writeFileSync(path.join(dir, 'wrapper.mjs'), `const { Room } = await import(${imp('app/server/game.js')});
const start = Room.prototype.start;
Room.prototype.start = function () { const v = start.call(this); this.spawn = () => {};
	setTimeout(() => { this.time = 480; this.bossKills = 2; for (const h of this.heroes.values()) h.revives = 1; this.finish(false, 0); }, 1500);
	return v; };
await import(${imp('app/server/server.js')});`);
const child = spawn(process.execPath, [path.join(dir, 'wrapper.mjs')], { cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: process.env.SHOP_DEBUG ? 'inherit' : 'ignore' });
const exited = once(child, 'exit'); let browser; const errors = [], facts = [];
const WALLETS = [
	{ og: 260, own: ['s_owl', 't_lunch', 'p_stars', 's_raven'], wear: { sign: 's_raven', title: 't_lunch', plate: 'p_stars' }, goal: 't_master' },
	{ og: 45, own: ['s_mug', 't_coffee', 'p_parchment'], wear: { sign: 's_mug', title: 't_coffee', plate: 'p_parchment' }, goal: null },
];
const shot = (p, name) => p.screenshot({ path: path.join(out, `${name}.png`) });
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('#shop .shop-card')].some((c) => c.scrollWidth > c.clientWidth + 1));
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch, dpr] of VIEWS) {
		const pages = [];
		for (const [i, w] of WALLETS.entries()) {
			const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: dpr });
			await ctx.addInitScript(([wallet, nm]) => { localStorage.setItem('nh.og', JSON.stringify(wallet)); localStorage.setItem('nh.name', nm); }, [w, ['Алан', 'Вика'][i]]);
			const p = await ctx.newPage();
			p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
			p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
			await p.goto(game);
			await p.waitForSelector('#screen-menu:not([hidden])');
			pages.push(p);
		}
		const [a, b] = pages;
		await wait(400);
		assert.equal(await a.locator('#screen-menu [data-shop-balance]').textContent(), '260');
		await shot(a, `${name}-menu`);
		// The shop: titles, then signs with a purchase being confirmed, plates, soon.
		await a.click('#screen-menu [data-open-shop]');
		await a.waitForSelector('#shop[open]');
		await wait(200);
		await shot(a, `${name}-shop-titles`);
		await a.click('#shop-tab-sign');
		const key = a.locator('.shop-card[data-item="s_key"] .shop-buy');
		const before = await key.textContent();
		await key.click();
		const confirm = await key.textContent();
		await shot(a, `${name}-shop-signs-confirm`);
		await key.click();
		await wait(150);
		const after = await key.textContent();
		facts.push({ view: name, buy: [before, confirm, after], balance: await a.locator('#shop-balance').textContent() });
		assert.match(confirm, /^Точно\?/);
		assert.equal(after, 'Надето ✓');
		// Put the Raven back on for the lobby frames.
		await a.click('.shop-card[data-item="s_raven"] .shop-buy');
		facts.push({ view: name, wide: await wide(a) });
		await a.click('#shop-tab-plate');
		await shot(a, `${name}-shop-plates`);
		await a.click('#shop-tab-soon');
		await shot(a, `${name}-shop-soon`);
		await b.click('#screen-menu [data-open-shop]');
		await b.click('#shop-tab-title');
		await shot(b, `${name}-shop-short`);
		facts.push({ view: name, short: await b.locator('.shop-card[data-item="t_master"] .shop-buy').textContent() });
		await b.keyboard.press('Escape');
		await a.keyboard.press('Escape');
		// The lobby: both lines with sign, title and plate; the chat shows the author's sign.
		await a.click('#menu-create');
		await a.waitForSelector('#screen-lobby:not([hidden])');
		const code = (await a.locator('#lobby-code').textContent()).trim();
		await b.fill('#menu-code', code);
		await b.click('#menu-join');
		await b.waitForSelector('#screen-lobby:not([hidden])');
		await wait(300);
		await a.evaluate(() => window.__nh.net.send({ t: 'chat', text: 'Купил ворона, смотрите!', cid: 'shop139-chat-' + Date.now() }));
		await wait(300);
		const lobbyFacts = await b.evaluate(() => [...document.querySelectorAll('#lobby-players li')].map((li) => ({
			plate: [...li.classList].find((c) => c.startsWith('plate-')) ?? null, sign: !!li.querySelector('.shop-ico'), title: li.querySelector('.shop-title')?.textContent ?? null,
		})));
		facts.push({ view: name, lobby: lobbyFacts });
		await b.evaluate(() => document.getElementById('lobby-players').scrollIntoView({ block: 'center' }));
		await shot(b, `${name}-lobby`);
		await b.evaluate(() => document.getElementById('chat-toggle')?.click());
		await wait(200);
		await shot(b, `${name}-lobby-chat`);
		// A run: the wrapper ends it at 8:00, the results show the огарки lines.
		await b.evaluate(() => document.getElementById('chat-toggle')?.click());
		for (const p of pages) await p.evaluate(() => window.__nh.net.send({ t: 'ready', v: true }));
		await a.evaluate(() => window.__nh.net.send({ t: 'start' }));
		await a.waitForSelector('#screen-over:not([hidden])', { timeout: 20000 }).catch(async (e) => {
			await shot(a, `${name}-stuck`);
			console.log(errors, await a.evaluate(() => ({ screen: window.__nh.ui.screen })));
			throw e;
		});
		await wait(2500);
		const og = await a.evaluate(() => ({ hidden: document.getElementById('over-og').hidden, total: document.querySelector('#over-og .og-total')?.textContent, lines: [...document.querySelectorAll('#over-og .og-lines li')].map((li) => li.textContent), bal: document.querySelector('[data-shop-balance]').textContent }));
		facts.push({ view: name, over: og });
		assert.equal(og.hidden, false);
		await shot(a, `${name}-results`);
		for (const p of pages) await p.context().close();
	}
	fs.writeFileSync(path.join(out, 'facts.json'), JSON.stringify({ facts, errors }, null, 2) + '\n');
	console.log(JSON.stringify({ facts, errors }, null, 2));
} finally {
	await browser?.close();
	child.kill();
	await exited;
	fs.rmSync(dir, { recursive: true, force: true });
}
