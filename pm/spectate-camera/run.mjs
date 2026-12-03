// Issue #39 browser check: PLAYWRIGHT_MODULE=<path> CTRL=<same file> PORT=<port> OUT=<dir> node pm/spectate-camera/run.mjs
import fs from 'node:fs';
const pw = await import(process.env.PLAYWRIGHT_MODULE); const chromium = pw.chromium ?? pw.default.chromium;
const URL = `http://127.0.0.1:${process.env.PORT}/`, CTRL = process.env.CTRL, OUT = process.env.OUT;
const cmd = (...c) => { let a = []; try { a = JSON.parse(fs.readFileSync(CTRL, 'utf8')); } catch {} a.push(...c); fs.writeFileSync(CTRL, JSON.stringify(a)); };
const browser = await chromium.launch({ args: ['--mute-audio'] });
const clients = [
	{ name: 'Desk', vp: { width: 1280, height: 800 } },
	{ name: 'Phone', vp: { width: 375, height: 812 }, mobile: true },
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
const closeCards = () => Promise.all(pages.filter(p => !p.isClosed()).map(p => p.evaluate(() => { const l = document.getElementById('levelup'); if (l && !l.hidden) l.hidden = true; })));
cmd(['move', 'Desk', 0, 0], ['move', 'Phone', 120, 0], ['move', 'Charlie', 700, 300], ['move', 'Delta', -600, -350]);
await desk.waitForTimeout(1500);
const state = p => p.evaluate(() => {
	const { game, renderer } = window.__nh, el = document.getElementById('hud-spectate'), name = document.getElementById('spectate-name');
	const watched = game.spectate === null ? null : game.meta(game.spectate).name;
	const pos = game.spectate === null ? null : game.playerPos(game.spectate, { x: 0, y: 0 });
	const r = el.getBoundingClientRect(), b = document.getElementById('spectate-next').getBoundingClientRect();
	const row = game.myRow();
	return { running: game.running, hud: !document.getElementById('hud').hidden, over: !!!document.getElementById('screen-over').hidden, body: row && [Math.round(row[1]), Math.round(row[2])], alive: game.isAlive(), visible: !el.hidden && r.width > 0, name: name.textContent, watched, cam: [Math.round(renderer.camX), Math.round(renderer.camY)],
		target: pos && [Math.round(pos.x), Math.round(pos.y)], local: [Math.round(game.local.x), Math.round(game.local.y)], btn: [Math.round(b.width), Math.round(b.height)] };
});
const log = async (label) => { const s = { desk: await state(desk), phone: await state(phone) }; console.log(label, JSON.stringify(s)); return s; };
const shot = async (p, f) => { await closeCards(); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}/${f}` }); };
const results = [];
const check = (ok, what) => { results.push([ok, what]); console.log(ok ? 'PASS' : 'FAIL', what); };

let s = await log('standing');
check(!s.desk.visible && !s.phone.visible, 'живые: управления наблюдением нет');
cmd(['down', 'Desk'], ['down', 'Phone']);
await desk.waitForTimeout(1200);
s = await log('down');
check(s.desk.visible && s.phone.visible && s.desk.watched === null, 'пали: управление видно, камера пока у себя');
await shot(desk, 'desk-down.png'); await shot(phone, 'phone-down.png');
await desk.keyboard.press('KeyE');
await phone.tap('#spectate-next');
await desk.waitForTimeout(700);
s = await log('watch');
check(s.desk.watched === 'Charlie' && Math.hypot(s.desk.cam[0] - s.desk.target[0], s.desk.cam[1] - s.desk.target[1]) < 40, 'десктоп: E → Charlie, камера на нём');
check(s.phone.watched === 'Charlie' && Math.hypot(s.phone.cam[0] - s.phone.target[0], s.phone.cam[1] - s.phone.target[1]) < 40, 'телефон: tap › → Charlie, камера на нём');
check(s.phone.btn[0] >= 44 && s.phone.btn[1] >= 44, 'телефон: кнопка ≥ 44 px');
check(Math.hypot(s.desk.local[0] - s.desk.body[0], s.desk.local[1] - s.desk.body[1]) < 2, 'своё тело на месте (local = позиция павшего героя в снимке)');
await shot(desk, 'desk-watch-charlie.png'); await shot(phone, 'phone-watch-charlie.png');
await desk.keyboard.press('KeyE');
await desk.waitForTimeout(500);
s = await log('cycle');
check(s.desk.watched === 'Delta', 'десктоп: E ещё раз → Delta');
await desk.click('#spectate-prev');
await desk.waitForTimeout(500);
s = await log('prev');
check(s.desk.watched === 'Charlie', 'десктоп: клик ‹ → Charlie');
await desk.keyboard.press('KeyQ');
await desk.waitForTimeout(500);
s = await log('q');
check(s.desk.watched === 'Delta', 'десктоп: Q → Delta (по кругу)');
cmd(['down', 'Delta']);
await desk.waitForTimeout(1200);
s = await log('delta-down');
check(s.desk.watched === 'Charlie' && Math.hypot(s.desk.cam[0] - s.desk.target[0], s.desk.cam[1] - s.desk.target[1]) < 40, 'наблюдаемый пал → камера к Charlie');
await shot(desk, 'desk-after-target-down.png');
cmd(['up', 'Desk']);
await desk.waitForTimeout(1200);
s = await log('desk-up');
check(!s.desk.visible && s.desk.watched === null && Math.hypot(s.desk.cam[0] - s.desk.local[0], s.desk.cam[1] - s.desk.local[1]) < 5, 'поднят → камера у себя, управление скрыто');
await shot(desk, 'desk-revived.png');
await desk.close();
await phone.waitForTimeout(2500);
s = { phone: await state(phone) }; console.log('desk-left', JSON.stringify(s));
check(s.phone.visible && s.phone.watched === 'Charlie', 'Desk вышел/офлайн: телефон продолжает смотреть Charlie');
cmd(['down', 'Charlie']);
await phone.waitForTimeout(1500);
s = { phone: await state(phone) }; console.log('none-left', JSON.stringify(s));
check(!s.phone.visible && s.phone.watched === null, 'живых нет (все пали → итоги): управление скрыто');
await shot(phone, 'phone-none-left.png');
check(errors.length === 0, 'нет ошибок страницы ' + JSON.stringify(errors));
await browser.close();
console.log(`TOTAL ${results.filter(r => r[0]).length}/${results.length}`);
process.exit(results.every(r => r[0]) ? 0 : 1);
