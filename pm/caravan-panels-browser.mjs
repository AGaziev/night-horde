// Issue #67: caravan edge pointer stays readable with the caravan card and the sound panel both open.
// Real browser + native WS server; test-only IPC only moves the caravan relative to the hero.
// Usage: PLAYWRIGHT_MODULE=/path/to/playwright REVIEW_OUTPUT=/tmp/out [REVIEW_PORT=34631] [UI_BASE=origin/main] node pm/caravan-panels-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT;
assert.ok(out, 'Set persistent REVIEW_OUTPUT');
fs.mkdirSync(out, { recursive: true });
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'caravan-panels-')), port = +(process.env.REVIEW_PORT || 34631), url = 'http://127.0.0.1:' + port;
const wrapper = `const{Room}=await import(${JSON.stringify(root + 'app/server/game.js')});const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;return v;};process.on('message',m=>{const r=rooms.get(m.code);if(!r)return;if(m.cmd==='caravan')r.time=r.runLength*.35;if(m.cmd==='direction'){const h=[...r.heroes.values()][0],x=h.x+m.dx*1800,y=h.y+m.dy*1800;Object.assign(r.caravan,{ax:x,ay:y,bx:x,by:y,x,y,progress:0});r.snapshot();}process.send({request:m.request});});await import(${JSON.stringify(root + 'app/server/server.js')});`;
fs.writeFileSync(path.join(out, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(out, 'server-wrapper.mjs')], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let browser, request = 0;
const rows = [], errors = [];

function ipc(cmd, code, dx, dy) {
	const id = ++request;
	return new Promise(resolve => {
		const f = m => { if (m.request === id) { child.off('message', f); resolve(m); } };
		child.on('message', f);
		child.send({ cmd, code, dx, dy, request: id });
	});
}
const frames = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

async function inspect(p) {
	return p.evaluate(() => {
		const g = __nh.game, h = __nh.renderer.toScreen(g.local.x, g.local.y, {}), a = document.querySelector('.fx-arrow-caravan');
		const span = a.querySelector('span'), svg = a.querySelector('svg').getBoundingClientRect(), label = span.getBoundingClientRect();
		const matrix = new DOMMatrix(getComputedStyle(a).transform), card = document.querySelector('#hud-caravan'), cv = g.latest().cv;
		const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
		const obstacles = [['card', card], ...Array.from(document.querySelectorAll('.hud-hp,.hud-icon,#hud-time,#hud-mode,#hud-peak,#hud-event,#hud-outposts,.hud-kills,#hud-allies,#hud-pause,#hud-boss'), (e, i) => ['hud' + i, e]), ['radar', document.querySelector('.fx-minimap')], ['sound', document.querySelector('#snd')], ['panel', document.querySelector('#snd-panel')], ['joystick', document.querySelector('#joystick')]]
			.filter(([, e]) => e && !e.hidden).map(([name, e]) => ({ name, box: e.getBoundingClientRect().toJSON() })).filter(o => o.box.width && o.box.height);
		return {
			obstacles: obstacles.map(o => ({ name: o.name, ...o.box })), hero: h, anchor: { x: matrix.m41, y: matrix.m42 }, svg: svg.toJSON(), label: label.toJSON(),
			labelText: span.textContent, labelAria: span.getAttribute('aria-label'), fontSize: getComputedStyle(span).fontSize,
			expectedDist: Math.round(Math.hypot(cv.x - g.local.x, cv.y - g.local.y)),
			open: card.open, panelOpen: !document.querySelector('#snd-panel').hidden, focus: document.activeElement?.id || document.activeElement?.tagName,
			overlaps: obstacles.map(o => ({ name: o.name, icon: overlap(svg, o.box), label: overlap(label, o.box) })),
			inViewport: [svg, label].every(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight),
		};
	});
}

try {
	for (let i = 0; i < 100; i++) { if (await fetch(url + '/health').then(r => r.ok, () => false)) break; await wait(30); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [width, height, mobile = true] of [[568, 320], [320, 568], [390, 844], [844, 390], [1280, 720, false]]) {
		const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile }), p = await ctx.newPage();
		p.on('pageerror', e => errors.push({ width, height, error: String(e) }));
		p.on('console', m => { if (m.type() === 'error') errors.push({ width, height, console: m.text() }); });
		if (process.env.UI_BASE) await p.route('**/js/display.js', route => route.fulfill({ contentType: 'text/javascript', body: execFileSync('git', ['show', process.env.UI_BASE + ':app/public/js/display.js'], { cwd: root, encoding: 'utf8' }) }));
		await p.goto(url);
		await p.locator('#menu-create').click();
		await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.latest());
		const code = await p.evaluate(() => __nh.state.lobby.code);
		await ipc('caravan', code);
		await p.locator('#hud-caravan').waitFor({ state: 'visible' });
		await ipc('direction', code, -1, 1);
		await p.waitForFunction(() => { const g = __nh.game, cv = g.latest()?.cv; return cv && cv.x < g.local.x - 1000 && cv.y > g.local.y + 1000 && document.querySelector('.fx-arrow-caravan')?.style.display !== 'none'; });
		const row = async state => { await frames(p); await wait(60); await frames(p); const g = await inspect(p); rows.push({ width, height, state, ...g }); await p.screenshot({ path: path.join(out, `${width}x${height}-${state}.png`) }); return g; };
		await row('closed');
		// Keyboard: the card summary opens with Enter, the sound panel toggles from its button.
		await p.locator('#hud-caravan-status').focus();
		await p.keyboard.press('Enter');
		assert.ok(await p.locator('#hud-caravan').evaluate(e => e.open), 'card opens with Enter');
		await (mobile ? p.locator('#snd-more').tap() : p.locator('#snd-more').click());
		await p.locator('#snd-panel').waitFor({ state: 'visible' });
		await row('panels');
		await p.keyboard.press('Escape');
		await p.locator('#snd-panel').waitFor({ state: 'hidden' });
		await row('restored');
		// Re-open both panels and check the cached steady state does no layout reads.
		await (mobile ? p.locator('#snd-more').tap() : p.locator('#snd-more').click());
		await p.locator('#snd-panel').waitFor({ state: 'visible' });
		await frames(p);
		const cache = await p.evaluate(async () => {
			const o = __nh.renderer.overlay, a = __nh.renderer.arrowList(__nh.game, 0).find(a => a.kind === 'caravan');
			o.arrows([a]); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); o.arrows([a]);
			let bounds = 0, sizes = 0;
			const b = Element.prototype.getBoundingClientRect, keys = ['offsetWidth', 'offsetHeight'], desc = keys.map(k => Object.getOwnPropertyDescriptor(HTMLElement.prototype, k));
			Element.prototype.getBoundingClientRect = function (...args) { bounds++; return b.apply(this, args); };
			for (let i = 0; i < keys.length; i++) Object.defineProperty(HTMLElement.prototype, keys[i], { ...desc[i], get() { sizes++; return desc[i].get.call(this); } });
			const t0 = performance.now();
			try { for (let i = 0; i < 120; i++) o.arrows([a]); } finally { Element.prototype.getBoundingClientRect = b; keys.forEach((k, i) => Object.defineProperty(HTMLElement.prototype, k, desc[i])); }
			const ms = performance.now() - t0;
			// Same timing without the read counters: steady-state cost per frame.
			const t1 = performance.now(); for (let i = 0; i < 1200; i++) o.arrows([a]);
			return { steadyCalls: 120, boundsReads: bounds, sizeReads: sizes, instrumentedMs: +ms.toFixed(3), usPerCall: +((performance.now() - t1) / 1200 * 1000).toFixed(2) };
		});
		rows.push({ width, height, state: 'cache', cache });
		await ctx.close();
	}
	const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ node: process.version, head, displaySource: process.env.UI_BASE || 'worktree', rows, errors }, null, 2));
	const failures = [];
	for (const r of rows) {
		const where = { width: r.width, height: r.height, state: r.state };
		if (r.cache) { if (r.cache.boundsReads || r.cache.sizeReads) failures.push({ ...where, cache: r.cache }); continue; }
		const center = { x: (r.label.left + r.label.right) / 2, y: (r.label.top + r.label.bottom) / 2 };
		for (const [point, name] of [[r.anchor, 'icon'], [center, 'label']]) if (point.x >= r.hero.x || point.y <= r.hero.y) failures.push({ ...where, wrongQuadrant: name, point, hero: r.hero });
		// Compact label must stay next to its icon, not elsewhere in the strip.
		if (r.labelAria && Math.max(r.label.top - r.svg.bottom, r.svg.top - r.label.bottom) > 12) failures.push({ ...where, detachedLabel: { svg: r.svg, label: r.label } });
		if (!r.inViewport || r.overlaps.some(o => o.icon > .1 || o.label > .1)) failures.push({ ...where, inViewport: r.inViewport, overlaps: r.overlaps.filter(o => o.icon > .1 || o.label > .1) });
		if (!r.labelText.includes(String(r.expectedDist))) failures.push({ ...where, labelText: r.labelText, expectedDist: r.expectedDist });
		if (!/Караван · \d+ ед\./.test(r.labelAria ?? r.labelText)) failures.push({ ...where, accessibleName: r.labelAria });
		if (r.state !== 'panels' && !/^◆ Караван · \d+ ед\.$/.test(r.labelText)) failures.push({ ...where, expectedFullLabel: r.labelText });
	}
	if (errors.length) failures.push({ errors });
	fs.writeFileSync(path.join(out, 'failures.json'), JSON.stringify(failures, null, 2));
	assert.deepEqual(failures, []);
	console.log('PASS caravan SW pointer readable with card+sound panel at 568x320, 320x568, 390x844, 844x390 (touch) and 1280x720 (mouse); full label when panel closed; 0 layout reads in steady state');
} finally {
	await browser?.close(); child.kill(); await exit; fs.closeSync(log); fs.rmSync(runs, { recursive: true, force: true });
}
