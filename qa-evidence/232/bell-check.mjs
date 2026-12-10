// #232 CEO check: Звонарь's bell on 320×568 — 30 and 39 read as not full, 40 as full; a dash at 30 spends the
// cooldown without a toll, a dash at 40 tolls (heal, bell spent); after the dash a new touch moves the hero.
// PLAYWRIGHT_MODULE=... APP=<app dir> OUT=<dir> node bell-check.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const here = path.dirname(new URL(import.meta.url).pathname), out = process.env.OUT, port = 34460, url = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bell232-'));
const child = spawn(process.execPath, [path.join(here, 'verb-bar-scene.mjs')], { env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '', SCENE_HERO: 'herald', SCENE_BELL: '1' }, stdio: 'ignore' });
const exited = once(child, 'exit');
const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
const res = { steps: [], errors: [] };
try {
	for (let i = 0; i < 200; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	const context = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
	const p = await context.newPage(); p.on('pageerror', (e) => res.errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && res.errors.push(m.text()));
	await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
	await p.locator('#menu-name').fill('Анна'); await p.locator('#menu-name').blur();
	await p.locator('#menu-create').click(); await p.waitForFunction(() => __nh.state.lobby?.code);
	await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').tap();
	await p.waitForFunction(() => __nh.game.running, null, { timeout: 20000 });
	const read = () => p.evaluate(() => { const r = __nh.game.latest()?.pMap.get(__nh.game.me); const b = __nh.renderer.verbBars?.get(__nh.game.me); return { bell: r?.[__nh.P.verb]?.[0], frac: b?.frac, flashAt: b?.flashAt, hp: r?.[__nh.P.hp], x: r?.[1], y: r?.[2], dashOff: document.querySelector('#hud-dash').disabled }; });
	const until = async (fn, what) => { const end = Date.now() + 30000; let s; while (Date.now() < end) { s = await read(); if (fn(s)) return s; await wait(40); } throw new Error(what + ' ' + JSON.stringify(s)); };
	const tapDash = () => p.locator('#hud-dash').tap();
	const shot = (f) => p.screenshot({ path: path.join(out, f) });
	let s = await until((v) => v.bell === 30, 'bell 30'); await wait(300); s = await read();
	assert.ok(s.frac < 0.99, 'bell 30 reads not full'); await shot('phone-320-bell-30.png');
	await tapDash(); await wait(600); const a30 = await read();
	assert.equal(a30.bell, 30, 'a dash at 30 does not toll'); assert.equal(a30.dashOff, true, 'the dash is on cooldown');
	res.steps.push({ step: 'bell 30', frac: s.frac, afterDash: a30 });
	s = await until((v) => v.bell === 39, 'bell 39'); await wait(300); s = await read();
	assert.ok(s.frac < 0.99, 'bell 39 reads not full'); await shot('phone-320-bell-39.png'); res.steps.push({ step: 'bell 39', frac: s.frac });
	s = await until((v) => v.bell === 40, 'bell 40'); await wait(300); s = await read();
	assert.ok(s.frac >= 0.99, 'bell 40 reads full'); await shot('phone-320-bell-40.png');
	s = await until((v) => !v.dashOff, 'dash ready');
	await tapDash(); const a40 = await until((v) => v.bell === 0, 'toll at 40'); await wait(150); await shot('phone-320-bell-40-toll.png');
	const healed = await until((v) => v.hp > s.hp, 'heal');
	assert.ok(a40.flashAt > -Infinity, 'the bar flashes');
	res.steps.push({ step: 'bell 40', frac: s.frac, before: s, afterDash: a40, healed: healed.hp - s.hp });
	// A new touch on the stick after the dash moves the hero.
	await wait(400); const before = await read();
	const cdp = await context.newCDPSession(p), joy = { id: 7, x: 50, y: 498 };
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [joy] });
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...joy, x: 90 }] });
	await wait(700); const moving = await read();
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	assert.ok(Math.hypot(moving.x - before.x, moving.y - before.y) > 30, 'a new touch moves the hero ' + JSON.stringify([before, moving]));
	res.steps.push({ step: 'new touch after the dash', moved: Math.round(Math.hypot(moving.x - before.x, moving.y - before.y)) });
	assert.deepEqual(res.errors, []);
	await context.close();
} finally { await browser.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'report-bell.json'), JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));
