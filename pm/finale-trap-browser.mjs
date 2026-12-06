// #208 wave 2: frames of «Цепь» and «Капкан» from the first hero's screen on desktop (1280×800) and phones (390×844 and
// 320×568, touch, DPR 2), two heroes, on the real server and client (pm/finale-trap-scene.mjs): the chain's telegraph,
// the teeth, caught, tearing at it (A ⇄ D on desktop, taps on the halves of the screen on a phone), the ally breaking it.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/finale-trap [VIEWS=desktop,390,320] node pm/finale-trap-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'finale-trap');
fs.mkdirSync(out, { recursive: true });
const VIEW = {
	desktop: { viewport: { width: 1280, height: 800 } },
	390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	320: { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const VIEWS = (process.env.VIEWS ?? 'desktop,390,320').split(',');
const k = (x) => `(${x}.t / ${x}.life > 0.55)`;
let browser; const results = [], errors = [];
const state = (p) => p.evaluate(() => {
	const g = __nh.game, t = g.myTrap(), me = g.latest()?.p?.length;
	return { trap: t ? { done: t.done, need: t.need } : null, toasts: [...document.querySelectorAll('#toasts .toast')].map((n) => n.textContent),
		banner: document.querySelector('.banner:not([hidden])')?.textContent ?? null, rows: me };
});
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34880);
	for (const view of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finale-trap-'));
		const child = spawn(process.execPath, ['pm/finale-trap-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const open = async (name, v) => {
				const p = await (await browser.newContext(VIEW[v])).newPage();
				p.on('pageerror', (e) => errors.push(`${view} ${name}: ${e.message}`));
				await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
				await p.locator('#menu-name').fill(name); await p.locator('#menu-name').blur();
				return p;
			};
			const A = await open('Анна', view), B = await open('Боб', 'desktop');
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').click();
			for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			const shot = async (id) => { await A.screenshot({ path: path.join(out, `${view}-${id}.png`) }); return { id, ...(await state(A)) }; };
			const r = { view, frames: [] };
			await A.waitForFunction(`__nh.game.lordChains.some(c => ${k('c')})`, null, { timeout: 40000 });
			r.frames.push(await shot('1-chain'));
			await A.waitForFunction(`__nh.game.lordTraps.some(t => ${k('t')})`, null, { timeout: 20000 });
			r.frames.push(await shot('2-teeth'));
			await A.waitForFunction(() => !!__nh.game.myTrap(), null, { timeout: 5000 });
			await wait(200);
			r.frames.push(await shot('3-caught'));
			// #293: when the hero is free and when «Капкан!» leaves the screen, frame by frame.
			await A.evaluate(() => {
				const w = window.__trapT = { freeAt: null, goneAt: null };
				const on = () => { const b = document.getElementById('banner'); return !b.hidden && b.textContent.startsWith('Капкан'); };
				const tick = () => {
					const t = performance.now();
					if (w.freeAt === null && !__nh.game.myTrap()) w.freeAt = t;
					if (w.freeAt !== null && w.goneAt === null && !on()) w.goneAt = t;
					if (w.goneAt === null) requestAnimationFrame(tick);
				};
				requestAnimationFrame(tick);
			});
			// Tear at it: four changes of side.
			const { width, height } = A.viewportSize();
			for (let i = 0; i < 4; i++) {
				const left = i % 2 === 0;
				if (view === 'desktop') { const key = left ? 'a' : 'd'; await A.keyboard.down(key); await wait(70); await A.keyboard.up(key); }
				else await A.touchscreen.tap(left ? width * 0.2 : width * 0.8, height * 0.42);
				await wait(110);
			}
			r.frames.push(await shot('4-tug'));
			await A.waitForFunction(() => !__nh.game.myTrap(), null, { timeout: 4000 });
			await A.waitForFunction(() => window.__trapT.goneAt !== null, null, { timeout: 4000 });
			r.bannerOffMs = await A.evaluate(() => Math.round(window.__trapT.goneAt - window.__trapT.freeAt));
			await A.waitForFunction(() => performance.now() >= window.__trapT.freeAt + 300);
			r.frames.push(await shot('5a-released')); // #293: 0.3 s after release the instruction is gone
			// On a short phone a toast waits for the banner to end (#128): the frame is taken once «Цепь разбита» is up.
			await A.waitForFunction(() => [...document.querySelectorAll('#toasts .toast')].some((n) => n.textContent.startsWith('Цепь разбита')), null, { timeout: 4000 });
			await wait(200);
			r.frames.push(await shot('5b-freed'));
			results.push(r);
			console.log(view, 'banner off', r.bannerOffMs, 'ms', JSON.stringify(r.frames.map((f) => [f.id, f.trap, f.banner, f.toasts])));
			await A.context().close(); await B.context().close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ errors, results }, null, 1) + '\n');
assert.deepEqual(errors, [], 'no page errors');
for (const r of results) {
	const f = Object.fromEntries(r.frames.map((x) => [x.id, x]));
	assert.ok(f['3-caught'].trap && f['3-caught'].trap.done === 0, `${r.view}: caught`);
	assert.ok(f['4-tug'].trap && f['4-tug'].trap.done >= 3, `${r.view}: tearing at it (${f['4-tug'].trap?.done})`);
	assert.ok(r.bannerOffMs <= 200 && !f['5a-released'].banner?.startsWith('Капкан'), `${r.view}: «Капкан!» off ${r.bannerOffMs} ms after release (#293)`);
	assert.ok(!f['5b-freed'].trap && f['5b-freed'].toasts.some((t) => t.startsWith('Цепь разбита: Боб')), `${r.view}: the ally broke it`);
}
console.log('Finale trap frames: chain, teeth, caught, tearing, freed by the ally on', VIEWS.join(', '), ': OK');
