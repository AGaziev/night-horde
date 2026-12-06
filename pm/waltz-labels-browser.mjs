// #295: on desktop (1280×800), 390×844 and 568×320 the name of the caught hero reads whole: the «A ⇄ D» / «◀ тапайте ▶»
// line and the chain icon stand under him, not on his name, and nothing of the waltz is under the «Капкан!» banner.
// The caught hero also carries three «Рассветная метка» pips (put into the snapshot for the measured frame): they lie
// neither on the name nor on the hint.
// Two heroes, the real server and client (pm/finale-trap-scene.mjs catches the first one). The boxes are taken from the
// real drawing: fillText/drawImage of one frame are recorded with the canvas transform, in CSS px.
// UI_BASE=<rev> serves render.js of that revision (frames «before»; run with NO_ASSERT=1).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/waltz-labels [UI_BASE=origin/main NO_ASSERT=1] node pm/waltz-labels-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'waltz-labels');
fs.mkdirSync(out, { recursive: true });
const base = process.env.UI_BASE ? execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/js/render.js`], { cwd: root, encoding: 'utf8' }) : null;
const VIEW = {
	desktop: { viewport: { width: 1280, height: 800 } },
	'390x844': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	'568x320': { viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const VIEWS = (process.env.VIEWS ?? 'desktop,390x844,568x320').split(',');
let browser; const rows = [], errors = [];
// One frame of the drawing: the name «Анна», the hint and the 32 px chain icon, as screen boxes in CSS px.
const record = (p) => p.evaluate(async () => {
	const ctx = __nh.renderer.ctx, dpr = ctx.canvas.width / ctx.canvas.clientWidth, rec = [];
	const pt = (x, y) => { const m = ctx.getTransform(); return { x: (m.a * x + m.c * y + m.e) / dpr, y: (m.b * x + m.d * y + m.f) / dpr, s: Math.hypot(m.a, m.b) / dpr }; };
	const fill = ctx.fillText, draw = ctx.drawImage, arc = ctx.arc;
	// Pips: small gold circles (radius 3.5–4.5 world px) drawn by drawWaltzHeroes.
	ctx.arc = function (x, y, r, ...rest) {
		if (r >= 3 && r <= 5) { const c = pt(x, y); rec.push({ what: 'pip', x: c.x - r * c.s, y: c.y - r * c.s, w: 2 * r * c.s, h: 2 * r * c.s }); }
		return arc.call(this, x, y, r, ...rest);
	};
	ctx.fillText = function (text, x, y, ...rest) {
		if (text === 'Анна' || /A ⇄ D|тапайте/.test(text)) {
			const w = this.measureText(text), c = pt(x, y);
			const up = w.actualBoundingBoxAscent, down = w.actualBoundingBoxDescent;
			rec.push({ what: text === 'Анна' ? 'name' : 'hint', x: c.x - w.width / 2 * c.s, w: w.width * c.s, y: c.y - up * c.s, h: (up + down) * c.s });
		}
		return fill.call(this, text, x, y, ...rest);
	};
	ctx.drawImage = function (img, sx, sy, sw, sh, dx, dy, dw, dh, ...rest) {
		if (arguments.length >= 9 && sw === 32 && sh === 32 && Math.abs(dh - 22.4) < 0.5) {
			const a = pt(dx, dy), b = pt(dx + dw, dy + dh);
			rec.push({ what: 'icon', x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y });
		}
		return draw.apply(this, arguments);
	};
	await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
	ctx.fillText = fill; ctx.drawImage = draw; ctx.arc = arc;
	const one = (what) => { const all = rec.filter((r) => r.what === what); return all.length ? all.at(-1) : null; };
	const bn = document.getElementById('banner'), bb = bn && !bn.hidden ? bn.getBoundingClientRect() : null;
	// The pips of the last frame (the frame draws them once per hero).
	const pips = rec.filter((r) => r.what === 'pip').slice(-3);
	return { name: one('name'), hint: one('hint'), icon: one('icon'), pips, banner: bb ? { x: bb.left, y: bb.top, w: bb.width, h: bb.height, text: bn.textContent } : null, W: innerWidth, H: innerHeight };
});
const hit = (a, b) => a && b && a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const R = (b) => b && Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10) / 10 : v]));
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34950);
	for (const view of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waltz-labels-'));
		const child = spawn(process.execPath, ['pm/finale-trap-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const open = async (name, v) => {
				const p = await (await browser.newContext(VIEW[v])).newPage();
				p.on('pageerror', (e) => errors.push(`${view} ${name}: ${e.message}`));
				if (base && name === 'Анна') await p.route('**/js/render.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: base }));
				await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
				await p.locator('#menu-name').fill(name); await p.locator('#menu-name').blur();
				return p;
			};
			const A = await open('Анна', view), B = await open('Боб', 'desktop');
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await A.waitForFunction(() => !!__nh.game.myTrap(), null, { timeout: 60000, polling: 50 });
			await wait(700); // the banner comes to rest (#249)
			// Three dawn pips on the caught (own) hero, kept in the snapshot until the frames are taken.
			await A.evaluate(() => { const g = __nh.game, latest = g.latest; g.__latest = latest; g.latest = function (...a) { const s = latest.apply(this, a); return s ? { ...s, dawn: [[g.me, 3, 6]] } : s; }; });
			const m = await record(A);
			await A.screenshot({ path: path.join(out, `${view}-caught.png`) });
			const hx = m.W / 2, hy = m.H / 2;
			await A.screenshot({ path: path.join(out, `${view}-caught-zoom.png`), clip: { x: Math.max(0, hx - 110), y: Math.max(0, hy - 120), width: 220, height: Math.min(250, m.H - Math.max(0, hy - 120)) } });
			await A.evaluate(() => { __nh.game.latest = __nh.game.__latest; });
			const row = { view, name: R(m.name), hint: R(m.hint), icon: R(m.icon), banner: R(m.banner), pips: m.pips.map(R),
				pipsOnName: m.pips.some((b) => hit(b, m.name)), pipsOnHint: m.pips.some((b) => hit(b, m.hint)), pipsUnderBanner: m.pips.some((b) => hit(b, m.banner)),
				hintOnName: hit(m.hint, m.name), iconOnName: hit(m.icon, m.name), nameUnderBanner: hit(m.name, m.banner), hintUnderBanner: hit(m.hint, m.banner), iconUnderBanner: hit(m.icon, m.banner) };
			rows.push(row);
			console.log(view, JSON.stringify(row));
			await A.context().close(); await B.context().close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, rows }, null, 1) + '\n'); }
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of rows) {
		assert.ok(r.name && r.hint && r.icon && r.banner, `${r.view}: the name, the hint, the chain icon and the banner are all in the frame`);
		assert.ok(r.banner.text.startsWith('Капкан'), `${r.view}: the «Капкан!» banner`);
		assert.equal(r.hintOnName, false, `${r.view}: the hint off the name`);
		assert.equal(r.iconOnName, false, `${r.view}: the chain icon off the name`);
		assert.equal(r.nameUnderBanner, false, `${r.view}: the name clear of the banner`);
		assert.equal(r.hintUnderBanner || r.iconUnderBanner, false, `${r.view}: nothing of the waltz under the banner`);
		assert.ok(r.hint.y > r.name.y + r.name.h && r.icon.y > r.name.y + r.name.h, `${r.view}: the hint and the icon under the name`);
		assert.equal(r.pips.length, 3, `${r.view}: three dawn pips drawn`);
		assert.equal(r.pipsOnName, false, `${r.view}: the dawn pips off the name`);
		assert.equal(r.pipsOnHint, false, `${r.view}: the dawn pips off the hint`);
		assert.equal(r.pipsUnderBanner, false, `${r.view}: the dawn pips clear of the banner`);
	}
	console.log('Waltz labels: the caught hero\'s name whole, the hint and the chain icon under him and clear of «Капкан!» on', VIEWS.join(', '), ': OK');
}
