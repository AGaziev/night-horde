// Issue #481 capture: no gem flies to the hero. The hero walks through a field of gems — each one goes out where it lay;
// «Зов углей» clears the field with a wave from the hero; cooled gems lie still. Desktop 1280×800 and phone 320×568.
// Every snapshot the page receives is checked: a gem id never changes its position.
// Real server + real client, scripted scenes through IPC, no game code changes.
// Usage (Playwright is installed outside app/, never added to package.json):
//   PLAYWRIGHT_MODULE=/abs/path/node_modules/playwright/index.mjs \
//   [REVIEW_OUTPUT=qa-evidence/481] [PORT=34781] node pm/gem-still-browser.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname;
const out = path.resolve(process.env.REVIEW_OUTPUT || path.join(root, 'qa-evidence/481'));
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 34781), url = 'http://127.0.0.1:' + port;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'gem-still-'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'gem-still-wrapper-'));
const imp = (p) => JSON.stringify(path.join(root, p));
// Hooks: «calm» stops spawns, events and offers and keeps the hero alive; «field» lays hot gems in a band to the right
// of the hero (and a few cooled ones behind him); «magnet» drops «Зов углей» under the hero and a fresh field around.
const wrapper = `const {Room}=await import(${imp('app/server/game.js')});const C=await import(${imp('app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);return v;};
Room.prototype.hurtPlayer=function(){};
const host=r=>[...r.heroes.values()][0];
const gem=(r,x,y,xp,born,gold=false)=>r.gems.push({id:r.nextId++,x,y,xp,gold,claim:null,born,cool:false,base:xp});
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request,error:'no room'});const h=host(r);let res={};
if(m.cmd==='calm'){r.spawn=()=>{};r.events.next=Infinity;r.nextEliteT=r.nextInvasionT=Infinity;r.nextCaravanTry=Infinity;r.bossIdx=r.bossAt.length;
 r.peaks=[];r.enemies=[];r.items=[];r.gems=[];h.offer=null;h.queue=0;Room.prototype.grantOffer=function(){};}
if(m.cmd==='field'){r.gems=[];for(let i=0;i<110;i++){const x=h.x+70+(i*37)%560,y=h.y-150+((i*53)%300);gem(r,x,y,[1,4,20,4][i%4],r.time,i%23===22);}
 const old=r.time-C.GEM_COOL.after-1;for(let i=0;i<8;i++)gem(r,h.x-420-i*60,h.y-120+i*35,4,old);res={gems:r.gems.length};}
if(m.cmd==='magnet'){r.gems=[];for(let i=0;i<120;i++){const a=i*2.399963,d=140+(i*61)%420;gem(r,h.x+Math.cos(a)*d*1.4,h.y+Math.sin(a)*d,[1,4,20,4][i%4],r.time);}
 r.dropItem('magnet',h.x,h.y);res={gems:r.gems.length};}
if(m.cmd==='peek'){res={gems:r.gems.length,cool:r.gems.filter(g=>g.cool).length,hero:[h.x,h.y]};}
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
// In the page: every snapshot's gems by id; a gem seen at two different spots is a moving gem.
const watch = () => {
	const seen = new Map();
	window.__gemWatch = { moved: 0, gone: 0, snaps: 0, pops: 0 };
	const push = __nh.game.snaps.push;
	__nh.game.snaps.push = function (...items) {
		for (const s of items) {
			const w = window.__gemWatch, now = new Set();
			w.snaps++;
			for (let i = 0; i + 4 <= s.g.length; i += 4) {
				const id = s.g[i], at = s.g[i + 1] + ',' + s.g[i + 2];
				now.add(id);
				if (seen.has(id) && seen.get(id) !== at) w.moved++;
				seen.set(id, at);
			}
			for (const id of seen.keys()) if (!now.has(id)) { seen.delete(id); w.gone++; }
		}
		const v = push.apply(this, items);
		window.__gemWatch.pops = Math.max(window.__gemWatch.pops, __nh.game.gemPops.length);
		return v;
	};
};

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
		await p.evaluate(watch);
		// 1. A band of hot gems ahead, a few cooled ones behind; the hero walks into the band.
		row.field = await ipc('field', code);
		await wait(700);
		await p.screenshot({ path: path.join(out, `${label}-1-field.png`) });
		if (label === 'desktop') {
			await p.keyboard.down('KeyD');
			await wait(650);
			await p.screenshot({ path: path.join(out, `${label}-2-walk.png`) });
			await wait(250);
			await p.evaluate(() => { __nh.renderer.baseZoom = 2; for (const s of ['#hud', '#toasts']) document.querySelector(s).style.visibility = 'hidden'; });
			await wait(120);
			await p.screenshot({ path: path.join(out, `${label}-3-walk-z2.png`) });
			await p.evaluate(() => { __nh.renderer.resize(); for (const s of ['#hud', '#toasts']) document.querySelector(s).style.visibility = ''; });
			await wait(1400);
			await p.keyboard.up('KeyD');
		} else {
			await wait(2400);
		}
		row.afterWalk = await ipc('peek', code);
		// 2. «Зов углей»: every gem on the map goes out where it lies; a wave runs out from the hero.
		row.magnet = await ipc('magnet', code);
		await wait(450);
		await p.screenshot({ path: path.join(out, `${label}-4-call.png`) });
		await wait(1200);
		row.afterCall = await ipc('peek', code);
		row.watch = await p.evaluate(() => window.__gemWatch);
		await p.screenshot({ path: path.join(out, `${label}-5-after.png`) });
		await ctx.close();
		record.rows.push(row);
		console.log(label, JSON.stringify(row));
		assert.deepEqual(row.errors, [], `${label}: page errors`);
		assert.equal(row.watch.moved, 0, `${label}: no gem changed its spot between snapshots`);
		assert.ok(row.watch.gone > 0 && row.watch.pops > 0, `${label}: gems were taken and went out`);
		if (label === 'desktop') assert.ok(row.afterWalk.gems < row.field.gems, `${label}: walking takes gems`);
		assert.equal(row.afterCall.gems, 0, `${label}: «Зов углей» took the whole field`);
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
