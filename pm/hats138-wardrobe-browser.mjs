// #138 browser proof: every hero and all six hats in the fight at the game's normal scale. Real server and client,
// eight guests with every hero and every hat open; each takes another hero and a hat, the wrapper lines the heroes up
// in two rows around the first one and keeps them alive. Two rounds shift the hats so each hero wears two of them.
// Views: 1280×800 and 320×568 (the camera of the first player).
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> node pm/hats138-wardrobe-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const app = new URL('../app/', import.meta.url).pathname;
const out = path.join(process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'hats138'), 'wardrobe');
fs.mkdirSync(out, { recursive: true });
const port = 30000 + Math.floor(Math.random() * 5000), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'hats138w-'));
const wrapper = `const {Room}=await import(${JSON.stringify(path.join(app, 'server/game.js'))});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.events.next=Infinity;this.nextEliteT=this.nextInvasionT=Infinity;return v;};
Room.prototype.hurtPlayer=function(){};Room.prototype.grantOffer=function(){};
const line=(r)=>{const hs=[...r.heroes.values()],o=r._o??={x:hs[0].x,y:hs[0].y};hs.forEach((h,i)=>{h.x=o.x+[0,-72,72,144][i%4];h.y=o.y+(i<4?0:112);h.vx=h.vy=0;h.speed=0;});r.enemies.length=0;};
const step=Room.prototype.step;Room.prototype.step=function(dt){if(this._line)line(this);const v=step.call(this,dt);if(this._line)line(this);return v;};
process.on('message',m=>{const r=rooms.get(m.code);if(r){r._line=true;line(r);}process.send({request:m.request});});
await import(${JSON.stringify(path.join(app, 'server/server.js'))});`;
fs.writeFileSync(path.join(runs, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(runs, 'server-wrapper.mjs')], { cwd: app, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
const ask = (m) => new Promise((resolve) => {
	const id = ++request, listener = (x) => { if (x.request === id) { child.off('message', listener); resolve(x); } };
	child.on('message', listener); child.send({ request: id, ...m });
});
const { allHatsStats, HAT_IDS } = await import(path.join(app, 'public/shared/hats.js'));
const { HEROES } = await import(path.join(app, 'public/shared/content.js'));
const ALL = { ...allHatsStats(), wins: 9, knightBest: 900, knifeKills: 9999, bosses: 99 };
const HERO_IDS = Object.keys(HEROES);
const VIEWS = [['1280x800', { width: 1280, height: 800 }, false], ['320x568', { width: 320, height: 568 }, true]];
const ROUNDS = [0, 3];
const result = {}, errors = [];
try {
	for (let i = 0; i < 300 && !(await fetch(url + '/health').then((r) => r.ok, () => false)); i++) await wait(50);
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) for (const shift of ROUNDS) {
		const pages = [];
		const mk = async (main) => {
			const ctx = await browser.newContext(main ? { viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 } : { viewport: { width: 480, height: 360 } });
			await ctx.addInitScript((s) => { localStorage.setItem('nh.ach', JSON.stringify(s)); }, ALL);
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
			pages.push(p);
			return p;
		};
		const a = await mk(true);
		await a.goto(url); await a.waitForFunction(() => window.__nh?.net?.connected);
		await a.locator('#menu-create').click(); await a.waitForFunction(() => __nh.state.lobby?.code);
		const code = await a.evaluate(() => __nh.state.lobby.code);
		for (let i = 1; i < HERO_IDS.length; i++) {
			const p = await mk(false);
			await p.goto(url + '/?room=' + code);
			await p.waitForFunction((n) => __nh.state?.lobby?.players?.length >= n, i + 1);
		}
		const want = HERO_IDS.map((hero, i) => ({ hero, hat: HAT_IDS[(i + shift) % HAT_IDS.length] }));
		for (const [i, p] of pages.entries()) {
			await p.evaluate(({ hero, hat }) => { __nh.net.send({ t: 'hero', hero }); __nh.net.send({ t: 'hat', id: hat }); }, want[i]);
		}
		await a.waitForFunction((w) => {
			const ps = __nh.state.lobby.players;
			return ps.length === w.length && w.every((x) => ps.some((p) => p.hero === x.hero && p.hat === x.hat));
		}, want, { timeout: 20000 });
		await a.locator('#lobby-start').scrollIntoViewIfNeeded(); await a.locator('#lobby-start').click();
		await a.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await ask({ code });
		await wait(2500);
		const file = `${name}-fight-hats-${shift ? 'b' : 'a'}.png`;
		await a.screenshot({ path: path.join(out, file) });
		result[file] = await a.evaluate(() => [...__nh.game.players.values()].map((m) => `${m.hero}:${m.hat}`).join(' '));
		for (const p of pages) await p.context().close();
	}
} finally {
	await browser?.close(); child.kill(); await exit; fs.rmSync(runs, { recursive: true, force: true });
}
console.log(JSON.stringify({ result, errors }, null, 1));
