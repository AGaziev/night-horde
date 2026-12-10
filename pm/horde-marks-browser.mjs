// #135 team marks in the Horde in a real browser: D directs (1280×800), H1 hero on desktop (1280×800),
// H2 hero on a phone (320×568). Heroes mark and see each other's marks; the director gets no panel and no `mk`.
// PLAYWRIGHT_MODULE=<playwright/index.mjs outside the repo> REVIEW_OUTPUT=<dir> node pm/horde-marks-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'horde-marks-browser');
const port = Number(process.env.PORT) || 34735, url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-marks-runs-'));
fs.mkdirSync(out, { recursive: true });
// Quiet arena: no ambient spawns; IPC places heroes and reads the server marks.
const code = `const{Room}=await import(${JSON.stringify(path.join(root, 'app/server/game.js'))});const rooms=new Map(),start=Room.prototype.start;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};if(this.events)this.events.next=Infinity;this.enemies=[];return v};
process.on('message',m=>{const r=rooms.get(m.code);const reply={request:m.request};if(r){const h=[...r.heroes.values()].find(x=>x.name===m.name);
if(m.cmd==='move'&&h){Object.assign(h,{x:m.x,y:m.y,moveEpoch:(h.moveEpoch??0)+1});r.resync(h.pid)}
reply.director=r.directorPid;reply.marks=[...r.heroes.values()].filter(x=>x.mark).map(x=>({name:x.name,kind:x.mark.kind}))}process.send(reply)});
await import(${JSON.stringify(path.join(root, 'app/server/server.js'))});`;
const wrapper = path.join(out, 'server-wrapper.mjs'); fs.writeFileSync(wrapper, code);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [wrapper], { cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exited = once(child, 'exit');
let seq = 0; const ipc = (cmd, roomCode, extra = {}) => { const request = ++seq; return new Promise((res) => { const f = (m) => { if (m.request === request) { child.off('message', f); res(m); } }; child.on('message', f); child.send({ request, cmd, code: roomCode, ...extra }); }); };
let browser; const results = { checks: [] }; const errors = [];
const check = (name, ok, detail) => { results.checks.push({ name, ok: !!ok, detail }); assert.ok(ok, name + ' ' + JSON.stringify(detail ?? '')); };
async function client(name, phone) {
	const ctx = await browser.newContext(phone ? { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 } });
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
const marksOf = (p) => p.evaluate(() => __nh.game.liveMarks(__nh.game.view.tm).map((m) => ({ pid: m.pid, id: m.def.id })));
const panel = (p) => p.evaluate(() => { const r = document.getElementById('hud-marks'); const d = document.getElementById('hud-dash')?.getBoundingClientRect(); const mm = document.querySelector('.fx-minimap')?.getBoundingClientRect(); const b = r.getBoundingClientRect();
	const hit = (x, y) => !!x && !!y && y.width > 0 && !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top);
	const others = [...document.querySelectorAll('#hud button, #hud .hud-right, #hud .hud-top')].filter((e) => !r.contains(e) && e.offsetParent && e.getBoundingClientRect().width > 0).filter((e) => hit(b, e.getBoundingClientRect())).map((e) => e.id || e.className);
	return { hidden: r.hidden, n: r.querySelectorAll('button').length, w: [...r.querySelectorAll('button')].map((x) => Math.round(x.getBoundingClientRect().width)),
		overDash: hit(b, d), overMap: hit(b, mm), overlaps: others, inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight }; });
try {
	let ready = false; for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	const D = await client('Полководец', false), H1 = await client('Анна', false), H2 = await client('Боб', true);
	await D.evaluate(() => __nh.net.send({ t: 'create', hero: 'knight', ruleset: 'horde' }));
	await D.waitForFunction(() => __nh.state.lobby?.code);
	const room = await D.evaluate(() => __nh.state.lobby.code);
	await H1.evaluate((c) => __nh.net.send({ t: 'join', code: c, hero: 'witch' }), room);
	await H2.evaluate((c) => __nh.net.send({ t: 'join', code: c, hero: 'knight' }), room);
	await D.waitForFunction(() => __nh.state.lobby?.players?.length === 3, null, { timeout: 5000 }).catch(() => {});
	await wait(300);
	await D.evaluate(() => __nh.net.send({ t: 'start' }));
	for (const p of [D, H1, H2]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 15000 });
	check('Horde run with the director apart', await D.evaluate(() => __nh.game.isDirector()) && !(await H1.evaluate(() => __nh.game.isDirector())));
	await ipc('move', room, { name: 'Анна', x: -55, y: -40 });
	await ipc('move', room, { name: 'Боб', x: 55, y: 50 });
	await wait(700);
	if (process.env.SCENE_ONLY) {
		// Baseline frames of the same scene on another revision (no checks): SCENE_ONLY=before.
		for (const [p, f] of [[H1, 'desk1280-hero-marks'], [H2, 'phone320-hero-marks'], [D, 'desk1280-director-no-marks']]) await shot(p, `${process.env.SCENE_ONLY}-${f}.png`);
		console.log('scene frames written');
		await browser.close(); child.kill(); await exited; fs.rmSync(runs, { recursive: true, force: true }); process.exit(0);
	}

	const pd = await panel(D), p1 = await panel(H1), p2 = await panel(H2);
	check('heroes see the command row (desktop and phone)', !p1.hidden && !p2.hidden && p1.n === 3 && p2.n === 3, { p1, p2 });
	check('director has no command row', pd.hidden, pd);
	check('desktop hero: row inside, clear of dash, radar and other HUD', p1.inside && !p1.overDash && !p1.overMap && !p1.overlaps.length, p1);
	check('phone hero 320×568: targets ≥ 44 px, inside, clear of dash, radar and other HUD', p2.w.every((w) => w >= 44) && p2.inside && !p2.overDash && !p2.overMap && !p2.overlaps.length, p2);

	// H1 calls for help with key C; H2 sees it; the director neither draws nor receives it.
	await H1.evaluate(() => document.activeElement?.blur());
	await H1.keyboard.press('KeyC');
	await H2.waitForFunction(() => __nh.game.liveMarks(__nh.game.view.tm).length === 1, null, { timeout: 3000 });
	const h1Pid = await H1.evaluate(() => __nh.game.me);
	const on2 = await marksOf(H2);
	check('H2 sees H1’s «Нужна помощь»', on2[0].pid === h1Pid && on2[0].id === 'help', on2);
	// H2 taps «Собираемся» on the phone.
	await H2.locator('#hud-marks button[data-kind="gather"]').tap();
	await H1.waitForFunction(() => __nh.game.liveMarks(__nh.game.view.tm).some((m) => m.def.id === 'gather'), null, { timeout: 3000 });
	const server = await ipc('read', room);
	check('server holds both hero marks', server.marks.length === 2, server.marks);
	const live = await H1.evaluate(() => document.getElementById('hud-marks-live').textContent);
	check('H1 hears H2’s command', live === 'Боб: Собираемся', live);
	// The director tries keys and a direct message: nothing.
	await D.keyboard.press('KeyZ');
	await D.evaluate(() => __nh.net.send({ t: 'mark', kind: 'here' }));
	await wait(400);
	const after = await ipc('read', room);
	check('director cannot place a mark', after.marks.length === 2 && !after.marks.some((m) => m.name === 'Полководец'), after.marks);
	const dWire = await D.evaluate(() => window.__mk), hWire = await H1.evaluate(() => window.__mk);
	check('director receives no mk on the wire; heroes do', dWire === 0 && hWire > 0, { dWire, hWire });
	check('director draws no marks', (await marksOf(D)).length === 0);
	await wait(300);
	await shot(H1, 'after-desk1280-hero-marks.png');
	await shot(H2, 'after-phone320-hero-marks.png');
	await shot(D, 'after-desk1280-director-no-marks.png');
	check('no page errors', errors.length === 0, errors);
	results.head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
	results.node = process.version;
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
	console.log('PASS horde team marks browser:', results.checks.length, 'checks');
} finally {
	await browser?.close(); child.kill(); await exited; fs.closeSync(log); fs.rmSync(runs, { recursive: true, force: true });
	if (errors.length) console.error(errors.join('\n'));
}
