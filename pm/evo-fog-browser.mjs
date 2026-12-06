// #234 browser check: the evolution card says the artifact stays with its bonuses, the teaser on the weapon names what it
// becomes, and the «Красный туман» toast says why to fight inside it — each line whole inside its card or toast (not
// clipped by the one-line toast on a short phone), off the neighbouring lines. Real server and client, solo.
// Views: desktop 1280×800, 390×844, 320×568, 844×390. UI_BASE=<rev> serves ui.js, style.css and content.js of that revision.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> [UI_BASE=origin/main] node pm/evo-fog-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'evo-fog');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['js/ui.js', 'style.css', 'shared/content.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const port = +(process.env.PORT || 34234), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-fog-'));
// Hooks: «evo» gives Искра 5 + Эхо 3 and one offer (the evolution comes first); «teaser» Искра 4 → an offer with Искра 5;
// «fog» starts the Red fog now. No damage, no other offers or events.
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];this.nextEliteT=this.nextInvasionT=Infinity;return v;};
Room.prototype.hurtPlayer=function(){};const grant=Room.prototype.grantOffer;Room.prototype.grantOffer=function(...a){return this.allow?grant.apply(this,a):undefined;};
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request});const h=[...r.heroes.values()][0];
if(m.cmd==='evo'||m.cmd==='teaser'){h.offer=null;h.queue=0;h.weapons=new Map([['bolt',{lvl:m.cmd==='evo'?5:4,t:0.3}]]);h.passives=new Map(m.cmd==='evo'?[['echo',3]]:[]);r.recalcMods(h);r.updateCombos(h);r.sendPassives(h);r.allow=true;r.grantOffer(h);r.allow=false;}
if(m.cmd==='close'){h.offer=null;h.queue=0;r.sendOffer?.(h);}
if(m.cmd==='fog'){r.events.force='fog';r.events.next=0;}
process.send({request:m.request,offer:h.offer?.map(c=>c.kind+':'+c.id)});});
await import(${JSON.stringify(root + 'app/server/server.js')});`;
fs.writeFileSync(path.join(out, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(out, 'server-wrapper.mjs')], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
const ipc = (cmd, code) => new Promise((resolve) => {
	const id = ++request, listener = (m) => { if (m.request === id) { child.off('message', listener); resolve(m); } };
	child.on('message', listener); child.send({ request: id, cmd, code });
});
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true],
	['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true]];
const rows = [], errors = [];
// A card's line: whole inside its card (the card scrolled into view), not clipped by its own box.
const cardLines = (p, sel) => p.evaluate((sel) => {
	const card = [...document.querySelectorAll('#levelup-cards .card')].find((c) => c.matches(sel));
	if (!card) return null;
	card.scrollIntoView({ block: 'nearest' });
	const cb = card.getBoundingClientRect();
	return [...card.querySelectorAll('.card-hint, .card-warn, .card-desc')].map((n) => {
		const b = n.getBoundingClientRect();
		return { cls: n.className, text: n.textContent, inside: b.left >= cb.left - 0.5 && b.right <= cb.right + 0.5 && b.top >= cb.top - 0.5 && b.bottom <= cb.bottom + 0.5,
			clipped: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1 };
	});
}, sel);
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
		if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
		await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click(); await p.waitForFunction(() => __nh.state.lobby?.code);
		const code = await p.evaluate(() => __nh.state.lobby.code);
		await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		const row = { view: name };
		// 1. The evolution card.
		await ipc('evo', code);
		await p.locator('#levelup .card-evo').waitFor({ state: 'visible', timeout: 8000 });
		await wait(500);
		row.evo = await cardLines(p, '.card-evo');
		await p.screenshot({ path: path.join(out, `${name}-evo.png`) });
		await p.locator('#levelup-cards .card-evo').click();
		await p.locator('#levelup').waitFor({ state: 'hidden' });
		// 2. The teaser on Искра 4 → 5.
		await ipc('teaser', code);
		await p.locator('#levelup').waitFor({ state: 'visible', timeout: 8000 });
		await wait(500);
		row.teaser = await p.evaluate(() => [...document.querySelectorAll('#levelup-cards .card .card-hint')].map((n) => n.textContent).filter((t) => t.startsWith('⚡')));
		const tcard = await p.evaluate(() => { const i = [...document.querySelectorAll('#levelup-cards .card')].findIndex((c) => [...c.querySelectorAll('.card-hint')].some((n) => n.textContent.startsWith('⚡'))); return i; });
		row.teaserLines = tcard >= 0 ? await cardLines(p, `#levelup-cards .card-wrap:nth-child(${tcard + 1}) .card, #levelup-cards > :nth-child(${tcard + 1}) .card`) : null;
		await p.screenshot({ path: path.join(out, `${name}-teaser.png`) });
		await p.locator('#levelup-cards .card').first().click();
		await p.locator('#levelup').waitFor({ state: 'hidden' });
		// 3. The Red fog: the toast after its banner.
		await p.evaluate(() => document.getElementById('toasts').replaceChildren());
		await ipc('fog', code);
		await p.waitForFunction(() => [...document.querySelectorAll('#toasts .toast')].some((t) => t.textContent.includes('туман')), null, { timeout: 8000 });
		await wait(300);
		row.fog = await p.evaluate(() => {
			const t = [...document.querySelectorAll('#toasts .toast')].find((n) => n.textContent.includes('туман'));
			const b = t.getBoundingClientRect();
			return { text: t.textContent, clipped: t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1, onScreen: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
				event: document.getElementById('hud-event')?.textContent ?? '' };
		});
		await p.screenshot({ path: path.join(out, `${name}-fog.png`) });
		await ctx.close();
		rows.push(row);
		console.log(name, JSON.stringify({ evo: row.evo?.map((l) => `${l.inside && !l.clipped ? 'ok' : 'BAD'} ${l.text}`), teaser: row.teaser, fog: row.fog }));
		if (process.env.NO_ASSERT) continue;
		assert.ok(row.evo?.some((l) => l.text === '«Эхо» остаётся, бонусы работают'), `${name}: the artifact line`);
		for (const l of row.evo) assert.ok(l.inside && !l.clipped, `${name}: evolution card line whole: ${l.text}`);
		assert.ok(row.teaser.includes('⚡ на 5 ур. с «Эхо» → «Рой светляков»'), `${name}: the teaser names the result`);
		for (const l of row.teaserLines ?? []) assert.ok(l.inside && !l.clipped, `${name}: teaser card line whole: ${l.text}`);
		assert.equal(row.fog.text, 'В тумане: опыт ×2, враги злее и быстрее', `${name}: fog hint`);
		assert.equal(row.fog.clipped, false, `${name}: the fog hint is not cut`);
		assert.equal(row.fog.onScreen, true, `${name}: the fog toast on screen`);
	}
} finally {
	await browser?.close(); child.kill(); await exit; fs.rmSync(runs, { recursive: true, force: true });
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, rows }, null, 1) + '\n');
}
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	console.log('Evolution and fog lines: the artifact stays, the teaser names the result, the fog toast whole on every view: OK');
}
