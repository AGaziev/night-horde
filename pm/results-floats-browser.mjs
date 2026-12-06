// Issue #288: on a phone the sound buttons «🔊 ⋯» and the «WS · N мс» line never lie on the text of the results screen
// (tiles, awards, the timeline, the buttons) at its top, middle or bottom scroll; desktop keeps its places. Real server
// and clients: a run of two (the measured host on the viewport, an ally on desktop) that the server ends at 10:00.
// Views: 320×568, 568×320, 667×375, 390×844 and desktop 1280×800. UI_BASE=<rev> serves style.css of that revision.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> [UI_BASE=origin/main] node pm/results-floats-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'results-floats');
fs.mkdirSync(out, { recursive: true });
const base = process.env.UI_BASE ? execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/style.css`], { cwd: root, encoding: 'utf8' }) : null;
const port = +(process.env.PORT || 34288), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'results-floats-'));
// No damage, no offers; on request the run's clock goes to 10:00 with a revive and a few kills on the books, then ends.
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.events.next=Infinity;this.nextEliteT=this.nextInvasionT=Infinity;return v;};
Room.prototype.hurtPlayer=function(){};Room.prototype.grantOffer=function(){};
process.on('message',m=>{const r=rooms.get(m.code);if(r){for(const h of r.heroes.values()){h.kills=(h.kills||0)+137;h.revives=(h.revives||0)+1;}r.time=600;r.finish(false);}process.send({request:m.request});});
await import(${JSON.stringify(root + 'app/server/server.js')});`;
fs.writeFileSync(path.join(out, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(out, 'server-wrapper.mjs')], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
const end = (code) => new Promise((resolve) => {
	const id = ++request, listener = (m) => { if (m.request === id) { child.off('message', listener); resolve(m); } };
	child.on('message', listener); child.send({ request: id, code });
});
const VIEWS = [['320x568', { width: 320, height: 568 }, true], ['568x320', { width: 568, height: 320 }, true], ['667x375', { width: 667, height: 375 }, true],
	['390x844', { width: 390, height: 844 }, true], ['desktop-1280x800', { width: 1280, height: 800 }, false]];
const hit = (a, b) => a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5;
const rows = [], errors = [];
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const open = async (who, vp, t) => {
			const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name} ${who}: ${e.message}`));
			if (base) await p.route(`${url}/style.css*`, (r) => r.fulfill({ contentType: 'text/css', body: base }));
			await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
			return p;
		};
		const A = await open('Анна', viewport, touch), B = await open('Боб', { width: 1280, height: 800 }, false);
		await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
		const code = await A.evaluate(() => __nh.state.lobby.code);
		await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
		await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
		await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
		for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await wait(1500);
		await end(code);
		await A.waitForFunction(() => !document.getElementById('screen-over').hidden && document.querySelector('#screen-over .big-tile'), null, { timeout: 10000 });
		await wait(1200);
		const row = { view: name, at: {} };
		for (const at of ['top', 'mid', 'bottom']) {
			const m = await A.evaluate((at) => {
				const s = document.getElementById('screen-over');
				s.scrollTop = at === 'top' ? 0 : at === 'mid' ? (s.scrollHeight - s.clientHeight) / 2 : s.scrollHeight;
				const sb = s.getBoundingClientRect(), cs = getComputedStyle(s);
				// The screen shows its content inside its padding box: a bottom border clips it.
				const clip = { x: sb.x, y: sb.y + parseFloat(cs.borderTopWidth), w: sb.width, h: sb.height - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth) };
				const vis = (n) => n && !n.closest('[hidden]') && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden';
				const floats = ['snd-toggle', 'snd-more', 'netinfo'].map((id) => document.getElementById(id)).filter(vis).map((n) => { const b = n.getBoundingClientRect(); return { id: n.id, x: b.x, y: b.y, w: b.width, h: b.height }; });
				// Text of the screen: each text node's line boxes, cut to what the screen shows.
				const texts = [], walk = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
				for (let t; (t = walk.nextNode());) {
					if (!t.textContent.trim() || !vis(t.parentElement)) continue;
					const r = document.createRange(); r.selectNodeContents(t);
					for (const b of r.getClientRects()) {
						const x0 = Math.max(b.x, clip.x), y0 = Math.max(b.y, clip.y), x1 = Math.min(b.right, clip.x + clip.w), y1 = Math.min(b.bottom, clip.y + clip.h);
						if (x1 - x0 > 1 && y1 - y0 > 1) texts.push({ text: t.textContent.trim().slice(0, 24), x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
					}
				}
				return { floats, texts, border: cs.borderBottomWidth };
			}, at);
			await A.screenshot({ path: path.join(out, `${name}-${at}.png`) });
			const covers = m.floats.flatMap((f) => m.texts.filter((t) => hit(f, t)).map((t) => `${f.id}: ${t.text}`));
			row.at[at] = { covers: [...new Set(covers)], border: m.border, floats: m.floats.map((f) => `${f.id}@${Math.round(f.x)},${Math.round(f.y)}`) };
		}
		rows.push(row); console.log(name, JSON.stringify(row.at));
		await A.context().close(); await B.context().close();
	}
} finally {
	await browser?.close(); child.kill(); await exit; fs.rmSync(runs, { recursive: true, force: true });
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, rows }, null, 1) + '\n');
}
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of rows) for (const [at, v] of Object.entries(r.at)) assert.deepEqual(v.covers, [], `${r.view} ${at}: floating buttons on the results text`);
	console.log('Results floats: the sound buttons and the network line lie off the results text at every scroll on the phones: OK');
}
