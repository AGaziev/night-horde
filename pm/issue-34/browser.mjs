// Run from the repository root. Frames and server storage stay outside Git.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { PORT, REVIEW_OUTPUT: out } = process.env;
assert(out && PORT && /^\d+$/.test(PORT));
fs.mkdirSync(out, { recursive: true });
const url = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, ['server/server.js'], {
	cwd: 'app', stdio: 'ignore', env: { ...process.env, VIBE_APP_KEY: '', HORDE_RUNS_DIR: out + '/runs' },
});
const exit = once(server, 'exit');
let browser;
const errors = [];
async function page(width, height, dpr, mobile) {
	const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile });
	p.on('pageerror', e => errors.push(e.message));
	p.setDefaultTimeout(12000);
	await p.goto(url + '/?unlockall=1');
	await p.fill('#menu-name', mobile ? 'Гость' : 'Хост');
	return p;
}
async function check(p) {
	await p.waitForFunction(() => window.__nh?.game.running && __nh.game.map === 'mire'
		&& __nh.renderer.sprites.ready && __nh.game.local && !document.querySelector('#hud').hidden);
	assert.match(await p.textContent('#hud-mode'), /Топь/);
	assert.deepEqual(await p.evaluate(() => [__nh.game.moveMulAt(362,410), __nh.game.moveMulAt(0,0)]), [0.85, 1]);
}
// In a pair the host starts at (+50,0), the guest at (-50,0).
// Align both with the pool centre before holding the diagonal.
async function walk(host,guest) {
	await host.keyboard.down('KeyS');
	await host.waitForFunction(() => __nh.game.local.y >= 88);
	await Promise.all([host.keyboard.down('KeyD'), guest.keyboard.down('KeyS'), guest.keyboard.down('KeyD')]);
	await host.waitForFunction(() => __nh.game.local.y >= 400);
	for (const p of [host,guest]) for (const key of ['KeyD','KeyS']) await p.keyboard.up(key);
}
const shot = (p, name) => p.screenshot({ path: out + '/' + name + '.png', scale: 'css' });
// Capture actual draws from start through movement without changing the map or cache.
async function observe(p) {
	await p.evaluate(() => {
		const r = __nh.renderer, orig = r.draw, art = r.mapArt, build = art.build;
		const rows = [];
		let count = 0, buildMs = 0;
		art.build = function(...args) {
			const t = performance.now(), pool = build.apply(this,args);
			if (pool) count++;
			buildMs += performance.now()-t;
			return pool;
		};
		r.draw = function(...args) {
			count = buildMs = 0;
			const t = performance.now(), result = orig.apply(this,args);
			if (__nh.game.running) rows.push({ ms:performance.now()-t, count, buildMs });
			return result;
		};
		window.stopDrawSample = () => {
			r.draw = orig;
			art.build = build;
			const times = rows.map(x => x.ms).sort((a,b) => a-b);
			return { n:rows.length, first:rows[0], max:times.at(-1), p95:times[Math.ceil(times.length*.95)-1],
				builds:rows.filter(x => x.count) };
		};
	});
}
async function draw(p) {
	// Same scene within each pair, alternate order. CPU submission time, not GPU or FPS.
	return p.evaluate(async () => {
		const { game, renderer } = __nh;
		const samples = { field: [], mire: [], cold: [] };
		const dpr = renderer.dpr;
		renderer.dprCtl.lock(dpr);
		for (let i = 0; i < 110; i++) {
			await new Promise(requestAnimationFrame);
			for (const map of i % 2 ? ['field','mire'] : ['mire','field']) {
				game.map = map;
				const start = performance.now();
				renderer.draw(game, 0);
				if (i >= 10) samples[map].push(performance.now() - start);
			}
			game.map = 'mire';
		}
		for (let i=0; i<10; i++) {
			await new Promise(requestAnimationFrame);
			// Reload with no prepared tiles at the current camera, including visible pools.
			renderer.mapArt.pools.clear();
			const start = performance.now();
			renderer.draw(game, 0);
			samples.cold.push(performance.now()-start);
		}
		return { dpr, ...Object.fromEntries(Object.entries(samples).map(([map, a]) => {
			a.sort((x,y) => x-y);
			return [map, { n:a.length, median:a[a.length/2-1], p95:a[Math.ceil(a.length*.95)-1] }];
		})) };
	});
}
try {
	for (let i=0; i<100 && !await fetch(url+'/health').then(r=>r.ok,()=>false); i++) await wait(50);
	assert.equal(server.exitCode, null);
	browser = await chromium.launch({ args: ['--mute-audio'], headless: true });
	const host = await page(1280,800,2,false), guest = await page(390,844,3,true);
	await host.click('#menu-create');
	await host.waitForFunction(() => window.__nh?.state.lobby?.map === 'field');
	await guest.fill('#menu-code', (await host.textContent('#lobby-code')).trim());
	await guest.tap('#menu-join');
	await guest.waitForFunction(() => window.__nh?.state.lobby?.map === 'field');
	await host.click('.camp-conds-row');
	await host.getByRole('radio', { name: /Гиблая топь/ }).focus();
	await host.keyboard.press('Enter');
	for (const p of [host,guest]) await p.waitForFunction(() => __nh.state.lobby.map === 'mire');
	await guest.tap('.camp-conds-row');
	assert.match(await guest.getByRole('dialog', { name: 'Условия комнаты' }).innerText(), /Гиблая топь/);
	assert(!await guest.locator('#lobby-settings').isVisible());
	await shot(host,'choice');
	await guest.waitForSelector('#toasts > *', { state:'hidden' });
	await shot(guest,'conditions');
	await guest.getByRole('dialog', { name: 'Условия комнаты' }).getByRole('button', {name:'Закрыть'}).tap();
	await host.click('.camp-conds-row');
	await guest.tap('#lobby-ready');
	await Promise.all([observe(host),observe(guest)]);
	await host.click('#lobby-start');
	await Promise.all([check(host),check(guest)]);
	const before = await guest.evaluate(() => __nh.state.me);
	assert(before);
	await walk(host,guest);
	assert(await host.evaluate(() => { const g=__nh.game; return g.moveMulAt(g.local.x,g.local.y)<1; }));
	await Promise.all([shot(host,'desktop'), shot(guest,'phone')]);
	const natural = [];
	for (const p of [host,guest]) natural.push(await p.evaluate(() => window.stopDrawSample()));
	const [desktop, phone] = await Promise.all([draw(host),draw(guest)]);
	await guest.reload();
	await check(guest);
	assert.equal(await guest.evaluate(() => __nh.state.me), before);
	console.log('field → mire, guest, start, HUD, reload, identity and wet/dry movement PASS');
	for (const p of [host,guest]) await p.context().close();
	const field = await page(1280,800,2,false), mobile = await page(390,844,3,true);
	await field.click('#menu-create');
	await field.waitForFunction(() => window.__nh?.state.lobby?.map === 'field');
	await mobile.fill('#menu-code', (await field.textContent('#lobby-code')).trim());
	await mobile.tap('#menu-join');
	await mobile.waitForFunction(() => window.__nh?.state.lobby?.map === 'field');
	await mobile.tap('#lobby-ready');
	await Promise.all([observe(field),observe(mobile)]);
	await field.click('#lobby-start');
	for (const p of [field,mobile]) {
		await p.waitForFunction(() => __nh.game.running && __nh.game.map === 'field' && __nh.renderer.sprites.ready);
	}
	await walk(field,mobile);
	await Promise.all([shot(field,'field-desktop'), shot(mobile,'field-phone')]);
	for (const p of [field,mobile]) natural.push(await p.evaluate(() => window.stopDrawSample()));
	assert.deepEqual(errors, []);
	console.log(JSON.stringify({ chrome:browser.version(), desktop, phone, natural }));
} finally {
	await browser?.close();
	server.kill();
	await exit;
}
