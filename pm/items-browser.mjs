// #151 browser check (replaces pm/relics-browser.mjs): the boss chest with two item cards, the item row in the HUD,
// the active item button (key F on desktop, a tap on mobile) with its cooldown, the anchor throw, the totem save,
// on desktop 1280×800 and phone 390×844.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> node pm/items-browser.mjs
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
const port = +(process.env.PORT || 34651), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'items-'));
// The real server; the test hook opens a boss chest, gives items, lays a crowd and lands a lethal hit on the host's hero.
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});const {CHEST_FLOOR}=await import(${JSON.stringify(root + 'app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];return v;};
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request});const h=[...r.heroes.values()][0];
if(m.cmd==='chest'){r.enemies=[];for(const o of r.heroes.values()){o.offer=null;o.queue=0;r.grantOffer(o,false,CHEST_FLOOR.boss,true);}}
if(m.cmd==='give'){for(const id of [...h.relics])h.relics.delete(id);h.totemTaken=false;for(const id of m.ids)r.takeRelic(h,id);}
if(m.cmd==='crowd'){r.enemies=[];h.iframes=99;for(let i=0;i<10;i++){const e=r.spawnEnemy('ghoul',[h],1);Object.assign(e,{x:h.x+160+(i%5)*22,y:h.y-60+Math.floor(i/5)*90,hp:1e6,maxHp:1e6,dmg:0,speed:0});}r.rebuildGrid();}
if(m.cmd==='lethal'){r.enemies=[];h.ward=0;h.guard=0;h.cloakAt=1e9;for(let i=0;i<5&&h.relics.has('totem')&&h.st===0;i++){h.iframes=0;r.hurtPlayer(h,1e6,'browser');}}
process.send({request:m.request,st:h.st,hp:h.hp,maxHp:h.maxHp,relics:[...h.relics],uses:{...h.relicUses},ready:{...h.relicReady},time:r.time,frozen:r.frozen,
 spread:r.enemies.length?Math.round(r.enemies.reduce((a,e)=>a+Math.hypot(e.x-r.enemies[0].x,e.y-r.enemies[0].y),0)):null});});
await import(${JSON.stringify(root + 'app/server/server.js')});`;
fs.writeFileSync(path.join(out, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(out, 'server-wrapper.mjs')], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
function ipc(cmd, code, extra = {}) {
	const id = ++request;
	return new Promise((resolve) => {
		const listener = (m) => { if (m.request === id) { child.off('message', listener); resolve(m); } };
		child.on('message', listener);
		child.send({ request: id, cmd, code, ...extra });
	});
}
const rows = [];
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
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
		// 1. The boss chest: two item cards next to a build card.
		await ipc('chest', code);
		await p.locator('#levelup').waitFor({ state: 'visible' });
		await p.locator('#levelup-cards .card-relic').first().waitFor({ state: 'visible' });
		await p.waitForTimeout(2500); // the boss chest reveals the cards one by one
		const cards = await p.locator('#levelup-cards .card-relic').evaluateAll((bs) => bs.map((b) => ({ text: b.innerText, kind: b.querySelector('.card-kind')?.innerText ?? '', disabled: b.disabled, rect: b.getBoundingClientRect().toJSON() })));
		const slots = await p.locator('#levelup-slots').innerText();
		const vw = await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
		await p.screenshot({ path: path.join(out, `${label}-1-chest.png`) });
		const first = p.locator('#levelup-cards .card-relic').first();
		if (label === 'desktop') {
			const i = await p.locator('#levelup-cards > *').evaluateAll((els) => els.findIndex((e) => e.querySelector?.('.card-relic') || e.classList.contains('card-relic')));
			await p.keyboard.press(String(i + 1)); // keyboard pick by the card number
		} else await first.tap();
		await p.locator('#hud-relics').waitFor({ state: 'visible' });
		const picked = await ipc('state', code);
		// 2. The active anchor with tuning and the totem: the HUD row, the button, F / tap, the cooldown.
		await ipc('give', code, { ids: ['anchor', 'tuning'] });
		await ipc('crowd', code);
		await p.waitForFunction(() => __nh.game.activeRelic() === 'anchor' && !document.querySelector('#hud-item').hidden);
		await p.waitForTimeout(400);
		const button = await p.locator('#hud-item').evaluate((b) => ({ text: b.innerText, aria: b.getAttribute('aria-label'), title: b.title, disabled: b.disabled, rect: b.getBoundingClientRect().toJSON() }));
		const dashRect = await p.locator('#hud-dash').evaluate((b) => b.getBoundingClientRect().toJSON());
		const hud = await p.locator('#hud-relics').evaluate((b) => ({ text: b.innerText, titles: [...b.querySelectorAll('.hud-icon')].map((i) => i.title) }));
		await p.screenshot({ path: path.join(out, `${label}-2-hud.png`) });
		const before = await ipc('state', code);
		if (label === 'desktop') await p.keyboard.press('f');
		else await p.locator('#hud-item').tap();
		await p.waitForFunction(() => __nh.game.relicRemaining('anchor') > 0);
		await p.waitForTimeout(250);
		await p.screenshot({ path: path.join(out, `${label}-3-anchor.png`) });
		const used = await ipc('state', code);
		const cooling = await p.locator('#hud-item').evaluate((b) => ({ text: b.innerText, aria: b.getAttribute('aria-label'), disabled: b.disabled }));
		// Smoke and horn scenes for the visual review (screenshots only; their rules are covered by server/items-test.js).
		for (const id of ['smoke', 'horn']) {
			await ipc('give', code, { ids: [id] });
			await ipc('crowd', code);
			await p.waitForFunction((x) => __nh.game.activeRelic() === x && !document.querySelector('#hud-item').disabled, id);
			if (label === 'desktop') await p.keyboard.press('f');
			else await p.locator('#hud-item').tap();
			await p.waitForFunction((x) => __nh.game.relicRemaining(x) > 0, id);
			await p.waitForTimeout(150);
			await p.screenshot({ path: path.join(out, `${label}-3-${id}.png`) });
		}
		await ipc('give', code, { ids: ['tuning', 'totem'] });
		// 3. The totem still saves.
		const saved = await ipc('lethal', code);
		await p.waitForFunction(() => document.querySelector('#banner')?.textContent.includes('спас от гибели'));
		await p.waitForTimeout(700);
		await p.screenshot({ path: path.join(out, `${label}-4-save.png`) });
		const row = { label, cards, slots, overflow: vw[1] > vw[0], picked, hud, button, dashRect, before, used, cooling, saved, errors };
		rows.push(row);
		assert.equal(cards.length, 2, 'two item cards');
		for (const c of cards) {
			assert.match(c.kind, /предмет/i);
			assert.match(c.text, /Слот предмета 1\/2/i);
			assert.equal(c.disabled, false);
			assert.ok(c.rect.width > 0 && c.rect.right <= vw[0] + 1, 'card on screen');
		}
		assert.match(slots, /Предметы 0\/2/);
		assert.equal(row.overflow, false, 'no horizontal scroll');
		assert.equal(picked.relics.length, 1, 'the picked item is in the slot');
		assert.equal(hud.titles.length, 2);
		assert.ok(hud.titles.some((t) => /Теневой якорь — активный предмет \(F\)/.test(t)));
		assert.match(button.text, label === 'desktop' ? /Теневой якорь · F/ : /Теневой якорь$/);
		assert.match(button.aria, /можно применить/);
		assert.equal(button.disabled, false);
		assert.ok(button.rect.height >= 48 && button.rect.width >= 48, 'a 48 px target');
		assert.ok(button.rect.left >= 0 && button.rect.right <= vw[0], 'the button is on screen');
		assert.ok(button.rect.right <= dashRect.left + 1 || button.rect.bottom <= dashRect.top + 1, 'the button does not cover the dash');
		assert.equal(used.uses.anchor, 1, 'the anchor went off');
		assert.ok(used.spread < before.spread * 0.6, `the crowd was pulled together: ${before.spread} → ${used.spread}`);
		assert.equal(cooling.disabled, true);
		assert.match(cooling.aria, /перезарядка \d+ с/);
		assert.equal(saved.st, 0, 'the totem saved the hero');
		assert.ok(!saved.relics.includes('totem'));
		assert.deepEqual(errors, []);
		await ctx.close();
	}
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), node: process.version, rows }, null, 2));
	console.log('PASS item cards, keyboard/touch pick, item row, active item by F and tap with cooldown, anchor pull, totem save on desktop and mobile');
} finally {
	await browser?.close();
	child.kill();
	await exit;
	fs.closeSync(log);
	fs.rmSync(runs, { recursive: true, force: true });
}
