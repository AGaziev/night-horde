// #40 browser check: the boss chest relic card, the relic slot in the HUD and the totem save, desktop and mobile.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> node pm/relics-browser.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT;
assert.ok(out, 'Set persistent REVIEW_OUTPUT');
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 34640), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'relics-'));
// The real server; the test hook only opens a boss chest and lands a lethal hit on the host's hero.
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});const {CHEST_FLOOR}=await import(${JSON.stringify(root + 'app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];return v;};
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request});const h=[...r.heroes.values()][0];
if(m.cmd==='chest'){r.enemies=[];for(const o of r.heroes.values()){o.offer=null;o.queue=0;r.grantOffer(o,false,CHEST_FLOOR.boss,true);}}
if(m.cmd==='lethal'){h.ward=0;h.guard=0;for(let i=0;i<5&&h.relics.size&&h.st===0;i++){h.iframes=0;r.hurtPlayer(h,1e6,'browser');}}
process.send({request:m.request,st:h.st,hp:h.hp,maxHp:h.maxHp,relics:[...h.relics],taken:h.relicTaken,frozen:r.frozen});});
await import(${JSON.stringify(root + 'app/server/server.js')});`;
fs.writeFileSync(path.join(out, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(out, 'server-wrapper.mjs')], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
function ipc(cmd, code) {
	const id = ++request;
	return new Promise((resolve) => {
		const listener = (m) => { if (m.request === id) { child.off('message', listener); resolve(m); } };
		child.on('message', listener);
		child.send({ request: id, cmd, code });
	});
}
const rows = [];
try {
	for (let i = 0; i < 200; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(30); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
		const ctx = await browser.newContext(opts);
		const p = await ctx.newPage();
		const errors = [];
		p.on('pageerror', (e) => errors.push(String(e)));
		await p.goto(url);
		await p.locator('#menu-create').click();
		await p.waitForFunction(() => __nh.state.lobby?.code);
		const code = await p.evaluate(() => __nh.state.lobby.code);
		await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.latest());
		await ipc('chest', code);
		await p.locator('#levelup').waitFor({ state: 'visible' });
		const relic = p.locator('#levelup-cards .card-relic');
		await relic.waitFor({ state: 'visible' });
		await p.waitForTimeout(2500); // the boss chest reveals the cards one by one
		const card = await relic.evaluate((b) => ({ text: b.innerText, kind: b.querySelector('.card-kind')?.innerText ?? '', disabled: b.disabled, rect: b.getBoundingClientRect().toJSON() }));
		const slots = await p.locator('#levelup-slots').innerText();
		const vw = await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
		await p.screenshot({ path: path.join(out, `${label}-1-chest.png`) });
		if (label === 'desktop') {
			const i = await p.locator('#levelup-cards > *').evaluateAll((els) => els.findIndex((e) => e.querySelector?.('.card-relic') || e.classList.contains('card-relic')));
			await p.keyboard.press(String(i + 1)); // keyboard pick by the card number
		} else await relic.tap();
		await p.locator('#hud-relics').waitFor({ state: 'visible' });
		const hud = await p.locator('#hud-relics').evaluate((b) => ({ text: b.innerText, title: b.querySelector('.hud-icon')?.title ?? '' }));
		const taken = await ipc('state', code);
		await p.screenshot({ path: path.join(out, `${label}-2-hud.png`) });
		const saved = await ipc('lethal', code);
		await p.waitForFunction(() => document.querySelector('#banner')?.textContent.includes('спас от гибели'));
		await p.locator('#hud-relics').waitFor({ state: 'hidden' });
		await p.waitForTimeout(700); // past the banner's zoom-in
		await p.screenshot({ path: path.join(out, `${label}-3-save.png`) });
		const banner = await p.locator('#banner').innerText();
		const bannerRect = await p.locator('#banner').evaluate((b) => b.getBoundingClientRect().toJSON());
		const row = { label, card, slots, overflow: vw[1] > vw[0], hud, taken, saved, banner, bannerRect, errors };
		rows.push(row);
		assert.match(card.text, /Тотем спасения/);
		assert.match(card.text, /50% здоровья/);
		assert.equal(card.disabled, false);
		assert.ok(card.rect.width > 0 && card.rect.right <= vw[0] + 1, 'card on screen');
		assert.match(slots, /Реликвия 0\/1/);
		assert.equal(row.overflow, false, 'no horizontal scroll');
		assert.match(hud.title, /Тотем спасения/);
		assert.deepEqual(taken.relics, ['totem']);
		assert.equal(saved.st, 0, 'the totem saved the hero');
		assert.equal(saved.hp, Math.round(saved.maxHp * 0.5));
		assert.deepEqual(saved.relics, []);
		assert.ok(bannerRect.left >= 0 && bannerRect.right <= vw[0], 'the save banner fits the screen');
		assert.deepEqual(errors, []);
		await ctx.close();
	}
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), node: process.version, rows }, null, 2));
	console.log('PASS relic card, keyboard/touch pick, HUD slot and totem save on desktop and mobile');
} finally {
	await browser?.close();
	child.kill();
	await exit;
	fs.closeSync(log);
	fs.rmSync(runs, { recursive: true, force: true });
}
