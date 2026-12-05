// #151 «Трофей отряда» browser check: a party of three (two desktops and a phone) kills a boss; exactly one hero sees
// item cards marked as the party trophy, the others see the toast and a boss chest without items.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> node pm/items-trophy-browser.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT;
assert.ok(out, 'Set persistent REVIEW_OUTPUT');
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 34653), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'trophy-'));
// The real server; the hook kills a scheduled boss so the regular boss chest path runs (as the 2nd boss: in the night
// a party gets the trophy from every second boss chest).
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];return v;};
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request});const hs=[...r.heroes.values()];
if(m.cmd==='boss'){r.enemies=[];for(const h of hs){h.iframes=99;h.offer=null;h.queue=0;}hs[0].dmg=9000;hs[1].dmg=50;hs[2].dmg=4000;const e=r.spawnEnemy('brood',hs,1);e.x=hs[0].x+300;e.y=hs[0].y;r.bosses.push(e);r.rebuildGrid();r.bossChests=1;r.killEnemy(e,hs[0]);}
process.send({request:m.request,offers:hs.map(h=>({pid:h.pid,relics:(h.offer??[]).filter(c=>c.kind==='relic').map(c=>[c.id,c.trophy??0])}))});});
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
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	const errors = [];
	const client = async (mobile) => {
		const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
		const p = await ctx.newPage();
		p.on('pageerror', (e) => errors.push(String(e)));
		await p.goto(url);
		return p;
	};
	const A = await client(false), B = await client(true), C = await client(false);
	await A.locator('#menu-create').click();
	await A.waitForFunction(() => __nh.state.lobby?.code);
	const code = await A.evaluate(() => __nh.state.lobby.code);
	for (const p of [B, C]) {
		await p.locator('#menu-code').fill(code);
		await (p === B ? p.locator('#menu-join').tap() : p.locator('#menu-join').click());
		await p.waitForFunction(() => __nh.state.lobby?.code);
	}
	await A.waitForFunction(() => __nh.state.lobby?.players?.length === 3);
	await A.locator('#lobby-start').click();
	for (const p of [A, B, C]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 15000 });
	const pids = await Promise.all([A, B, C].map((p) => p.evaluate(() => __nh.state.me)));
	const st = await ipc('boss', code);
	const winner = st.offers.find((o) => o.relics.length);
	assert.ok(winner, 'one hero gets the item cards');
	assert.equal(st.offers.filter((o) => o.relics.length).length, 1, 'exactly one hero');
	assert.ok(winner.relics.every(([, t]) => t === 1), 'marked as the trophy');
	const page = [A, B, C][pids.indexOf(winner.pid)];
	// The toast lives 3.3 s: check it on every page right away, then look at the cards.
	await Promise.all([A, B, C].map((p) => p.waitForFunction((mine) => document.getElementById('toasts').textContent.includes(mine ? 'Трофей отряда — ваш' : 'Трофей отряда достался'), p === page)));
	await wait(500); // past the toast fade-in
	await Promise.all([A, B, C].filter((p) => p !== page).map((p, i) => p.screenshot({ path: path.join(out, `trophy-toast-${i}.png`) })));
	await page.locator('#levelup-cards .card-relic').first().waitFor({ state: 'visible' });
	await page.waitForTimeout(2500);
	const hint = await page.locator('#levelup-cards .card-relic').first().innerText();
	assert.match(hint, /трофей отряда/i);
	await page.screenshot({ path: path.join(out, 'trophy-winner.png') });
	for (const [i, p] of [A, B, C].entries()) {
		if (p === page) continue;
		await p.locator('#levelup').waitFor({ state: 'visible' });
		await p.waitForTimeout(600);
		assert.equal(await p.locator('#levelup-cards .card-relic').count(), 0, 'no item cards for the others');
		await p.screenshot({ path: path.join(out, `trophy-other-${i}.png`) });
	}
	assert.deepEqual(errors, []);
	console.log(`PASS «Трофей отряда»: hero ${winner.pid} of ${pids.join(',')} got the marked item cards, the others got the toast and a chest without items`);
} finally {
	await browser?.close();
	child.kill();
	await exit;
	fs.closeSync(log);
	fs.rmSync(runs, { recursive: true, force: true });
}
