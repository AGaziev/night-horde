// Issue #398 evidence: the real client on a server started by pm/levelup-dash-scene.mjs. A group of two in one room:
// the host on desktop 1280×800, the guest at SIZE (touch). Once the guest's level-up panel is open (the game does not
// pause in a group), the page records where the panel and «Рывок» are and what lies under the button's centre, takes a
// frame, then taps «Рывок» and records whether a card was picked and whether the dash went. The host does the same
// with Space, then with Space on a focused card. Files: <PREFIX>-<size>.png, <PREFIX>-1280.png, <PREFIX>-dash.json.
// PLAYWRIGHT_MODULE=<…/playwright/index.mjs> CHROME=<chrome> URL=http://127.0.0.1:4698 OUT=qa-evidence/398 PREFIX=before \
//   node pm/levelup-dash-browser.mjs
import fs from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const OUT = process.env.OUT ?? '/tmp/levelup-dash', PREFIX = process.env.PREFIX ?? 'shot', URL = process.env.URL;
fs.mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ args: ['--mute-audio'], executablePath: process.env.CHROME || undefined });
const PHONES = [['390', { width: 390, height: 844 }], ['320', { width: 320, height: 568 }], ['568', { width: 568, height: 320 }], ['768', { width: 768, height: 1024 }]];

async function open(viewport, mobile) {
	const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.route('**/js/main.js', async (route) => {
		const res = await route.fetch();
		return route.fulfill({ response: res, body: (await res.text()) + '\nwindow.__review={game,renderer,ui};' });
	});
	await page.goto(URL);
	await page.waitForFunction(() => window.__review?.game);
	return { context, page, errors };
}
// Where the panel and the button are and what the button's centre hits.
const layout = (page) => page.evaluate(() => {
	const g = window.__review.game, dash = document.getElementById('hud-dash'), panel = document.getElementById('levelup');
	const box = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
	const r = dash.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
	return { offer: !!g.offer, panelHidden: panel.hidden, panel: box(panel), dash: box(dash), dashText: dash.textContent.trim(), dashDisabled: dash.disabled,
		hitIsDash: hit === dash || dash.contains(hit), hitInCard: !!hit?.closest?.('.card'), hit: hit ? (hit.id || hit.className || hit.tagName) : null };
});
const mark = (page) => page.evaluate(() => ({ ready: window.__review.game.dashReadyAt ?? 0, epoch: window.__review.game.offer?.offerEpoch ?? null }));
const result = (page, before) => page.evaluate((b) => {
	const g = window.__review.game;
	return { dashed: (g.dashReadyAt ?? 0) > b.ready, offerOpen: !!g.offer, samePanel: (g.offer?.offerEpoch ?? null) === b.epoch };
}, before);

const out = [];
try {
	for (const [size, viewport] of PHONES) {
		const host = await open({ width: 1280, height: 800 }, false), guest = await open(viewport, true);
		await host.page.locator('#menu-create').click();
		await host.page.waitForSelector('#screen-lobby:not([hidden])');
		const code = (await host.page.locator('#lobby-code').textContent()).trim();
		await guest.page.locator('#menu-code').fill(code);
		await guest.page.locator('#menu-join').tap();
		await guest.page.waitForSelector('#screen-lobby:not([hidden])');
		await wait(500);
		await host.page.locator('#lobby-start').click();
		for (const p of [host.page, guest.page]) await p.waitForFunction(() => window.__review.game.running && window.__review.game.latest());
		// Guest: the panel opens on the first level; the dash is ready from the start.
		await guest.page.waitForFunction(() => !!window.__review.game.offer && window.__review.game.dashRemaining() <= 0, null, { timeout: 40000 });
		await wait(300);
		const g0 = await layout(guest.page);
		await guest.page.screenshot({ path: `${OUT}/${PREFIX}-${size}.png` });
		const gb = await mark(guest.page);
		const d = g0.dash;
		await guest.page.touchscreen.tap(d[0] + d[2] / 2, d[1] + d[3] / 2);
		await wait(500);
		out.push({ device: `phone ${viewport.width}×${viewport.height}`, panelOpen: g0, tap: await result(guest.page, gb), errors: guest.errors });
		if (size === '390') {
			await host.page.waitForFunction(() => !!window.__review.game.offer && window.__review.game.dashRemaining() <= 0, null, { timeout: 40000 });
			await wait(300);
			const h0 = await layout(host.page);
			await host.page.screenshot({ path: `${OUT}/${PREFIX}-1280.png` });
			const hb = await mark(host.page);
			await host.page.keyboard.press('Space');
			await wait(500);
			const space = await result(host.page, hb);
			// Space with a card focused (keyboard players tab to the cards): a dash in a group, never a pick.
			await host.page.waitForFunction(() => !!window.__review.game.offer && window.__review.game.dashRemaining() <= 0
				&& !window.__review.game.dashTravel && !window.__review.game.dashWaiting, null, { timeout: 40000 });
			await host.page.locator('#levelup .card').first().focus();
			const hc = await mark(host.page);
			await host.page.keyboard.press('Space');
			await wait(500);
			out.push({ device: 'desktop 1280×800', panelOpen: h0, space, spaceOnCard: await result(host.page, hc), errors: host.errors });
		}
		await host.context.close();
		await guest.context.close();
	}
} finally {
	await browser.close();
}
fs.writeFileSync(`${OUT}/${PREFIX}-dash.json`, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 1));
