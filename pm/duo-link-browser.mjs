// Issue #308: the duo pointer in the weapon row never crosses the icons. On a phone the row wraps; there both slots of
// a pair are framed and numbered (no line); on desktop in one row the line under the two icons stays as it was.
// Real server (pm/duo-link-scene.mjs: 6 weapons, two ready duos) and client. A resize of the page re-lays it out.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/duo-link [UI_BASE=origin/main NO_ASSERT=1] node pm/duo-link-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'duo-link');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['320x568', { width: 320, height: 568 }, true], ['390x844', { width: 390, height: 844 }, true],
	['568x320', { width: 568, height: 320 }, true], ['desktop-1280x800', { width: 1280, height: 800 }, false]];
const port = +(process.env.PORT || 34308), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-link-'));
const child = spawn(process.execPath, ['pm/duo-link-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [], errors = [];
// The row: icon boxes, rows (distinct tops), lines and the icons each line crosses, framed slots and their numbers.
const measure = (p) => p.evaluate(() => {
	const box = document.getElementById('hud-weapons');
	const R = (n) => { const b = n.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
	const icons = [...box.querySelectorAll('.hud-icon')].map((n, i) => ({ i, ...R(n), peer: n.classList.contains('duo-peer'), state: n.classList.contains('ready') ? 'ready' : n.classList.contains('warm') ? 'warm' : '', mark: n.querySelector('.duo-peer-mark')?.textContent ?? null }));
	// A rotated line: sample points along it against every icon box.
	const lines = [...box.querySelectorAll('.duo-link')].map((n) => {
		const bb = n.getBoundingClientRect(), cs = getComputedStyle(n), m = new DOMMatrix(cs.transform === 'none' ? undefined : cs.transform);
		const ang = Math.atan2(m.b, m.a), len = parseFloat(n.style.width), br = box.getBoundingClientRect();
		const x0 = br.left + parseFloat(n.style.left) + box.clientLeft, y0 = br.top + parseFloat(n.style.top) + box.clientTop;
		const crossed = new Set();
		for (let t = 0; t <= len; t += 1) {
			const x = x0 + Math.cos(ang) * t, y = y0 + Math.sin(ang) * t;
			for (const ic of icons) if (x > ic.x + 1 && x < ic.x + ic.w - 1 && y > ic.y + 1 && y < ic.y + ic.h - 1) crossed.add(ic.i);
		}
		return { x: Math.round(bb.left), y: Math.round(bb.top), w: Math.round(bb.width), h: Math.round(bb.height), angle: Math.round(ang * 180 / Math.PI), crossed: [...crossed] };
	});
	const marks = [...box.querySelectorAll('.duo-peer-mark')].map((n) => R(n));
	return { icons, rows: new Set(icons.map((ic) => Math.round(ic.y))).size, lines, marks };
});
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
		if (base) for (const f of BASE_FILES) await p.route(`${game}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
		await p.goto(game + '/'); await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click(); await p.waitForSelector('#screen-lobby:not([hidden])');
		await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await p.waitForFunction(() => document.querySelectorAll('#hud-weapons .hud-icon').length >= 6, null, { timeout: 15000 });
		await p.evaluate(() => { document.getElementById('toasts').replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; }); });
		await wait(800);
		const m = await measure(p);
		await p.screenshot({ path: path.join(out, `${name}.png`) });
		const hb = await p.evaluate(() => { const b = document.getElementById('hud-weapons').getBoundingClientRect(); return { x: Math.max(0, b.left - 8), y: Math.max(0, b.top - 8), width: b.width + 16, height: b.height + 16 }; });
		await p.screenshot({ path: path.join(out, `${name}-row.png`), clip: hb });
		const row = { view: name, rows: m.rows, lines: m.lines, peers: m.icons.filter((ic) => ic.peer).map((ic) => `${ic.i}:${ic.mark}:${ic.state}`), marksOnIcons: [] };
		// A number badge must not lie on a neighbouring icon (its own icon is fine).
		for (const mk of m.marks) for (const ic of m.icons) {
			const own = mk.x >= ic.x - 6 && mk.x + mk.w <= ic.x + ic.w + 6 && mk.y >= ic.y - 6 && mk.y <= ic.y + ic.h;
			if (!own && mk.x < ic.x + ic.w - 1 && ic.x < mk.x + mk.w - 1 && mk.y < ic.y + ic.h - 1 && ic.y < mk.y + mk.h - 1) row.marksOnIcons.push(ic.i);
		}
		// On a phone: turn the page to desktop width in place — the marks give way to the lines without a new snapshot.
		if (touch) {
			await p.setViewportSize({ width: 1280, height: 800 });
			await wait(500);
			const d = await measure(p);
			row.resized = { rows: d.rows, lines: d.lines.length, peers: d.icons.filter((ic) => ic.peer).length };
		}
		results.push(row);
		console.log(name, JSON.stringify(row));
		await ctx.close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		for (const l of r.lines) assert.deepEqual(l.crossed, [], `${r.view}: a duo line crosses icons ${l.crossed}`);
		if (r.rows > 1) {
			assert.equal(r.lines.length, 0, `${r.view}: a wrapped row has no lines`);
			assert.deepEqual([...r.peers].sort(), ['0:1:ready', '1:2:ready', '4:1:ready', '5:2:ready'], `${r.view}: both slots of each pair framed and numbered`);
			assert.deepEqual(r.marksOnIcons, [], `${r.view}: the numbers stay on their own icons`);
		} else {
			assert.equal(r.lines.length, 2, `${r.view}: one row keeps the two lines`);
			assert.ok(r.lines.every((l) => l.angle === 0), `${r.view}: the lines run along the row`);
			assert.equal(r.peers.length, 0, `${r.view}: no frames in one row`);
		}
		if (r.resized) assert.ok(r.resized.rows === 1 && r.resized.lines === 2 && r.resized.peers === 0, `${r.view}: widened in place, the lines are back: ${JSON.stringify(r.resized)}`);
	}
	assert.ok(results.some((r) => r.rows > 1), 'a phone view wraps the row');
	console.log('Duo links: a wrapped weapon row frames and numbers both slots of a pair, no line across the icons; one row keeps the line:', results.map((r) => r.view).join(', '), ': OK');
}
