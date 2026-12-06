// #294 browser check: the results of a slain Lord — the time tile («14:40 из 15:00») and the header («рассвет наступил на
// 00:20 раньше срока») add up to the run's length for a fractional time of the kill; «за секунду до срока» (#265) stays.
// Real server and client: a solo run that the server ends as a Lord kill at the given time; the results screen of the page
// is read as it is shown. Views: desktop 1280×800, 390×844, 320×568. UI_BASE=<rev> serves ui.js and results.js of that rev.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> [UI_BASE=origin/main] node pm/dawn-early-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'dawn-early');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['js/ui.js', 'js/results.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const port = +(process.env.PORT || 34294), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-early-'));
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];this.nextEliteT=this.nextInvasionT=Infinity;return v;};
Room.prototype.hurtPlayer=function(){};Room.prototype.grantOffer=function(){};
Room.prototype.finaleResult=function(){return this.lordKill?{killedAt:this.time,sec:95.2,hpLeft:0,lastHit:'Анна',by:[]}:null;};
process.on('message',m=>{const r=rooms.get(m.code);if(r){r.time=m.time;r.lordKill=true;r.finish(true,2);}process.send({request:m.request});});
await import(${JSON.stringify(root + 'app/server/server.js')});`;
fs.writeFileSync(path.join(out, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(out, 'server-wrapper.mjs')], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
const end = (code, time) => new Promise((resolve) => {
	const id = ++request, listener = (m) => { if (m.request === id) { child.off('message', listener); resolve(m); } };
	child.on('message', listener); child.send({ request: id, code, time });
});
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true],
	['320x568', { width: 320, height: 568 }, true]];
// [tag, time of the kill, the tile, the header's «раньше срока»]
const CASES = [['lord-880.7', 880.7, '14:40', 'на 00:20 раньше срока'], ['lord-899.4', 899.4, '14:59', 'за секунду до срока'],
	['lord-879.0', 879, '14:39', 'на 00:21 раньше срока']];
const rows = [], errors = [];
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) for (const [tag, time, want, early] of CASES) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name} ${tag}: ${e.message}`));
		if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: 'text/javascript', body: base[f] }));
		await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click(); await p.waitForFunction(() => __nh.state.lobby?.code);
		const code = await p.evaluate(() => __nh.state.lobby.code);
		await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await end(code, time);
		await p.waitForFunction(() => __nh.ui.screen === 'over' && document.querySelector('.res-group .big-tile:last-child'), null, { timeout: 20000 });
		await wait(400);
		const m = await p.evaluate(() => {
			const tile = [...document.querySelectorAll('.res-group .big-tile')].at(-1);
			const num = tile.querySelector('b')?.textContent ?? tile.firstChild?.textContent ?? '', cap = tile.querySelector('span')?.textContent ?? '';
			const over = (n) => n && n.scrollWidth > n.clientWidth + 1;
			return { sub: document.getElementById('over-sub').textContent, tile: tile.textContent.replace(/\s+/g, ' ').trim(), num, cap, clipped: over(tile) };
		});
		const head = m.sub.match(/рассвет наступил ([^·]*?)\s*(·|$)/), held = m.tile.match(/(\d+:\d\d)/)?.[1];
		const row = { view: name, case: tag, sub: m.sub, tile: m.tile, header: head?.[1] ?? '', tileTime: held, clipped: m.clipped };
		rows.push(row); console.log(name, tag, JSON.stringify({ header: row.header, tile: row.tileTime, clipped: row.clipped }));
		await p.locator('.res-group').scrollIntoViewIfNeeded().catch(() => {});
		await p.screenshot({ path: path.join(out, `${name}-${tag}.png`) });
		await ctx.close();
		if (process.env.NO_ASSERT) continue;
		assert.equal(row.tileTime, want, `${name} ${tag}: tile`);
		assert.equal(row.header, early, `${name} ${tag}: header`);
		const sec = (x) => +x.split(':')[0] * 60 + +x.split(':')[1];
		const e = early.includes('за секунду') ? 1 : sec(early.match(/\d+:\d\d/)[0]);
		assert.equal(sec(row.tileTime) + e, 900, `${name} ${tag}: the tile and the header add up to 15:00`);
		assert.match(m.tile, /из 15:00/, `${name} ${tag}: tile caption`);
		assert.equal(row.clipped, false, `${name} ${tag}: tile text fits`);
	}
} finally {
	await browser?.close(); child.kill(); await exit; fs.rmSync(runs, { recursive: true, force: true });
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, rows }, null, 1) + '\n');
}
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	console.log('Dawn early: the time tile and «раньше срока» add up to 15:00, «за секунду до срока» kept: OK');
}
