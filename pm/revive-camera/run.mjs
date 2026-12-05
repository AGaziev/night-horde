// Issue #182 browser check: while an ally lifts a downed hero, that hero's camera glides home and stays there.
// Server: CTRL=<file> PORT=<port> HORDE_RUNS_DIR=<dir> node pm/revive-camera/smoke.mjs  (real server revive)
// Run:    PLAYWRIGHT_MODULE=<path> CTRL=<same file> PORT=<port> OUT=<dir> node pm/revive-camera/run.mjs
import fs from 'node:fs';
const pw = await import(process.env.PLAYWRIGHT_MODULE); const chromium = pw.chromium ?? pw.default.chromium;
const URL = `http://127.0.0.1:${process.env.PORT}/`, CTRL = process.env.CTRL, OUT = process.env.OUT;
const cmd = (...c) => { let a = []; try { a = JSON.parse(fs.readFileSync(CTRL, 'utf8')); } catch {} a.push(...c); fs.writeFileSync(CTRL, JSON.stringify(a)); };
const browser = await chromium.launch({ args: ['--mute-audio'] });
const clients = [
	{ name: 'Desk', vp: { width: 1280, height: 800 } },
	{ name: 'Phone', vp: { width: 375, height: 812 }, mobile: true },
	{ name: 'Small', vp: { width: 320, height: 568 }, mobile: true },
	{ name: 'Charlie', vp: { width: 800, height: 600 } },
	{ name: 'Delta', vp: { width: 800, height: 600 } },
];
const pages = [], errors = [];
for (const c of clients) {
	const ctx = await browser.newContext({ viewport: c.vp, deviceScaleFactor: c.mobile ? 2 : 1, isMobile: !!c.mobile, hasTouch: !!c.mobile });
	const p = await ctx.newPage();
	p.on('pageerror', e => errors.push(c.name + ': ' + e.message));
	await p.goto(URL + '?unlockall=1');
	await p.fill('#menu-name', c.name);
	pages.push(p);
}
const [desk, phone, small] = pages;
await desk.click('#menu-create');
await desk.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
const code = (await desk.textContent('#lobby-code')).trim();
for (const p of pages.slice(1)) { await p.fill('#menu-code', code); await p.click('#menu-join'); }
await desk.waitForTimeout(800);
for (const p of pages.slice(1)) { const b = await p.$('#lobby-ready'); if (b && await b.isVisible()) await b.click(); }
await desk.waitForTimeout(500);
await desk.click('#lobby-start');
await desk.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 15000 });
const closeCards = () => Promise.all(pages.map(p => p.evaluate(() => { const l = document.getElementById('levelup'); if (l && !l.hidden) l.hidden = true; })));
const SPOT = { Desk: [0, 0], Phone: [0, 420], Small: [0, -420], Charlie: [900, 300], Delta: [-900, -300] };
cmd(...Object.entries(SPOT).map(([n, [x, y]]) => ['pin', n, x, y]));
await desk.waitForTimeout(1500);
const state = p => p.evaluate(() => {
	const { game, renderer, P } = window.__nh, row = game.myRow(), down = document.getElementById('hud-down');
	const watched = game.spectate === null ? null : game.meta(game.spectate).name;
	// The fallen hero with its revive ring (r = 28) and sprite in screen pixels, against the downed panel.
	const s = renderer.toScreen(game.local.x, game.local.y, { x: 0, y: 0 }), z = renderer.zoom;
	const hero = [s.x - 32 * z, s.y - 48 * z, s.x + 32 * z, s.y + 32 * z].map(Math.round);
	const r = down.getBoundingClientRect(), panel = [r.left, r.top, r.right, r.bottom].map(Math.round);
	const overlap = !down.hidden && r.width > 0 && hero[0] < panel[2] && hero[2] > panel[0] && hero[1] < panel[3] && hero[3] > panel[1];
	return { st: row?.[P.st], rev: row?.[P.rev], reviving: game.beingRevived, watched, text: document.getElementById('hud-down-text')?.textContent ?? '',
		arrows: !document.getElementById('hud-spectate').hidden, cam: [Math.round(renderer.camX), Math.round(renderer.camY)],
		local: [Math.round(game.local.x), Math.round(game.local.y)], hero, panel, overlap };
});
// Records the camera every frame for a while: a glide shows intermediate distances, a cut does not.
const record = (p, ms) => p.evaluate(ms => new Promise(done => {
	const { game, renderer } = window.__nh, out = [], end = performance.now() + ms;
	const tick = () => { out.push(Math.round(Math.hypot(renderer.camX - game.local.x, renderer.camY - game.local.y))); if (performance.now() < end) requestAnimationFrame(tick); else done(out); };
	requestAnimationFrame(tick);
}), ms);
const results = [];
const check = (ok, what, s) => { results.push([ok, what]); console.log(ok ? 'PASS' : 'FAIL', what, s ? JSON.stringify(s) : ''); };
const atBody = s => Math.hypot(s.cam[0] - s.local[0], s.cam[1] - s.local[1]) < 40;
const shot = async (p, f) => { await closeCards(); await p.waitForTimeout(150); await p.screenshot({ path: `${OUT}/${f}` }); };
const near = name => ['pin', 'Delta', SPOT[name][0] + 30, SPOT[name][1]];
const away = ['pin', 'Delta', ...SPOT.Delta];

cmd(['down', 'Desk'], ['down', 'Phone'], ['down', 'Small']);
await desk.waitForTimeout(1200);
await closeCards();
await desk.keyboard.press('KeyE'); await phone.tap('#spectate-next'); await small.tap('#spectate-next');
await desk.waitForTimeout(700);
let s = await state(desk);
check(s.watched === 'Charlie' && !atBody(s), 'десктоп: павший смотрит Charlie', s);

// Desktop: Delta comes to lift Desk while Desk watches Charlie far away.
const rec = record(desk, 1300);
cmd(near('Desk'));
const path = await rec;
const d0 = Math.max(...path.slice(0, 3)), mid = path.filter(d => d > d0 * 0.1 && d < d0 * 0.9).length;
check(d0 > 400 && path.at(-1) < 40 && mid >= 3, `десктоп: камера плавно перешла к павшему (кадров в пути ${mid})`, { d0, last: path.at(-1), frames: path.length });
s = await state(desk);
check(s.st === 1 && s.reviving === true && s.rev > 0 && s.watched === null && atBody(s), 'десктоп: идёт подъём → камера на павшем', s);
check(!s.arrows && s.text === 'Вас поднимают…', 'десктоп: стрелки скрыты, «Вас поднимают…»', s);
check(!s.overlap, 'десктоп: панель не накрывает героя и полоску подъёма', s);
await shot(desk, 'desk-reviving.png');
await desk.keyboard.press('KeyE'); await desk.keyboard.press('KeyF'); await desk.waitForTimeout(300);
s = await state(desk);
check(s.watched === null && atBody(s), 'десктоп: E и F во время подъёма камеру не уводят (подъём в приоритете)', s);
cmd(away); await desk.waitForTimeout(900);
s = await state(desk);
check(s.st === 1 && s.reviving === false && s.watched === null && atBody(s) && s.arrows, 'десктоп: подъём прерван → камера осталась на павшем, стрелки вернулись', s);
await desk.keyboard.press('KeyE'); await desk.waitForTimeout(600);
s = await state(desk);
check(s.watched === 'Charlie', 'десктоп: после прерывания можно снова смотреть Charlie', s);
cmd(near('Desk')); await desk.waitForTimeout(900);
s = await state(desk);
check(s.reviving === true && s.watched === null && atBody(s), 'десктоп: новый подъём снова вернул камеру', s);
await desk.waitForFunction(() => window.__nh.game.isAlive(), null, { timeout: 8000 });
await desk.waitForTimeout(300);
s = await state(desk);
check(s.st === 0 && s.watched === null && atBody(s), 'десктоп: поднят → камера у себя', s);

for (const [p, name, file] of [[phone, 'Phone', 'phone-reviving.png'], [small, 'Small', 'phone320-reviving.png']]) {
	s = await state(p);
	check(s.watched === 'Charlie', `${name}: смотрит Charlie до подъёма`, s);
	cmd(near(name)); await p.waitForTimeout(1300);
	s = await state(p);
	check(s.reviving === true && s.watched === null && atBody(s), `${name}: идёт подъём → камера на павшем`, s);
	check(!s.overlap, `${name}: панель не накрывает героя и полоску подъёма`, s);
	await shot(p, file);
	await p.waitForFunction(() => window.__nh.game.isAlive(), null, { timeout: 8000 });
	cmd(away); await p.waitForTimeout(300);
}
check(errors.length === 0, 'нет ошибок страницы ' + JSON.stringify(errors));
await browser.close();
console.log(`TOTAL ${results.filter(r => r[0]).length}/${results.length}`);
process.exit(results.every(r => r[0]) ? 0 : 1);
