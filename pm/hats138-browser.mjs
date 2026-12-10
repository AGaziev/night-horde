// #138 browser proof: hats in the lobby, in the fight (and opening mid-run), on the results. Real server and client,
// two guests: Аня (100 подъёмов, 99 999 убийств — «Капюшон жнеца» opens on her first kill) and Боря («Знамя стаи»).
// The wrapper keeps heroes alive and ends the run on request (like pm/results-clock-browser.mjs).
// Views: 1280×800 and 320×568. APP=<another checkout>/app serves that app instead («до»: the lobby only).
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> [APP=…] [TAG=after] node pm/hats138-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const app = process.env.APP || new URL('../app/', import.meta.url).pathname, tag = process.env.TAG || 'after';
const out = path.join(process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'hats138'), tag);
fs.mkdirSync(out, { recursive: true });
const port = 30000 + Math.floor(Math.random() * 5000), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'hats138-'));
const wrapper = `const {Room}=await import(${JSON.stringify(path.join(app, 'server/game.js'))});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.events.next=Infinity;this.nextEliteT=this.nextInvasionT=Infinity;return v;};
Room.prototype.hurtPlayer=function(){};Room.prototype.grantOffer=function(){};
process.on('message',m=>{const r=rooms.get(m.code);if(r){if(m.near){const hs=[...r.heroes.values()];hs[1].x=hs[0].x+60;hs[1].y=hs[0].y+10;}else{r.time=m.time;r.finish(m.win);}}process.send({request:m.request});});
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
const ANYA = { wins: 4, revives: 120, kills: 99_999, lordHeroes: 0b1000011, lordDmg: 214_000, cleanNight: 660 };
const BORYA = { wins: 2, revives: 12, packFlawless: 1 };
const VIEWS = [['1280x800', { width: 1280, height: 800 }, false], ['320x568', { width: 320, height: 568 }, true]];
const result = {}, errors = [];
const hatState = (p) => p.$$eval('#lobby-hats [role=radio]', (bs) => bs.map((b) => `${b.dataset.hat || '—'}:${b.getAttribute('aria-checked') === 'true' ? 'на' : b.getAttribute('aria-disabled') === 'true' ? 'закр' : 'откр'}`).join(' ')).catch(() => null);
try {
	for (let i = 0; i < 300 && !(await fetch(url + '/health').then((r) => r.ok, () => false)); i++) await wait(50);
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		const mk = async (stats) => {
			const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
			await ctx.addInitScript((s) => { localStorage.setItem('nh.ach', JSON.stringify(s)); }, stats);
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
			return p;
		};
		const r = {};
		const a = await mk(ANYA);
		await a.goto(url); await a.waitForFunction(() => window.__nh?.net?.connected);
		await a.locator('#menu-create').click(); await a.waitForFunction(() => __nh.state.lobby?.code);
		const code = await a.evaluate(() => __nh.state.lobby.code);
		const b = await mk(BORYA);
		await b.goto(url + '/?room=' + code); await b.waitForFunction(() => __nh.state?.lobby?.players?.length === 2);
		const hasHats = await a.$('#lobby-hats');
		if (hasHats) {
			await a.locator('#lobby-hats [data-hat="halo"]').click();
			await b.locator('#lobby-hats [data-hat="banner"]').click();
			await b.locator('#lobby-hats [data-hat="crown"]').click({ force: true }); // closed: a toast with the progress, the choice stays
			await a.waitForFunction(() => __nh.state.lobby.players.every((p) => p.hat));
			r.lobbyA = await hatState(a);
			r.lobbyB = await hatState(b);
			r.tagsSeenByA = await a.$$eval('#lobby-players li', (ls) => ls.map((l) => l.querySelector('.tag-hat')?.textContent ?? ''));
		}
		await a.locator(hasHats ? '#lobby-hats' : '#lobby-cosmetics').scrollIntoViewIfNeeded();
		await wait(300);
		await a.screenshot({ path: path.join(out, `${name}-lobby-picker.png`) });
		await b.locator('#lobby-players').scrollIntoViewIfNeeded();
		await wait(300);
		await b.screenshot({ path: path.join(out, `${name}-lobby-players.png`) });
		r.overflowX = await a.evaluate(() => document.documentElement.scrollWidth > innerWidth);
		if (!hasHats) { result[name] = r; await a.context().close(); await b.context().close(); continue; }
		// Fight: both heroes side by side; Аня's first kill opens «Капюшон жнеца» on her head.
		await a.locator('#lobby-start').scrollIntoViewIfNeeded(); await a.locator('#lobby-start').click();
		await a.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await b.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await ask({ code, near: true });
		await wait(1500);
		await b.screenshot({ path: path.join(out, `${name}-fight.png`) });
		r.metaBeforeKill = await b.evaluate(() => [...__nh.game.players.values()].map((m) => `${m.name}:${m.hat}`).join(' '));
		await b.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /надевает шапку/.test(t.textContent)), null, { timeout: 60000 });
		await wait(250);
		await b.screenshot({ path: path.join(out, `${name}-fight-hat-drops.png`) });
		await wait(900);
		await b.screenshot({ path: path.join(out, `${name}-fight-hat-on.png`) });
		r.toastsB = await b.$$eval('.toast', (ts) => ts.map((t) => t.textContent));
		r.toastsA = await a.$$eval('.toast', (ts) => ts.map((t) => t.textContent));
		r.metaAfterKill = await b.evaluate(() => [...__nh.game.players.values()].map((m) => `${m.name}:${m.hat}`).join(' '));
		// Results: the night survived — Аня opened the hood (and the feather: no damage taken); Боря sees her line.
		await ask({ code, time: 900.03, win: true });
		await a.waitForFunction(() => __nh.ui.screen === 'over', null, { timeout: 20000 });
		await b.waitForFunction(() => __nh.ui.screen === 'over', null, { timeout: 20000 });
		await wait(500);
		r.overA = await a.$eval('#over-hats', (n) => (n.hidden ? '(скрыт)' : n.textContent));
		r.overB = await b.$eval('#over-hats', (n) => (n.hidden ? '(скрыт)' : n.textContent));
		await a.locator('#over-hats').scrollIntoViewIfNeeded();
		await a.screenshot({ path: path.join(out, `${name}-results.png`) });
		await a.locator('.hat-wear').first().click();
		r.wornAfterResults = await a.evaluate(() => localStorage.getItem('nh.hat'));
		r.chat = await a.evaluate(() => __nh.state.lobby && [...document.querySelectorAll('.chat-msg')].map((m) => m.textContent).filter((t) => /шапка/i.test(t)));
		result[name] = r;
		await a.context().close(); await b.context().close();
	}
} finally {
	await browser?.close(); child.kill(); await exit; fs.rmSync(runs, { recursive: true, force: true });
}
console.log(JSON.stringify({ result, errors }, null, 1));
