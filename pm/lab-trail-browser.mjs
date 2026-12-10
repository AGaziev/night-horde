// Issue #395 evidence: the real client on servers started by pm/lab-trail-scene.mjs. The hero walks right, then down;
// a screenshot right after, and the length of the flat zone list `z` in the client's latest snapshot (four values per
// zone record). It compares snapshots; it does not measure the trail length or the Кадило clouds apart.
// Desktop 1280×800 and phone 320×568 (touch). TARGETS: «name=url» pairs; the file is <PREFIX>-<name>-<size>.png.
// PLAYWRIGHT_MODULE=<…/playwright/index.mjs> CHROME=<chrome> OUT=qa-evidence/395 PREFIX=before \
//   TARGETS=alchemist=http://127.0.0.1:4695,knight=http://127.0.0.1:4696 node pm/lab-trail-browser.mjs
import fs from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const OUT = process.env.OUT ?? '/tmp/lab-trail', PREFIX = process.env.PREFIX ?? 'shot';
fs.mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ args: ['--mute-audio'], executablePath: process.env.CHROME || undefined });
// [size, viewport, touch, ms to the right, ms down]
const SIZES = [['1280', { width: 1280, height: 800 }, false, 6000, 2000], ['320', { width: 320, height: 568 }, true, 2200, 1600]];
const evidence = [];
try {
	for (const [name, url] of process.env.TARGETS.split(',').map((s) => s.split('='))) for (const [size, viewport, mobile, right, down] of SIZES) {
		const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
		const page = await context.newPage();
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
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
		await wait(1500);
		for (let k = 0; k < 4; k++) if (await page.evaluate(() => !!window.__review.game.offer)) { await page.keyboard.press('KeyX'); await wait(200); }
		await page.keyboard.down('KeyD'); await wait(right); await page.keyboard.up('KeyD');
		await page.keyboard.down('KeyS'); await wait(down); await page.keyboard.up('KeyS');
		await wait(100);
		await page.screenshot({ path: `${OUT}/${PREFIX}-${name}-${size}.png` });
		const zones = await page.evaluate(() => (window.__review.game.latest()?.z ?? []).length);
		evidence.push({ name, size, zones, errors });
		await context.close();
	}
} finally {
	await browser.close();
}
fs.writeFileSync(`${OUT}/${PREFIX}-zones.json`, JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence));
