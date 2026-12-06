// #292: frames of «Рассветная метка» from the hero's screen on desktop (1280×800), phones (390×844 and 320×568, touch,
// DPR 2) and landscape phones (844×390, 568×320), on the real server and client (pm/finale-dawn-scene.mjs): the toast with its
// name and bonus at ×1, ×2, ×3, the HUD line under the Lord's bar with the stacks and the seconds, the same line after a
// reconnect while the mark is on (its first snapshot already carries it), and gone once it runs out.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/finale-dawn [VIEWS=desktop,390,320,844,568] node pm/finale-dawn-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'finale-dawn');
fs.mkdirSync(out, { recursive: true });
const PHONE = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const VIEW = {
	desktop: { viewport: { width: 1280, height: 800 } },
	390: { viewport: { width: 390, height: 844 }, ...PHONE },
	320: { viewport: { width: 320, height: 568 }, ...PHONE },
	844: { viewport: { width: 844, height: 390 }, ...PHONE },
	568: { viewport: { width: 568, height: 320 }, ...PHONE },
};
const VIEWS = (process.env.VIEWS ?? 'desktop,390,320,844,568').split(',');
let browser; const results = [], errors = [];
// The HUD line and the toasts as they are on the screen.
const state = (p) => p.evaluate(() => {
	const line = document.getElementById('hud-boss-dawn'), r = line.getBoundingClientRect();
	const shown = !line.closest('[hidden]') && r.width > 0;
	const toasts = [...document.querySelectorAll('#toasts .toast')].filter((n) => getComputedStyle(n).display !== 'none');
	const box = (n) => { const b = n.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
	const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
	const lineBox = shown ? box(line) : null;
	// What the HUD line must not lie on: the toasts, the HUD columns' lines, the sound buttons.
	const others = [...toasts, ...document.querySelectorAll('.hud-left > *, .hud-center > *, #hud-allies, #hud-support, .sound-btns, #hud-pause')]
		.filter((n) => !n.closest('[hidden]') && n.getClientRects().length && !n.contains(line));
	return {
		line: shown ? line.textContent : null, clipped: shown && line.scrollWidth > line.clientWidth + 1,
		inView: shown ? r.left >= 0 && r.right <= innerWidth && r.top >= 0 : null,
		covers: lineBox ? others.filter((n) => hit(lineBox, box(n))).map((n) => n.id || n.className || n.tagName) : [],
		toasts: toasts.map((n) => ({ text: n.textContent, cut: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1 })),
		stacks: __nh.game.dawnOf(__nh.state.me),
		// #290/#301: the Lord's phase beside his name stays whole and on the screen with the mark's line under the bar.
		phase: (() => {
			const n = document.getElementById('hud-boss-phase'), b = n.getBoundingClientRect();
			return n.hidden ? null : { text: n.textContent, whole: n.scrollWidth <= n.clientWidth + 1 && b.left >= 0 && b.right <= innerWidth && b.width > 0 };
		})(),
		title: document.getElementById('hud-boss-title').textContent,
	};
});
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34920);
	for (const view of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finale-dawn-'));
		const child = spawn(process.execPath, ['pm/finale-dawn-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const p = await (await browser.newContext(VIEW[view])).newPage();
			p.on('pageerror', (e) => errors.push(`${view}: ${e.message}`));
			await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill('Анна'); await p.locator('#menu-name').blur();
			await p.locator('#menu-create').click(); await p.waitForFunction(() => __nh.state.lobby?.code);
			await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			const r = { view, frames: [] };
			for (const n of [1, 2, 3]) {
				const want = `Рассветная метка ×${n}: +${n * 8}% по Владыке`;
				await p.waitForFunction((w) => [...document.querySelectorAll('#toasts .toast')].some((t) => t.textContent === w), want, { timeout: 40000 });
				await wait(250);
				await p.screenshot({ path: path.join(out, `${view}-x${n}.png`) });
				r.frames.push({ id: `x${n}`, want, ...(await state(p)) });
			}
			// Reconnect while the mark is on: the first snapshot of a fresh page already carries it (no stack gained, no toast).
			await p.reload(); await p.waitForFunction(() => window.__nh?.game.running && window.__nh.net.connected);
			// A solo run waits on the pause screen after a reconnect: «Продолжить», as the player would.
			await p.locator('#pause-resume').click({ timeout: 8000 });
			await p.waitForFunction(() => __nh.game.latest()?.fin);
			await p.waitForFunction(() => !document.getElementById('hud-boss-dawn').hidden, null, { timeout: 8000 });
			await wait(250);
			await p.screenshot({ path: path.join(out, `${view}-reconnect.png`) });
			r.frames.push({ id: 'reconnect', ...(await state(p)) });
			await p.waitForFunction(() => document.getElementById('hud-boss-dawn').hidden, null, { timeout: 12000 });
			await wait(200);
			await p.screenshot({ path: path.join(out, `${view}-gone.png`) });
			r.frames.push({ id: 'gone', ...(await state(p)) });
			results.push(r);
			console.log(view, JSON.stringify(r.frames.map((f) => [f.id, f.phase?.text, f.line, f.stacks, f.clipped, f.covers, f.toasts.filter((t) => t.text.startsWith('Рассвет'))])));
			await p.context().close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ errors, results }, null, 1) + '\n');
assert.deepEqual(errors, [], 'no page errors');
for (const r of results) {
	const back = r.frames.find((x) => x.id === 'reconnect');
	assert.ok(back.stacks >= 1 && new RegExp(`^☀ (Рассветная метка |Рассв\\. метка )?×${back.stacks} · \\+${back.stacks * 8}% · [1-6] с$`).test(back.line ?? ''), `${r.view} reconnect: the HUD line (${back.line})`);
	assert.ok(!back.clipped && back.inView && !back.covers.length, `${r.view} reconnect: stacks, bonus and seconds seen whole`);
	for (const f of r.frames.filter((x) => /^x\d$/.test(x.id))) {
		const n = +f.id.slice(1);
		assert.equal(f.stacks, n, `${r.view} ${f.id}: stacks in the snapshot`);
		assert.match(f.line ?? '', new RegExp(`^☀ (Рассветная метка |Рассв\\. метка )?×${n} · \\+${n * 8}% · [1-6] с$`), `${r.view} ${f.id}: the HUD line`);
		assert.ok(!f.clipped && f.inView, `${r.view} ${f.id}: the HUD line fits`);
		assert.deepEqual(f.covers, [], `${r.view} ${f.id}: the HUD line lies on nothing`);
		assert.ok(f.phase?.whole && /^\u00a0· фаза [23]$/.test(f.phase.text) && f.title === 'Владыка ночи', `${r.view} ${f.id}: the Lord's name and phase beside the mark (${JSON.stringify(f.phase)})`);
		const t = f.toasts.find((x) => x.text === f.want);
		// 568×320 puts two toasts side by side under the hero and shortens both (the layout of every toast there, not this
		// one's); a toast alone reads whole, and the HUD line carries the same numbers whole.
		const sideBySide = r.view === '568' && f.toasts.length > 1;
		assert.ok(t && (!t.cut || sideBySide), `${r.view} ${f.id}: the toast is read whole`);
	}
	assert.equal(r.frames.at(-1).line, null, `${r.view}: the line is gone once the mark runs out`);
}
console.log('Finale dawn mark: the toast at ×1, ×2, ×3, the HUD line with stacks and seconds, gone when it runs out on', VIEWS.join(', '), ': OK');
