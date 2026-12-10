// Issue #386: every hero card in the lobby shows three own weapons (atlas icons of HERO_VERBS.family), and an own
// weapon card in the level-up offer carries «★ родное · <hero>». Real server and client; the offer is drawn by the
// production ui.js from the message shape game.js sends (rollRarities sets `native`).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=qa-evidence/386 [UI_BASE=origin/main] node pm/native-kin-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'native-kin');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['shared/content.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const prefix = process.env.UI_BASE ? 'before-' : '';
const VIEWS = [['1280x800', { width: 1280, height: 800 }, false], ['320x568', { width: 320, height: 568 }, true]];
const port = +(process.env.PORT || 34386), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-kin-'));
const child = spawn(process.execPath, ['app/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [], errors = [];
// Звонарь's level-up offer: his new own weapon cards next to a foreign one, as rollRarities marks them.
const OFFER = `const { HERO_VERBS, WEAPONS } = await import('/shared/content.js');
	const fam = HERO_VERBS.herald.family.filter((id) => id !== 'aura');
	const foreign = Object.keys(WEAPONS).find((id) => !HERO_VERBS.herald.family.includes(id));
	const card = (id, rar, native) => ({ id, kind: 'weapon', name: WEAPONS[id].name, icon: WEAPONS[id].icon, desc: WEAPONS[id].desc, level: 1 + rar, rar, from: 0, add: 1 + rar, ...(native ? { native: 'herald' } : {}) });
	__nh.ui.showOffer({ t: 'lvl', choices: [card(fam[0], 1, true), card(foreign, 0, false), ...(fam[1] ? [card(fam[1], 2, true)] : [])], pending: 0, rerolls: 0, bans: 0, skipXp: 0, slots: [1, 6, 0, 6], offerEpoch: 1 });`;
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
		if (base) for (const f of BASE_FILES) await p.route(`${game}/${f}*`, (r) => r.fulfill({ contentType: 'text/javascript', body: base[f] }));
		await p.goto(game + '/'); await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click(); await p.waitForSelector('#screen-lobby:not([hidden])');
		await wait(600);
		const kin = await p.evaluate(() => [...document.querySelectorAll('#lobby-heroes .hero-card')].map((c) => ({
			hero: c.querySelector('.hero-name')?.textContent,
			icons: [...c.querySelectorAll('.hero-kin > *')].map((n) => { const a = n.querySelector('.px-atlas'); return { text: n.textContent.trim(), atlas: !!a && /url\(/.test(getComputedStyle(a).backgroundImage), w: a ? Math.round(a.getBoundingClientRect().width) : 0 }; }),
		})));
		const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
		await p.screenshot({ path: path.join(out, `${prefix}lobby-${name}.png`) });
		if (!touch) await p.locator('#lobby-heroes').screenshot({ path: path.join(out, `${prefix}lobby-heroes-${name}.png`) });
		// The phone grid scrolls inside the lobby: one frame per row of two heroes.
		else for (let row = 0; row < 4; row++) {
			await p.locator('#lobby-heroes .hero-slot').nth(row * 2).evaluate((n) => n.scrollIntoView({ block: 'start' }));
			await wait(200);
			await p.screenshot({ path: path.join(out, `${prefix}lobby-heroes-${name}-row${row + 1}.png`) });
		}
		results.push({ view: name, scene: 'lobby', kin, wide });
		console.log(name, 'lobby', kin.map((k) => `${k.hero}:${k.icons.length}`).join(' '));
		if (!base) {
			await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await wait(500);
			await p.evaluate(`(async () => { __nh.ui.hideOffer(); ${OFFER} })()`);
			await wait(700);
			const badges = await p.evaluate(() => [...document.querySelectorAll('#levelup .card')].map((c) => ({ name: c.querySelector('.card-name, h3, .name')?.textContent ?? c.textContent.slice(0, 30), native: c.querySelector('.card-native')?.textContent ?? null })));
			await p.screenshot({ path: path.join(out, `offer-native-${name}.png`) });
			results.push({ view: name, scene: 'offer', badges, wide: await p.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
			console.log(name, 'offer', JSON.stringify(badges));
		}
		await ctx.close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, `${prefix}results.json`), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT && !base) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.equal(r.wide, false, `${r.view} ${r.scene}: no sideways scroll`);
		if (r.scene === 'lobby') {
			assert.equal(r.kin.length, 8, `${r.view}: eight heroes`);
			for (const k of r.kin) {
				assert.equal(k.icons.length, 3, `${r.view} ${k.hero}: three own weapons`);
				for (const i of k.icons) assert.ok(i.atlas && i.w > 0, `${r.view} ${k.hero}: the atlas icon is drawn (${i.text})`);
			}
		} else {
			assert.equal(r.badges.filter((b) => b.native).length, 2, `${r.view}: two own cards carry the badge`);
			for (const b of r.badges.filter((x) => x.native)) assert.match(b.native, /★ родное · Звонарь/);
		}
	}
	console.log('native-kin-browser: OK');
}
