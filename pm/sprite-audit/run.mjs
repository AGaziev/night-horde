// Sprite audit capture for Issue #32: real server + real client, scripted scenes, no game code changes.
// Usage (Playwright is installed outside app/, never added to package.json):
//   PLAYWRIGHT_MODULE=/abs/path/node_modules/playwright/index.mjs \
//   [REVIEW_OUTPUT=pm/sprite-audit] [REVIEW_PORT=34732] node pm/sprite-audit/run.mjs
// Chromium runs headless with --mute-audio. Writes PNG frames, assets.json and run.json into REVIEW_OUTPUT.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../../', import.meta.url).pathname;
const out = path.resolve(process.env.REVIEW_OUTPUT || new URL('./', import.meta.url).pathname);
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.REVIEW_PORT || 34732), url = `http://127.0.0.1:${port}/`;
const seed = 32032;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'sprite-audit-'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sprite-audit-wrapper-'));
const imp = (p) => JSON.stringify(path.join(root, p));

// Server wrapper: seeded Math.random, registry of started rooms, IPC scene commands.
const wrapper = `
let rng=${seed};Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
const {Room}=await import(${imp('app/server/game.js')});
const C=await import(${imp('app/public/shared/content.js')});
const {updateOutposts}=await import(${imp('app/server/outposts.js')});
const {updateCaravan}=await import(${imp('app/server/caravans.js')});
const rooms=new Map(),start=Room.prototype.start;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.audit={pins:[],skip:false,heal:true};return v;};
setInterval(()=>{for(const r of rooms.values()){if(r.state!=='play')continue;
 for(const h of r.heroes.values()){if(r.audit.heal&&h.st===0)h.hp=h.maxHp;// Skipping grants XP and can open the next offer at once: bounded per pass, never a while loop.
 if(r.audit.skip)for(let k=0;k<3&&h.offer;k++)r.handle(h.pid,{t:"skip"});}
 for(const p of r.audit.pins){if(p.e.dead)continue;p.e.x=p.x;p.e.y=p.y;p.e.shotT=1e9;}}},15);
const host=r=>[...r.heroes.values()][0];
const alive=r=>[...r.heroes.values()].filter(h=>h.st===0);
const pos=r=>[...r.heroes.values()].map(h=>({pid:h.pid,x:h.x,y:h.y,hero:h.hero,epoch:h.moveEpoch??0}));
function clear(r){r.enemies=[];r.hostile=[];r.projectiles=[];r.gems=[];r.items=[];r.traps=[];r.puddles=[];r.audit.pins=[];r.orbs=[];r.steams=[];r.banners=[];
 for(const h of r.heroes.values()){h.weapons=new Map();r.recalcMods(h);}}
function calm(r){r.spawn=()=>{};r.events.next=Infinity;r.nextEliteT=r.nextInvasionT=Infinity;r.peaks=[];r.bossIdx=r.bossAt.length;r.nextCaravanTry=Infinity;r.audit.skip=true;clear(r);}
function tp(r,pid,x,y){const h=r.heroes.get(pid);h.moveEpoch=(h.moveEpoch??0)+1;h.x=x;h.y=y;h.lastPosT=r.time;return h.moveEpoch;}
function pin(r,type,x,y,mut){const e=r.spawnEnemy(type,alive(r),1,[x,y]);e.hp=e.maxHp=1e7;e.speed=0;mut?.(e);r.audit.pins.push({e,x,y});return e;}
function arm(h,list){h.weapons=new Map(list.map(id=>[id,{lvl:C.weaponMaxLevel?.(id)??1,t:0}]));}
const scenes={
 calm(r){calm(r);return{}},
 natural(r){return{}},
 offer(r,m){for(const h of r.heroes.values())if(m.pids.includes(h.pid)){h.xp=C.xpForNext(h.level,r.heroes.size)-0.01;r.gems.push({id:r.nextId++,x:h.x,y:h.y,xp:5,gold:false,pull:null});}return{}},
 tp(r,m){const epochs={};for(const [pid,x,y] of m.to)epochs[pid]=tp(r,pid,x,y);return{epochs}},
 bestiary(r,m){clear(r);const h=host(r);const small=['bat','ghoul','wisp','skel','spitter','bloater','goldshade','brute','sniper','shield'];
  small.forEach((t,i)=>pin(r,t,h.x+(i%5-2)*105,h.y+(i<5?-95:105)));return{}},
 elites(r){clear(r);const h=host(r);const list=['ghoul','skel','brute','spitter','bat'];
  list.forEach((t,i)=>pin(r,t,h.x+(i-2)*110,h.y-95,e=>r.setElite(e,C.ELITE_AFFIXES[i%C.ELITE_AFFIXES.length].id)));
  list.forEach((t,i)=>pin(r,t,h.x+(i-2)*110,h.y+105,e=>{e.frozenT=r.time+999;}));return{affixes:C.ELITE_AFFIXES.map(a=>a.id)}},
 bosses(r){clear(r);const h=host(r);['boss','brood','ram','gunner','twin','twinhalf'].forEach((t,i)=>pin(r,t,h.x+(i%3-1)*260,h.y+(i<3?-170:190)));return{}},
 // One trap of every kind in a row (kind 0 snare, 1 armed mine, 2 mine recharging, 3 knife spike, 4 wolf pit) and a
 // Растяжка pair linked by a wire. Weapon timers are parked so nothing else is laid.
 traps(r){clear(r);const h=host(r),L=(id)=>C.weaponLevel(id,1);
  h.weapons=new Map([['tripwire',{lvl:1,t:1e9,tt:1e9,wt:1e9}]]);r.recalcMods(h);
  const lay=(kind,dx,dy,o={})=>{r.layTrap(h,{kind,x:h.x+dx,y:h.y+dy,dmg:0,uses:Infinity,...o});const t=r.traps.at(-1);t.armT=r.time-1;return t;};
  lay(0,-260,-80,{r:L('traps').radius,root:1});lay(1,-130,-80,{r:L('minefield').trigger,blastR:80});lay(1,0,-80,{r:L('minefield').trigger}).kind=2;
  lay(3,130,-80,{r:14});lay(4,260,-80,{r:L('pitfall').radius,blastR:80});
  lay(0,-110,90,{r:L('tripwire').radius});lay(0,90,90,{r:L('tripwire').radius});
  return{kinds:r.traps.map(t=>t.kind)}},
 // Enemies standing in a snare and a wolf pit: the root marker is what players see on a caught enemy.
 trapsCatch(r){const h=host(r);for(const [dx,dy] of [[-260,-80],[260,-80],[-110,90]]){const e=pin(r,'ghoul',h.x+dx,h.y+dy-2);e.rootT=r.time+999;}return{}},
 items(r){clear(r);const h=host(r);C.ITEM_TYPES.forEach((t,i)=>r.dropItem(t,h.x+(i-3.5)*78,h.y-110));
  [1,3,8,20,60,150].forEach((xp,i)=>r.gems.push({id:r.nextId++,x:h.x+(i-2.5)*70,y:h.y+120,xp,gold:false,pull:null}));
  r.gems.push({id:r.nextId++,x:h.x+260,y:h.y+120,xp:20,gold:true,pull:null});return{items:C.ITEM_TYPES}},
 props(r){clear(r);const near={};for(let tx=-12;tx<=12;tx++)for(let ty=-12;ty<=12;ty++){const b=C.breakableAt(tx,ty);if(!b)continue;
  const d=Math.hypot(b.x,b.y);if(!near[b.kind]||d<near[b.kind].d)near[b.kind]={d,x:b.x,y:b.y,kind:b.kind};}return{props:Object.values(near)}},
 outpost(r){clear(r);r.time=Math.ceil(r.runLength*0.68);updateOutposts(r,alive(r));const p=r.outposts?.posts?.[0];return{post:p?{x:p.x,y:p.y}:null,posts:r.outposts?.posts?.length??0}},
 caravan(r){clear(r);r.time=Math.ceil(r.runLength*0.4);r.nextCaravanTry=0;for(let i=0;i<3&&!r.caravan;i++)updateCaravan(r,alive(r),1/30);r.nextCaravanTry=Infinity;
  const c=r.caravan;return{caravan:c?{x:c.x,y:c.y,status:c.status}:null}},
 crowd(r,m){clear(r);const hs=[...r.heroes.values()];
  const sets=[['knives','bolt','orbit','lightning','sickle'],['frost','flask','aura','bomb','lantern'],['whip','spear','ward','prism','anchor'],['traps','trail','tuning','frost','bolt']];
  hs.forEach((h,i)=>{arm(h,sets[i%sets.length]);r.recalcMods(h);});
  const h=hs[0],types=['ghoul','ghoul','skel','skel','bat','bat','wisp','brute','spitter','bloater'];
  for(let i=0;i<m.n;i++){const a=i*2.399963,d=170+(i*37)%420;const e=r.spawnEnemy(types[i%types.length],alive(r),1,[h.x+Math.cos(a)*d,h.y+Math.sin(a)*d]);e.hp=e.maxHp=5e4;}
  for(const [t,k] of [['sniper',2],['shield',3]])for(let i=0;i<k;i++){const a=i*2.1+1,e=r.spawnEnemy(t,alive(r),1,[h.x+Math.cos(a)*380,h.y+Math.sin(a)*300]);e.hp=e.maxHp=5e4;}
  const b=r.spawnEnemy('gunner',alive(r),1,[h.x+330,h.y-160]);b.hp=b.maxHp=1e7;
  r.makeElite(alive(r));r.makeElite(alive(r));return{enemies:r.enemies.length}},
 finish(r){clear(r);r.audit.heal=false;r.finish(false);return{}},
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
const shots = [];
let browser;
async function shot(page, name, opts = {}) {
	const file = path.join(out, name + '.png');
	if (opts.locator) await page.locator(opts.locator).screenshot({ path: file, scale: 'css' });
	else await page.screenshot({ path: file, fullPage: !!opts.fullPage, clip: opts.clip, scale: opts.device ? 'device' : 'css' });
	const meta = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: window.__nh?.renderer?.dpr ?? devicePixelRatio, zoom: window.__nh?.renderer?.zoom ?? null, lite: window.__nh?.game?.visual?.effects ?? null }));
	record.shots.push({ name, ...meta, note: opts.note || '' });
	console.log('shot', name, JSON.stringify(meta));
}
const hideHud = (page, hide) => page.evaluate((hide) => {
	// Telegraphs of the previous scene's bosses would otherwise linger client-side until they expire.
	if (hide && Array.isArray(window.__nh?.game?.warns)) window.__nh.game.warns.length = 0;
	for (const s of ['#hud', '.fx-layer', '#minimap', '.minimap', '#toasts', '.fx-minimap', '.net-badge', '#net']) for (const e of document.querySelectorAll(s)) e.style.visibility = hide ? 'hidden' : '';
}, hide);
const setZoom = (page, z) => page.evaluate((z) => { const r = __nh.renderer; if (z) r.baseZoom = z; else r.resize(); }, z);
async function teleport(code, pages, to) {
	const res = await ipc('tp', code, { to: to.map(([p, x, y]) => [p.pid, x, y]) });
	for (const [p, x, y] of to) await p.page.evaluate(({ e, x, y }) => { const g = __nh.game; g.moveEpoch = e; g.local.x = x; g.local.y = y; g.pendingPositions?.clear?.(); }, { e: res.epochs[p.pid], x, y });
	await wait(500);
}

try {
	for (let i = 0; i < 200; i++) { if (await fetch(url + 'health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	const clients = [
		{ name: 'Хост', hero: 'ranger', vp: { width: 1280, height: 800 }, dpr: 2 },
		{ name: 'Телефон', hero: 'witch', vp: { width: 390, height: 844 }, dpr: 3, mobile: true },
		{ name: 'Кузнец', hero: 'smith', vp: { width: 1024, height: 700 }, dpr: 1 },
		{ name: 'Буря', hero: 'stormcaller', vp: { width: 1024, height: 700 }, dpr: 1 },
	];
	for (const c of clients) {
		const ctx = await browser.newContext({ viewport: c.vp, deviceScaleFactor: c.dpr, isMobile: !!c.mobile, hasTouch: !!c.mobile });
		c.page = await ctx.newPage();
		c.page.on('pageerror', (e) => record.errors.push(c.name + ': ' + e.message));
		await c.page.goto(url + '?unlockall=1');
		await c.page.fill('#menu-name', c.name);
	}
	const [hostC, phoneC] = clients, host = hostC.page, phone = phoneC.page;
	await host.click('#menu-create');
	await host.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code = (await host.textContent('#lobby-code')).trim();
	for (const c of clients.slice(1)) { await c.page.fill('#menu-code', code); await c.page.click('#menu-join'); }
	await host.waitForFunction(() => __nh.state.lobby?.players?.length === 4);
	const heroIds = await host.evaluate(async () => Object.keys((await import('/shared/content.js')).HEROES));
	for (const c of clients) { await c.page.locator('#lobby-heroes .hero-card').nth(heroIds.indexOf(c.hero)).click(); await wait(150); }
	for (const c of clients.slice(1)) await c.page.click('#lobby-ready');
	await wait(1500);
	await shot(host, 'lobby-desktop');
	await shot(host, 'lobby-heroes-desktop', { locator: '#lobby-heroes' });
	await shot(phone, 'lobby-mobile');
	await shot(phone, 'lobby-mobile-full', { fullPage: true });
	await host.click('#lobby-start');
	for (const c of clients) await c.page.waitForFunction(() => !document.getElementById('hud').hidden && window.__nh.renderer.sprites.ready, null, { timeout: 20000 });
	const pids = await Promise.all(clients.map((c) => c.page.evaluate(() => __nh.game.me)));
	clients.forEach((c, i) => { c.pid = pids[i]; });
	// Adaptive DPR drops under headless load; lock it to what a player normally gets (touch starts at 1.5).
	for (const c of clients) await c.page.evaluate((v) => __nh.renderer.dprCtl.lock(v), c.mobile ? 1.5 : Math.min(2, c.dpr));
	record.dpr = await Promise.all(clients.map((c) => c.page.evaluate(() => __nh.renderer.dpr)));

	// 1. Natural opening: real spawns, the host walks for walk frames, the others stand.
	await ipc('natural', code);
	await host.keyboard.down('KeyD'); await wait(1800); await host.keyboard.up('KeyD');
	await wait(9000);
	await shot(host, 'battle-start-desktop');
	await shot(phone, 'battle-start-mobile');

	// 2. Level-up cards (icons of weapons and artifacts) on desktop and phone.
	await ipc('offer', code, { pids: [hostC.pid, phoneC.pid] });
	await host.locator('#levelup').waitFor({ state: 'visible', timeout: 10000 });
	await phone.locator('#levelup').waitFor({ state: 'visible', timeout: 10000 });
	await wait(500);
	await shot(host, 'cards-desktop');
	await shot(phone, 'cards-mobile');
	await host.keyboard.press('Digit1'); await phone.keyboard.press('Digit1');
	await wait(300);

	// 3. Scripted scenes on a calm map. Allies are moved away so they do not cover the sheet.
	await ipc('calm', code);
	const away = clients.slice(1).map((c, i) => [c, 6000 + i * 400, 6000]);
	const me = await ipc('natural', code);
	const h0 = me.heroes.find((h) => h.pid === hostC.pid);
	await teleport(code, clients, [...away, [hostC, Math.round(h0.x), Math.round(h0.y)]]);
	const scene = async (cmd, name, zoom, extra = {}, settle = 900) => {
		record.scenes[cmd] = await ipc(cmd, code, extra);
		await setZoom(host, zoom);
		await hideHud(host, true);
		await wait(settle);
		await shot(host, name, { note: cmd });
		await hideHud(host, false);
	};
	await scene('bestiary', 'enemies-z2', 2);
	// Real on-screen pixel density at the normal desktop zoom (1.1) and DPR 2: device pixels, no rescaling.
	await setZoom(host, 0); await hideHud(host, true); await wait(400);
	await shot(host, 'density-z11-dpr2', { clip: { x: 400, y: 250, width: 480, height: 300 }, device: true });
	await hideHud(host, false);
	await scene('elites', 'elites-frozen-z2', 2);
	await scene('bosses', 'bosses-z1', 1.1);
	await scene('traps', 'traps-z2', 2, {}, 900);
	await scene('trapsCatch', 'traps-catch-z2', 2, {}, 900);
	await scene('items', 'items-z2', 2);
	// Destructible props: one close-up per kind (tomb, barrel, lamp) next to the pixel-art decor around it.
	const props = await ipc('props', code);
	record.scenes.props = props.props;
	for (const p of props.props) {
		await teleport(code, clients, [[hostC, p.x - 70, p.y + 40]]);
		await setZoom(host, 2.5);
		await hideHud(host, true); await wait(700);
		await shot(host, 'prop-' + p.kind + '-z25', { clip: { x: 340, y: 200, width: 600, height: 400 } });
		await hideHud(host, false);
	}
	const caravan = await ipc('caravan', code);
	record.scenes.caravan = caravan;
	if (caravan.caravan) {
		await teleport(code, clients, [[hostC, Math.round(caravan.caravan.x - 160), Math.round(caravan.caravan.y + 120)]]);
		await setZoom(host, 1.4); await wait(1500);
		await hideHud(host, true);
		await shot(host, 'caravan-z14');
		await hideHud(host, false);
	}
	const outpost = await ipc('outpost', code);
	record.scenes.outpost = outpost;
	if (outpost.post) {
		await teleport(code, clients, [[hostC, outpost.post.x, outpost.post.y + 120]]);
		await setZoom(host, 1.4); await wait(4500);
		await hideHud(host, true);
		await shot(host, 'outpost-z14');
		await hideHud(host, false);
	}
	await setZoom(host, 0);

	// 4. Crowd: all four heroes together, ~300 enemies, a boss and elites; full and lite effects, desktop and phone.
	const base = await ipc('natural', code);
	const hb = base.heroes.find((h) => h.pid === hostC.pid);
	await teleport(code, clients, clients.map((c, i) => [c, Math.round(hb.x + [0, 70, -60, 20][i]), Math.round(hb.y + [0, 30, 40, -70][i])]));
	record.scenes.crowd = await ipc('crowd', code, { n: 300 });
	await wait(2200);
	for (const c of [host, phone]) await c.evaluate(() => { document.getElementById('toasts').style.visibility = 'hidden'; });
	await shot(host, 'crowd-full-desktop');
	await shot(phone, 'crowd-full-mobile');
	await shot(host, 'hud-desktop', { clip: { x: 0, y: 0, width: 1280, height: 140 } });
	for (const c of [host, phone]) await c.evaluate(() => __nh.game.setVisual({ ...__nh.game.visual, effects: 'lite' }));
	await wait(1200);
	await shot(host, 'crowd-lite-desktop');
	await shot(phone, 'crowd-lite-mobile');
	for (const c of [host, phone]) await c.evaluate(() => __nh.game.setVisual({ ...__nh.game.visual, effects: 'full' }));

	for (const c of clients) await c.page.context().close();

	// 5. Results screen (icons of the build in the summary). A fresh two-player room: scripted time jumps above
	// make the run log of the first room unbounded, so it is not finished.
	const rc = [];
	for (const c of [clients[0], clients[1]]) {
		const ctx = await browser.newContext({ viewport: c.vp, deviceScaleFactor: c.dpr, isMobile: !!c.mobile, hasTouch: !!c.mobile });
		const page = await ctx.newPage();
		page.on('pageerror', (e) => record.errors.push('results ' + c.name + ': ' + e.message));
		await page.goto(url + '?unlockall=1');
		await page.fill('#menu-name', c.name);
		rc.push(page);
	}
	await rc[0].click('#menu-create');
	await rc[0].waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const rcode = (await rc[0].textContent('#lobby-code')).trim();
	await rc[1].fill('#menu-code', rcode); await rc[1].click('#menu-join');
	await rc[0].waitForFunction(() => __nh.state.lobby?.players?.length === 2);
	await rc[1].click('#lobby-ready'); await wait(500);
	await rc[0].click('#lobby-start');
	await rc[0].waitForFunction(() => !document.getElementById('hud').hidden);
	await wait(12000);
	await ipc('finish', rcode);
	for (const page of rc) await page.locator('#screen-over').waitFor({ state: 'visible', timeout: 10000 });
	await wait(800);
	await shot(rc[0], 'results-desktop', { fullPage: true });
	await shot(rc[1], 'results-mobile', { fullPage: true });
	for (const page of rc) await page.context().close();

	// 6. Fallback: the sprite atlas fails to load, the client draws its old vector bodies.
	const fctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
	const fp = await fctx.newPage();
	fp.on('pageerror', (e) => record.errors.push('fallback: ' + e.message));
	await fp.route('**/sprites/*.{png,webp}', (r) => r.abort());
	await fp.goto(url + '?unlockall=1');
	await fp.fill('#menu-name', 'Фолбэк');
	await fp.click('#menu-create');
	await fp.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const fcode = (await fp.textContent('#lobby-code')).trim();
	await shot(fp, 'fallback-lobby-heroes', { locator: '#lobby-heroes' });
	await fp.click('#lobby-start');
	await fp.waitForFunction(() => !document.getElementById('hud').hidden);
	record.fallbackReady = await fp.evaluate(() => __nh.renderer.sprites.ready);
	await fp.evaluate(() => __nh.renderer.dprCtl.lock(2));
	await ipc('calm', fcode);
	await setZoom(fp, 2);
	await scenesOn(fp, fcode);
	await fctx.close();

	// 7. Raw asset sheet and per-file numbers, computed in the browser from the shipped sheets.
	const sctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
	const sp = await sctx.newPage();
	await sp.goto(url + 'sprites/manifest.json');
	const sheet = await sp.evaluate(async () => {
		const manifest = await (await fetch('/sprites/manifest.json')).json();
		const load = (f) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = '/sprites/' + f; });
		const rows = [], imgs = {};
		for (const [id, m] of Object.entries(manifest)) {
			const img = await load(m.file); imgs[id] = img;
			const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d');
			x.drawImage(img, 0, 0);
			const d = x.getImageData(0, 0, img.width, img.height).data;
			const colors = new Set(); let semi = 0, opaque = 0;
			for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; opaque++; if (d[i + 3] < 255) semi++; colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); }
			rows.push({ id, file: m.file, w: img.width, h: img.height, cell: m.cell, frames: m.frames, fps: m.fps, anchor: m.anchor, bodyRadius: m.bodyRadius, attackFrames: m.attackFrames ?? null, mask: m.mask ?? null, colors: colors.size, semiAlpha: semi, stripOk: img.width === m.cell[0] * m.frames && img.height === m.cell[1] });
		}
		// Contact sheet: every strip at 2x nearest-neighbour on the ground tile, labelled.
		const S = 2, pad = 10, W = 2600;
		let x = pad, y = pad + 18, rowH = 0; const place = [];
		for (const r of rows) { const w = r.w * S, h = r.h * S; if (x + w > W) { x = pad; y += rowH + 28; rowH = 0; } place.push([r.id, x, y, w, h]); x += w + 24; rowH = Math.max(rowH, h); }
		const H = y + rowH + pad;
		const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
		g.imageSmoothingEnabled = false;
		g.fillStyle = g.createPattern(imgs.ground, 'repeat'); g.fillRect(0, 0, W, H);
		g.font = 'bold 14px monospace'; g.fillStyle = '#ffd54f';
		for (const [id, px, py, w, h] of place) { g.drawImage(imgs[id], px, py, w, h); g.fillText(`${id} ${manifest[id].cell.join('x')}x${manifest[id].frames}`, px, py - 5); }
		return { rows, png: cv.toDataURL('image/png') };
	});
	fs.writeFileSync(path.join(out, 'assets-sheet.png'), Buffer.from(sheet.png.split(',')[1], 'base64'));
	fs.writeFileSync(path.join(out, 'assets.json'), JSON.stringify(sheet.rows, null, 1) + '\n');
	await sctx.close();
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

async function scenesOn(page, code) {
	const run = async (cmd, name, zoom, settle = 900) => {
		await ipc(cmd, code);
		await setZoom(page, zoom);
		await hideHud(page, true); await wait(settle);
		await shot(page, name, { note: 'fallback ' + cmd });
		await hideHud(page, false);
	};
	await run('bestiary', 'fallback-enemies-z2', 2);
	await run('bosses', 'fallback-bosses-z1', 1.1);
	await setZoom(page, 0);
	await hideHud(page, false);
	await shot(page, 'fallback-hero-desktop');
}
