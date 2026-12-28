// #609. Start the local server with PORT=55609, VIBE_APP_KEY='' and a fresh HORDE_RUNS_DIR.
// NODE_PATH="$(npm root -g)/@playwright/test/node_modules" node pm/circle-camp-browser.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
const errors = [];
const header = '#camp-menu';
const fire = (p, name) => p.locator('.camp-stage').getByRole('button', { name, exact: true });
const shot = (p, id) => process.env.REVIEW_OUTPUT && p.screenshot({ path: join(process.env.REVIEW_OUTPUT, id + '.png') });

async function enter(p, code) {
	if (code) await p.fill('#menu-code', code);
	await p.click(code ? '#menu-join' : '#menu-create');
	await p.waitForFunction(() => __nh.ui.screen === 'lobby');
}

async function guest(name, code) {
	const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
	p.setDefaultTimeout(7500);
	p.on('pageerror', e => errors.push(e.message));
	await p.addInitScript(name => {
		localStorage.setItem('nh.name', name);
		localStorage.setItem('nh.og', JSON.stringify({ cases: 2 }));
	}, name);
	await p.goto('http://127.0.0.1:' + (process.env.PORT || 55609));
	await p.waitForFunction(() => window.__nh?.net.connected);
	await p.evaluate(() => __nh.net.on('circle', msg => {
		if (msg.phase === 'open') window.reward = msg.bundles.find(b => b.pid === __nh.state.me)?.content.id;
	}));
	await enter(p, code);
	return p;
}

async function wallet(p, opened) {
	await p.waitForFunction(() => !JSON.parse(localStorage['nh.og']).reserve);
	const { cases, journal, reward } = await p.evaluate(() => {
		const w = JSON.parse(localStorage['nh.og']);
		return { cases: w.cases, journal: (w.jr || []).map(x => x.id), reward: window.reward };
	});
	assert.equal(cases, opened ? 1 : 2);
	if (opened) assert.ok(reward);
	assert.deepEqual(journal, opened ? [reward] : []);
	console.log('wallet', cases, journal);
}

async function pair(start) {
	const a = await guest('Вера Александровская');
	const code = (await a.innerText('#lobby-code')).trim();
	const b = await guest('Иван', code);
	await b.locator(header).focus();
	await fire(a, 'Положить к огню').dblclick();
	const add = fire(b, 'Добавить свой');
	await add.waitFor();
	assert.ok(await b.locator(header).evaluate(n => n === document.activeElement));
	assert.match(await b.locator('.camp-circle').innerText(), /Вера/);
	assert.ok(await b.getByRole('status').filter({ hasText: '1 свёрток' }).evaluate(n => n.scrollWidth <= n.clientWidth),
		'ellipsis must clip only the name');
	await shot(b, 'first');
	await b.keyboard.press('Enter');
	await b.keyboard.press('Tab');
	await b.keyboard.press('Enter');
	await b.waitForSelector('#camp-circle-dialog[open]');
	assert.equal(await b.locator('.circle-bundle').count(), 1);
	await b.keyboard.press('Escape');
	await b.waitForSelector('#camp-circle-dialog', { state: 'hidden' });
	assert.ok(await b.locator('[aria-controls="camp-circle-dialog"]').evaluate(n => n === document.activeElement));
	await b.keyboard.press('Escape');
	assert.ok(await b.locator(header).evaluate(n => n === document.activeElement));
	for (let i = 0; i < 32 && !await add.evaluate(n => n === document.activeElement); i++) await b.keyboard.press('Tab');
	assert.ok(await add.evaluate(n => n.matches(':focus-visible')));
	// Hold the real wallet lock and repeat Enter across the server acknowledgement.
	await b.evaluate(() => new Promise(ready => {
		navigator.locks.request('nh.og', () => new Promise(done => { window.release = done; ready(); }));
	}));
	await b.keyboard.down('Enter');
	await b.keyboard.down('Enter');
	await b.evaluate(() => window.release());
	const together = fire(a, 'Вскрыть вместе');
	await together.waitFor();
	await b.keyboard.down('Enter');
	await b.keyboard.up('Enter');
	await b.evaluate(() => __nh.net.emit('err', { msg: 'Другая ошибка' }));
	await b.click('#lobby-ready');
	await b.waitForFunction(() => __nh.state.myReady);
	assert.ok(await together.isVisible(), 'holding Enter must not undo the put');
	assert.ok(await b.evaluate(() => !!JSON.parse(localStorage['nh.og']).reserve));
	await fire(b, 'Забрать').click();
	await fire(a, 'Вскрыть').waitFor();
	await wallet(b, false);
	await add.click();
	await together.waitFor();
	await shot(a, 'together');
	if (start !== 'before') {
		await together.click();
		for (const p of [a, b]) {
			await p.waitForSelector('#bundle-scene[open]');
			assert.ok(await p.locator('.camp-circle').isHidden());
		}
		if (!start) {
			await a.waitForFunction(() => JSON.parse(localStorage['nh.og']).jr?.length === 1);
			await shot(a, 'reveal');
			for (const p of [a, b]) {
				await p.keyboard.press('Enter');
				await fire(p, 'Положить к огню').waitFor();
				assert.ok(await p.locator(header).evaluate(n => n === document.activeElement));
			}
			await b.click('#lobby-leave');
			await enter(b, code);
			await fire(b, 'Положить к огню').waitFor();
		}
	}
	if (start) {
		// During the reveal the modal covers Start. Send the host command as for a scheduled start.
		if (start === 'during') await a.evaluate(() => __nh.net.send({ t: 'start' }));
		else await a.click('#lobby-start');
		for (const p of [a, b]) await p.waitForFunction(() => __nh.ui.screen === 'game' && !document.querySelector('#bundle-scene').open);
	}
	for (const p of [a, b]) {
		await wallet(p, start !== 'before');
		await p.close();
	}
	console.log('PASS', start || 'open and rejoin');
}

try {
	for (const start of [null, 'before', 'during']) await pair(start);
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
