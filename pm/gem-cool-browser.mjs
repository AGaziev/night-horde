// Issue #156 capture: «Хвост кометы» — gems left 8 s cool and (#481: lying still) reach out to the hero, the first-cool hint,
// the peak's «опыт ×0,5» in the HUD, the «Магнит» card and the xp line of the results. Desktop 1280×800 and phone 320×568.
// Real server + real client, scripted scenes through IPC, no game code changes.
// Usage (Playwright is installed outside app/, never added to package.json):
//   PLAYWRIGHT_MODULE=/abs/path/node_modules/playwright/index.mjs \
//   [REVIEW_OUTPUT=qa-evidence/156] [PORT=34756] node pm/gem-cool-browser.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname;
const out = path.resolve(process.env.REVIEW_OUTPUT || path.join(root, 'qa-evidence/156'));
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 34756), url = 'http://127.0.0.1:' + port;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'gem-cool-'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'gem-cool-wrapper-'));
const imp = (p) => JSON.stringify(path.join(root, p));
// Hooks: «calm» stops spawns, events and offers and keeps the hero alive; «gems» lays a ring of gems that are already
// past GEM_COOL.after (they cool on the next tick and reach out) plus fresh ones (still hot), and starts «Затмение»;
// «offer» opens a level-up with «Магнит»; «hot» drops gems inside the magnet; «end» finishes the run.
const wrapper = `const {Room}=await import(${imp('app/server/game.js')});const C=await import(${imp('app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);return v;};
Room.prototype.hurtPlayer=function(){};
const host=r=>[...r.heroes.values()][0];
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request,error:'no room'});const h=host(r);let res={};
if(m.cmd==='calm'){r.spawn=()=>{};r.events.next=Infinity;r.nextEliteT=r.nextInvasionT=Infinity;r.nextCaravanTry=Infinity;r.bossIdx=r.bossAt.length;
 r.peaks=[];r.enemies=[];r.items=[];r.gems=[];h.offer=null;h.queue=0;Room.prototype.grantOffer=function(){};}
if(m.cmd==='gems'){r.enemies=[];r.gems=[];const old=r.time-C.GEM_COOL.after-1;
 for(let i=0;i<m.n;i++){const a=i*2.399963,d=260+(i*61)%480,xp=[1,4,20,4][i%4],gold=i%9===8;
  r.gems.push({id:r.nextId++,x:h.x+Math.cos(a)*d*1.3,y:h.y+Math.sin(a)*d,xp,gold,claim:null,born:i%3===2?r.time:old,cool:false,base:xp});}
 const pk=C.PEAKS.findIndex(p=>p.id==='eclipse');r.peak={...C.PEAKS[pk],i:pk,at:r.time,dur:40};res={gems:r.gems.length};}
if(m.cmd==='offer'){h.passives=new Map([['magnet',2]]);r.recalcMods(h);
 h.offer=['magnet','might','haste'].map(id=>({id,kind:'passive',name:C.PASSIVES[id].name,icon:C.PASSIVES[id].icon,desc:C.PASSIVES[id].desc,level:(h.passives.get(id)??0)+1}));
 h.offer.forEach(c=>r.setRarity(h,c,0));h.queue=0;r.sendOffer(h);res={offer:h.offer.map(c=>[c.id,c.desc])};}
if(m.cmd==='hot'){for(let i=0;i<40;i++){const a=i*0.7;r.gems.push({id:r.nextId++,x:h.x+Math.cos(a)*30,y:h.y+Math.sin(a)*30,xp:20,gold:false,claim:null,born:r.time,cool:false,base:20});}}
if(m.cmd==='end'){r.finish(true);}
res.xp=[r.xpHot,r.xpCool];res.cool=r.gems.filter(g=>g.cool).length;
process.send({request:m.request,...res});});
await import(${imp('app/server/server.js')});`;
fs.writeFileSync(path.join(work, 'wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(work, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(work, 'wrapper.mjs')], {
	cwd: path.join(root, 'app'),
	env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs },
	stdio: ['ignore', log, log, 'ipc'],
});
const exit = once(child, 'exit');
let request = 0;
const ipc = (cmd, code, extra = {}) => new Promise((resolve, reject) => {
	const id = ++request, t = setTimeout(() => reject(new Error('ipc timeout ' + cmd)), 10000);
	const l = (m) => { if (m.request === id) { clearTimeout(t); child.off('message', l); if (m.error) reject(new Error(cmd + ': ' + m.error)); else resolve(m); } };
	child.on('message', l);
	child.send({ request: id, cmd, code, ...extra });
});

const VIEWS = [['desktop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }],
	['phone320', { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]];
const record = { at: new Date().toISOString(), rows: [] };
let browser;
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	for (const [label, opts] of VIEWS) {
		const ctx = await browser.newContext(opts);
		const p = await ctx.newPage();
		const row = { label, errors: [] };
		p.on('pageerror', (e) => row.errors.push(String(e)));
		await p.goto(url + '/?unlockall=1');
		await p.locator('#menu-create').click();
		await p.waitForFunction(() => __nh.state.lobby?.code);
		const code = await p.evaluate(() => __nh.state.lobby.code);
		await p.locator('#lobby-start').click();
		await p.waitForFunction(() => !document.getElementById('hud').hidden && __nh.renderer.sprites.ready, null, { timeout: 20000 });
		for (let k = 0; k < 4; k++) if (await p.evaluate(() => !document.getElementById('levelup').hidden)) { await p.keyboard.press('Digit1'); await wait(300); }
		await ipc('calm', code);
		await wait(800);
		// 1. The ring of gems: two thirds cool at once and reach out, a third stays hot; «Затмение» runs.
		row.gems = await ipc('gems', code, { n: 90 });
		await wait(1300);
		row.firstCool = await ipc('peek', code);
		row.hud = await p.evaluate(() => document.getElementById('hud-peak').textContent);
		row.hudLines = await p.evaluate(() => { const n = document.getElementById('hud-peak'); const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; });
		row.toast = await p.evaluate(() => document.getElementById('toasts').textContent);
		row.coolHint = await p.evaluate(() => localStorage.getItem('nh.coolHint'));
		await p.screenshot({ path: path.join(out, `${label}-crawl.png`) });
		// A close-up of the cooled gems: zoom in, no HUD.
		await p.evaluate(() => { __nh.renderer.baseZoom = 2; for (const s of ['#hud', '#toasts']) document.querySelector(s).style.visibility = 'hidden'; });
		await wait(500);
		await p.screenshot({ path: path.join(out, `${label}-crawl-z2.png`) });
		await p.evaluate(() => { __nh.renderer.resize(); for (const s of ['#hud', '#toasts']) document.querySelector(s).style.visibility = ''; });
		// Wait until most of them are in, then the «Магнит» card.
		await wait(6000);
		row.offer = await ipc('offer', code);
		await p.locator('#levelup').waitFor({ state: 'visible' });
		await wait(700);
		row.magnetCard = await p.locator('#levelup-cards .card').first().evaluate((b) => ({ text: b.innerText.replace(/\s+/g, ' '), cut: b.scrollHeight > b.clientHeight + 1 }));
		await p.screenshot({ path: path.join(out, `${label}-magnet-card.png`) });
		await p.locator('#levelup-cards .card').nth(1).click();
		await wait(600);
		// 2. The results: the xp line under the group block; a handful of hot gems right under the hero first.
		await ipc('hot', code);
		await wait(800);
		row.server = await ipc('end', code);
		await p.waitForFunction(() => __nh.ui.screen === 'over' && document.querySelector('#over-card .res-xp'), null, { timeout: 15000 })
			.catch(async (e) => { await p.screenshot({ path: path.join(out, `${label}-stuck.png`) }); console.log('stuck', row.server, await p.evaluate(() => [__nh.ui.screen, document.getElementById('levelup').hidden, __nh.state.screen])); throw e; });
		await wait(400);
		row.resXp = await p.evaluate(() => {
			const n = document.querySelector('#over-card .res-xp');
			if (!n) return null;
			n.scrollIntoView({ block: 'center' });
			const b = n.getBoundingClientRect(), s = document.getElementById('screen-over').getBoundingClientRect();
			return { text: n.textContent, title: n.title, cut: n.scrollWidth > n.clientWidth + 1, inside: b.left >= s.left - 0.5 && b.right <= s.right + 0.5 };
		});
		await wait(200);
		await p.screenshot({ path: path.join(out, `${label}-results.png`) });
		await ctx.close();
		record.rows.push(row);
		console.log(label, JSON.stringify(row));
		assert.deepEqual(row.errors, [], `${label}: page errors`);
		assert.match(row.hud, /Затмение · опыт\u00a0×0,5\u00a0·\u00a0\d+\u00a0с/, `${label}: the peak tells its xp cut`);
		assert.match(row.toast, /сами тянутся к вам/, `${label}: the first-cool hint`);
		assert.ok(row.firstCool.cool > 0, `${label}: gems cooled`);
		assert.ok(row.hudLines <= 2, `${label}: the peak pill takes at most two lines`);
		assert.match(row.magnetCard.text, /остывшие кристаллы достаются раньше/, `${label}: the «Магнит» card`);
		assert.ok(row.resXp && /горячим \d+% · остывшим \d+% · остался в ночи \d+%/.test(row.resXp.text), `${label}: the xp line`);
		assert.equal(row.resXp.cut, false, `${label}: the xp line is not cut`);
		assert.ok(row.resXp.inside, `${label}: the xp line inside the card`);
	}
	console.log('PASS');
} finally {
	fs.writeFileSync(path.join(out, 'run.json'), JSON.stringify(record, null, 1) + '\n');
	await browser?.close();
	child.kill();
	await exit;
	fs.closeSync(log);
	fs.rmSync(runs, { recursive: true, force: true });
}
