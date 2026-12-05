// Issue #247: Подкова and Клевер show their pixel icons (PASSIVES[id].sprite) on the Altar swap card, the back of the
// «Кузня удачи» card and the evolution card that needs Подкова, as on the pick card and in the HUD; a blocked PNG brings
// the symbol back. Real server and client in a run; the offers are drawn by the production ui.js from the messages the
// server sends for them (shapes from game.js: swapCards, legendaryReforge, evoCard).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/artifact-icons [UI_BASE=origin/main] node pm/artifact-icons-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'artifact-icons');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true], ['320x568', { width: 320, height: 568 }, true], ['568x320', { width: 568, height: 320 }, true]];
const port = +(process.env.PORT || 34247), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'artifact-icons-'));
const child = spawn(process.execPath, ['app/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [], errors = [];
// The scenes: what the server sends for them, built from content.js in the page.
const SCENES = {
	altar: `const { PASSIVES } = await import('/shared/content.js');
		const replace = ['might','haste','vigor','swift','magnet','area'].map((id) => ({ id, name: PASSIVES[id].name, level: 2 }));
		const card = (id) => ({ id, kind: 'swap', level: 1, replace, name: PASSIVES[id].name, icon: PASSIVES[id].icon, desc: PASSIVES[id].desc });
		__nh.ui.showOffer({ t: 'lvl', choices: [card('luck'), card('clover')], pending: 0, rerolls: 0, bans: 0, skipXp: 0, slots: [1, 6, 6, 6], offerEpoch: 1 });`,
	forge: `__nh.ui.showOffer({ t: 'lvl', choices: [{ id: 'forge', kind: 'forge', name: 'Кузня удачи', icon: '⚒', desc: 'Случайный предмет +1 уровень', level: 1 }], pending: 0, rerolls: 0, bans: 0, skipXp: 0, slots: [1, 6, 2, 6], offerEpoch: 2 });
		__nh.ui.holdForge(0);
		__nh.ui.showForgeResult({ t: 'reforge', source: 'forge', result: { id: 'luck', kind: 'passive', name: 'Подкова', from: 2, to: 3, rar: 3, bonus: '+22% к находкам' } });`,
	evo: `const { EVOS, WEAPONS, PASSIVES } = await import('/shared/content.js');
		const id = Object.keys(EVOS).find((k) => EVOS[k].requires === 'luck'), E = EVOS[id];
		__nh.ui.showOffer({ t: 'lvl', choices: [{ id, kind: 'evo', name: E.name, icon: E.icon, desc: E.desc, level: 1, from: E.from, requires: E.requires,
			fromIcon: WEAPONS[E.from].icon, fromName: WEAPONS[E.from].name, reqIcon: PASSIVES.luck.icon, reqName: PASSIVES.luck.name }], pending: 0, rerolls: 0, bans: 0, skipXp: 0, slots: [1, 6, 1, 6], offerEpoch: 3 });`,
	pick: `const { PASSIVES } = await import('/shared/content.js');
		const card = (id) => ({ id, kind: 'passive', level: 1, name: PASSIVES[id].name, icon: PASSIVES[id].icon, desc: PASSIVES[id].desc });
		__nh.ui.showOffer({ t: 'lvl', choices: [card('luck'), card('clover')], pending: 0, rerolls: 0, bans: 0, skipXp: 0, slots: [1, 6, 0, 6], offerEpoch: 4 });`,
};
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) for (const blocked of [false, true]) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		if (blocked && name !== '390x844') continue; // the fallback once is enough
		const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
		if (base) for (const f of BASE_FILES) await p.route(`${game}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
		if (blocked) await p.route('**/sprites/icon_*.png', (r) => r.abort());
		await p.goto(game + '/'); await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click(); await p.waitForSelector('#screen-lobby:not([hidden])');
		await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await wait(500);
		for (const [scene, code] of Object.entries(SCENES)) {
			await p.evaluate(`(async () => { __nh.ui.resetForge?.(); __nh.ui.hideOffer(); ${code} })()`);
			await wait(700);
			const m = await p.evaluate(() => [...document.querySelectorAll('#levelup .card .card-icon, #levelup .card .duo-part')].map((n) => {
				const img = n.querySelector('img');
				return { text: n.textContent.trim(), img: img && { src: img.getAttribute('src'), alt: img.alt, loaded: img.complete && img.naturalWidth > 0, w: Math.round(img.getBoundingClientRect().width), pixel: getComputedStyle(img).imageRendering } };
			}).filter((x) => x.img || /Ω|🍀/.test(x.text)));
			const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
			await p.screenshot({ path: path.join(out, `${name}${blocked ? '-blocked' : ''}-${scene}.png`) });
			results.push({ view: name, blocked, scene, icons: m, wide });
			console.log(name, blocked ? 'blocked' : '', scene, JSON.stringify(m));
		}
		await ctx.close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		const tag = `${r.view}${r.blocked ? ' blocked' : ''} ${r.scene}`;
		assert.ok(r.icons.length >= 1, `${tag}: an artifact icon is drawn`);
		assert.equal(r.wide, false, `${tag}: no sideways scroll`);
		for (const i of r.icons) {
			if (r.blocked) { assert.equal(i.img, null, `${tag}: the picture leaves on a failed load`); assert.match(i.text, /Ω|🍀/, `${tag}: the symbol comes back`); continue; }
			assert.ok(i.img && i.img.loaded, `${tag}: the pixel icon is drawn (${i.text})`);
			assert.match(i.img.src, /^\/sprites\/icon_(luck|clover)\.png$/);
			assert.match(i.img.alt, /^(Ω|🍀)$/);
			assert.equal(i.img.pixel, 'pixelated');
			assert.equal(i.img.w, r.scene === 'evo' ? 16 : 32, `${tag}: icon size`);
		}
	}
	console.log('Artifact icons: Подкова and Клевер as pixel icons on the Altar, the forge back, the evolution and pick cards; the symbol on a failed load: OK');
}
