// #157 visual debt of #114 / #105 in a real browser: the team mark in the world, the off-screen labels of a mark and
// allies on one edge, and the lobby player row with tags. Observer A runs at the given viewport, B and C are allies.
// PLAYWRIGHT_MODULE=<playwright/index.mjs outside the repo> REVIEW_OUTPUT=<dir> [VIEW=desktop|phone] [ASSERT=0] node pm/visual-debt-157-browser.mjs
// VIEW=desktop is 1280×800, VIEW=phone is 320×568 (the lobby is also shot at 390×844). ASSERT=0 records only (frames «before»).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, view = process.env.VIEW === 'phone' ? 'phone' : 'desktop';
const out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'visual-debt-157'), strict = process.env.ASSERT !== '0';
const port = Number(process.env.PORT) || 34757, url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'vd157-runs-'));
fs.mkdirSync(out, { recursive: true });
// Quiet arena: no spawns or wave events; IPC moves a hero.
const code = `const{Room}=await import(${JSON.stringify(path.join(root, 'app/server/game.js'))});const rooms=new Map(),start=Room.prototype.start;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];return v};
process.on('message',m=>{const r=rooms.get(m.code);const reply={request:m.request};if(r){const h=[...r.heroes.values()].find(x=>x.name===m.name);
if(m.cmd==='move'&&h){Object.assign(h,{x:m.x,y:m.y,moveEpoch:(h.moveEpoch??0)+1});r.resync(h.pid)}}process.send(reply)});
await import(${JSON.stringify(path.join(root, 'app/server/server.js'))});`;
const wrapper = path.join(out, 'server-wrapper.mjs'); fs.writeFileSync(wrapper, code);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [wrapper], { cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exited = once(child, 'exit');
let seq = 0; const ipc = (cmd, roomCode, extra = {}) => { const request = ++seq; return new Promise((res) => { const f = (m) => { if (m.request === request) { child.off('message', f); res(m); } }; child.on('message', f); child.send({ request, cmd, code: roomCode, ...extra }); }); };
let browser; const results = { view, checks: [], metrics: {} }; const errors = [];
const check = (name, ok, detail) => { results.checks.push({ name, ok: !!ok, detail }); if (strict) assert.ok(ok, name + ' ' + JSON.stringify(detail ?? '')); };
const VIEWPORTS = { desktop: { viewport: { width: 1280, height: 800 } }, phone: { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true } };
async function client(name, opts, stats) {
	const ctx = await browser.newContext(opts);
	const p = await ctx.newPage();
	p.on('pageerror', (e) => errors.push(name + ': ' + e.message));
	p.on('console', (m) => { if (m.type() === 'error') errors.push(name + ' console: ' + m.text()); });
	// Every text drawn on the world canvas is recorded: a mark must leave no caption in the world.
	await p.addInitScript((s) => {
		if (s && !localStorage.getItem('nh.ach')) localStorage.setItem('nh.ach', JSON.stringify(s));
		window.__worldText = new Set();
		const fill = CanvasRenderingContext2D.prototype.fillText;
		CanvasRenderingContext2D.prototype.fillText = function (t, ...rest) { if (window.__worldText.size < 500) window.__worldText.add(String(t)); return fill.call(this, t, ...rest); };
	}, stats ?? null);
	await p.goto(url);
	await p.waitForFunction(() => window.__nh?.net.connected);
	await p.locator('#menu-name').fill(name);
	await p.locator('#menu-name').blur();
	return p;
}
const shot = (p, file) => p.screenshot({ path: path.join(out, `${view}-${file}`) });
// Visible off-screen labels and how much any two of them overlap (px²).
const edgeLabels = (p) => p.evaluate(() => {
	const ls = [...document.querySelectorAll('.fx-arrow span')].filter((s) => s.offsetParent && s.textContent.trim()).map((s) => { const r = s.getBoundingClientRect(); return { t: s.textContent, l: r.left, r: r.right, t0: r.top, b: r.bottom }; });
	let overlap = 0;
	for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) {
		const a = ls[i], b = ls[j], w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t0, b.t0);
		if (w > 0 && h > 0) overlap += w * h;
	}
	const inside = ls.every((x) => x.l >= 0 && x.t0 >= 0 && x.r <= innerWidth && x.b <= innerHeight);
	return { labels: ls.map((x) => x.t), overlap: Math.round(overlap), inside };
});
const nameRows = (p) => p.$$eval('#lobby-players li', (ls) => ls.map((l) => { const g = l.querySelector('.grow'); const r = g.getBoundingClientRect(); return { name: g.textContent, w: Math.round(r.width), need: Math.min(g.scrollWidth, 60) }; }));
try {
	let ready = false; for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	// A has a look (badge in the player row); B and C are plain desktops.
	const A = await client('Анна', VIEWPORTS[view], { wins: 1, bosses: 5 }), B = await client('Боб', VIEWPORTS.desktop), C = await client('Вера', VIEWPORTS.desktop);
	await A.locator('#menu-create').click();
	await A.waitForFunction(() => __nh.state.lobby?.code);
	const room = await A.evaluate(() => __nh.state.lobby.code);
	for (const p of [B, C]) { await p.locator('#menu-code').fill(room); await p.locator('#menu-join').click(); }
	await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length === 3, null, { timeout: 5000 });
	await A.locator('#lobby-cosmetics [data-cos="hunter"]').click();
	await A.waitForFunction(() => document.querySelector('#lobby-players .tag-cos'), null, { timeout: 3000 });
	// The lobby row: the phone run also checks 390 px, the width where the tags used to squeeze the name out.
	const lobbyShot = async (tag) => { await A.locator('#lobby-players').scrollIntoViewIfNeeded(); await wait(200); await shot(A, `lobby-${tag}.png`); return nameRows(A); };
	const rows = { [view]: await lobbyShot(VIEWPORTS[view].viewport.width) };
	if (view === 'phone') { await A.setViewportSize({ width: 390, height: 844 }); rows['390'] = await lobbyShot(390); await A.setViewportSize(VIEWPORTS.phone.viewport); }
	results.metrics.lobby = rows;
	for (const [w, list] of Object.entries(rows)) check(`lobby ${w}: every player name is visible`, list.every((x) => x.w >= Math.min(40, x.need)), list);

	await A.locator('#lobby-start').click();
	for (const p of [A, B, C]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 15000 });
	await wait(500);
	const a = await A.evaluate(() => ({ x: __nh.game.local.x, y: __nh.game.local.y }));
	// B and C stand a little apart from A, so A sees their heroes; A calls «Сюда».
	await ipc('move', room, { name: 'Боб', x: a.x - 110, y: a.y });
	await ipc('move', room, { name: 'Вера', x: a.x + 110, y: a.y });
	await A.evaluate(() => document.activeElement?.blur());
	await A.evaluate(() => window.__worldText.clear());
	await A.keyboard.press('KeyZ');
	await A.waitForFunction(() => __nh.game.liveMarks(__nh.game.view.tm).length === 1, null, { timeout: 3000 });
	await wait(700);
	const world = await A.evaluate(() => [...window.__worldText].filter((t) => /Сюда|Помощь|Сбор/.test(t)));
	results.metrics.worldCaptions = world;
	check('A: no mark caption drawn in the world', world.length === 0, world);
	await shot(A, 'mark-world.png');

	// B and C go far to the right, next to each other; B calls «Нужна помощь»: on A's right edge the mark and both
	// allies point the same way (the two allies merge into «Боб +1»).
	await ipc('move', room, { name: 'Боб', x: a.x + 1600, y: a.y + 40 });
	await ipc('move', room, { name: 'Вера', x: a.x + 1600, y: a.y + 90 });
	await B.waitForFunction((x) => Math.abs(__nh.game.local.x - x) < 5, a.x + 1600, { timeout: 3000 });
	await B.evaluate(() => document.activeElement?.blur());
	await B.keyboard.press('KeyC');
	await A.waitForFunction(() => [...document.querySelectorAll('.fx-arrow-mark span')].some((s) => s.offsetParent && s.textContent.includes('Помощь')), null, { timeout: 4000 });
	await wait(600);
	const edge = await edgeLabels(A);
	results.metrics.edge = edge;
	check('A: mark and ally labels at one edge do not overlap', edge.labels.length >= 2 && edge.overlap === 0, edge);
	check('A: edge labels stay on screen', edge.inside, edge);
	check('A: the mark author is named on the edge pointer', edge.labels.some((t) => t.includes('Помощь') && t.includes('Боб')), edge.labels);
	await shot(A, 'edge-labels.png');
	check('no page errors', errors.length === 0, errors);
	results.head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
	results.node = process.version;
	fs.writeFileSync(path.join(out, `${view}-results.json`), JSON.stringify(results, null, 2));
	console.log(`${strict ? 'PASS' : 'RECORDED'} #157 visual debt (${view}):`, results.checks.map((c) => (c.ok ? '✓ ' : '✗ ') + c.name).join('; '));
} finally {
	await browser?.close(); child.kill(); await exited; fs.closeSync(log); fs.rmSync(runs, { recursive: true, force: true });
	if (errors.length) console.error(errors.join('\n'));
}
