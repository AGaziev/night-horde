// Issue #149 evidence: the real client with the blade at 5:00 on local servers started by pm/v24-visual.mjs
// (WEAPONS=whip:3, thunderslash:1, …): BASE_URL — the baseline revision, URL — the candidate. Desktop 1280×800 and
// phone 390×844 (touch). The hero stands in the crowd; the frame is captured 60 ms after a blade swing event
// ('slash'/'tslash' on the baseline, 'arc' on the candidate). The page counts swing events and collects page errors.
// LITE=1 switches the client to light effects. TAG names the scene in the file names.
// PLAYWRIGHT_MODULE=<…/playwright/index.js> URL=http://127.0.0.1:4650 BASE_URL=http://127.0.0.1:4651 OUT=/tmp/blade TAG=whip3 node pm/blade-browser.mjs
import fs from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const OUT = process.env.OUT ?? '/tmp/blade-browser', TAG = process.env.TAG ?? 'blade';
fs.mkdirSync(OUT, { recursive: true });
const targets = [['baseline', process.env.BASE_URL], ['candidate', process.env.URL]].filter(([, u]) => u);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ args: ['--mute-audio'], executablePath: process.env.CHROME || undefined });
const evidence = [];
try {
	for (const [revision, url] of targets) for (const mobile of [false, true]) {
		const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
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
		await page.evaluate((lite) => {
			const g = window.__review.game;
			if (lite) g.visual.effects = 'lite';
			const stat = (window.__bl = { swings: 0, arcs: 0, last: 0 });
			const effect = g.effect.bind(g);
			g.effect = (ev) => {
				if (ev[0] === 'slash' || ev[0] === 'tslash' || ev[0] === 'arc') {
					stat.swings++;
					stat.last = performance.now();
					if (ev[0] === 'arc') stat.arcs++;
				}
				return effect(ev);
			};
		}, !!process.env.LITE);
		// A level-up offer pauses a solo run: decline it (X); the hero stands, so the crowd closes in from every side.
		for (let k = 0; k < 12; k++) {
			await wait(500);
			await page.keyboard.press('KeyX');
		}
		// Capture right after a swing, with no level-up window over the field.
		for (let attempt = 0; attempt < 8; attempt++) {
			for (let k = 0; k < 6 && (await page.evaluate(() => !!window.__review.game.offer)); k++) {
				await page.keyboard.press('KeyX');
				await wait(150);
			}
			const t0 = await page.evaluate(() => window.__bl.last);
			await page.waitForFunction((t) => window.__bl.last > t, t0, { timeout: 5000 }).catch(() => {});
			await wait(60);
			if (!(await page.evaluate(() => !!window.__review.game.offer))) break;
		}
		await page.screenshot({ path: `${OUT}/${TAG}-${revision}-${mobile ? 'phone' : 'desktop'}${process.env.LITE ? '-lite' : ''}.png` });
		const stat = await page.evaluate(() => window.__bl);
		evidence.push({ tag: TAG, revision, mobile, lite: !!process.env.LITE, swings: stat.swings, arcs: stat.arcs, errors });
		await context.close();
	}
} finally {
	await browser.close();
}
fs.writeFileSync(`${OUT}/evidence-${TAG}${process.env.LITE ? '-lite' : ''}.json`, JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence));
