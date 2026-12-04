// Issue #42 wave 1 evidence: the real client of each version against pm/finale-duel-scene.mjs of the same version, on
// desktop (1280×800) and a phone (390×844, touch, DPR 2), solo and PLAYERS (default 3) clients in one room.
// For every version it captures the named moments of the fight when they first happen, counts what is on the field
// and times renderer.draw on a mid-fight frame.
// BASE_APP=/path/to/baseline/app PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/f42 node pm/finale-duel-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'finale-duel');
fs.mkdirSync(out, { recursive: true });
const GROUP = +(process.env.PLAYERS ?? 3);
const versions = [['candidate', path.join(root, 'app')], ...(process.env.BASE_APP ? [['baseline', process.env.BASE_APP]] : [])];
// ONLY=candidate|baseline limits the pass to one version (results.json then holds only it).
if (process.env.ONLY) versions.splice(0, versions.length, ...versions.filter(([v]) => v === process.env.ONLY));
// Moments in the order they come; a predicate over window.__nh.game. «k» — share of the warning already filled.
const MOMENTS = {
	candidate: [
		['wave', 'g.warns.some(w => w.r === 200 && w.t / w.life > 0.5)'],
		['window', '(g.finale()?.open ?? 0) > 1.2'],
		['spokes', 'g.spokes.some(s => s.t / s.life > 0.5)'],
		['zone', 'g.warns.some(w => w.r === 95 && w.t / w.life > 0.5)'],
		['phase2', 'g.finale()?.duel === 2 && !document.getElementById("banner").hidden'],
		['charge', 'g.blines.some(l => l.w === 80 && l.t / l.life > 0.5)'],
		['rage', 'g.finale()?.duel === 3'],
		// A group's rage closes the ring (a solo arena keeps its size, so this comes at once).
		['closed', 'g.finale()?.duel === 3 && g.finale().r - g.finale().r1 < 2 && g.finale().phase >= 3'],
	],
	baseline: [
		['wave', 'g.warns.some(w => w.r === 190 && w.t / w.life > 0.5)'],
		['packs', 'g.latest().e.length / 6 > 30'],
		['rage', 'g.finale()?.phase === 3'],
	],
};
let browser; const results = [], errors = [];
async function server(app, port) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finale-duel-'));
	const child = spawn(process.execPath, ['pm/finale-duel-scene.mjs'], { cwd: root, env: { ...process.env, APP: app, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	return async () => { child.kill(); await once(child, 'exit').catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); };
}
async function client(url, name, mobile, tag) {
	const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 } });
	const p = await ctx.newPage();
	p.on('pageerror', (e) => errors.push(`${tag} ${name}: ${e.message}`));
	await p.goto(url);
	await p.waitForFunction(() => window.__nh?.net.connected);
	await p.locator('#menu-name').fill(name);
	await p.locator('#menu-name').blur();
	return p;
}
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34842);
	for (const [version, app] of versions) for (const players of [1, GROUP]) for (const mobile of [false, true]) {
		const tag = `${version}-${players}p-${mobile ? 'mobile' : 'desktop'}`, url = `http://127.0.0.1:${++port}`;
		const stop = await server(app, port);
		try {
			const pages = [];
			for (let i = 0; i < players; i++) pages.push(await client(url, ['Анна', 'Боб', 'Вера', 'Гоша'][i], i === 0 ? mobile : false, tag));
			const [A] = pages;
			await A.locator('#menu-create').click();
			await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			for (const p of pages.slice(1)) { await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click(); }
			await A.waitForFunction((n) => document.querySelectorAll('#lobby-players li').length >= n, players, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').click();
			for (const p of pages) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await A.waitForFunction(() => __nh.game.finale()?.phase >= 2, null, { timeout: 30000 });
			const seen = {};
			for (const [id, cond] of MOMENTS[version]) {
				const ok = await A.waitForFunction(`(() => { const g = window.__nh.game; return ${cond}; })()`, null, { timeout: 30000, polling: 30 }).then(() => true, () => false);
				if (!ok) { seen[id] = null; continue; }
				const state = await A.evaluate(() => {
					const g = __nh.game, f = g.finale(), s = g.latest();
					return { fight: f ? +(75 - f.left).toFixed(1) : null, duel: f?.duel ?? null, open: f?.open !== undefined ? +f.open.toFixed(2) : null, enemies: s.e.length / 6,
						hud: document.getElementById('hud-peak')?.textContent, bar: document.getElementById('hud-boss')?.className, banner: document.querySelector('.banner:not([hidden])')?.textContent ?? null };
				});
				await A.screenshot({ path: path.join(out, `${tag}-${id}.png`) });
				seen[id] = state;
			}
			// Frame cost on the live frame (renderer.draw + a 1-px readback), and the most enemies seen meanwhile.
			const timing = await A.evaluate(() => {
				const { game, renderer } = window.__nh, ms = [], ctx = renderer.ctx;
				for (let i = 0; i < 120; i++) { const t0 = performance.now(); renderer.draw(game, 0.016); ctx.getImageData(0, 0, 1, 1); ms.push(performance.now() - t0); }
				const s = ms.sort((a, b) => a - b);
				return { median: +s[60].toFixed(3), p95: +s[114].toFixed(3) };
			});
			results.push({ tag, version, players, mobile, seen, timing });
			console.log(tag, JSON.stringify(seen), JSON.stringify(timing));
			for (const p of pages) await p.context().close();
		} finally { await stop(); }
	}
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ runtime: process.version, chromium: browser.version(), errors, results }, null, 2) + '\n');
	assert.deepEqual(errors, [], 'no page errors');
} finally { await browser?.close(); }
