// #234 wave 2 browser check: the HUD keeps a line under the slots with the evolution the hero has and what it does, the
// «Красный туман» pill says what the fog gives on a second line, and the results screen names the evolutions of the run
// and the xp taken from the fog. Real server and client, solo, a full column (6 weapons with an evolution + 6 artifacts).
// Each line is whole, on screen, off the other HUD lines, the sound buttons, the controls and the hero.
// Views: desktop 1280×800, 390×844, 320×568, 844×390, 568×320. UI_BASE=<rev> serves the client files of that revision
// (frames «before»; run with NO_ASSERT=1).
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> REVIEW_OUTPUT=<dir> [UI_BASE=origin/main NO_ASSERT=1] node pm/evo-fog-hints-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'evo-fog-hints');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['index.html', 'js/ui.js', 'js/results.js', 'js/display.js', 'style.css', 'shared/content.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const port = +(process.env.PORT || 34235), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-fog-hints-'));
// Hooks: «full» gives 6 weapons (Искра 5 evolves into «Рой светляков») and 6 artifacts; «fog» starts the Red fog around
// the hero and kills two ghouls inside it; «end» finishes the run. No damage, offers, spawns or other events.
const wrapper = `const {Room}=await import(${JSON.stringify(root + 'app/server/game.js')});
const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];this.nextEliteT=this.nextInvasionT=Infinity;return v;};
Room.prototype.hurtPlayer=function(){};Room.prototype.grantOffer=function(){};
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request});const h=[...r.heroes.values()][0];
if(m.cmd==='full'){h.offer=null;h.queue=0;h.weapons=new Map([['bolt',{lvl:5,t:0.3}],['whip',{lvl:3,t:0.3}],['knives',{lvl:3,t:0.3}],['orbit',{lvl:3,t:0.3}],['aura',{lvl:3,t:0.3}],['lightning',{lvl:3,t:0.3}]]);
h.passives=new Map([['echo',2],['might',1],['haste',1],['mail',1],['regen',1],['crit',1]]);r.evolve(h,{id:'swarm'});r.recalcMods(h);r.updateCombos(h);r.sendPassives(h);}
if(m.cmd==='fog'){r.events.force='fog';r.events.next=0;r.events.tick([h]);const ev=r.events.active;for(let i=0;i<2;i++){const e=r.spawnEnemy('ghoul',[h],1);e.x=ev.x+60+40*i;e.y=ev.y;r.hurtEnemy(e,e.hp+1,h,{weapon:'bolt',tags:[]});}}
if(m.cmd==='end'){r.finish(true);}
process.send({request:m.request,fogXp:r.runLog?.fogXp});});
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
	['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true], ['568x320', { width: 568, height: 320 }, true]];
const rows = [], errors = [];
// The line `sel` and every visible neighbour it must stay off: their boxes, whether the line is cut, how many lines it takes.
const measure = (p, sel) => p.evaluate((sel) => {
	const n = document.querySelector(sel);
	if (!n || n.hidden || !n.getClientRects().length) return null;
	const R = (b) => ({ x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) });
	const b = n.getBoundingClientRect(), lh = parseFloat(getComputedStyle(n).lineHeight) || 12;
	const others = ['#hud-time', '#hud-mode', '#hud-peak', '#hud-event', '#hud-outposts', '.hud-kills', '.hud-hp', '#hud-weapons', '#hud-passives', '#hud-relics',
		'#hud-embers', '#hud-syn', '#hud-evo', '#hud-allies', '#hud-pause', '#hud-boss', '#snd-toggle', '#snd-more', '#hud-dash', '#hud-item', '.chat-toggle', '#hud-support', '#hud-marks']
		.filter((s) => s !== sel).flatMap((s) => [...document.querySelectorAll(s)].filter((o) => !o.contains(n) && !n.contains(o) && o.getClientRects().length && !o.closest('[hidden]'))
			.map((o) => [s, o.getBoundingClientRect()]));
	const hit = (a, c) => a.left < c.right - 0.5 && c.left < a.right - 0.5 && a.top < c.bottom - 0.5 && c.top < a.bottom - 0.5;
	const W = innerWidth, H = innerHeight, hero = { left: W / 2 - 24, right: W / 2 + 24, top: H / 2 - 32, bottom: H / 2 + 28 };
	return { text: n.textContent, box: R(b), lines: Math.round(b.height / lh), cut: n.scrollWidth > n.clientWidth + 1,
		onScreen: b.left >= 0 && b.right <= W && b.top >= 0 && b.bottom <= H, covers: others.filter(([, o]) => hit(b, o)).map(([s]) => s), onHero: hit(b, hero) };
}, sel);
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
		if (base) for (const f of BASE_FILES) {
			const type = f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : 'text/javascript';
			await p.route(f === 'index.html' ? (u) => new URL(u).pathname === '/' || new URL(u).pathname === '/index.html' : `${url}/${f}*`, (r) => r.fulfill({ contentType: type, body: base[f] }));
		}
		await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click(); await p.waitForFunction(() => __nh.state.lobby?.code);
		const code = await p.evaluate(() => __nh.state.lobby.code);
		await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		const row = { view: name };
		// 1. The full column with the evolution, then the fog: both lines in the HUD together.
		await ipc('full', code);
		await p.waitForFunction(() => document.querySelectorAll('#hud-weapons .hud-icon').length >= 6, null, { timeout: 8000 });
		const fog = await ipc('fog', code);
		row.fogXp = fog.fogXp;
		await p.waitForFunction(() => !document.getElementById('hud-event').hidden, null, { timeout: 8000 });
		await wait(3800); // the fog banner and toast go away
		await p.evaluate(() => { document.getElementById('toasts').replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; }); });
		await wait(200);
		row.evo = await measure(p, '#hud-evo');
		row.event = await measure(p, '#hud-event');
		row.why = await p.evaluate(() => document.querySelector('#hud-event .hud-event-why')?.textContent ?? null);
		row.topBlock = await p.evaluate(() => Math.round(Math.max(...['#hud-time', '#hud-mode', '#hud-event', '.hud-kills'].map((s) => document.querySelector(s)).filter((n) => n && !n.hidden).map((n) => n.getBoundingClientRect().bottom))));
		await p.screenshot({ path: path.join(out, `${name}-hud.png`) });
		// 2. The results screen: the hero's evolutions, the fog xp under the events.
		await ipc('end', code);
		await p.waitForFunction(() => __nh.ui.screen === 'over' && document.querySelector('#over-card .res-list'), null, { timeout: 15000 });
		await wait(400);
		const res = async (sel, shot) => {
			const ok = await p.evaluate((sel) => { const n = document.querySelector(sel); if (!n) return false; n.scrollIntoView({ block: 'center' }); return true; }, sel);
			if (!ok) return null;
			await wait(150);
			await p.screenshot({ path: path.join(out, `${name}-${shot}.png`) });
			return p.evaluate((sel) => {
				const n = document.querySelector(sel), b = n.getBoundingClientRect(), s = document.getElementById('screen-over').getBoundingClientRect();
				const floats = ['#snd-toggle', '#snd-more', '#netinfo'].map((f) => document.querySelector(f)).filter((f) => f && f.getClientRects().length)
					.filter((f) => { const o = f.getBoundingClientRect(); return b.left < o.right && o.left < b.right && b.top < o.bottom && o.top < b.bottom; }).map((f) => f.id);
				return { text: n.textContent, cut: n.scrollWidth > n.clientWidth + 1, inside: b.left >= s.left - 0.5 && b.right <= s.right + 0.5, floats };
			}, sel);
		};
		row.resEvo = await res('#over-card .res-evo', 'results-evo');
		row.resFog = await res('#over-card .res-fog', 'results-fog');
		if (!row.resEvo) await p.screenshot({ path: path.join(out, `${name}-results-evo.png`) });
		if (!row.resFog) await p.screenshot({ path: path.join(out, `${name}-results-fog.png`) });
		await ctx.close();
		rows.push(row);
		console.log(name, JSON.stringify(row));
		if (process.env.NO_ASSERT) continue;
		assert.equal(row.evo?.text, '★ «Рой светляков»: искры распадаются', `${name}: the evolution line`);
		assert.equal(row.evo.cut, false, `${name}: the evolution line is not cut`);
		assert.ok(row.evo.onScreen, `${name}: the evolution line on screen`);
		assert.ok(row.evo.lines <= (touch && viewport.width < 600 ? 2 : 1), `${name}: the evolution line in ${row.evo.lines} lines`);
		assert.deepEqual(row.evo.covers, [], `${name}: the evolution line off the other lines`);
		assert.equal(row.evo.onHero, false, `${name}: the evolution line off the hero`);
		assert.equal(row.why, 'убийства в круге: опыт ×2', `${name}: what the fog gives`);
		assert.equal(row.event.cut, false, `${name}: the fog pill is not cut`);
		assert.ok(row.event.onScreen, `${name}: the fog pill on screen`);
		assert.deepEqual(row.event.covers, [], `${name}: the fog pill off the other lines`);
		assert.equal(row.event.onHero, false, `${name}: the fog pill off the hero`);
		if (touch && viewport.width > viewport.height) assert.ok(row.topBlock <= viewport.height / 3, `${name}: the top block ends at ${row.topBlock}, within a third`);
		assert.equal(row.resEvo?.text, '★ Эволюции за забег: «Рой светляков»', `${name}: results name the evolution`);
		assert.ok(row.fogXp > 0, 'kills inside the fog were counted');
		assert.match(row.resFog?.text ?? '', /^Опыт из тумана: [\d\s]+ — враги, убитые в круге тумана, дают опыт ×2\.$/, `${name}: results give the fog xp`);
		for (const r of [row.resEvo, row.resFog]) {
			assert.equal(r.cut, false, `${name}: results line not cut: ${r.text}`);
			assert.ok(r.inside, `${name}: results line inside the screen: ${r.text}`);
			assert.deepEqual(r.floats, [], `${name}: results line off the sound buttons and the network line: ${r.text}`);
		}
	}
} finally {
	await browser?.close(); child.kill(); await exit; fs.rmSync(runs, { recursive: true, force: true });
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, rows }, null, 1) + '\n');
}
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	console.log('Evo and fog hints: the evolution line and the fog pill whole in the HUD, the evolutions and the fog xp on the results screen, every view: OK');
}
