// Issue #14 browser check: PLAYWRIGHT_MODULE=<path> CTRL=<same file> PORT=<port> OUT=<dir> [BASE=<git ref>] node pm/upgrade-cards/run.mjs
// BASE serves ui.js and style.css from that ref for «before» screenshots; checks run only without BASE.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const pw = await import(process.env.PLAYWRIGHT_MODULE); const chromium = pw.chromium ?? pw.default.chromium;
const URL = `http://127.0.0.1:${process.env.PORT}/`, CTRL = process.env.CTRL, OUT = process.env.OUT, BASE = process.env.BASE;
const root = new globalThis.URL('../../', import.meta.url).pathname;
const tag = BASE ? 'before' : 'after';
const cmd = (...c) => { let a = []; try { a = JSON.parse(fs.readFileSync(CTRL, 'utf8')); } catch {} a.push(...c); fs.writeFileSync(CTRL, JSON.stringify(a)); };
const browser = await chromium.launch({ args: ['--mute-audio'] });
const results = [], errors = [];
const check = (ok, what) => { results.push([ok, what]); console.log(ok ? 'PASS' : 'FAIL', what); };
async function client(name, vp, mobile) {
	const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
	const p = await ctx.newPage();
	p.on('pageerror', (e) => errors.push(name + ': ' + e.message));
	if (BASE) for (const [pat, file, type] of [['**/js/ui.js', 'app/public/js/ui.js', 'text/javascript'], ['**/style.css', 'app/public/style.css', 'text/css']])
		await p.route(pat, (r) => r.fulfill({ contentType: type, body: execFileSync('git', ['show', `${BASE}:${file}`], { cwd: root, encoding: 'utf8' }) }));
	await p.goto(URL + '?unlockall=1');
	await p.fill('#menu-name', name);
	return p;
}
const card = (p) => p.evaluate(() => {
	const box = document.getElementById('levelup-cards');
	const cards = [...box.querySelectorAll('.card')].map((c) => {
		const kind = c.querySelector('.card-kind'), slot = c.querySelector('.card-slot');
		return { text: c.innerText.replace(/\s+/g, ' '), kindVisible: !!kind && getComputedStyle(kind).display !== 'none',
			slot: slot?.textContent ?? null, slotPx: slot ? parseFloat(getComputedStyle(slot).fontSize) : 0 };
	});
	const panel = document.getElementById('levelup'); panel.scrollTop = 0;
	const titleTop = document.getElementById('levelup-title-text').getBoundingClientRect().top;
	const reroll = document.getElementById('levelup-reroll'); reroll.scrollIntoView({ block: 'nearest' });
	const rb = reroll.getBoundingClientRect(), rerollReachable = rb.top >= 0 && rb.bottom <= innerHeight + 1;
	panel.scrollTop = 0;
	const se = document.scrollingElement;
	return { cards, titleTop, rerollReachable, hscroll: se.scrollWidth > innerWidth + 1, panelOverflowX: (() => { const l = document.getElementById('levelup'); return l.scrollWidth > l.clientWidth + 1; })() };
});
const weapons = (p) => p.evaluate(() => { const r = __nh.game.myRow(); return (r?.[__nh.P.w] ?? []).map((w) => w[0]); });

// Coop: desktop host + phone guest; each gets a duo then a forge offer.
const host = await client('Хост', { width: 1280, height: 800 }, false);
const phone = await client('Телефон', { width: 390, height: 844 }, true);
const small = await client('Малыш', { width: 320, height: 568 }, true);
await host.click('#menu-create');
await host.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
const code = (await host.textContent('#lobby-code')).trim();
for (const p of [phone, small]) { await p.fill('#menu-code', code); await p.click('#menu-join'); }
await host.waitForTimeout(800);
for (const p of [phone, small]) { const b = await p.$('#lobby-ready'); if (b && await b.isVisible()) await b.click(); }
await host.waitForTimeout(500);
await host.click('#lobby-start');
await host.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 15000 });
await host.waitForTimeout(1500);
// Close any natural level-up first.
for (const p of [host, phone, small]) for (let k = 0; k < 4; k++) if (await p.evaluate(() => !document.getElementById('levelup').hidden)) { await p.keyboard.press('Digit1'); await p.waitForTimeout(300); }

for (const [p, name, label, pick] of [[host, 'Хост', 'desk', 'key'], [phone, 'Телефон', 'phone390', 'tap'], [small, 'Малыш', 'phone320', 'tap']]) {
	cmd(['duo', name]);
	await p.waitForFunction(() => [...document.querySelectorAll('#levelup-cards .card-duo')].length > 0, null, { timeout: 5000 });
	await p.waitForTimeout(400);
	const t0 = await host.evaluate(() => __nh.game.view.tm);
	const d = await card(p);
	await p.screenshot({ path: `${OUT}/${label}-duo-${tag}.png` });
	const duo = d.cards.find((c) => c.text.includes('Ракетница'));
	if (!BASE) {
		check(duo && duo.slot === 'Займёт слот «Искра», слот «Петарда» освободится: 3/6 → 2/6', `${label}: связка — носитель, освобождаемый слот, 3/6 → 2/6`);
		check(duo && duo.text.includes('Одна атака вместо двух'), `${label}: связка — одна атака вместо двух`);
		check(duo && duo.kindVisible, `${label}: тип «связка» виден`);
		check(duo && duo.slotPx >= 10, `${label}: строка слотов ≥ 10 px (${duo?.slotPx})`);
		check(!d.hscroll && !d.panelOverflowX, `${label}: нет горизонтальной прокрутки`);
		check(d.titleTop >= 0 && d.rerollReachable, `${label}: заголовок виден, «Перебросить» достижима прокруткой панели (top ${Math.round(d.titleTop)})`);
	}
	const di = d.cards.findIndex((c) => c.text.includes('Ракетница'));
	if (pick === 'key') await p.keyboard.press(`Digit${di + 1}`);
	else await p.locator('#levelup-cards .card').nth(di).tap();
	await p.waitForTimeout(800);
	const w1 = await weapons(p);
	const t1 = await host.evaluate(() => __nh.game.view.tm);
	if (!BASE) {
		check(JSON.stringify(w1) === JSON.stringify(['rockets', 'whip']), `${label}: после выбора (${pick}) — Ракетница на месте Искры, Петарда ушла: ${JSON.stringify(w1)}`);
		check(t1 > t0, `${label}: кооператив — время идёт при открытой карточке (${t0.toFixed(1)} → ${t1.toFixed(1)})`);
	}
	cmd(['forge', name]);
	await p.waitForFunction(() => document.getElementById('levelup-title-text').textContent === 'Кузня свойств', null, { timeout: 5000 });
	await p.waitForTimeout(400);
	const f = await card(p);
	await p.screenshot({ path: `${OUT}/${label}-forge-${tag}.png` });
	if (!BASE) {
		const sickle = f.cards.find((c) => c.text.includes('«Серп» получает свойство от «Иней»'));
		check(sickle && sickle.text.includes('Морозный след') && sickle.slot === 'Слот «Иней» освободится: 3/6 → 2/6', `${label}: Кузня — носитель Серп, свойство «Морозный след», слот Инея`);
		check(sickle && sickle.text.includes('Не связка: атакует только «Серп»') && sickle.kindVisible, `${label}: Кузня — отличие от связки, тип виден`);
		check(!f.hscroll && !f.panelOverflowX, `${label}: Кузня — нет горизонтальной прокрутки`);
		check(f.titleTop >= 0 && f.rerollReachable, `${label}: Кузня — заголовок виден, «Перебросить» достижима (top ${Math.round(f.titleTop)})`);
	}
	const fi = f.cards.findIndex((c) => c.text.includes('Морозный след'));
	if (pick === 'key') await p.keyboard.press(`Digit${fi + 1}`);
	else await p.locator('#levelup-cards .card').nth(fi).tap();
	await p.waitForTimeout(800);
	const w2 = await weapons(p);
	if (!BASE) check(JSON.stringify(w2) === JSON.stringify(['sickle', 'whip']), `${label}: Кузня выбрана — Серп остался, Иней ушёл: ${JSON.stringify(w2)}`);
}
check(errors.length === 0, 'нет ошибок страницы ' + JSON.stringify(errors));
await browser.close();
console.log(`TOTAL ${results.filter((r) => r[0]).length}/${results.length}`);
process.exit(results.every((r) => r[0]) ? 0 : 1);
