// Issue #147 browser check: PLAYWRIGHT_MODULE=<path> CTRL=<same file> PORT=<port> OUT=<dir> [BASE=<git ref>] node pm/duo-fusion/run.mjs
// Desktop 1280×800 (keyboard), phones 390×844 and 320×568 (tap), one co-op room. Each hero gets Искра 3 + Петарда 4,
// fights ~8 s, takes the Ракетница card: the card shows the parts' dps now, the fusion banner names the freed slot,
// the HUD marks it, and 20 s later a banner reports the duo's measured dps against the parts.
// BASE serves ui.js, main.js and style.css from that ref for «before» screenshots; checks run only without BASE.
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
	if (BASE) for (const [pat, file, type] of [['**/js/ui.js', 'app/public/js/ui.js', 'text/javascript'], ['**/js/main.js', 'app/public/js/main.js', 'text/javascript'], ['**/style.css', 'app/public/style.css', 'text/css']])
		await p.route(pat, (r) => r.fulfill({ contentType: type, body: execFileSync('git', ['show', `${BASE}:${file}`], { cwd: root, encoding: 'utf8' }) }));
	await p.goto(URL + '?unlockall=1');
	await p.fill('#menu-name', name);
	return p;
}
const duoCard = (p) => p.evaluate(() => {
	const c = [...document.querySelectorAll('#levelup-cards .card-duo')].find((x) => x.innerText.includes('Ракетница'));
	const now = c?.querySelector('.card-now');
	const se = document.scrollingElement, l = document.getElementById('levelup');
	return { now: now?.textContent ?? null, nowShown: now?.innerText.replace(/\s+/g, ' ').trim() ?? '', nowPx: now ? parseFloat(getComputedStyle(now).fontSize) : 0,
		nowVisible: !!now && now.getBoundingClientRect().width > 0, slot: c?.querySelector('.card-slot')?.textContent ?? null,
		hscroll: se.scrollWidth > innerWidth + 1 || l.scrollWidth > l.clientWidth + 1,
		// Without scrolling the panel: the duo card with its last warning and the «Изгнать» row inside the window.
		fit: (() => { l.scrollTop = 0; const warn = [...(c?.querySelectorAll('.card-warn') ?? [])].pop();
			const bans = [...document.querySelectorAll('#levelup-cards .card-ban')];
			return { card: Math.round(c?.getBoundingClientRect().bottom ?? 1e9), warn: Math.round(warn?.getBoundingClientRect().bottom ?? 1e9),
				ban: Math.round(Math.max(0, ...bans.map((b) => b.getBoundingClientRect().bottom))), bans: bans.length, h: innerHeight }; })(),
		index: [...document.querySelectorAll('#levelup-cards .card')].indexOf(c), rerollReachable: (() => {
			const reroll = document.getElementById('levelup-reroll'); reroll.scrollIntoView({ block: 'nearest' });
			const rb = reroll.getBoundingClientRect(); l.scrollTop = 0; return rb.top >= 0 && rb.bottom <= innerHeight + 1;
		})() };
});
const hud = (p) => p.evaluate(() => {
	const free = document.querySelector('#hud-weapons .hud-slot-free');
	const b = document.getElementById('banner');
	return { free: !!free, freeTitle: free?.getAttribute('aria-label') ?? null, banner: b.hidden ? '' : b.textContent,
		slots: document.querySelector('#hud-weapons .hud-slots')?.textContent ?? '', hscroll: document.scrollingElement.scrollWidth > innerWidth + 1 };
});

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
for (const p of [host, phone, small]) for (let k = 0; k < 4; k++) if (await p.evaluate(() => !document.getElementById('levelup').hidden)) { await p.keyboard.press('Digit1'); await p.waitForTimeout(300); }

const CLIENTS = [[host, 'Хост', 'desk', 'key'], [phone, 'Телефон', 'phone390', 'tap'], [small, 'Малыш', 'phone320', 'tap']];
for (const [, name] of CLIENTS) cmd(['arm', name]);
await host.waitForTimeout(9000);
for (const [p, name, label, pick] of CLIENTS) {
	for (let k = 0; k < 4; k++) if (await p.evaluate(() => !document.getElementById('levelup').hidden)) { await p.keyboard.press('Escape'); await p.waitForTimeout(200); }
	cmd(['offer', name]);
	const shown = await p.waitForFunction(() => [...document.querySelectorAll('#levelup-cards .card-duo')].some((c) => c.innerText.includes('Ракетница')), null, { timeout: 8000 }).then(() => true, () => false);
	if (!shown) { await p.screenshot({ path: `${OUT}/${label}-nocard-${tag}.png` }); check(false, `${label}: карточка связки не появилась ${JSON.stringify(errors)}`); continue; }
	await p.waitForTimeout(400);
	const d = await duoCard(p);
	await p.screenshot({ path: `${OUT}/${label}-card-${tag}.png` });
	if (!BASE) {
		check(/^Сейчас Искра \+ Петарда: \d[\d тыс.]* урона\/с$/.test(d.now ?? '') && d.nowShown.startsWith('Сейчас'), `${label}: карточка — урон частей сейчас: «${d.nowShown}»`);
		check(d.nowVisible && d.nowPx >= 10, `${label}: строка «Сейчас» видна, ≥ 10 px (${d.nowPx})`);
		check(d.slot?.startsWith('Займёт слот «Искра», слот «Петарда» освободится'), `${label}: строка слота на месте: «${d.slot}»`);
		check(!d.hscroll, `${label}: карточка — нет горизонтальной прокрутки`);
		check(d.rerollReachable, `${label}: «Перебросить» достижима прокруткой панели`);
		check(d.fit.card <= d.fit.h && d.fit.warn <= d.fit.h && d.fit.bans > 0 && d.fit.ban <= d.fit.h,
			`${label}: без прокрутки видны карточка (${d.fit.card}), предупреждение (${d.fit.warn}) и «Изгнать» (${d.fit.ban}) из ${d.fit.h}`);
	}
	if (pick === 'key') await p.keyboard.press(`Digit${d.index + 1}`);
	else await p.locator('#levelup-cards .card').nth(d.index).tap();
	await p.waitForTimeout(700);
	const h = await hud(p);
	await p.screenshot({ path: `${OUT}/${label}-fused-${tag}.png` });
	if (!BASE) {
		check(/^(Новая связка|Связка): Ракетница · слот освобождён$/.test(h.banner), `${label}: баннер слияния: «${h.banner}»`);
		check(h.free && h.slots === '2/6', `${label}: HUD — освобождённый слот отмечен (${h.slots}, «${h.freeTitle}»)`);
		check(!h.hscroll, `${label}: HUD — нет горизонтальной прокрутки`);
	}
}
// Reports arrive 20 s of game time after each fusion (co-op: time runs) as a banner.
await Promise.all(CLIENTS.map(async ([p, , label]) => {
	const rep = await p.waitForFunction(() => { const b = document.getElementById('banner'); return !b.hidden && b.textContent.startsWith('Ракетница:') ? b.textContent : null; },
		null, { timeout: 35000, polling: 100 }).then((h) => h.jsonValue(), () => null);
	await p.waitForTimeout(600); // past the zoom-in of the banner animation
	const box = await p.evaluate(() => { const r = document.getElementById('banner').getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth }; });
	await p.screenshot({ path: `${OUT}/${label}-report-${tag}.png` });
	if (!BASE && rep) check(box.l >= 0 && box.r <= box.w + 0.5, `${label}: итог помещается в экран (${Math.round(box.l)}…${Math.round(box.r)} из ${box.w})`);
	if (!BASE) check(/^Ракетница: \d[\d тыс.]* урона\/с( — было \d[\d тыс.]* \([+−]\d+%\))?$/.test(rep ?? ''), `${label}: итог через 20 с: «${rep}»`);
}));
// #147 review: the Засека II → III card after a 4+5 fusion names the lineage it spends.
for (const [p, name, label] of CLIENTS) {
	for (let k = 0; k < 4; k++) if (await p.evaluate(() => !document.getElementById('levelup').hidden)) { await p.keyboard.press('Escape'); await p.waitForTimeout(200); }
	cmd(['upg', name]);
	const shown = await p.waitForFunction(() => [...document.querySelectorAll('#levelup-cards .card')].some((c) => c.innerText.includes('Засека')), null, { timeout: 8000 }).then(() => true, () => false);
	await p.waitForTimeout(400);
	const u = await p.evaluate(() => {
		const c = [...document.querySelectorAll('#levelup-cards .card')].find((x) => x.innerText.includes('Засека'));
		const line = [...(c?.querySelectorAll('.card-now') ?? [])].map((x) => x.textContent).find((t) => t.startsWith('Наследие'));
		const se = document.scrollingElement, l = document.getElementById('levelup');
		return { line: line ?? null, hscroll: se.scrollWidth > innerWidth + 1 || l.scrollWidth > l.clientWidth + 1 };
	});
	await p.screenshot({ path: `${OUT}/${label}-upgrade-${tag}.png` });
	if (!BASE) {
		check(shown && u.line === 'Наследие частей: ×1,33 → ×1,00', `${label}: улучшение Засеки II → III называет наследие: «${u.line}»`);
		check(!u.hscroll, `${label}: карточка улучшения — нет горизонтальной прокрутки`);
	}
}
check(errors.length === 0, 'нет ошибок страницы ' + JSON.stringify(errors));
await browser.close();
console.log(`TOTAL ${results.filter((r) => r[0]).length}/${results.length}`);
process.exit(results.every((r) => r[0]) ? 0 : 1);
