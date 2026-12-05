// #227 browser check: while the active item cannot be used — the level-up choice is open, the hero is down, the solo
// run is paused — the button stays disabled with its visible text, and its name for assistive tech says why; when it
// can be used again it says «можно применить» (with the F key on desktop only). Real server and client: a coop pair
// (the checked page + a desktop ally far away, so nobody lifts the fallen hero) and a solo page for the pause.
// Views: desktop 1280×800, 390×844, 320×568, 844×390. UI_BASE=<rev> serves main.js of that revision (the before run).
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> [UI_BASE=origin/main] node pm/item-button-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'item-button');
fs.mkdirSync(out, { recursive: true });
const base = process.env.UI_BASE ? execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/js/main.js`], { cwd: root, encoding: 'utf8' }) : null;
const port = +(process.env.PORT || 34227), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'item-button-'));
// The real server; hooks give the host's hero the war horn, open a chest for it only, and knock it down far from the ally.
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});const {CHEST_FLOOR}=await import(${JSON.stringify(root + 'app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];this.nextEliteT=this.nextInvasionT=Infinity;return v;};
Room.prototype.grantOffer=((g)=>function(h,...a){return this.allowOffer?g.call(this,h,...a):undefined;})(Room.prototype.grantOffer);
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request});const [h,b]=[...r.heroes.values()];
if(m.cmd==='horn'){for(const id of [...h.relics])h.relics.delete(id);r.takeRelic(h,'horn');}
if(m.cmd==='chest'){r.enemies=[];h.offer=null;h.queue=0;r.allowOffer=true;r.grantOffer(h,false,CHEST_FLOOR.boss,true);r.allowOffer=false;}
if(m.cmd==='down'){r.enemies=[];if(b){b.x=h.x+2000;b.y=h.y;}h.ward=0;h.guard=0;h.cloakAt=1e9;h.relics.delete('totem');for(let i=0;i<5&&h.st===0;i++){h.iframes=0;r.hurtPlayer(h,1e6,'browser');}}
process.send({request:m.request,st:h.st,offer:!!h.offer,frozen:r.frozen});});
await import(${JSON.stringify(root + 'app/server/server.js')});`;
fs.writeFileSync(path.join(out, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(out, 'server-wrapper.mjs')], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
const ipc = (cmd, code) => new Promise((resolve) => {
	const id = ++request, listener = (m) => { if (m.request === id) { child.off('message', listener); resolve(m); } };
	child.on('message', listener); child.send({ request: id, cmd, code });
});
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true],
	['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true]];
const rows = [], errors = [];
const item = (p) => p.evaluate(() => { const b = document.getElementById('hud-item'); return { hidden: b.hidden, disabled: b.disabled, text: b.textContent, aria: b.getAttribute('aria-label') }; });
async function open(vp, touch, tag) {
	const ctx = await browser.newContext({ viewport: vp, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
	const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
	if (base) await p.route(`${url}/js/main.js*`, (r) => r.fulfill({ contentType: 'text/javascript', body: base }));
	await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
	return p;
}
const until = async (p, fn, arg, what) => { try { await p.waitForFunction(fn, arg, { timeout: 8000 }); } catch { throw new Error(`timeout: ${what} — ${JSON.stringify(await item(p))}`); } };
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const row = { view: name, states: {} }, F = touch ? '' : ', клавиша F';
		// Coop: the checked page hosts, a desktop ally joins.
		const A = await open(viewport, touch, name), B = await open({ width: 1280, height: 800 }, false, name + ' ally');
		await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
		const code = await A.evaluate(() => __nh.state.lobby.code);
		await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
		await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 });
		await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
		for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await ipc('horn', code);
		await until(A, () => { const b = document.getElementById('hud-item'); return !b.hidden && !b.disabled; }, null, 'horn ready');
		row.states.ready = await item(A);
		await A.screenshot({ path: path.join(out, `${name}-ready.png`) });
		// 1. The choice is open (the repro of the Issue).
		await ipc('chest', code);
		await A.locator('#levelup').waitFor({ state: 'visible' });
		await until(A, () => document.getElementById('hud-item').disabled, null, 'disabled under the choice');
		await wait(300);
		row.states.choice = await item(A);
		await A.screenshot({ path: path.join(out, `${name}-choice.png`) });
		await A.waitForTimeout(2600); // the chest reveals its cards one by one
		await A.locator('#levelup-cards .card:not([disabled])').first().click();
		await A.locator('#levelup').waitFor({ state: 'hidden' });
		await until(A, () => !document.getElementById('hud-item').disabled, null, 'usable after the choice');
		row.states.afterChoice = await item(A);
		// 2. The hero is down.
		await ipc('down', code);
		await until(A, () => document.getElementById('hud-item').disabled, null, 'disabled while down');
		await wait(300);
		row.states.down = await item(A);
		await A.screenshot({ path: path.join(out, `${name}-down.png`) });
		await A.context().close(); await B.context().close();
		// 3. Solo pause.
		const S = await open(viewport, touch, name + ' solo');
		await S.locator('#menu-create').click(); await S.waitForFunction(() => __nh.state.lobby?.code);
		const solo = await S.evaluate(() => __nh.state.lobby.code);
		await S.locator('#lobby-start').scrollIntoViewIfNeeded(); await S.locator('#lobby-start').click();
		await S.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await ipc('horn', solo);
		await until(S, () => { const b = document.getElementById('hud-item'); return !b.hidden && !b.disabled; }, null, 'solo horn ready');
		if (await S.locator('#hud-pause').isVisible()) await S.locator('#hud-pause').click(); else await S.keyboard.press('Escape');
		await until(S, () => __nh.game.frozen && document.getElementById('hud-item').disabled, null, 'paused');
		await wait(300);
		row.states.pause = await item(S);
		await S.screenshot({ path: path.join(out, `${name}-pause.png`) });
		await S.context().close();
		rows.push(row);
		console.log(name, JSON.stringify(Object.fromEntries(Object.entries(row.states).map(([k, v]) => [k, `${v.disabled ? 'off' : 'on'} «${v.text}» ${v.aria}`]))));
		if (process.env.NO_ASSERT) continue;
		const s = row.states;
		assert.equal(s.ready.aria, `Боевой рог: можно применить${F}`, `${name}: ready`);
		assert.equal(s.choice.disabled, true); assert.equal(s.choice.text, s.ready.text, `${name}: visible text under the choice`);
		assert.equal(s.choice.aria, 'Боевой рог: недоступно, пока открыт выбор', `${name}: choice`);
		assert.equal(s.afterChoice.aria, `Боевой рог: можно применить${F}`, `${name}: after the choice`);
		assert.equal(s.down.disabled, true); assert.equal(s.down.text, s.ready.text, `${name}: visible text while down`);
		assert.equal(s.down.aria, 'Боевой рог: недоступно, пока герой не поднят', `${name}: down`);
		assert.equal(s.pause.disabled, true); assert.equal(s.pause.aria, 'Боевой рог: недоступно, пока игра на паузе', `${name}: pause`);
	}
} finally {
	await browser?.close(); child.kill(); await exit; fs.rmSync(runs, { recursive: true, force: true });
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, rows }, null, 1) + '\n');
}
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	console.log('Item button: under the choice, while down and on pause the name says why; usable again says «можно применить»: OK');
}
