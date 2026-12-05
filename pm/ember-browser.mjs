// Issue #150 evidence: the real client against local servers started by pm/ember-visual.mjs.
// TARGETS="baseline=http://127.0.0.1:4651,candidate=http://127.0.0.1:4650" SCENE=fight|card OUT=/tmp/ember
// PLAYWRIGHT_MODULE=<…/playwright/index.js> node pm/ember-browser.mjs
// fight: the hero kites a square with the keyboard for 8 s (level-up offers are declined), then the frame is captured;
// the page counts 'hit' numbers and the burning enemies it sees. card: the first level-up offer is captured as it is.
// Desktop 1280×800 and phone 390×844 (touch), plus a ×2 close-up around the hero; page errors are collected.
import fs from 'node:fs';
const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { chromium } = pw.chromium ? pw : pw.default;
const OUT = process.env.OUT ?? '/tmp/ember-browser', SCENE = process.env.SCENE ?? 'fight';
fs.mkdirSync(OUT, { recursive: true });
const targets = (process.env.TARGETS ?? '').split(',').filter(Boolean).map((s) => s.split('='));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ args: ['--mute-audio'], executablePath: process.env.CHROME || undefined });
const evidence = [];
try {
	for (const [revision, url] of targets) for (const mobile of [false, true]) {
		const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 2 });
		const page = await context.newPage();
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await page.route('**/js/main.js', async (route) => {
			const res = await route.fetch();
			return route.fulfill({ response: res, body: (await res.text()) + '\nwindow.__review={game,renderer,ui};' });
		});
		await page.goto(url);
		await page.waitForFunction(() => window.__review?.game);
		await page.locator('#menu-create').click();
		await page.waitForSelector('#screen-lobby:not([hidden])');
		await page.locator('#lobby-start').click();
		await page.waitForFunction(() => window.__review.game.running && window.__review.game.latest());
		if (SCENE === 'card') {
			await page.waitForFunction(() => !!window.__review.game.offer, null, { timeout: 5000 }).catch(() => {});
			await wait(600);
			await page.screenshot({ path: `${OUT}/${revision}-card-${mobile ? 'phone' : 'desktop'}.png` });
			const cards = await page.evaluate(() => [...document.querySelectorAll('.card')].map((c) => c.innerText.replace(/\s+/g, ' ').trim()));
			evidence.push({ revision, mobile, scene: SCENE, cards, errors });
			await context.close();
			continue;
		}
		await page.evaluate(() => {
			const g = window.__review.game;
			const stat = (window.__ember = { hits: 0, hitSum: 0, maxHit: 0, small: 0 });
			const effect = g.effect.bind(g);
			g.effect = (ev) => {
				if (ev[0] === 'hit') { stat.hits++; stat.hitSum += ev[3]; stat.maxHit = Math.max(stat.maxHit, ev[3]); if (ev[3] <= 5) stat.small++; }
				return effect(ev);
			};
		});
		await page.keyboard.press('KeyX');
		for (const key of ['KeyD', 'KeyS', 'KeyA', 'KeyW']) {
			await page.keyboard.down(key);
			for (let k = 0; k < 4; k++) { await wait(500); await page.keyboard.press('KeyX'); }
			await page.keyboard.up(key);
		}
		for (let k = 0; k < 6 && (await page.evaluate(() => !!window.__review.game.offer)); k++) { await page.keyboard.press('KeyX'); await wait(150); }
		await wait(200);
		await page.screenshot({ path: `${OUT}/${revision}-fight-${mobile ? 'phone' : 'desktop'}.png`, scale: 'css' });
		// A close-up around the hero at device pixels (×2): flames, hot enemies, orange fire numbers.
		const vw = mobile ? 390 : 1280, vh = mobile ? 844 : 800, cw = mobile ? 300 : 420, ch = mobile ? 300 : 280;
		await page.screenshot({ path: `${OUT}/${revision}-fight-${mobile ? 'phone' : 'desktop'}-zoom.png`, clip: { x: (vw - cw) / 2, y: (vh - ch) / 2, width: cw, height: ch } });
		const stat = await page.evaluate(() => window.__ember);
		evidence.push({ revision, mobile, scene: SCENE, ...stat, errors });
		await context.close();
	}
} finally {
	await browser.close();
}
fs.writeFileSync(`${OUT}/evidence-${SCENE}.json`, JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence));
