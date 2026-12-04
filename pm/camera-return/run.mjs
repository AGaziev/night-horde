// Issue #129 browser check: a downed hero brings the camera back to the own body by F or «К себе».
// Server: CTRL=<file> PORT=<port> HORDE_RUNS_DIR=<dir> node pm/spectate-camera/smoke.mjs
// Run:    PLAYWRIGHT_MODULE=<path> CTRL=<same file> PORT=<port> OUT=<dir> node pm/camera-return/run.mjs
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
const closeCards = () => Promise.all(pages.filter(p => !p.isClosed()).map(p => p.evaluate(() => { const l = document.getElementById('levelup'); if (l && !l.hidden) l.hidden = true; })));
cmd(['move', 'Desk', 0, 0], ['move', 'Phone', 120, 0], ['move', 'Small', -120, 0], ['move', 'Charlie', 700, 300], ['move', 'Delta', -600, -350]);
await desk.waitForTimeout(1500);
const state = p => p.evaluate(() => {
	const { game, renderer } = window.__nh, row = document.getElementById('hud-spectate'), self = document.getElementById('spectate-self');
	const watched = game.spectate === null ? null : game.meta(game.spectate).name;
	const r = row.getBoundingClientRect(), b = self.getBoundingClientRect();
	return { visible: !row.hidden && r.width > 0, name: document.getElementById('spectate-name').textContent, watched,
		self: !!self && !self.hidden && b.width > 0, selfBox: [Math.round(b.left), Math.round(b.right), Math.round(b.width), Math.round(b.height)],
		row: [Math.round(r.left), Math.round(r.right)], vw: innerWidth, scrollW: document.documentElement.scrollWidth,
		cam: [Math.round(renderer.camX), Math.round(renderer.camY)], local: [Math.round(game.local.x), Math.round(game.local.y)] };
});
const results = [];
const check = (ok, what, s) => { results.push([ok, what]); console.log(ok ? 'PASS' : 'FAIL', what, s ? JSON.stringify(s) : ''); };
const atBody = s => Math.hypot(s.cam[0] - s.local[0], s.cam[1] - s.local[1]) < 40;
const shot = async (p, f) => { await closeCards(); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}/${f}` }); };
const settle = () => desk.waitForTimeout(700);

cmd(['down', 'Desk'], ['down', 'Phone'], ['down', 'Small']);
await desk.waitForTimeout(1200);
let s = await state(desk);
check(s.visible && s.watched === null && !s.self && atBody(s), 'пал: камера у тела, кнопки «К себе» нет', s);
await desk.keyboard.press('KeyF'); await settle();
s = await state(desk);
check(s.watched === null && atBody(s), 'десктоп: F у тела ничего не делает', s);

await desk.keyboard.press('KeyE'); await settle();
s = await state(desk);
check(s.watched === 'Charlie' && s.self && !atBody(s), 'десктоп: E → Charlie, видна «К себе»', s);
await shot(desk, 'desk-watch-with-return.png');
await desk.keyboard.press('KeyF'); await settle();
s = await state(desk);
check(s.watched === null && atBody(s) && !s.self, 'десктоп: F → камера у своего тела, кнопка скрыта', s);
await shot(desk, 'desk-returned.png');
await desk.keyboard.press('KeyE'); await desk.keyboard.press('KeyE'); await settle();
s = await state(desk);
check(s.watched === 'Delta', 'десктоп: Q/E по-прежнему листают союзников (E, E → Delta)', s);
await desk.click('#spectate-self'); await settle();
s = await state(desk);
check(s.watched === null && atBody(s), 'десктоп: клик «К себе» с Delta → у тела', s);
await desk.keyboard.press('KeyQ'); await settle();
s = await state(desk);
check(s.watched === 'Delta', 'десктоп: Q от тела → последний союзник (как в #39)', s);
await desk.focus('#spectate-self'); await desk.keyboard.press('Enter'); await settle();
s = await state(desk);
check(s.watched === null && atBody(s), 'десктоп: Tab-фокус на «К себе» + Enter → у тела', s);

await desk.keyboard.press('KeyE'); await settle();
await desk.keyboard.press('Enter'); await desk.waitForTimeout(300);
const chatOpen = await desk.evaluate(() => document.activeElement?.id === 'chat-input');
await desk.keyboard.press('KeyF'); await settle();
s = await state(desk);
check(chatOpen && s.watched === 'Charlie', 'десктоп: в открытом чате F печатается, камера не уходит', { chatOpen, ...s });
await desk.keyboard.press('Escape'); await desk.evaluate(() => document.activeElement?.blur?.()); await settle();
await desk.keyboard.press('KeyF'); await settle();
s = await state(desk);
check(s.watched === null, 'десктоп: после закрытия чата F снова возвращает', s);

await phone.tap('#spectate-next'); await settle();
s = await state(phone);
check(s.watched === 'Charlie' && s.self && s.selfBox[2] >= 44 && s.selfBox[3] >= 44, 'телефон 375: tap › → Charlie, «К себе» ≥ 44×44', s);
check(s.row[0] >= 0 && s.row[1] <= s.vw && s.scrollW <= s.vw, 'телефон 375: строка наблюдения в экране, без прокрутки вбок', s);
await shot(phone, 'phone-watch-with-return.png');
await phone.tap('#spectate-self'); await settle();
s = await state(phone);
check(s.watched === null && atBody(s) && !s.self, 'телефон 375: tap «К себе» → у тела', s);
await shot(phone, 'phone-returned.png');

await small.tap('#spectate-next'); await settle();
s = await state(small);
check(s.watched === 'Charlie' && s.self && s.selfBox[2] >= 44 && s.selfBox[3] >= 44, 'телефон 320: tap › → Charlie, «К себе» ≥ 44×44', s);
check(s.row[0] >= 0 && s.row[1] <= s.vw && s.scrollW <= s.vw, 'телефон 320: строка наблюдения в экране, без прокрутки вбок', s);
const reach = await small.evaluate(() => [...document.querySelectorAll('#hud-marks .hud-mark')].map(b => {
	const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
	return [b.textContent.trim(), !!hit && b.contains(hit)];
}));
check(reach.length > 0 && reach.every(r => r[1]), 'телефон 320: метки (в т.ч. «Помощь») по-прежнему нажимаются сквозь панель', reach);
await shot(small, 'phone320-watch-with-return.png');
await small.tap('#spectate-self'); await settle();
s = await state(small);
check(s.watched === null && atBody(s), 'телефон 320: tap «К себе» → у тела', s);

await desk.keyboard.press('KeyE'); await settle();
cmd(['down', 'Charlie']); await desk.waitForTimeout(1200);
s = await state(desk);
check(s.watched === 'Delta' && s.self, 'наблюдаемый пал → камера к Delta (как в #39), «К себе» видна', s);
await desk.keyboard.press('KeyF'); await settle();
s = await state(desk);
check(s.watched === null && atBody(s), 'после перехода к Delta F возвращает к телу', s);
await desk.keyboard.press('KeyE'); await settle();
cmd(['up', 'Desk']); await desk.waitForTimeout(1200);
s = await state(desk);
check(!s.visible && s.watched === null && atBody(s), 'поднят → камера у себя, управление скрыто', s);
await desk.keyboard.press('KeyF'); await settle();
s = await state(desk);
check(s.watched === null && atBody(s), 'живой: F ничего не делает', s);
check(errors.length === 0, 'нет ошибок страницы ' + JSON.stringify(errors));
await browser.close();
console.log(`TOTAL ${results.filter(r => r[0]).length}/${results.length}`);
process.exit(results.every(r => r[0]) ? 0 : 1);
