// #510: scroll the same open circle through rotation. Run after npm ci in app/.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs PORT=34510 REVIEW_OUTPUT=/tmp/circle510 node pm/circle510-browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { shopItem } from '../app/public/shared/shop.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const runs = mkdtempSync(join(tmpdir(), 'circle510-'));
const out = process.env.REVIEW_OUTPUT || runs;
mkdirSync(out, { recursive: true });
const port = process.env.PORT || '34510';
const url = 'http://127.0.0.1:' + port;
const names = ['Анна', 'Боб', 'Вера', 'Глеб', 'Дина', 'Егор', 'Ира', 'Женя'];
const errors = [], views = [], rewards = [];
let browser;

async function guest(index, code, viewport, mobile) {
	const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile });
	page.on('pageerror', e => errors.push(e.message));
	await page.addInitScript(name => {
		localStorage.setItem('nh.name', name);
		localStorage.setItem('nh.og', JSON.stringify({ cases: 3 }));
	}, names[index]);
	await page.goto(url);
	await page.waitForFunction(() => window.__nh?.net.connected);
	await page.fill('#menu-name', names[index]);
	await page.locator('#menu-name').blur();
	if (code) await page.fill('#menu-code', code);
	await page.click(code ? '#menu-join' : '#menu-create');
	await page.click('[aria-controls="camp-circle-dialog"]');
	await page.waitForSelector('#circle-put:enabled');
	await page.evaluate(() => __nh.net.on('circle', msg => {
		if (msg.phase === 'open') window.bundles = msg.bundles.map(b => ({ name: b.name, id: b.content.id }));
	}));
	return page;
}

async function inspect(page, label, width, height) {
	await page.setViewportSize({ width, height });
	const scene = page.locator('#bundle-scene[open]');
	const id = label + '-' + width + 'x' + height;
	const shot = suffix => page.screenshot({ path: join(out, id + '-' + suffix + '.png') });
	// Focus puts the button in view. Measure the actual scroll limits after layout, including on the way back.
	const top = await scene.evaluate(d => {
		d.scrollTop = 0;
		const panel = d.querySelector('.bscene-panel').getBoundingClientRect();
		const owners = [...d.querySelectorAll('.bscene-owner')].map(e => e.getBoundingClientRect().top);
		return { title: d.querySelector('h2').getBoundingClientRect().top, owners,
			center: (panel.top + panel.bottom) / 2, max: d.scrollHeight - d.clientHeight };
	});
	await shot('top');
	const clipped = await scene.evaluate(d => {
		const missed = [];
		for (const el of d.querySelectorAll('h2, .bscene-owner, .bscene-what, button')) {
			el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
			const r = el.getBoundingClientRect();
			if (!r.height || r.top < 0 || r.bottom > innerHeight + 0.5 || r.left < 0 || r.right > innerWidth
				|| !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) missed.push(el.innerText);
		}
		return missed;
	});
	await shot('bottom');
	views.push({ id, ...top, clipped });
	console.log(id, top.title, top.owners[0], top.max, clipped.length);
	if (top.title < 0 || top.owners[0] < 0 || top.owners[0] >= height || clipped.length) errors.push(id + ': unreachable content');
	if (width === 1280 && (top.max || Math.abs(top.center - height / 2) > 1)) errors.push(id + ': off center');
	await scene.evaluate(d => d.scrollTop = (d.scrollHeight - d.clientHeight) / 2);
}

async function round(n, width, height) {
	const pages = [];
	for (let i = 0; i < n; i++) {
		const code = i && (await pages[0].innerText('#lobby-code')).trim();
		const mobile = i !== n - 1;
		const page = await guest(i, code, mobile ? { width, height } : { width: 1280, height: 800 }, mobile);
		pages.push(page);
		await page.click('#circle-put');
		await page.waitForFunction(k => document.querySelectorAll('.circle-bundle').length === k, i + 1);
	}
	const desktop = pages.at(-1);
	await desktop.click('#circle-open');
	await Promise.all(pages.map(page => page.waitForFunction(k =>
		document.querySelectorAll('.bscene-card.shown').length === k && JSON.parse(localStorage['nh.og']).jr?.length === 1, n)));
	await pages[0].evaluate(() => document.fonts.ready.then(() => true));
	for (const [i, page] of pages.entries()) {
		const { bundles, cases, own, journal, owners, items } = await page.evaluate(() => {
			const bag = JSON.parse(localStorage['nh.og']);
			const texts = cls => [...document.querySelectorAll(cls)].map(e => e.innerText);
			return { bundles: window.bundles, cases: bag.cases, own: bag.own, journal: bag.jr.map(x => x.id),
				owners: texts('.bscene-owner'), items: texts('.bscene-name') };
		});
		assert.deepEqual(bundles.map(b => b.name), names.slice(0, n));
		assert.deepEqual(owners, bundles.map((b, j) => i === j ? 'ваш' : b.name));
		assert.deepEqual(items, bundles.map(b => shopItem(b.id).name));
		assert.equal(cases, 2);
		assert.deepEqual(journal, [bundles[i].id]);
		assert.deepEqual(own, journal);
		rewards.push({ n, ...bundles[i], cases, own, journal });
	}
	const phone = pages[0];
	for (const [w, h] of n === 8 ? [[844, 390], [568, 320]] : [[width, height]]) {
		await inspect(phone, 'n' + n, w, h);
		await inspect(phone, 'n' + n + '-portrait', h, w);
		await inspect(phone, 'n' + n + '-back', w, h);
	}
	if (n === 4) await inspect(phone, 'n4', 320, 568);
	await inspect(desktop, 'n' + n, 1280, 800);
	for (const page of pages) {
		const done = page.getByRole('button', { name: 'Готово', exact: true });
		if (page !== desktop) await done.tap();
		else if (n === 2) await done.click();
		else {
			assert.ok(await done.evaluate(b => b === document.activeElement));
			await page.keyboard.press('Enter');
		}
		await page.waitForFunction(() => !document.querySelector('#bundle-scene').open && __nh.ui.screen === 'lobby');
		await page.close();
	}
}

const server = spawn(process.execPath, ['server/server.js'], {
	cwd: new URL('../app/', import.meta.url), stdio: 'ignore',
	env: { ...process.env, PORT: port, VIBE_APP_KEY: '', NODE_ENV: 'development', HORDE_RUNS_DIR: runs },
});
try {
	let ready = false;
	for (let i = 0; i < 100 && !ready; i++) {
		ready = await fetch(url + '/health').then(r => r.ok, () => false);
		if (!ready) await wait(50);
	}
	assert.ok(ready && server.exitCode === null, 'local server failed to start');
	browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--mute-audio'] });
	for (const n of [2, 3, 4, 8]) await round(n, ...(n < 4 ? [568, 320] : [844, 390]));
	assert.deepEqual(errors, []);
	console.log('PASS', views.length, 'views,', rewards.length, 'guests', out);
} finally {
	writeFileSync(join(out, 'result.json'), JSON.stringify({ chrome: browser?.version(), views, rewards, errors }, null, 2));
	await browser?.close();
	server.kill();
}
