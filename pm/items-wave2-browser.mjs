// #151 wave 2 browser check: swap cards of a full belt (one target — a tap, two — a button per item), the dropped item
// on the ground and its toast, Соляной круг, Костёр привала, the Фонарь beam, Оберег in the belt and the awakening card,
// on desktop 1280×800 and phone 320×568; and an item picked up under an open offer (the cards follow the belt, a stale
// tap reopens the current choice, the new swap applies once).
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> [CHROMIUM_PATH=<browser binary>] REVIEW_OUTPUT=<dir> node pm/items-wave2-browser.mjs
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
const port = +(process.env.PORT || 34652), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'items2-'));
// The real server; the hook gives items, opens a boss chest, lays a crowd, drops an item and readies an awakening.
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});const {CHEST_FLOOR}=await import(${JSON.stringify(root + 'app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];return v;};
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request});const h=[...r.heroes.values()][0];
if(m.cmd==='give'){for(const id of [...h.relics])h.relics.delete(id);h.relicReady={};h.totemTaken=false;for(const id of m.ids)r.takeRelic(h,id);}
if(m.cmd==='chest'){r.enemies=[];h.offer=null;h.queue=0;r.grantOffer(h,false,CHEST_FLOOR.boss,true);if(m.only){h.offerRelics=m.only;r.sendOffer?r.sendOffer(h):0;}}
if(m.cmd==='crowd'){r.enemies=[];h.iframes=99;const n=m.n??12;for(let i=0;i<n;i++){const a=i/n*Math.PI*2,d=m.d??70;const e=r.spawnEnemy(m.type??'ghoul',[h],1);Object.assign(e,{x:h.x+Math.cos(a)*d,y:h.y+Math.sin(a)*d,hp:1e6,maxHp:1e6,dmg:0,speed:m.speed??40});}r.rebuildGrid();}
if(m.cmd==='brute'){r.enemies=[];h.iframes=99;const e=r.spawnEnemy('brute',[h],1);Object.assign(e,{x:h.x+180,y:h.y-20,hp:1e6,maxHp:1e6,dmg:0,speed:0});r.rebuildGrid();}
if(m.cmd==='drop'){r.removeRelic(h,m.id,true);}
if(m.cmd==='nudge'){for(const g of r.relicDrops??[])g.x+=70;}
if(m.cmd==='awaken'){h.offer=null;h.queue=0;h.passives.set('vigor',5);r.recalcMods(h);h.duoDefer={};r.grantOffer(h);}
if(m.cmd==='down'){h.downsBy={spitter:2};}
if(m.cmd==='relicoffer'){r.enemies=[];h.queue=0;h.offer=m.ids.map(id=>r.relicCard(h,id));r.sendOffer(h);}
if(m.cmd==='pickup'){r.takeRelic(h,m.id);r.removeRelic(h,m.id,true);const g=r.relicDrops.at(-1);g.x=h.x;g.y=h.y;g.allyAt=0;r.updateRelicDrops();}
const pend=r.relicDrops?.length??0;
process.send({request:m.request,st:h.st,relics:[...h.relics],uses:{...h.relicUses},ward:h.ward,wardMax:h.wardMax,drops:pend,epoch:h.offerEpoch,salts:r.salts?.length??0,camps:r.camps?.length??0,
 inside:r.salts?.length?r.enemies.filter(e=>Math.hypot(e.x-r.salts[0].x,e.y-r.salts[0].y)<r.salts[0].r-1).length:null,
 marked:r.enemies.filter(e=>e.markT>r.time).length,offer:(h.offer??[]).map(c=>({kind:c.kind,id:c.id,swap:c.swap?.map(x=>x.id),item:c.item}))});});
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
// Press the item button until the server counts a use (the first frames after `give` may still show the old belt).
async function press(p, label, code, id) {
	for (let k = 0; k < 10; k++) {
		await p.waitForTimeout(300);
		if (label === 'desktop') await p.keyboard.press('f'); else await p.locator('#hud-item').tap();
		await p.waitForTimeout(200);
		const s = await ipc('state', code);
		if (s.uses[id] > 0) return s;
	}
	throw new Error(`${id} was not used: ${JSON.stringify(await ipc('state', code))}`);
}
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['mobile', { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true }]]) {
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
		const vw = async () => p.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
		const row = { label, errors };

		// 1. A full belt (two passive items): the chest offers items that name what they replace.
		await ipc('give', code, { ids: ['cloak', 'ward'] });
		await ipc('down', code);
		const chest = await ipc('chest', code);
		row.chestOffer = chest.offer;
		await p.locator('#levelup').waitFor({ state: 'visible' });
		await p.locator('#levelup-cards .card-relic').first().waitFor({ state: 'visible' });
		await p.waitForTimeout(2600);
		row.cards = await p.locator('#levelup-cards .card-relic').evaluateAll((bs) => bs.map((b) => ({ tag: b.tagName, text: b.innerText,
			buttons: [...b.querySelectorAll('button')].map((x) => x.innerText), rect: b.getBoundingClientRect().toJSON() })));
		row.chestVw = await vw();
		await p.screenshot({ path: path.join(out, `${label}-1-swap-cards.png`) });
		// Take the first item card in place of Каменная накидка.
		const cardIdx = await p.locator('#levelup-cards > *').evaluateAll((els) => els.findIndex((e) => e.querySelector?.('.card-relic') || e.classList.contains('card-relic')));
		const target = p.locator('#levelup-cards .card-relic').first();
		const multi = (await target.evaluate((b) => b.tagName)) === 'DIV';
		if (multi) {
			const b = target.locator('button', { hasText: 'Каменная накидка' });
			if (label === 'desktop') await b.click(); else await b.tap();
		} else if (label === 'desktop') await p.keyboard.press(String(cardIdx + 1));
		else await target.tap();
		await p.waitForFunction(() => document.querySelector('#levelup').hidden);
		row.afterSwap = await ipc('state', code);
		await ipc('nudge', code); // the drop lies under the hero; move it aside so the frame shows it
		// On a short phone the toast waits for the item banner (#128).
		await p.waitForFunction(() => /лежит на земле/.test(document.querySelector('#toasts')?.innerText ?? ''), null, { timeout: 6000 });
		await p.screenshot({ path: path.join(out, `${label}-2-dropped.png`) });
		row.toast = await p.evaluate(() => document.querySelector('#toasts').innerText.match(/[^\n]*лежит на земле[^\n]*/)?.[0] ?? null);

		// 2. Соляной круг: the ring holds a crowd that walks in.
		await ipc('give', code, { ids: ['salt'] });
		await ipc('crowd', code, { d: 220, speed: 60 });
		await p.waitForFunction(() => __nh.game.activeRelic() === 'salt' && !document.querySelector('#hud-item').disabled);
		await press(p, label, code, 'salt');
		await p.waitForTimeout(2500);
		row.salt = await ipc('state', code);
		await p.screenshot({ path: path.join(out, `${label}-3-salt.png`) });

		// 3. Костёр привала.
		await ipc('give', code, { ids: ['camp'] });
		await ipc('crowd', code, { d: 90, n: 6, speed: 0 });
		await p.waitForFunction(() => __nh.game.activeRelic() === 'camp' && !document.querySelector('#hud-item').disabled);
		await press(p, label, code, 'camp');
		await p.waitForTimeout(600);
		row.camp = await ipc('state', code);
		await p.screenshot({ path: path.join(out, `${label}-4-camp.png`) });

		// 4. Фонарь on a brute, with Оберег in the belt.
		await ipc('give', code, { ids: ['lantern', 'ward'] });
		await ipc('brute', code);
		await p.waitForFunction(() => __nh.game.activeRelic() === 'lantern' && !document.querySelector('#hud-item').disabled);
		await press(p, label, code, 'lantern');
		await p.waitForTimeout(900);
		row.lantern = await ipc('state', code);
		row.hud = await p.locator('#hud-relics').evaluate((b) => [...b.querySelectorAll('.hud-icon')].map((i) => i.title));
		await p.screenshot({ path: path.join(out, `${label}-5-lantern-ward.png`) });

		// 5. The awakening card: Оберег + Крепость 5.
		await ipc('give', code, { ids: ['ward'] });
		row.awaken = await ipc('awaken', code);
		await p.waitForFunction(() => !document.querySelector('#levelup').hidden && /пробуждение предмета/i.test(document.querySelector('#levelup-cards').innerText), null, { timeout: 5000 });
		await p.waitForTimeout(400);
		row.evoText = await p.locator('#levelup-cards').innerText();
		row.awakenVw = await vw();
		await p.screenshot({ path: path.join(out, `${label}-6-awaken.png`) });

		// 6. An item picked up under an open offer: Тотем fits a belt of one item, then Камертон lands in the belt.
		await ipc('give', code, { ids: ['cloak'] });
		const open = await ipc('relicoffer', code, { ids: ['salt', 'totem'] });
		await p.waitForFunction((e) => __nh.game.offer?.offerEpoch === e && !document.querySelector('#levelup').hidden, open.epoch);
		const totemCard = () => p.locator('#levelup-cards .card-relic', { hasText: 'Тотем' });
		await totemCard().waitFor({ state: 'visible' });
		row.pickupBefore = { epoch: open.epoch, tag: await totemCard().evaluate((b) => b.tagName) };
		const picked = await ipc('pickup', code, { id: 'tuning' });
		await p.waitForFunction((e) => __nh.game.offer?.offerEpoch === e, picked.epoch);
		await totemCard().locator('button', { hasText: 'Камертон' }).waitFor({ state: 'visible' });
		await p.waitForTimeout(400);
		row.pickupAfter = { relics: picked.relics, epoch: picked.epoch, buttons: await totemCard().locator('button').allInnerTexts() };
		await p.screenshot({ path: path.join(out, `${label}-7-pickup-cards.png`) });
		// A tap on the old card arrives with the old epoch: refused, the current choice comes back.
		const totemIdx = picked.offer.findIndex((c) => c.id === 'totem');
		await p.evaluate(([i, e]) => __nh.net.send({ t: 'pick', i, offerEpoch: e }), [totemIdx, open.epoch]);
		await p.waitForTimeout(500);
		row.stale = await ipc('state', code);
		row.staleOpen = await p.evaluate(() => !document.querySelector('#levelup').hidden && !!__nh.game.offer);
		// The new swap: Тотем in place of Камертон, applied once even after a repeated tap.
		const swapBtn = totemCard().locator('button', { hasText: 'Камертон' });
		if (label === 'desktop') await swapBtn.click(); else await swapBtn.tap();
		await p.waitForFunction(() => document.querySelector('#levelup').hidden);
		await p.evaluate(([i, e]) => __nh.net.send({ t: 'pick', i, drop: 'tuning', offerEpoch: e }), [totemIdx, picked.epoch]);
		await p.waitForTimeout(500);
		row.swapped = await ipc('state', code);
		row.pickupVw = await vw();
		await p.screenshot({ path: path.join(out, `${label}-8-pickup-swapped.png`) });

		rows.push(row);
		assert.ok(row.cards.length >= 1, 'item cards in the chest');
		for (const c of row.cards) {
			assert.match(c.text, /Заменит:/);
			assert.match(c.text, /Против:/);
			assert.ok(c.rect.right <= row.chestVw[0] + 1, 'card on screen');
		}
		assert.ok(row.cards.some((c) => /Вас валил Плевун ×2/.test(c.text)) || row.chestOffer.every((c) => c.id !== 'ward' && c.id !== 'smoke'));
		assert.equal(row.chestVw[1] > row.chestVw[0], false, 'no horizontal scroll');
		assert.ok(!row.afterSwap.relics.includes('cloak') && row.afterSwap.drops === 1, 'Каменная накидка lies on the ground');
		assert.ok(row.toast, 'the drop toast');
		assert.equal(row.salt.salts, 1);
		assert.equal(row.salt.inside, 0, 'nobody inside the salt');
		assert.equal(row.camp.camps, 1);
		assert.ok(row.lantern.marked >= 1, 'the brute is marked');
		assert.ok(row.lantern.wardMax >= 1, 'Оберег holds a charge');
		assert.ok(row.awaken.offer.some((c) => c.kind === 'evo' && c.id === 'bastion' && c.item), 'the awakening card');
		assert.match(row.evoText, /пробуждение предмета/i);
		assert.equal(row.awakenVw[1] > row.awakenVw[0], false);
		assert.equal(row.pickupBefore.tag, 'BUTTON', 'Тотем fits before the pickup: one tap');
		assert.deepEqual(row.pickupAfter.relics.sort(), ['cloak', 'tuning']);
		assert.ok(row.pickupAfter.epoch > row.pickupBefore.epoch, 'a new offer epoch');
		assert.ok(row.pickupAfter.buttons.some((t) => /Каменная накидка/.test(t)) && row.pickupAfter.buttons.some((t) => /Камертон/.test(t)), 'the card names both swap targets');
		assert.deepEqual(row.stale.relics.sort(), ['cloak', 'tuning'], 'the stale tap changes nothing');
		assert.equal(row.stale.epoch, row.pickupAfter.epoch);
		assert.ok(row.staleOpen, 'the current choice stays open after the stale tap');
		assert.deepEqual(row.swapped.relics.sort(), ['cloak', 'totem'], 'Тотем in place of Камертон, once');
		assert.equal(row.swapped.offer.length, 0, 'the offer is closed');
		assert.equal(row.pickupVw[1] > row.pickupVw[0], false);
		assert.deepEqual(errors, []);
		await ctx.close();
	}
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), node: process.version, rows }, null, 2));
	console.log('PASS swap cards, dropped item, salt, camp, lantern, ward, awakening, pickup under an open offer on 1280×800 and 320×568');
} finally {
	await browser?.close();
	child.kill();
	await exit;
	fs.closeSync(log);
	fs.rmSync(runs, { recursive: true, force: true });
}
