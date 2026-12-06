// Issue #338 browser check: two allies lift a fallen hero together — the ring fills in ~2 s instead of 3 s and shows «×2»;
// one ally alone shows no mark. Frames on desktop 1280×800 and phone 390×844.
// Server (start a fresh one per run: pins live in the server process): CTRL=<file> PORT=<port> HORDE_RUNS_DIR=<dir>
//         node pm/revive-camera/smoke.mjs
// Run:    PLAYWRIGHT_MODULE=<path> CTRL=<same file> PORT=<port> OUT=<dir> node pm/revive-helpers/run.mjs
import fs from 'node:fs';
const pw = await import(process.env.PLAYWRIGHT_MODULE); const chromium = pw.chromium ?? pw.default.chromium;
const URL = `http://127.0.0.1:${process.env.PORT}/`, CTRL = process.env.CTRL, OUT = process.env.OUT;
fs.mkdirSync(OUT, { recursive: true });
const cmd = (...c) => { let a = []; try { a = JSON.parse(fs.readFileSync(CTRL, 'utf8')); } catch {} a.push(...c); fs.writeFileSync(CTRL, JSON.stringify(a)); };
const browser = await chromium.launch({ args: ['--mute-audio'] });
const clients = [
	{ name: 'Desk', vp: { width: 1280, height: 800 } },
	{ name: 'Phone', vp: { width: 390, height: 844 }, mobile: true },
	{ name: 'Charlie', vp: { width: 800, height: 600 } },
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
const [desk, phone] = pages;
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
const FAR = { Desk: [0, 0], Phone: [900, 300], Charlie: [-900, -300] };
cmd(...Object.entries(FAR).map(([n, [x, y]]) => ['pin', n, x, y]));
await desk.waitForTimeout(1200);

const results = [];
const check = (ok, what, s) => { results.push([ok, what]); console.log(ok ? 'PASS' : 'FAIL', what, s ? JSON.stringify(s) : ''); };
const shot = async (p, f) => { await closeCards(); await p.waitForTimeout(120); await p.screenshot({ path: `${OUT}/${f}` }); };
// Wall-clock seconds from the first snapshot with rev > 0 until the hero stands, sampled every frame on its own client.
const timeLift = p => p.evaluate(() => new Promise(done => {
	const { game, P } = window.__nh; let t0 = null; const end = performance.now() + 8000;
	const tick = () => {
		const row = game.myRow(), now = performance.now();
		if (t0 === null && row?.[P.st] === 1 && row[P.rev] > 0) t0 = now;
		if (t0 !== null && row?.[P.st] === 0) return done((now - t0) / 1000);
		if (now > end) return done(null);
		requestAnimationFrame(tick);
	};
	requestAnimationFrame(tick);
}));
// The «×N» mark is drawn on the canvas; read it back by running the same count the renderer uses.
const helpersSeen = p => p.evaluate(() => {
	const { game, P } = window.__nh, rows = game.view?.b?.p ?? [], me = game.myRow();
	return rows.filter(o => o[P.st] === 0 && Math.hypot(o[P.x] - me[P.x], o[P.y] - me[P.y]) < 60).length;
});

async function lift(p, name, helpers, file) {
	const [x, y] = FAR[name];
	const others = Object.keys(FAR).filter(n => n !== name);
	cmd(['down', name]);
	await p.waitForTimeout(900);
	await closeCards();
	const timer = timeLift(p);
	cmd(...others.slice(0, helpers).map((n, i) => ['pin', n, x + (i ? -34 : 34), y + 8]));
	await p.waitForTimeout(helpers === 2 ? 900 : 1300);
	const seen = await helpersSeen(p);
	check(seen === helpers, `${name}: в радиусе ${helpers} помощн.`, { seen });
	if (file) await shot(p, file);
	const sec = await timer;
	cmd(...others.map(n => ['pin', n, ...FAR[n]]));
	await p.waitForTimeout(600);
	return sec;
}

const deskTwo = await lift(desk, 'Desk', 2, 'desk-1280-two-lifting.png');
check(deskTwo !== null && deskTwo > 1.6 && deskTwo < 2.4, `десктоп: вдвоём поднят за ${deskTwo?.toFixed(2)} с (ждём ≈2)`);
const deskOne = await lift(desk, 'Desk', 1, 'desk-1280-one-lifting.png');
check(deskOne !== null && deskOne > 2.6 && deskOne < 3.4, `десктоп: один поднял за ${deskOne?.toFixed(2)} с (ждём ≈3)`);
const phoneTwo = await lift(phone, 'Phone', 2, 'phone-390-two-lifting.png');
check(phoneTwo !== null && phoneTwo > 1.6 && phoneTwo < 2.4, `телефон 390: вдвоём поднят за ${phoneTwo?.toFixed(2)} с (ждём ≈2)`);
// The view of a lifter: the fallen ally with «×2» as the other two heroes see it.
cmd(['down', 'Charlie']);
await desk.waitForTimeout(700);
cmd(['pin', 'Desk', FAR.Charlie[0] + 34, FAR.Charlie[1] + 8], ['pin', 'Phone', FAR.Charlie[0] - 34, FAR.Charlie[1] + 8]);
await desk.waitForTimeout(900);
await shot(desk, 'desk-1280-helper-view.png');
await shot(phone, 'phone-390-helper-view.png');
check(errors.length === 0, 'нет ошибок страницы ' + JSON.stringify(errors));
await browser.close();
console.log(`TOTAL ${results.filter(r => r[0]).length}/${results.length}`);
process.exit(results.every(r => r[0]) ? 0 : 1);
