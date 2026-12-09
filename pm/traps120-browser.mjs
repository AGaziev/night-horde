// Issue #120 evidence: traps in the world at their real trigger radius. Real server + real client, scripted scenes on a
// calm map (the harness of pm/sprite-audit/run.mjs), desktop 1280×800 (DPR 2) and phone 320×568 (DPR 2, touch).
// Every scene is shot twice: as the player sees it, and with the server's trigger circles (cyan, radius t.r) drawn
// over it on a separate page layer, so the drawn zone can be compared with the real one.
// Usage (Playwright lives outside app/, never added to package.json):
//   PLAYWRIGHT_MODULE=/abs/path/node_modules/playwright/index.mjs [ROOT=<checkout to run>] [OUT=qa-evidence/120]
//   [TAG=after] [PORT=34820] node pm/traps120-browser.mjs
// ROOT lets the same script capture the baseline from another worktree of origin/main (TAG=before).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(process.env.ROOT || new URL('../', import.meta.url).pathname);
const out = path.resolve(process.env.OUT || new URL('../qa-evidence/120', import.meta.url).pathname);
const tag = process.env.TAG || 'after';
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 34820), url = `http://127.0.0.1:${port}/`;
const seed = 120120;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'traps120-'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'traps120-wrapper-'));
const imp = (p) => JSON.stringify(path.join(root, p));

const wrapper = `
let rng=${seed};Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
const {Room}=await import(${imp('app/server/game.js')});
const C=await import(${imp('app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.audit={pins:[],skip:false};return v;};
setInterval(()=>{for(const r of rooms.values()){if(r.state!=='play')continue;
 for(const h of r.heroes.values()){if(h.st===0)h.hp=h.maxHp;if(r.audit.skip)for(let k=0;k<3&&h.offer;k++)r.handle(h.pid,{t:"skip"});}
 for(const p of r.audit.pins){if(p.e.dead)continue;p.e.x=p.x;p.e.y=p.y;p.e.shotT=1e9;if(p.root)p.e.rootT=r.time+999;}
 if(r.audit.hold)for(const t of r.traps)if(t.hold!==undefined)t.armT=r.time+t.hold;}},15);
const host=r=>[...r.heroes.values()][0];
const alive=r=>[...r.heroes.values()].filter(h=>h.st===0);
const pos=r=>[...r.heroes.values()].map(h=>({pid:h.pid,x:h.x,y:h.y,epoch:h.moveEpoch??0}));
const zones=r=>r.traps.map(t=>({x:t.x,y:t.y,r:t.r,kind:t.kind}));
function clear(r){r.enemies=[];r.hostile=[];r.projectiles=[];r.gems=[];r.items=[];r.traps=[];r.puddles=[];r.audit.pins=[];r.audit.hold=false;
 for(const h of r.heroes.values()){h.weapons=new Map();r.recalcMods(h);}}
function calm(r){r.spawn=()=>{};r.events.next=Infinity;r.nextEliteT=r.nextInvasionT=Infinity;r.peaks=[];r.bossIdx=r.bossAt.length;r.nextCaravanTry=Infinity;r.audit.skip=true;clear(r);}
function tp(r,pid,x,y){const h=r.heroes.get(pid);h.moveEpoch=(h.moveEpoch??0)+1;h.x=x;h.y=y;h.lastPosT=r.time;return h.moveEpoch;}
function pin(r,type,x,y,root){const e=r.spawnEnemy(type,alive(r),1,[x,y]);e.hp=e.maxHp=1e7;e.speed=0;r.audit.pins.push({e,x,y,root});if(root)e.rootT=r.time+999;return e;}
function arm(r,h,list){h.weapons=new Map(list.map(id=>[id,{lvl:C.weaponMaxLevel?.(id)??1,t:0}]));r.recalcMods(h);}
const scenes={
 calm(r){calm(r);return{}},
 natural(r){return{}},
 tp(r,m){const epochs={};for(const [pid,x,y] of m.to)epochs[pid]=tp(r,pid,x,y);return{epochs}},
 // Every kind in a grid around the host, parked so nothing goes off: snare (level 1 and level 5 with +30% area),
 // a snare that went off and re-arms, armed and recharging mines, a knife spike, a wolf pit and a Растяжка pair.
 traps(r){clear(r);const h=host(r),L=(id,l=1)=>C.weaponLevel(id,l);
  h.weapons=new Map([['tripwire',{lvl:1,t:1e9,tt:1e9,wt:1e9}]]);r.recalcMods(h);r.audit.hold=true;
  const lay=(kind,dx,dy,o={},hold=-1)=>{r.layTrap(h,{kind,x:h.x+dx,y:h.y+dy,dmg:0,uses:Infinity,...o});const t=r.traps.at(-1);t.hold=hold;t.armT=r.time+hold;return t;};
  lay(0,-210,-130,{r:L('traps').radius,root:1});
  lay(0,-70,-130,{r:L('traps',5).radius*1.3,root:1});
  const sprung=lay(0,70,-130,{r:L('traps').radius,root:1,rearm:1.8},999);sprung.fired=true;
  lay(1,210,-130,{r:L('minefield').trigger,blastR:80});
  lay(1,-210,0,{r:L('minefield').trigger,blastR:80},999);
  lay(3,210,0,{r:14});
  lay(4,-210,130,{r:L('pitfall').radius,blastR:80});
  lay(0,-70,130,{r:L('tripwire').radius});lay(0,70,130,{r:L('tripwire').radius});
  return{zones:zones(r)}},
 // Ghouls and a brute caught in snares and in a wolf pit: the root marker on a caught enemy, the trap stays visible.
 // A real catch springs the trap: it holds the enemy while it re-arms (Капканы: two uses, 1.8 s re-arm), so the
 // traps under them are parked as sprung, or they would go off under the pinned enemies and vanish.
 catch(r){const z=r.traps;for(const [i,type] of [[0,'ghoul'],[1,'brute'],[6,'ghoul'],[7,'skel']]){const t=z[i];t.hold=999;t.armT=r.time+999;t.fired=true;pin(r,type,t.x+4,t.y-3,true);}
  return{zones:zones(r)}},
 // Two trappers at max level in a crowd: snares, mines, a wolf pit, Растяжка and knife spikes all live.
 crowd(r,m){clear(r);const hs=[...r.heroes.values()];r.audit.hold=false;
  arm(r,hs[0],['traps','minefield','tripwire','knives','bomb']);if(hs[1])arm(r,hs[1],['traps','pitfall','frostsnare','frost','bolt']);
  const h=hs[0],types=['ghoul','ghoul','skel','skel','bat','wisp','brute','spitter'];
  for(let i=0;i<m.n;i++){const a=i*2.399963,d=150+(i*37)%380;const e=r.spawnEnemy(types[i%types.length],alive(r),1,[h.x+Math.cos(a)*d,h.y+Math.sin(a)*d]);e.hp=e.maxHp=5e4;}
  return{enemies:r.enemies.length}},
 zones(r){return{zones:zones(r)}},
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

const record = { tag, sha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), node: process.version, seed, at: new Date().toISOString(), shots: [], scenes: {}, errors: [] };
async function shot(page, name) {
	const file = path.join(out, `${tag}-${name}.png`);
	await page.screenshot({ path: file, scale: 'css' });
	const meta = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: window.__nh?.renderer?.dpr ?? devicePixelRatio, zoom: window.__nh?.renderer?.zoom ?? null, effects: window.__nh?.game?.visual?.effects ?? null }));
	record.shots.push({ name: `${tag}-${name}`, ...meta });
	console.log('shot', `${tag}-${name}`, JSON.stringify(meta));
}
const hideHud = (page, hide) => page.evaluate((hide) => {
	for (const s of ['#hud', '.fx-layer', '#minimap', '.minimap', '#toasts', '.fx-minimap', '.net-badge', '#net']) for (const e of document.querySelectorAll(s)) e.style.visibility = hide ? 'hidden' : '';
}, hide);
const setZoom = (page, z) => page.evaluate((z) => { const r = __nh.renderer; if (z) r.baseZoom = z; else r.resize(); }, z);
// Server trigger circles over the canvas: a page layer, not game code.
const drawZones = (page, zones) => page.evaluate((zones) => {
	let c = document.getElementById('traps120-zones');
	if (!zones) { c?.remove(); return; }
	if (!c) { c = document.createElement('canvas'); c.id = 'traps120-zones'; c.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:50'; document.body.append(c); }
	c.width = innerWidth; c.height = innerHeight;
	const x = c.getContext('2d'), R = __nh.renderer, s = { x: 0, y: 0 };
	x.strokeStyle = '#00e5ff'; x.lineWidth = 1.5;
	for (const z of zones) { R.toScreen(z.x, z.y, s); x.beginPath(); x.arc(s.x, s.y, z.r * R.zoom, 0, Math.PI * 2); x.stroke(); }
}, zones);
async function teleport(code, clients, to) {
	const res = await ipc('tp', code, { to: to.map(([c, x, y]) => [c.pid, x, y]) });
	for (const [c, x, y] of to) await c.page.evaluate(({ e, x, y }) => { const g = __nh.game; g.moveEpoch = e; g.local.x = x; g.local.y = y; g.pendingPositions?.clear?.(); }, { e: res.epochs[c.pid], x, y });
	await wait(500);
}

let browser;
try {
	for (let i = 0; i < 200; i++) { if (await fetch(url + 'health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	const clients = [
		{ name: 'Хост', hero: 'ranger', vp: { width: 1280, height: 800 }, dpr: 2, key: '1280' },
		{ name: 'Телефон', hero: 'witch', vp: { width: 320, height: 568 }, dpr: 2, mobile: true, key: '320' },
	];
	for (const c of clients) {
		const ctx = await browser.newContext({ viewport: c.vp, deviceScaleFactor: c.dpr, isMobile: !!c.mobile, hasTouch: !!c.mobile });
		c.page = await ctx.newPage();
		c.page.on('pageerror', (e) => record.errors.push(c.name + ': ' + e.message));
		c.page.on('console', (m) => { if (m.type() === 'error') record.errors.push(c.name + ' console: ' + m.text()); });
		await c.page.goto(url + '?unlockall=1');
		await c.page.fill('#menu-name', c.name);
	}
	const [hostC, phoneC] = clients;
	await hostC.page.click('#menu-create');
	await hostC.page.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code = (await hostC.page.textContent('#lobby-code')).trim();
	await phoneC.page.fill('#menu-code', code); await phoneC.page.click('#menu-join');
	await hostC.page.waitForFunction(() => __nh.state.lobby?.players?.length === 2);
	await phoneC.page.click('#lobby-ready');
	await wait(800);
	await hostC.page.click('#lobby-start');
	for (const c of clients) await c.page.waitForFunction(() => !document.getElementById('hud').hidden && window.__nh.renderer.sprites.ready, null, { timeout: 20000 });
	const pids = await Promise.all(clients.map((c) => c.page.evaluate(() => __nh.game.me)));
	clients.forEach((c, i) => { c.pid = pids[i]; });
	for (const c of clients) await c.page.evaluate(() => __nh.renderer.dprCtl.lock(2));
	await ipc('calm', code);
	const me = await ipc('natural', code);
	const h0 = me.heroes.find((h) => h.pid === hostC.pid);
	const hx = Math.round(h0.x), hy = Math.round(h0.y);
	// Both heroes stand on the same spot so both cameras frame the same sheet.
	await teleport(code, clients, [[hostC, hx, hy], [phoneC, hx, hy - 1]]);

	const scene = async (cmd, name, zoom) => {
		const res = await ipc(cmd, code);
		record.scenes[cmd] = res.zones;
		for (const c of clients) { await setZoom(c.page, c.mobile ? 0 : zoom); await hideHud(c.page, true); }
		await wait(1200);
		for (const c of clients) {
			await shot(c.page, `${name}-${c.key}`);
			await drawZones(c.page, res.zones);
			await shot(c.page, `${name}-zone-${c.key}`);
			await drawZones(c.page, null);
			await hideHud(c.page, false);
		}
	};
	await scene('traps', 'traps', 1.6);
	await scene('catch', 'catch', 1.6);
	for (const c of clients) await setZoom(c.page, 0);

	// Crowd with two trappers, full and lite effects.
	record.scenes.crowd = await ipc('crowd', code, { n: 220 });
	await wait(6000);
	for (const c of clients) await c.page.evaluate(() => { document.getElementById('toasts').style.visibility = 'hidden'; });
	for (const c of clients) await shot(c.page, `crowd-full-${c.key}`);
	const z = await ipc('zones', code);
	for (const c of clients) { await drawZones(c.page, z.zones); await shot(c.page, `crowd-zone-${c.key}`); await drawZones(c.page, null); }
	for (const c of clients) await c.page.evaluate(() => __nh.game.setVisual({ ...__nh.game.visual, effects: 'lite' }));
	await wait(1500);
	for (const c of clients) await shot(c.page, `crowd-lite-${c.key}`);
} catch (e) {
	record.errors.push('run: ' + (e?.stack || e));
	console.error(e);
} finally {
	await browser?.close();
	child.kill();
	await exit;
	fs.writeFileSync(path.join(out, `${tag}-run.json`), JSON.stringify(record, null, 2) + '\n');
	console.log('errors', record.errors.length);
}
