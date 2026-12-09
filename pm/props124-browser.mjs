// Frames of #124 in the real client: breakable props (whole and broken), an outpost in all four chest states and the
// caravan (guarded and open), desktop 1280×800 and phone 320×568 (DPR 2), effects `full` and `lite`, with a crowd.
// Close-ups at zoom 2.5 draw a thin review ring of the real hit zone (BREAK_R for props, the 70/75 pick-up radius for
// the outpost chest and the caravan) as a screenshot overlay, not part of the game.
// PLAYWRIGHT_MODULE=/abs/node_modules/playwright/index.mjs REVIEW_OUTPUT=qa-evidence/124 node pm/props124-browser.mjs [tag]
// APP=<other checkout>/app runs the same scenes on another revision (the «before» frames).
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname;
const app = path.resolve(process.env.APP || path.join(root, 'app'));
const out = path.resolve(process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'horde-124'));
const tag = process.argv[2] ?? 'after';
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.REVIEW_PORT ?? 34774), url = `http://127.0.0.1:${port}/`;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-124-runs-'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-124-wrap-'));
const imp = (p) => JSON.stringify(path.join(app, p));

// Server wrapper: seeded Math.random, calm map, IPC scene commands. Game code is not changed.
fs.writeFileSync(path.join(work, 'wrapper.mjs'), `
let rng=124124;Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
const {Room}=await import(${imp('server/game.js')});
const C=await import(${imp('public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.pins=[];return v;};
Room.prototype.hurtPlayer=function(){};Room.prototype.grantOffer=function(){};
setInterval(()=>{for(const r of rooms.values())for(const p of r.pins){if(p.e.dead)continue;p.e.x=p.x;p.e.y=p.y;p.e.shotT=1e9;}},15);
const heroes=r=>[...r.heroes.values()];
function clear(r){r.enemies=[];r.hostile=[];r.projectiles=[];r.gems=[];r.items=[];r.traps=[];r.pins=[];r.outposts=null;r.caravan=null;
 for(const h of heroes(r)){h.weapons=new Map();r.recalcMods(h);}}
function calm(r){r.spawn=()=>{};r.events.next=Infinity;r.nextEliteT=r.nextInvasionT=Infinity;r.peaks=[];r.bossIdx=r.bossAt.length;r.nextCaravanTry=Infinity;clear(r);}
function tp(r,x,y){const e={};for(const h of heroes(r)){h.moveEpoch=(h.moveEpoch??0)+1;h.x=x;h.y=y;h.lastPosT=r.time;e[h.pid]=h.moveEpoch;}return e;}
function pin(r,type,x,y){const e=r.spawnEnemy(type,heroes(r),1,[x,y]);e.hp=e.maxHp=1e7;e.speed=0;r.pins.push({e,x,y});return e;}
// A ring of pinned enemies around (x, y), outside an inner radius so the subject stays readable.
function crowd(r,x,y,n,inner,outer){const t=['ghoul','skel','skel','bat','wisp','ghoul','brute','spitter'];
 for(let i=0;i<n;i++){const a=i*2.399963,d=inner+(i*53)%(outer-inner);pin(r,t[i%t.length],x+Math.cos(a)*d*1.3,y+Math.sin(a)*d);}}
const scenes={
 calm(r){calm(r);return{}},
 // A window of 3×2 prop tiles with all three kinds; one more prop in it is broken (debris stays where it stood).
 props(r){clear(r);let best=null;
  for(let tx=-30;tx<=30&&!best;tx++)for(let ty=-30;ty<=30&&!best;ty++){const list=[];
   for(let dx=0;dx<3;dx++)for(let dy=0;dy<2;dy++){const b=C.breakableAt(tx+dx,ty+dy);if(b)list.push(b);}
   const kinds=new Set(list.map(b=>b.kind));
   if(kinds.size===3&&list.length>=4){const xs=list.map(b=>b.x),ys=list.map(b=>b.y);
    if(Math.max(...xs)-Math.min(...xs)<760&&Math.max(...ys)-Math.min(...ys)<420)best=list;}}
  if(!best)return{error:'no prop window'};
  const cx=Math.round(best.reduce((s,b)=>s+b.x,0)/best.length),cy=Math.round(best.reduce((s,b)=>s+b.y,0)/best.length);
  const seen=new Set();let broken=null;
  for(const b of best){if(seen.has(b.kind)&&!broken){broken=b;r.breakAround(b.x,b.y,1,heroes(r)[0]);}seen.add(b.kind);}
  r.items=[];r.gems=[];
  return{x:cx,y:cy+90,props:best.map(b=>({x:b.x,y:b.y,kind:b.kind,broken:b===broken}))}},
 propsCrowd(r,m){r.pins=[];r.enemies=[];crowd(r,m.x,m.y,70,150,520);return{}},
 // One outpost camp 260 units above the heroes; chest state and net status come from the message.
 outpost(r,m){clear(r);const h=heroes(r)[0],x=Math.round(h.x),y=Math.round(h.y-260);
  const post={id:1,x,y,killed:m.chest===0?12:40,spawned:40,chest:m.chest,total:40,pending:[],activated:true};
  r.outposts={status:m.chest===3?'closed':'active',target:2,creationNt:r.nt,guardsPerPost:40,liveLimit:40,posts:[post],nextPlacement:1e9,spawnCursor:0};
  if(m.chest===0)for(let i=0;i<26;i++){const a=i*2.399963,d=190+(i*41)%170;const e=pin(r,i%9===0?'brute':'skel',x+Math.cos(a)*d*1.2,y+Math.sin(a)*d);e.outpost=post;}
  return{post:{x,y}}},
 // The caravan 130 units right of the heroes, guarded by a ring (rolling) or open after the last guard (standing,
// so the close-up ring stays on it).
 caravan(r,m){clear(r);const h=heroes(r)[0],x=Math.round(h.x+130),y=Math.round(h.y-60);
  r.caravan={status:m.status,x,y,ax:x,ay:y,bx:m.status==='open'?x:x+900,by:y,direction:1,progress:0,total:18,killed:m.status==='open'?18:5,creationNt:r.nt,expires:r.time+150};
  if(m.status==='guarded')for(let i=0;i<13;i++){const a=i*Math.PI*2/13,d=230+(i%3)*35;const e=pin(r,i<4?'brute':i<6?'shield':'skel',x+Math.cos(a)*d,y+Math.sin(a)*d);e.caravan=r.caravan;}
  return{caravan:{x,y}}},
 tp(r,m){return{epochs:tp(r,m.x,m.y)}},
};
process.on('message',m=>{const r=rooms.get(m.code);let res={};try{res=r?scenes[m.cmd](r,m):{error:'no room'};}catch(e){res={error:String(e&&e.stack||e)};}
 process.send({request:m.request,...res});});
await import(${imp('server/server.js')});
`);
const log = fs.openSync(path.join(work, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(work, 'wrapper.mjs')], { cwd: app,
	env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exited = once(child, 'exit');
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
const results = [], errors = [];
let browser;
const ring = (page, list) => page.evaluate((list) => {
	let o = document.getElementById('review-124-ring');
	if (!o) {
		o = document.createElement('canvas'); o.id = 'review-124-ring';
		Object.assign(o.style, { position: 'fixed', left: 0, top: 0, pointerEvents: 'none', zIndex: 50 });
		document.body.append(o);
	}
	o.width = innerWidth * 2; o.height = innerHeight * 2; o.style.width = innerWidth + 'px'; o.style.height = innerHeight + 'px';
	const c = o.getContext('2d'), r = window.__nh.renderer, s = { x: 0, y: 0 };
	c.scale(2, 2); c.strokeStyle = '#ff4081'; c.lineWidth = 0.75;
	for (const [x, y, rad] of list) { r.toScreen(x, y, s); c.beginPath(); c.arc(s.x, s.y, rad * r.zoom, 0, Math.PI * 2); c.stroke(); }
}, list);
const unring = (page) => page.evaluate(() => document.getElementById('review-124-ring')?.remove());
try {
	for (let i = 0; i < 200; i++) { if (await fetch(url + 'health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	const clients = [
		{ name: 'Хост', width: 1280, height: 800, touch: false },
		{ name: 'Телефон', width: 320, height: 568, touch: true },
	];
	for (const c of clients) {
		const ctx = await browser.newContext({ viewport: { width: c.width, height: c.height }, deviceScaleFactor: 2, isMobile: c.touch, hasTouch: c.touch });
		c.page = await ctx.newPage();
		c.page.on('pageerror', (e) => errors.push(c.name + ': ' + e.message));
		await c.page.goto(url);
		await c.page.fill('#menu-name', c.name);
	}
	const [host, phone] = clients;
	await host.page.click('#menu-create');
	await host.page.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code = (await host.page.textContent('#lobby-code')).trim();
	await phone.page.fill('#menu-code', code); await phone.page.click('#menu-join');
	await host.page.waitForFunction(() => __nh.state.lobby?.players?.length === 2);
	await phone.page.click('#lobby-ready');
	await wait(800);
	await host.page.click('#lobby-start');
	for (const c of clients) await c.page.waitForFunction(() => !document.getElementById('hud').hidden && window.__nh.renderer.sprites.ready, null, { timeout: 20000 });
	for (const c of clients) await c.page.evaluate(() => __nh.renderer.dprCtl.lock(2));
	await ipc('calm', code);
	const teleport = async (x, y) => {
		const res = await ipc('tp', code, { x, y });
		for (const c of clients) {
			await c.page.evaluate(({ epochs, x, y }) => { const g = __nh.game; g.moveEpoch = epochs[g.me]; g.local.x = x; g.local.y = y; g.pendingPositions?.clear?.(); }, { epochs: res.epochs, x, y });
		}
		await wait(600);
	};
	const zoom = (page, z) => page.evaluate((z) => { const r = __nh.renderer; if (z) r.baseZoom = z; else r.resize(); }, z);
	const effects = (page, fx) => page.evaluate((fx) => __nh.game.setVisual({ ...__nh.game.visual, effects: fx }), fx);
	const shot = async (c, name, clip) => {
		// Whole screens as CSS-pixel JPEG keep the evidence small; close-ups stay lossless device-pixel PNG for the grid.
		const file = path.join(out, `${tag}-${name}-${c.width}.${clip ? 'png' : 'jpg'}`);
		await c.page.screenshot(clip ? { path: file, clip, scale: 'device' } : { path: file, type: 'jpeg', quality: 88, scale: 'css' });
		results.push({ tag, name, width: c.width, file: path.relative(root, file) });
	};
	// Close-up at zoom z: the hero steps `off` units down, out of the clip centred on the object on screen.
	const closeup = async (name, x, y, rad, hw, hh, dy, z, off) => {
		await zoom(host.page, z);
		await teleport(x, y + off);
		const p = await host.page.evaluate(({ x, y }) => window.__nh.renderer.toScreen(x, y, {}), { x, y: y + dy });
		await ring(host.page, [[x, y, rad]]);
		await shot(host, name, { x: Math.max(0, Math.round(p.x - hw)), y: Math.max(0, Math.round(p.y - hh)), width: hw * 2, height: hh * 2 });
		await unring(host.page);
		await zoom(host.page, 0);
	};
	const both = async (name) => { for (const fx of ['full', 'lite']) { for (const c of clients) await effects(c.page, fx); await wait(500); for (const c of clients) await shot(c, `${name}-${fx}`); } };

	// 1. Props: a 3×2 tile window, one prop broken; crowd for full/lite; close-up with the BREAK_R ring.
	const props = await ipc('props', code);
	await teleport(props.x, props.y);
	await ipc('propsCrowd', code, { x: props.x, y: props.y - 90 });
	await wait(800);
	await both('props');
	await ipc('propsCrowd', code, { x: props.x + 9999, y: props.y });
	const BREAK_R = await host.page.evaluate(async () => (await import('/shared/content.js')).BREAK_R);
	for (const p of props.props) await closeup(`prop-${p.kind}${p.broken ? '-broken' : ''}-z25`, p.x, p.y, BREAK_R, 110, 120, -10, 2.5, 80);

	// 2. Outpost: chest locked with guards (full/lite), then available, opened and closed by the finale.
	for (const chest of [0, 1, 2, 3]) {
		const op = await ipc('outpost', code, { chest });
		await teleport(op.post.x, op.post.y + 120);
		await wait(700);
		if (chest === 0) await both('outpost-locked');
		else for (const c of clients) await shot(c, `outpost-${['', 'ready', 'opened', 'closed'][chest]}`);
		if (chest === 1) await closeup('outpost-chest-z25', op.post.x, op.post.y, 70, 200, 170, 0, 2, 110);
	}

	// 3. Caravan: guarded with its ring of guards (full/lite), then open with the 75-unit pick-up ring.
	for (const status of ['guarded', 'open']) {
		const cv = await ipc('caravan', code, { status });
		await teleport(cv.caravan.x - 130, cv.caravan.y + 60);
		await wait(900);
		if (status === 'guarded') await both('caravan-guarded');
		else {
			for (const c of clients) await shot(c, 'caravan-open');
			const q = await host.page.evaluate(() => ({ ...__nh.game.view.b.cv }));
			await closeup('caravan-z25', q.x, q.y, 75, 200, 160, 0, 1.6, 110);
		}
	}
	assert.deepEqual(errors, [], 'no page errors');
	fs.writeFileSync(path.join(out, `${tag}-browser.json`), JSON.stringify({ runtime: process.version, app: path.relative(root, app) || app, props: props.props, results }, null, 2));
	console.log(JSON.stringify({ shots: results.length, errors }));
} finally {
	await browser?.close(); child.kill(); await exited;
	fs.rmSync(runs, { recursive: true, force: true }); fs.rmSync(work, { recursive: true, force: true });
}
