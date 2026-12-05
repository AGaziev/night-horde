// Issue #148 evidence: the real client with Растяжка II at 5:00 on two local servers started by pm/v24-visual.mjs
// (WEAPONS=tripwire:2): BASE_URL — the baseline revision, URL — the candidate. Desktop 1280×800 and phone 390×844
// (touch). The hero kites a square with the keyboard for 9 s, then the frame is captured; the page counts threads seen
// in snapshots and 'wire' events, and collects page errors.
// CHROME=<browser binary, optional> PLAYWRIGHT_MODULE=<…/playwright/index.js> URL=http://127.0.0.1:4640 BASE_URL=http://127.0.0.1:4641 OUT=/tmp/tw node pm/tripwire-browser.mjs
import fs from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const OUT = process.env.OUT ?? '/tmp/tripwire-browser';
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
		await page.evaluate(() => {
			const g = window.__review.game;
			const stat = (window.__tw = { wirePairs: 0, wireCuts: 0, frames: 0, framesWithThread: 0, maxThreads: 0, paused: 0 });
			const effect = g.effect.bind(g);
			g.effect = (ev) => {
				if (ev[0] === 'wire') ev[5] === 1 ? stat.wireCuts++ : stat.wirePairs++;
				return effect(ev);
			};
			const tick = () => {
				const s = g.latest();
				if (g.offer || g.paused) stat.paused++;
				else if (s?.tr) {
					const t = s.tr, pts = [];
					for (let i = 0; i + 5 <= t.length; i += 5) if (t[i + 3] === 0) pts.push([t[i + 1], t[i + 2]]);
					let n = 0;
					for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if ((pts[i][0] - pts[j][0]) ** 2 + (pts[i][1] - pts[j][1]) ** 2 <= 220 * 220) n++;
					stat.frames++;
					if (n) stat.framesWithThread++;
					stat.maxThreads = Math.max(stat.maxThreads, n);
				}
				requestAnimationFrame(tick);
			};
			requestAnimationFrame(tick);
		});
		// A level-up offer pauses a solo run: decline it (X) so the hero keeps running.
		await page.keyboard.press('KeyX');
		for (const key of ['KeyD', 'KeyS', 'KeyA', 'KeyW', 'KeyD', 'KeyS']) {
			await page.keyboard.down(key);
			for (let k = 0; k < 3; k++) {
				await wait(500);
				await page.keyboard.press('KeyX');
			}
			await page.keyboard.up(key);
		}
		for (let k = 0; k < 6 && (await page.evaluate(() => !!window.__review.game.offer)); k++) {
			await page.keyboard.press('KeyX');
			await wait(150);
		}
		await wait(200);
		await page.screenshot({ path: `${OUT}/${revision}-${mobile ? 'phone' : 'desktop'}.png` });
		const stat = await page.evaluate(() => window.__tw);
		evidence.push({ revision, mobile, ...stat, errors });
		await context.close();
	}
} finally {
	await browser.close();
}
fs.writeFileSync(`${OUT}/evidence.json`, JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence));
