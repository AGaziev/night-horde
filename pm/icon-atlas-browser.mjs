// Issue #121: weapon and artifact icons from one pixel atlas instead of font symbols. Real server and client: the lobby
// hero cards and the «Книга связок», the HUD with six weapons and six artifacts, level-up cards with weapons and
// artifacts. UI_BASE=<rev> serves ui.js and style.css from that revision (the «before» frames); a blocked atlas brings the
// symbols back. Playwright is installed outside app/ and is never added to package.json.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/icon-atlas [UI_BASE=origin/main] node pm/icon-atlas-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'icon-atlas');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['1280x800', { width: 1280, height: 800 }, false, 1], ['320x568', { width: 320, height: 568 }, true, 2]];
const WEAPONS = ['bolt', 'whip', 'traps', 'lightning', 'frost', 'prism'], PASSIVES = ['might', 'haste', 'magnet', 'luck', 'clover', 'coil'];
const port = +(process.env.PORT || 34121), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'icon-atlas-'));
// Server wrapper: no spawns, the hero kept alive and armed with the loadout above.
const imp = (p) => JSON.stringify(path.join(root, p));
const wrapper = `const { Room } = await import(${imp('app/server/game.js')});
const start = Room.prototype.start, rooms = new Set();
Room.prototype.start = function () { const v = start.call(this); rooms.add(this); this.spawn = () => {};
	for (const h of this.heroes.values()) { h.weapons = new Map(${JSON.stringify(WEAPONS)}.map((id, k) => [id, { lvl: 1 + k % 5, t: 1e9 }]));
		h.passives = new Map(${JSON.stringify(PASSIVES)}.map((id, k) => [id, 1 + k % 5])); this.recalcMods(h); }
	return v; };
setInterval(() => { for (const r of rooms) { r.enemies = []; r.events.next = Infinity; r.bossIdx = r.bossAt.length; for (const h of r.heroes.values()) { h.hp = h.maxHp; h.offer = null; }
	if (!r.sentPassives && r.time > 0.5) { r.sentPassives = true; for (const h of r.heroes.values()) r.sendPassives(h); } } }, 50);
await import(${imp('app/server/server.js')});`;
fs.writeFileSync(path.join(dir, 'wrapper.mjs'), wrapper);
const child = spawn(process.execPath, [path.join(dir, 'wrapper.mjs')], { cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [], errors = [];
const card = (kind, ids) => `const C = await import('/shared/content.js'); const defs = ${JSON.stringify(kind)} === 'weapon' ? C.WEAPONS : C.PASSIVES;
	__nh.ui.showOffer({ t: 'lvl', choices: ${JSON.stringify(ids)}.map((id) => ({ id, kind: ${JSON.stringify(kind)}, level: 1, name: defs[id].name, icon: defs[id].icon, desc: defs[id].desc })),
		pending: 0, rerolls: 0, bans: 0, skipXp: 0, slots: [1, 6, 1, 6], offerEpoch: Math.random() * 1e9 | 0 });`;
const OFFERS = { 'cards-weapons': card('weapon', ['traps', 'lightning', 'sickle']), 'cards-artifacts': card('passive', ['coil', 'frostcore', 'magnet']) };
const measure = (p) => p.evaluate(() => ({
	ready: document.documentElement.classList.contains('icons-ready'),
	wide: document.documentElement.scrollWidth > innerWidth,
	pics: [...document.querySelectorAll('.px-atlas')].filter((n) => n.getClientRects().length).map((n) => {
		const r = n.getBoundingClientRect(), s = getComputedStyle(n);
		return { label: n.ariaLabel, w: r.width, h: r.height, bg: /icons\.png/.test(s.backgroundImage), pixel: s.imageRendering, font: s.fontSize };
	}),
}));
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch, dpr] of VIEWS) for (const blocked of [false, true]) {
		if (blocked && (base || name !== '320x568')) continue; // the fallback once is enough
		const tag = `${name}${blocked ? '-blocked' : ''}`;
		const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: dpr });
		const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
		if (base) for (const f of BASE_FILES) await p.route(`${game}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
		if (blocked) await p.route('**/sprites/icons.png', (r) => r.abort());
		await p.goto(game + '/'); await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click(); await p.waitForSelector('#screen-lobby:not([hidden])');
		await wait(600);
		await p.locator('#lobby-heroes').scrollIntoViewIfNeeded();
		await p.screenshot({ path: path.join(out, `${tag}-lobby.png`) });
		results.push({ tag, scene: 'lobby', ...(await measure(p)) });
		await p.evaluate(() => { const d = document.getElementById('duo-book'); d.open = true; d.scrollIntoView(); });
		await wait(300);
		await p.screenshot({ path: path.join(out, `${tag}-duo-book.png`) });
		results.push({ tag, scene: 'duo-book', ...(await measure(p)) });
		await p.evaluate(() => { document.getElementById('duo-book').open = false; });
		await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest() && document.querySelectorAll('#hud-weapons .hud-icon').length >= 6 && document.querySelectorAll('#hud-passives .hud-icon').length >= 6, null, { timeout: 20000 });
		await wait(800);
		await p.screenshot({ path: path.join(out, `${tag}-hud.png`) });
		results.push({ tag, scene: 'hud', ...(await measure(p)) });
		for (const [scene, code] of Object.entries(OFFERS)) {
			await p.evaluate(`(async () => { __nh.ui.hideOffer(); ${code} })()`);
			await wait(700);
			await p.screenshot({ path: path.join(out, `${tag}-${scene}.png`) });
			results.push({ tag, scene, ...(await measure(p)) });
		}
		await ctx.close();
	}
} catch (e) { console.error('page errors:', errors); throw e; } finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
for (const r of results) console.log(r.tag, r.scene, 'ready', r.ready, 'pics', r.pics.length, 'wide', r.wide);
if (!process.env.NO_ASSERT && !base) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		const t = `${r.tag} ${r.scene}`;
		assert.equal(r.wide, false, `${t}: no sideways scroll`);
		if (r.tag.endsWith('blocked')) { assert.equal(r.ready, false, `${t}: no atlas`); for (const i of r.pics) assert.equal(i.bg, false, `${t}: the symbol, not an empty box`); continue; }
		assert.equal(r.ready, true, `${t}: the atlas loaded`);
		assert.ok(r.pics.length >= (r.scene === 'hud' ? 12 : 3), `${t}: atlas icons drawn (${r.pics.length})`);
		for (const i of r.pics) {
			assert.ok(i.bg && i.pixel === 'pixelated' && i.font === '0px', `${t}: ${i.label} is a crisp atlas cell`);
			assert.ok([16, 32].includes(i.w) && i.w === i.h, `${t}: ${i.label} at a whole multiple (${i.w}×${i.h})`);
		}
	}
	console.log('Icon atlas: lobby, «Книга связок», HUD and level-up cards draw the weapon and artifact atlas at 16/32 px; the symbols on a blocked atlas: OK');
}
