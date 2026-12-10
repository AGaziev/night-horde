// Screen inventory for the redesign (design system, stage 1): every screen of the game on 1280×800 and 320×568.
// Real server and real clients; a run of two (the measured player on the viewport, an ally on desktop) and a solo run
// for the pause menu. No game code changes: the server wrapper only freezes damage and answers scene requests.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> [ROOT=<checkout>] [ONLY=shop] REVIEW_OUTPUT=<dir> node pm/design/system/capture.mjs
// ROOT points at another checkout (e.g. the PR #382 worktree) to shoot its screens; ONLY=shop shoots just the shop.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(process.env.ROOT || new URL('../../../', import.meta.url).pathname) + '/';
const out = path.resolve(process.env.REVIEW_OUTPUT || new URL('./shots/', import.meta.url).pathname);
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 34390), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-capture-'));
const imp = (p) => JSON.stringify(root + p);
const wrapper = `const {Room}=await import(${imp('app/server/game.js')});
const C=await import(${imp('app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start,hurt=Room.prototype.hurtPlayer;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.events.next=Infinity;this.nextEliteT=this.nextInvasionT=Infinity;return v;};
Room.prototype.hurtPlayer=function(h,...a){if(h.allowHurt)return hurt.call(this,h,...a);};
process.on('message',m=>{const r=rooms.get(m.code);let res={};if(r){const hs=[...r.heroes.values()],h=hs[0];
 if(m.t==='offer'){h.xp=C.xpForNext(h.level,r.heroes.size)-0.01;r.gems.push({id:r.nextId++,x:h.x,y:h.y,xp:5,gold:false,pull:null});}
 if(m.t==='down'){h.hp=0;h.st=1;h.rev=0;h.downT=r.time;try{r.countDown(h,'ghoul');}catch{}r.fx.push(['down',h.pid]);res.st=h.st;}
 if(m.t==='end'){for(const x of hs){x.kills=(x.kills||0)+412;x.revives=(x.revives||0)+1;}r.time=Math.min(r.runLength??900,754);r.finish(false);}}
 process.send({request:m.request,...res});});
await import(${imp('app/server/server.js')});`;
fs.writeFileSync(path.join(runs, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(runs, 'server-wrapper.mjs')], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
const ask = (code, t) => new Promise((resolve) => {
	const id = ++request, l = (m) => { if (m.request === id) { child.off('message', l); resolve(m); } };
	child.on('message', l); child.send({ request: id, code, t });
});
const VIEWS = [['1280x800', { width: 1280, height: 800 }, false], ['320x568', { width: 320, height: 568 }, true]];
const shots = [], errors = [], texts = {};
const only = process.env.ONLY;
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [vname, viewport, touch] of VIEWS) {
		const open = async (who, vp, t) => {
			const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${vname} ${who}: ${e.message}`));
			await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
			return p;
		};
		const shot = async (p, name, full = false) => {
			await wait(450);
			const file = `${name}-${vname}.png`;
			// Screens scroll inside themselves: a full shot grows the viewport to the tallest scrolling box.
			const vp = p.viewportSize();
			if (full) {
				const h = await p.evaluate(() => Math.max(innerHeight, ...[...document.querySelectorAll('.screen:not([hidden]), .screen:not([hidden]) *')]
					.filter((n) => n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)).map((n) => n.scrollHeight + 80)));
				await p.setViewportSize({ width: vp.width, height: Math.min(h, 6000) }); await wait(400);
			}
			await p.screenshot({ path: path.join(out, file) });
			// Text on the frame: visible text nodes inside the viewport (only the open dialog when there is one); a phrase of 4+ words counts as an explanation.
			texts[file] = await p.evaluate(() => {
				const W = innerWidth, H = innerHeight, rows = [], scope = document.querySelector("dialog[open]") || document.body, walk = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
				for (let t; (t = walk.nextNode());) {
					const s = t.textContent.replace(/\s+/g, ' ').trim(), el = t.parentElement;
					if (!s || !el || el.closest('[hidden],script,style,option') || getComputedStyle(el).visibility === 'hidden' || +getComputedStyle(el).opacity === 0) continue;
					const r = document.createRange(); r.selectNodeContents(t);
					if (![...r.getClientRects()].some((b) => b.width > 1 && b.bottom > 0 && b.top < H && b.right > 0 && b.left < W)) continue;
					rows.push(s);
				}
				const words = rows.reduce((n, s) => n + (s.match(/[\p{L}\d]+/gu) || []).length, 0);
				const phrases = rows.filter((s) => (s.match(/\p{L}+/gu) || []).length >= 4);
				return { strings: rows.length, words, phrases: phrases.length, phraseWords: phrases.reduce((n, s) => n + s.split(' ').length, 0), list: rows };
			});
			if (full) await p.setViewportSize(vp);
			shots.push(file); console.log('shot', file);
		};
		const closeDialogs = (p) => p.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); });
		const A = await open('Анна', viewport, touch);
		if (only !== 'shop') await shot(A, '01-menu');
		await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
		const code = await A.evaluate(() => __nh.state.lobby.code);
		const B = await open('Боб', { width: 1280, height: 800 }, false);
		await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
		await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
		if (only === 'shop') {
			await shot(A, '20-lobby-with-shop');
			await A.locator('[data-open-shop]:visible').first().click();
			await A.waitForSelector('#shop[open]');
			await shot(A, '21-shop');
			const tabs = await A.locator('#shop-tabs [role=tab]').count();
			for (let i = 1; i < Math.min(tabs, 4); i++) { await A.locator('#shop-tabs [role=tab]').nth(i).click(); await shot(A, `21-shop-tab${i + 1}`); }
			await A.context().close(); await B.context().close();
			continue;
		}
		await shot(A, '02-lobby');
		await shot(A, '02-lobby-full', true);
		await A.evaluate(() => { const d = document.getElementById('lobby-settings'); if (d) d.open = true; });
		await shot(A, '03-lobby-settings-full', true);
		await A.evaluate(() => { const d = document.getElementById('lobby-settings'); if (d) d.open = false; });
		// Chat: Боб writes, Анна opens the panel.
		await B.locator('#chat-toggle').click().catch(() => {});
		await B.locator('#chat-input').fill('Кто на Владыку? Беру Стража').catch(() => {});
		await B.locator('#chat-input').press('Enter').catch(() => {});
		await A.locator('#chat-toggle').click().catch(() => {});
		await shot(A, '04-lobby-chat');
		await A.locator('#chat-close').click().catch(() => {});
		await A.locator('.hero-story-btn').first().click().catch(() => {});
		await shot(A, '05-hero-story'); await closeDialogs(A);
		await A.evaluate(() => { const d = document.getElementById('duo-book'); if (d) { d.open = true; d.scrollIntoView(); } });
		await shot(A, '06-duo-book');
		await A.locator('[data-open-combinations]:visible').first().click().catch(() => {});
		await shot(A, '07-combinations'); await closeDialogs(A);
		await A.evaluate(() => { const d = document.getElementById('duo-book'); if (d) d.open = false; window.scrollTo(0, 0); document.getElementById('screen-lobby').scrollTop = 0; });
		await A.locator('[data-open-run-history]:visible').first().click().catch(() => {});
		await wait(800); await shot(A, '08-run-history'); await closeDialogs(A);
		await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
		for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await wait(5000);
		await shot(A, '10-hud');
		await ask(code, 'offer');
		await A.waitForFunction(() => !document.getElementById('levelup').hidden, null, { timeout: 8000 }).catch(() => {});
		await shot(A, '11-levelup');
		await A.locator('#levelup-cards button, #levelup-cards .card').first().click().catch(() => {});
		await A.keyboard.press('Digit1').catch(() => {});
		await wait(800);
		await A.locator('#snd-more').click().catch(() => {});
		await shot(A, '12-sound-settings');
		await A.locator('#snd-more').click().catch(() => {});
		await ask(code, 'down');
		await wait(1500); await shot(A, '13-fallen');
		await ask(code, 'end');
		await A.waitForFunction(() => !document.getElementById('screen-over').hidden, null, { timeout: 10000 }).catch(() => {});
		await wait(1500);
		await shot(A, '14-results'); await shot(A, '14-results-full', true);
		await A.locator('#over-menu').click().catch(() => {});
		await wait(800);
		await A.locator('#menu-feedback').click().catch(() => {});
		await shot(A, '09-feedback'); await closeDialogs(A);
		await B.context().close();
		// Solo for the pause menu.
		await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
		await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
		await A.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await wait(2500);
		await A.locator('#hud-pause').click().catch(() => {});
		await A.waitForFunction(() => !document.getElementById('pause').hidden, null, { timeout: 5000 }).catch(() => {});
		await shot(A, '15-pause');
		await A.context().close();
	}
} finally {
	await browser?.close(); child.kill(); await exit; fs.rmSync(runs, { recursive: true, force: true });
	fs.writeFileSync(path.join(out, only ? `capture-${only}.json` : 'capture.json'), JSON.stringify({ root, only: only || null, errors, shots, texts }, null, 1) + '\n');
}
console.log('errors', errors.length, errors.slice(0, 5));
