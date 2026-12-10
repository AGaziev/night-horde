// #426 browser proof: the ogranka preview page (pm/design/ogranka-preview.html, built by sprites/build_ogranka.py)
// on a desktop (1280×800, DPR 1) and a phone (375×812, DPR 2): the whole page and every item on its own.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> node pm/ogranka426-browser.mjs
import fs from 'node:fs'; import path from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const page = new URL('./design/ogranka-preview.html', import.meta.url).href;
const out = process.env.REVIEW_OUTPUT || new URL('../qa-evidence/426/', import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const views = [['desktop', { width: 1280, height: 800 }, 1], ['phone', { width: 375, height: 812 }, 2]];
for (const [name, viewport, deviceScaleFactor] of views) {
	const ctx = await browser.newContext({ viewport, deviceScaleFactor });
	const p = await ctx.newPage();
	const errors = [];
	p.on('pageerror', (e) => errors.push(String(e)));
	await p.goto(page);
	await p.waitForSelector('body[data-ready="1"]');
	await p.waitForTimeout(300);
	if (errors.length) throw new Error(errors.join('\n'));
	const ids = await p.$$eval('section.item', (s) => s.map((x) => x.id));
	fs.mkdirSync(path.join(out, name), { recursive: true });
	for (const id of ids) await p.locator('#' + id).screenshot({ path: path.join(out, name, id + '.png') });
	if (name === 'desktop') await p.screenshot({ path: path.join(out, 'desktop-page.png'), fullPage: true });
	const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
	console.log(name, ids.length, 'items; horizontal overflow', overflow, 'px');
	await ctx.close();
}
await browser.close();
