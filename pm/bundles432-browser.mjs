// Issue #432 «Свёртки Свечника»: real server and client, two guests. Frames: the counter with bundles, seals, the board
// and the odds; the opening of one bundle; «Круг у костра» in the lobby (bundles at the fire, the shared opening where
// everyone gets their own bundle — #484, no choice step — and the chat line);
// the results of a run that closes the day; the board «на сегодня всё». The server wrapper ends a run at 8:00.
// Playwright is installed outside app/ and is never added to package.json.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=qa-evidence/432 node pm/bundles432-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = path.resolve(root, process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'bundles432'));
fs.mkdirSync(out, { recursive: true });
const VIEWS = [['1280x800', { width: 1280, height: 800 }, false, 1], ['320x568', { width: 320, height: 568 }, true, 2]];
const port = +(process.env.PORT || 34432), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundles432-'));
const imp = (p) => JSON.stringify(path.join(root, p));
// No spawns; a started run ends 1.5 s later as a fall at 8:00 with two bosses.
fs.writeFileSync(path.join(dir, 'wrapper.mjs'), `const { Room } = await import(${imp('app/server/game.js')});
const start = Room.prototype.start;
Room.prototype.start = function () { const v = start.call(this); this.spawn = () => {};
	setTimeout(() => { this.time = 480; this.bossKills = 2; this.finish(false, 0); }, 1500);
	return v; };
await import(${imp('app/server/server.js')});`);
const child = spawn(process.execPath, [path.join(dir, 'wrapper.mjs')], { cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: process.env.SHOP_DEBUG ? 'inherit' : 'ignore' });
const exited = once(child, 'exit'); let browser; const errors = [], facts = [];
const today = new Date().toISOString().slice(0, 10);
// Алан: 3 bundles, 2 seals, a board with two tasks closed — a run of 8:00 closes «Продержись» and the day.
const slot = (k, thr, done, prog) => ({ k, where: k === 'kills' ? 'portal' : 'personal', thr, need: thr.lunch, prog, done, src: done ? 'run' : null });
const WALLETS = [
	{
		og: 260, own: ['s_owl', 't_lunch', 'p_stars', 's_raven', 't_window'], wear: { sign: 's_raven', title: 't_lunch', plate: 'p_stars' },
		cases: 3, seals: 2, pity: { f: 0, s: 19 }, jr: [{ d: today, r: 'candle', id: 's_raven' }, { d: today, r: 'soot', id: 't_window' }],
		hist: [{ h: 'knight', m: 'night' }, { h: 'knight', m: 'night' }, { h: 'witch', m: 'night' }],
		bud: { day: today, rested: false, restNow: 0, swap: 0, slots: [
			slot('kills', { lunch: 600, night: 1000 }, true, 1000), slot('bosses', { lunch: 2, night: 3 }, true, 3),
			slot('survive', { lunch: 300, night: 420 }, false, 260),
		] },
	},
	// Вика's next bundle is a Звезда (the guarantee is one short): the circle has a line for the room chat.
	{ og: 45, own: ['s_mug', 't_coffee', 'p_parchment'], wear: { sign: 's_mug', title: 't_coffee', plate: 'p_parchment' }, cases: 1, seals: 0, pity: { f: 0, s: 24 } },
];
const shot = (p, name) => p.screenshot({ path: path.join(out, `${name}.png`) });
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch, dpr] of VIEWS) {
		const pages = [];
		for (const [i, w] of WALLETS.entries()) {
			const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: dpr });
			await ctx.addInitScript(([wallet, nm]) => {
				if (!sessionStorage.getItem('seeded')) { localStorage.setItem('nh.og', JSON.stringify(wallet)); sessionStorage.setItem('seeded', '1'); }
				localStorage.setItem('nh.name', nm);
			}, [w, ['Алан', 'Вика'][i]]);
			const p = await ctx.newPage();
			p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
			p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
			await p.goto(game);
			await p.waitForSelector('#screen-menu:not([hidden])');
			pages.push(p);
		}
		const [a, b] = pages;
		await wait(400);
		assert.equal(await a.locator('#screen-menu [data-shop-cases]').textContent(), '3');
		await shot(a, `${name}-menu`);
		// The counter: bundles, seals, the board and the odds.
		await a.click('#screen-menu [data-open-shop]');
		await a.waitForSelector('#shop[open]');
		await wait(200);
		await shot(a, `${name}-counter`);
		await a.evaluate(() => document.querySelector('#shop .shop-odds')?.scrollIntoView({ block: 'start' }));
		await wait(100);
		await shot(a, `${name}-counter-odds`);
		facts.push({ view: name, odds: await a.evaluate(() => [...document.querySelectorAll('.odds-row')].map((r) => r.textContent)), wide: await wide(a) });
		// One bundle alone: the twine burns, the flame of the rarity, the thing.
		await a.click('#shop .counter-acts .btn-primary');
		await a.waitForSelector('#bundle-scene[open]');
		await wait(1300);
		await shot(a, `${name}-opening`);
		facts.push({ view: name, opened: await a.evaluate(() => document.querySelector('#bundle-scene .bscene-card')?.textContent) });
		await a.click('#bundle-scene .bscene-close');
		await a.click('#shop-tab-shelf');
		await wait(100);
		await shot(a, `${name}-shelf`);
		await a.click('#shop-tab-journal');
		await shot(a, `${name}-journal`);
		await a.keyboard.press('Escape');
		// The lobby: both lay a bundle at the fire.
		await a.click('#menu-create');
		await a.waitForSelector('#screen-lobby:not([hidden])');
		const code = (await a.locator('#lobby-code').textContent()).trim();
		await b.fill('#menu-code', code);
		await b.click('#menu-join');
		await b.waitForSelector('#screen-lobby:not([hidden])');
		await wait(300);
		for (const p of pages) await p.click('[aria-controls="camp-circle-dialog"]');
		await a.click('#circle-put');
		await b.click('#circle-put');
		await wait(300);
		await b.evaluate(() => document.getElementById('lobby-circle').scrollIntoView({ block: 'center' }));
		await shot(b, `${name}-circle`);
		// CEO #382: the rules open by keyboard (Tab to «?», Enter / Space) and close the same way.
		const tabTo = async (page, sel) => {
			for (let k = 0; k < 60; k++) {
				await page.keyboard.press('Tab');
				if (await page.evaluate((s) => document.activeElement?.matches(s), sel)) return true;
			}
			return false;
		};
		assert.ok(await tabTo(b, '#circle-rules > summary'), 'lobby rules reachable by Tab');
		await b.keyboard.press('Enter');
		assert.equal(await b.evaluate(() => document.getElementById('circle-rules').open), true);
		await b.evaluate(() => document.querySelector('#circle-rules > p').scrollIntoView({ block: 'center' }));
		assert.equal(await b.evaluate(() => document.scrollingElement.scrollLeft), 0, 'the open tip adds no horizontal scroll');
		await shot(b, `${name}-circle-rules`);
		await b.keyboard.press('Space');
		assert.equal(await b.evaluate(() => document.getElementById('circle-rules').open), false);
		await b.click('#circle-rules > summary');
		assert.equal(await b.evaluate(() => document.getElementById('circle-rules').open), true, 'opens by pointer / touch');
		await b.click('#circle-rules > summary');
		facts.push({ view: name, laid: await b.evaluate(() => [...document.querySelectorAll('.circle-bundle')].map((n) => n.textContent)) });
		const rules = await b.evaluate(() => document.querySelector('#circle-rules > p').textContent);
		assert.doesNotMatch(rules, /выбор|выбира|копи|15 с/i, 'the lobby rules say nothing of a choice or a copy');
		await b.click('#circle-open');
		await a.waitForSelector('#bundle-scene[open] .bscene-card .bscene-owner');
		await wait(1300);
		await shot(a, `${name}-circle-open`);
		await shot(b, `${name}-circle-open-b`);
		const scene = await a.evaluate(() => ({
			title: document.querySelector('#bundle-scene .bscene-title')?.textContent,
			owners: [...document.querySelectorAll('#bundle-scene .bscene-owner')].map((n) => n.textContent),
			cards: [...document.querySelectorAll('#bundle-scene .bscene-card')].map((c) => c.textContent),
			choice: document.querySelectorAll('#bundle-scene .bscene-pick, #bundle-scene .bscene-time, #bundle-scene .rules-tip').length,
			text: document.getElementById('bundle-scene').textContent,
		}));
		assert.equal(scene.cards.length, 2);
		assert.deepEqual(scene.owners.sort(), ['Вика', 'ваш'].sort(), 'the owner over every bundle');
		assert.equal(scene.choice, 0, 'no choice step, no timer, no rules of a choice');
		assert.doesNotMatch(scene.text, /выбер|выбор|Взять|копи/i);
		// The opening is over: everyone got their own; the room chat has who got what (Свеча and better).
		const line = await b.waitForFunction(() => [...document.querySelectorAll('#chat-log li, .chat-log li, .chat-msg')]
			.map((n) => n.textContent).find((t) => t.includes('Круг у костра (2)')), null, { timeout: 10000 }).then((h) => h.jsonValue());
		assert.match(line, /Звезда «.+» — Вика/);
		assert.doesNotMatch(line, /взяли|свёрток:/);
		await wait(300);
		await shot(a, `${name}-circle-done`);
		facts.push({ view: name, scene: { title: scene.title, owners: scene.owners, cards: scene.cards }, chat: line,
			journal: await b.evaluate(() => JSON.parse(localStorage.getItem('nh.og')).jr.at(-1)) });
		for (const p of pages) await p.evaluate(() => document.querySelector('#bundle-scene .bscene-close')?.click());
		for (const p of pages) await p.click('#camp-circle-dialog form button');
		// The line in the room chat, as Вика sees it.
		await b.evaluate(() => document.getElementById('chat-toggle')?.click());
		await wait(300);
		await shot(b, `${name}-circle-chat`);
		await b.evaluate(() => document.getElementById('chat-close')?.click());
		// A run: 8:00 closes «Продержись 7:00» — the day is closed, the seal makes a bundle.
		for (const p of pages) await p.evaluate(() => window.__nh.net.send({ t: 'ready', v: true }));
		await a.evaluate(() => window.__nh.net.send({ t: 'start' }));
		await a.waitForSelector('#screen-over:not([hidden])', { timeout: 20000 });
		await wait(3000);
		await a.evaluate(() => document.querySelector('#over-og .bud-res')?.scrollIntoView({ block: 'center' }));
		await shot(a, `${name}-results`);
		const over = await a.evaluate(() => ({ text: document.getElementById('over-og').textContent, cases: localStorage.getItem('nh.og') && JSON.parse(localStorage.getItem('nh.og')).cases }));
		facts.push({ view: name, over });
		assert.match(over.text, /На сегодня всё/);
		// «На сегодня всё»: the closed board at the counter.
		await a.click('#over-og .og-foot .btn');
		await a.waitForSelector('#shop[open]');
		await wait(200);
		await a.evaluate(() => document.querySelector('#shop .shop-bud')?.scrollIntoView({ block: 'start' }));
		await shot(a, `${name}-day-closed`);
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
