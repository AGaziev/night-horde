// Issue #123 capture: pickups and gems on the ground, close-up and in a crowd, desktop 1280 and phone 320×568.
// Real server + real client, scripted scenes through IPC, no game code changes.
// Usage (Playwright is installed outside app/, never added to package.json):
//   PLAYWRIGHT_MODULE=/abs/path/node_modules/playwright/index.mjs \
//   [REVIEW_OUTPUT=qa-evidence/123/after] [REVIEW_PORT=34733] node pm/pickups-browser.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname;
const out = path.resolve(process.env.REVIEW_OUTPUT || path.join(root, 'qa-evidence/123/after'));
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.REVIEW_PORT || 34733), url = `http://127.0.0.1:${port}/`;
const seed = 123123;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'items-123-'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'items-123-wrapper-'));
const imp = (p) => JSON.stringify(path.join(root, p));

// Server wrapper: seeded Math.random, registry of started rooms, IPC scene commands.
const wrapper = `
let rng=${seed};Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
const {Room}=await import(${imp('app/server/game.js')});
const C=await import(${imp('app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.audit={skip:false};return v;};
setInterval(()=>{for(const r of rooms.values()){if(r.state!=='play')continue;
 for(const h of r.heroes.values()){if(h.st===0)h.hp=h.maxHp;if(r.audit.skip)for(let k=0;k<3&&h.offer;k++)r.handle(h.pid,{t:"skip"});}
}},15);
// Gems stay where they were laid: no magnet pulls, sweeps or collection while the frame is taken.
Room.prototype.updateGems=function(){};
const host=r=>[...r.heroes.values()][0];
const alive=r=>[...r.heroes.values()].filter(h=>h.st===0);
const pos=r=>[...r.heroes.values()].map(h=>({pid:h.pid,x:h.x,y:h.y,epoch:h.moveEpoch??0}));
function clear(r){r.enemies=[];r.hostile=[];r.projectiles=[];r.gems=[];r.items=[];r.traps=[];r.puddles=[];r.orbs=[];r.steams=[];r.banners=[];
 for(const h of r.heroes.values()){h.weapons=new Map();r.recalcMods(h);}}
function calm(r){r.spawn=()=>{};r.events.next=Infinity;r.nextEliteT=r.nextInvasionT=Infinity;r.peaks=[];r.bossIdx=r.bossAt.length;r.nextCaravanTry=Infinity;r.audit.skip=true;clear(r);}
function tp(r,pid,x,y){const h=r.heroes.get(pid);h.moveEpoch=(h.moveEpoch??0)+1;h.x=x;h.y=y;h.lastPosT=r.time;return h.moveEpoch;}
function gem(r,x,y,xp,gold){r.gems.push({id:r.nextId++,x,y,xp,gold,pull:null});}
function arm(h,list){h.weapons=new Map(list.map(id=>[id,{lvl:C.weaponMaxLevel?.(id)??1,t:0}]));}
// Pickups are laid away from heroes so nobody collects them; the hero stands at (0,0) relative to the sheet.
const scenes={
 calm(r){calm(r);return{}},
 tp(r,m){const epochs={};for(const [pid,x,y] of m.to)epochs[pid]=tp(r,pid,x,y);return{epochs}},
 items(r,m){clear(r);const h=(m.pid&&r.heroes.get(m.pid))||host(r);C.ITEM_TYPES.forEach((t,i)=>r.dropItem(t,h.x+(i-3.5)*56,h.y-90));
  [1,3,8,20,60,150].forEach((xp,i)=>gem(r,h.x+(i-3)*56,h.y+90,xp,false));gem(r,h.x+(6-3)*56+56,h.y+90,20,true);return{items:C.ITEM_TYPES}},
 crowd(r,m){clear(r);const hs=[...r.heroes.values()];const sets=[['knives','bolt','orbit','lightning','sickle'],['frost','flask','aura','bomb','lantern']];
  hs.forEach((h,i)=>{arm(h,sets[i%sets.length]);r.recalcMods(h);});
  const h=hs[0],types=['ghoul','ghoul','skel','skel','bat','bat','wisp','brute','spitter','bloater'];
  for(let i=0;i<m.n;i++){const a=i*2.399963,d=170+(i*37)%420;const e=r.spawnEnemy(types[i%types.length],alive(r),1,[h.x+Math.cos(a)*d,h.y+Math.sin(a)*d]);e.hp=e.maxHp=5e4;}
  const b=r.spawnEnemy('gunner',alive(r),1,[h.x+330,h.y-160]);b.hp=b.maxHp=1e7;r.makeElite(alive(r));r.makeElite(alive(r));
  // Rewards inside the crowd: every pickup twice on two rings, gems of all tiers in between.
  C.ITEM_TYPES.forEach((t,i)=>{for(const [d,o] of [[95,0],[175,0.39]]){const a=i/C.ITEM_TYPES.length*6.283+o;r.dropItem(t,h.x+Math.cos(a)*d*1.25,h.y+Math.sin(a)*d);}});
  for(let i=0;i<m.gems;i++){const a=i*2.399963+0.7,d=70+(i*53)%260;gem(r,h.x+Math.cos(a)*d*1.3,h.y+Math.sin(a)*d,[1,4,20,4][i%4],i%4===3);}
  return{enemies:r.enemies.length,items:r.items.length,gems:r.gems.length}},
};
process.on('message',m=>{const r=rooms.get(m.code);let res={};try{res=r?scenes[m.cmd](r,m):{error:'no room'};}catch(e){res={error:String(e&&e.stack||e)};}
 process.send({request:m.request,...res,time:r?.time,heroes:r?pos(r):[]});});
await import(${imp('app/server/server.js')});
`;
fs.writeFileSync(path.join(work, 'wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(work, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(work, 'wrapper.mjs')], {
	cwd: path.join(root, 'app'),
	env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs },
	stdio: ['ignore', log, log, 'ipc'],
});
const exit = once(child, 'exit');
let request = 0;
function ipc(cmd, code, extra = {}) {
	const id = ++request;
	return new Promise((resolve, reject) => {
		const t = setTimeout(() => reject(new Error('ipc timeout ' + cmd)), 10000);
		const l = (m) => { if (m.request === id) { clearTimeout(t); child.off('message', l); if (m.error) reject(new Error(cmd + ': ' + m.error)); else resolve(m); } };
		child.on('message', l);
		child.send({ request: id, cmd, code, ...extra });
	});
}

const record = { sha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), node: process.version, seed, at: new Date().toISOString(), shots: [], scenes: {}, errors: [] };
let browser;
async function shot(page, name, opts = {}) {
	const file = path.join(out, name + '.png');
	await page.screenshot({ path: file, clip: opts.clip, scale: 'css' });
	const meta = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: window.__nh?.renderer?.dpr ?? devicePixelRatio, zoom: window.__nh?.renderer?.zoom ?? null, lite: window.__nh?.game?.visual?.effects ?? null, sprites: !!window.__nh?.renderer?.sprites?.get?.('item_chest') }));
	record.shots.push({ name, ...meta });
	console.log('shot', name, JSON.stringify(meta));
}
const hideHud = (page, hide) => page.evaluate((hide) => {
	for (const s of ['#hud', '.fx-layer', '#minimap', '.minimap', '#toasts', '.fx-minimap', '.net-badge', '#net']) for (const e of document.querySelectorAll(s)) e.style.visibility = hide ? 'hidden' : '';
}, hide);
const setZoom = (page, z) => page.evaluate((z) => { const r = __nh.renderer; if (z) r.baseZoom = z; else r.resize(); }, z);
const setLite = (page, lite) => page.evaluate((lite) => __nh.game.setVisual({ ...__nh.game.visual, effects: lite ? 'lite' : 'full' }), lite);
async function teleport(code, to) {
	const res = await ipc('tp', code, { to: to.map(([p, x, y]) => [p.pid, x, y]) });
	for (const [p, x, y] of to) await p.page.evaluate(({ e, x, y }) => { const g = __nh.game; g.moveEpoch = e; g.local.x = x; g.local.y = y; g.pendingPositions?.clear?.(); }, { e: res.epochs[p.pid], x, y });
	await wait(500);
}

async function open(c, blockSprites) {
	const ctx = await browser.newContext({ viewport: c.vp, deviceScaleFactor: c.dpr, isMobile: !!c.mobile, hasTouch: !!c.mobile });
	c.page = await ctx.newPage();
	c.page.on('pageerror', (e) => record.errors.push(c.name + ': ' + e.message));
	if (blockSprites) await c.page.route('**/sprites/*', (r) => r.abort());
	await c.page.goto(url + '?unlockall=1');
	await c.page.fill('#menu-name', c.name);
}

try {
	for (let i = 0; i < 200; i++) { if (await fetch(url + 'health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	const clients = [
		{ name: 'Хост', vp: { width: 1280, height: 800 }, dpr: 2 },
		{ name: 'Телефон', vp: { width: 320, height: 568 }, dpr: 2, mobile: true },
	];
	for (const c of clients) await open(c, false);
	const [hostC, phoneC] = clients, host = hostC.page, phone = phoneC.page;
	await host.click('#menu-create');
	await host.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code = (await host.textContent('#lobby-code')).trim();
	await phone.fill('#menu-code', code); await phone.click('#menu-join');
	await host.waitForFunction(() => __nh.state.lobby?.players?.length === 2);
	await phone.click('#lobby-ready');
	await wait(500);
	await host.click('#lobby-start');
	for (const c of clients) await c.page.waitForFunction(() => !document.getElementById('hud').hidden && window.__nh.renderer.sprites.ready, null, { timeout: 20000 });
	for (const c of clients) c.pid = await c.page.evaluate(() => __nh.game.me);
	for (const c of clients) await c.page.evaluate((v) => __nh.renderer.dprCtl.lock(v), c.mobile ? 1.5 : 2);
	await wait(1500);
	const base = await ipc('calm', code);
	const hb = base.heroes.find((h) => h.pid === hostC.pid);
	const X = Math.round(hb.x), Y = Math.round(hb.y);

	// 1. Close-up of every pickup and gem tier, the phone stands far away.
	await teleport(code, [[hostC, X, Y], [phoneC, X + 5000, Y]]);
	record.scenes.items = await ipc('items', code);
	await setZoom(host, 2); await hideHud(host, true); await wait(900);
	await shot(host, 'items-z2-desktop', { clip: { x: 140, y: 150, width: 1000, height: 500 } });
	await hideHud(host, false); await setZoom(host, 0);
	// The same sheet at the normal phone zoom.
	await teleport(code, [[hostC, X - 5000, Y], [phoneC, X, Y]]);
	record.scenes.itemsPhone = await ipc('items', code, { pid: phoneC.pid });
	await hideHud(phone, true); await wait(900);
	await shot(phone, 'items-phone');
	await hideHud(phone, false);

	// 2. Rewards inside a crowd of 300 enemies, full and lite, desktop and phone.
	await teleport(code, [[hostC, X, Y], [phoneC, X + 40, Y + 30]]);
	record.scenes.crowd = await ipc('crowd', code, { n: 300, gems: 140 });
	await wait(2200);
	for (const p of [host, phone]) await p.evaluate(() => { document.getElementById('toasts').style.visibility = 'hidden'; });
	await shot(host, 'crowd-full-desktop');
	await shot(phone, 'crowd-full-phone');
	// Cost of the gem layer on this frame: pixel strips against the vector diamonds (sprites hidden), 300 passes each.
	// Headless Chromium rasterises in software, so the numbers are an upper bound for a GPU canvas.
	record.gemCost = await host.evaluate(() => {
		const r = __nh.renderer, g = __nh.game, ctx = r.ctx, sp = r.sprites;
		const run = () => { const t0 = performance.now(); for (let k = 0; k < 300; k++) r.drawGems(ctx, g.view, 1 + k / 60); return (performance.now() - t0) / 300; };
		const gems = g.view.b.g.length / 4;
		run();
		const sprite = run();
		r.sprites = { get: () => null };
		run();
		const vector = run();
		r.sprites = sp;
		// Scale: the enemy layer of the same frame, also one sprite per body.
		const t0 = performance.now();
		for (let k = 0; k < 30; k++) r.drawEnemies(ctx, g.view, 1 + k / 60);
		const enemyMs = (performance.now() - t0) / 30;
		return { gems, spriteMs: +sprite.toFixed(3), vectorMs: +vector.toFixed(3), enemyMs: +enemyMs.toFixed(3) };
	});
	console.log('gem layer', JSON.stringify(record.gemCost));
	for (const p of [host, phone]) await setLite(p, true);
	await wait(1200);
	await shot(host, 'crowd-lite-desktop');
	await shot(phone, 'crowd-lite-phone');
	for (const p of [host, phone]) await setLite(p, false);
	for (const c of clients) await c.page.context().close();

	// 3. Fallback: the sprite atlas fails to load, pickups keep their vector look.
	const fc = { name: 'Фолбэк', vp: { width: 1280, height: 800 }, dpr: 2 };
	await open(fc, true);
	await fc.page.click('#menu-create');
	await fc.page.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const fcode = (await fc.page.textContent('#lobby-code')).trim();
	await fc.page.click('#lobby-start');
	await fc.page.waitForFunction(() => !document.getElementById('hud').hidden);
	record.fallbackReady = await fc.page.evaluate(() => __nh.renderer.sprites.ready);
	await fc.page.evaluate(() => __nh.renderer.dprCtl.lock(2));
	await ipc('calm', fcode);
	await wait(500);
	record.scenes.fallback = await ipc('items', fcode);
	await setZoom(fc.page, 2); await hideHud(fc.page, true); await wait(900);
	await shot(fc.page, 'fallback-items-z2', { clip: { x: 140, y: 150, width: 1000, height: 500 } });
	await fc.page.context().close();
	assert.deepEqual(record.errors, [], 'page errors');
	console.log('PASS', record.shots.length, 'shots');
} finally {
	fs.writeFileSync(path.join(out, 'run.json'), JSON.stringify(record, null, 1) + '\n');
	await browser?.close();
	child.kill();
	await exit;
	fs.closeSync(log);
	fs.rmSync(runs, { recursive: true, force: true });
}
