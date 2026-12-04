// #22 team marks in a real browser: A desktop (keys, mouse) and B mobile (taps) share a room, C plays solo in its own.
// PLAYWRIGHT_MODULE=<playwright/index.mjs outside the repo> REVIEW_OUTPUT=<dir> node pm/marks-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'marks-browser');
const port = Number(process.env.PORT) || 34722, url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'marks-runs-'));
fs.mkdirSync(out, { recursive: true });
// Quiet arena: no spawns or wave events; IPC moves or downs a hero and reads the server marks.
const code = `const{Room}=await import(${JSON.stringify(path.join(root, 'app/server/game.js'))});const rooms=new Map(),start=Room.prototype.start;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;this.enemies=[];return v};
process.on('message',m=>{const r=rooms.get(m.code);const reply={request:m.request};if(r){const h=r.heroes.get(m.pid)??[...r.heroes.values()].find(x=>x.name===m.name);
if(m.cmd==='move'&&h){Object.assign(h,{x:m.x,y:m.y,moveEpoch:(h.moveEpoch??0)+1});r.resync(h.pid)}
if(m.cmd==='down'&&h){h.st=1;h.hp=0;h.rev=0}
reply.marks=[...r.heroes.values()].filter(x=>x.mark).map(x=>({name:x.name,kind:x.mark.kind,x:Math.round(x.mark.x),y:Math.round(x.mark.y),until:x.mark.until,time:r.time}));reply.time=r.time}process.send(reply)});
await import(${JSON.stringify(path.join(root, 'app/server/server.js'))});`;
const wrapper = path.join(out, 'server-wrapper.mjs'); fs.writeFileSync(wrapper, code);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [wrapper], { cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exited = once(child, 'exit');
let seq = 0; const ipc = (cmd, roomCode, extra = {}) => { const request = ++seq; return new Promise((res) => { const f = (m) => { if (m.request === request) { child.off('message', f); res(m); } }; child.on('message', f); child.send({ request, cmd, code: roomCode, ...extra }); }); };
let browser; const results = { checks: [] }; const errors = [];
const check = (name, ok, detail) => { results.checks.push({ name, ok: !!ok, detail }); assert.ok(ok, name + ' ' + JSON.stringify(detail ?? '')); };
async function client(name, mobile) {
	const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
	const p = await ctx.newPage();
	p.on('pageerror', (e) => errors.push(name + ': ' + e.message));
	p.on('console', (m) => { if (m.type() === 'error') errors.push(name + ' console: ' + m.text()); });
	await p.addInitScript(() => { window.__mk = 0; const Base = window.WebSocket; window.WebSocket = class extends Base { set onmessage(fn) { super.onmessage = (e) => { if (String(e.data).includes('"mk"')) window.__mk++; fn(e); }; } }; });
	await p.goto(url);
	await p.waitForFunction(() => window.__nh?.net.connected);
	await p.locator('#menu-name').fill(name);
	await p.locator('#menu-name').blur();
	return p;
}
const shot = (p, file) => p.screenshot({ path: path.join(out, file) });
const marksOf = (p) => p.evaluate(() => __nh.game.liveMarks(__nh.game.view.tm).map((m) => ({ pid: m.pid, id: m.def.id, x: m.x, y: m.y })));
try {
	let ready = false; for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	const A = await client('Анна', false), B = await client('Боб&amp;Ко', true), C = await client('Вера', false);
	await A.locator('#menu-create').click();
	await A.waitForFunction(() => __nh.state.lobby?.code);
	const room = await A.evaluate(() => __nh.state.lobby.code);
	await B.locator('#menu-code').fill(room);
	await B.locator('#menu-join').tap();
	await A.waitForFunction(() => __nh.state.lobby?.players?.length === 2 || document.querySelectorAll('#lobby-players li').length === 2, null, { timeout: 5000 }).catch(() => {});
	await C.locator('#menu-create').click();
	await C.waitForFunction(() => __nh.state.lobby?.code);
	const roomC = await C.evaluate(() => __nh.state.lobby.code);
	await A.locator('#lobby-start').click();
	await C.locator('#lobby-start').click();
	for (const p of [A, B, C]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 15000 });
	await wait(500);
	const panel = (p) => p.evaluate(() => { const r = document.getElementById('hud-marks'); const d = document.getElementById('hud-dash').getBoundingClientRect(); const mm = document.querySelector('.fx-minimap')?.getBoundingClientRect(); const b = r.getBoundingClientRect();
		const hit = (x, y) => !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top);
		return { hidden: r.hidden, buttons: [...r.querySelectorAll('button')].map((x) => ({ text: x.textContent, aria: x.getAttribute('aria-label'), w: x.getBoundingClientRect().width, h: x.getBoundingClientRect().height, disabled: x.disabled })),
			overDash: hit(b, d), overMap: mm ? hit(b, mm) : false, inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight }; });
	const pa = await panel(A), pb = await panel(B), pc = await panel(C);
	check('panel shown in co-op (A desktop, B mobile)', !pa.hidden && !pb.hidden, { pa, pb });
	check('panel hidden in solo (C)', pc.hidden);
	check('three buttons with labels and keys', pa.buttons.length === 3 && pa.buttons[1].aria === 'Нужна помощь (C)', pa.buttons);
	check('mobile targets ≥ 44 px, inside the screen, clear of dash and radar', pb.buttons.every((x) => x.w >= 44 && x.h >= 44) && pb.inside && !pb.overDash && !pb.overMap, pb);
	check('desktop panel clear of dash and radar', pa.inside && !pa.overDash && !pa.overMap, pa);

	// A: key Z puts «Сюда» at A's hero; B sees it, C never does.
	await A.evaluate(() => document.activeElement?.blur());
	await A.keyboard.press('KeyZ');
	await B.waitForFunction(() => __nh.game.liveMarks(__nh.game.view.tm).length === 1, null, { timeout: 3000 });
	const aPid = await A.evaluate(() => __nh.game.me), aPos = await A.evaluate(() => ({ x: __nh.game.local.x, y: __nh.game.local.y }));
	const onB = await marksOf(B);
	check('B sees A’s «Сюда» at A’s hero', onB[0].pid === aPid && onB[0].id === 'here' && Math.hypot(onB[0].x - aPos.x, onB[0].y - aPos.y) < 40, { onB, aPos });
	// Flood: more presses do not add or replace; A's buttons count down.
	for (let i = 0; i < 5; i++) await A.keyboard.press('KeyC');
	await wait(300);
	let server = await ipc('read', room);
	check('rate limit: one mark per player, flood ignored', server.marks.length === 1 && server.marks[0].kind === 0, server.marks);
	const aButtons = await A.evaluate(() => [...document.querySelectorAll('#hud-marks button')].map((b) => ({ d: b.disabled, t: b.textContent })));
	check('A buttons disabled with seconds left', aButtons.every((b) => b.d && /\d/.test(b.t)), aButtons);
	await shot(A, 'A-desktop-mark-here.png');
	await shot(B, 'B-mobile-sees-here.png');

	// B (mobile) moves far away, waits for the cooldown on A, then A calls help: B gets an edge arrow with author.
	await ipc('move', room, { name: 'Боб&amp;Ко', x: 1500, y: 900 });
	await B.waitForFunction(() => Math.hypot(__nh.game.local.x - 1500, __nh.game.local.y - 900) < 5, null, { timeout: 3000 });
	await A.waitForFunction(() => __nh.game.markCooldown() === 0, null, { timeout: 6000 });
	await A.locator('#hud-marks button[data-kind="help"]').click();
	await B.waitForFunction(() => [...document.querySelectorAll('.fx-arrow-mark span')].some((s) => s.offsetParent && s.textContent.includes('Помощь')), null, { timeout: 3000 });
	const arrow = await B.evaluate(() => [...document.querySelectorAll('.fx-arrow-mark span')].filter((s) => s.offsetParent).map((s) => s.textContent));
	check('B: off-screen arrow «✚ Помощь · Анна»', arrow.some((t) => t === '✚ Помощь · Анна'), arrow);
	check('A: mouse click gives focus back (Space stays the dash)', await A.evaluate(() => document.activeElement === document.body || document.activeElement?.tagName !== 'BUTTON'));
	await shot(B, 'B-mobile-edge-arrow.png');

	// B is down and taps «Собираемся» on the phone: joystick does not start, A sees it with the name as text.
	await ipc('down', room, { name: 'Боб&amp;Ко' });
	await B.waitForFunction(() => __nh.game.myRow()?.[__nh.P.st] === 1, null, { timeout: 3000 });
	const clear = async () => B.evaluate(() => { const a = document.getElementById('hud-down').getBoundingClientRect(), b = document.getElementById('hud-marks').getBoundingClientRect(), t = document.querySelector('.hud-top').getBoundingClientRect();
		return { overMarks: !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top), overTop: a.top < t.bottom }; });
	const downPortrait = await clear();
	check('downed panel clears the command row and the top HUD (portrait)', !downPortrait.overMarks && !downPortrait.overTop, downPortrait);
	await B.locator('#hud-marks button[data-kind="gather"]').tap();
	const joy = await B.evaluate(() => __nh.input.joy.active);
	await A.waitForFunction(() => __nh.game.liveMarks(__nh.game.view.tm).some((m) => m.def.id === 'gather'), null, { timeout: 3000 });
	server = await ipc('read', room);
	check('downed B can call; tap does not start the joystick', !joy && server.marks.some((m) => m.name === 'Боб&amp;Ко' && m.kind === 2), { joy, marks: server.marks });
	const live = await A.evaluate(() => ({ text: document.getElementById('hud-marks-live').textContent, tags: document.querySelectorAll('#hud-marks-live *').length }));
	check('A: announcement is plain text', live.text === 'Боб&amp;Ко: Собираемся' && live.tags === 0, live);
	const radar = await A.evaluate(() => { const c = document.querySelector('.fx-minimap'); return !!c && c.style.display !== 'none'; });
	check('A: radar on screen with the far mark', radar);
	await shot(A, 'A-desktop-gather-from-B.png');
	await shot(B, 'B-mobile-downed-gather.png');

	// C (other room) never received a mark field, and its server room has none.
	const serverC = await ipc('read', roomC);
	const cWire = await C.evaluate(() => window.__mk);
	check('C: no marks on the wire or in its room', cWire === 0 && serverC.marks.length === 0, { cWire, serverC });
	// Landscape phone: the row still fits and stays clear of the dash.
	await B.setViewportSize({ width: 844, height: 390 });
	await wait(600);
	const land = await panel(B);
	const downLand = await clear();
	check('downed panel clears the command row and the top HUD (landscape)', !downLand.overMarks && !downLand.overTop, downLand);
	check('landscape phone: panel inside, clear of dash and radar', land.inside && !land.overDash && !land.overMap, land);
	await shot(B, 'B-mobile-landscape.png');
	check('no page errors', errors.length === 0, errors);
	results.head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
	results.node = process.version;
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
	console.log('PASS team marks browser:', results.checks.length, 'checks');
} finally {
	await browser?.close(); child.kill(); await exited; fs.closeSync(log); fs.rmSync(runs, { recursive: true, force: true });
	if (errors.length) console.error(errors.join('\n'));
}
