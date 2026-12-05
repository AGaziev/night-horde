// #207 browser frames: a level-up offer with Подкова and Клевер cards and the HUD artifact row, desktop 1280×800 and
// phones 390×844 / 320×568. ROOT=<checkout> serves that revision (a «before» tree of main or this branch).
// [CHROME=<chromium binary>] PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> [ROOT=<checkout>] [TAG=before|after] node pm/luck-cards-browser.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.ROOT ? path.resolve(process.env.ROOT) + '/' : new URL('../', import.meta.url).pathname;
const out = process.env.REVIEW_OUTPUT, tag = process.env.TAG || 'after';
assert.ok(out, 'Set persistent REVIEW_OUTPUT');
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 34671), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'luck-'));
// The real server; the hook gives the host's hero both luck artifacts and opens an offer with their next levels.
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});const {PASSIVES}=await import(${JSON.stringify(root + 'app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];return v;};
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request});const h=[...r.heroes.values()][0];
if(m.cmd==='offer'){r.enemies=[];h.iframes=99;h.passives=new Map([['luck',2],['clover',2],['might',1]]);r.recalcMods(h);
 h.offer=['luck','clover','might'].map(id=>({id,kind:'passive',name:PASSIVES[id].name,icon:PASSIVES[id].icon,desc:PASSIVES[id].desc,level:h.passives.get(id)+1}));
 h.offer.forEach((c,i)=>r.setRarity(h,c,i===1?1:0));h.queue=0;r.sendOffer(h);}
process.send({request:m.request,offer:h.offer?.map(c=>[c.id,c.icon,c.desc])});});
await import(${JSON.stringify(root + 'app/server/server.js')});`;
const wfile = path.join(out, `server-wrapper-${tag}.mjs`);
fs.writeFileSync(wfile, wrapper);
const log = fs.openSync(path.join(out, `server-${tag}.log`), 'w');
const child = spawn(process.execPath, [wfile], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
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
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'], executablePath: process.env.CHROME || undefined });
	for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 800 } }],
		['phone390', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
		['phone320', { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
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
		for (let k = 0; k < 4; k++) if (await p.evaluate(() => !document.getElementById('levelup').hidden)) { await p.keyboard.press('Digit1'); await p.waitForTimeout(300); }
		const server = await ipc('offer', code);
		await p.locator('#levelup').waitFor({ state: 'visible' });
		await p.waitForTimeout(900);
		await p.waitForFunction(() => [...document.querySelectorAll('.px-icon')].every((i) => i.complete));
		const icons = await p.locator('#levelup-cards .px-icon').evaluateAll((is) => is.map((i) => [i.alt, i.naturalWidth, i.getBoundingClientRect().width]));
		const cards = await p.locator('#levelup-cards .card').evaluateAll((bs) => bs.map((b) => ({ text: b.innerText.replace(/\s+/g, ' '), rect: b.getBoundingClientRect().toJSON() })));
		const vw = await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
		await p.screenshot({ path: path.join(out, `${label}-cards-${tag}.png`) });
		await p.locator('#levelup-cards .card').nth(2).click();
		await p.waitForTimeout(900);
		const hud = await p.locator('#hud-passives').evaluate((b) => ({ titles: [...b.querySelectorAll('[title]')].map((i) => i.title), text: b.innerText }));
		await p.screenshot({ path: path.join(out, `${label}-hud-${tag}.png`) });
		const clip = await p.locator('#hud-passives').boundingBox();
		if (clip) await p.screenshot({ path: path.join(out, `${label}-hud-zoom-${tag}.png`), clip: { x: Math.max(0, clip.x - 4), y: Math.max(0, clip.y - 4), width: Math.min(vw[0], clip.width + 8), height: clip.height + 8 } });
		rows.push({ label, server, icons, cards, hud, overflow: vw[1] > vw[0], errors });
		assert.equal(vw[1] > vw[0], false, `${label}: no horizontal scroll`);
		assert.deepEqual(errors, []);
		await ctx.close();
	}
	fs.writeFileSync(path.join(out, `results-${tag}.json`), JSON.stringify({ root, node: process.version, rows }, null, 2));
	console.log(`PASS ${tag}: cards and HUD on desktop, 390, 320`);
} finally {
	await browser?.close();
	child.kill();
	await exit;
}
