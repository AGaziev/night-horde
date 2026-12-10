// #453, CEO review: the three paths of the camp lobby on a 320×568 phone, with a real server and two real clients.
// 1) own place → look socket → visible scrolling picker → choice → back to the closeup (hats are out of the lobby); «Готов» and «В ночь» stay usable;
// 2) room conditions, the rule of a thing and of a closed hero open by a tap or the keyboard and close back to their
//    element, nothing chosen or changed; 3) every hero button of the row keeps a distinct accessible name.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> [REVIEW_OUTPUT=<dir>] node pm/lobby453-a11y.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(new URL('../', import.meta.url).pathname) + '/';
const out = path.resolve(process.env.REVIEW_OUTPUT || new URL('../qa-evidence/453/', import.meta.url).pathname);
const port = +(process.env.PORT || 34454), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'lobby453a-'));
const child = spawn(process.execPath, [root + 'app/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: 'ignore' });
const checks = [], errors = [];
const check = (name, ok, info = '') => { checks.push({ name, ok: !!ok, info }); console.log(ok ? 'PASS' : 'FAIL', name, info); };
let browser;
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	const open = async (who, query) => {
		const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
		const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
		await p.goto(url + '/' + query); await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
		return p;
	};
	const active = (p) => p.evaluate(() => {
		const a = document.activeElement;
		return { cls: a?.className ?? '', key: a?.dataset?.ruleKey ?? null, slot: a?.dataset?.slot ?? null, id: a?.id ?? '' };
	});
	// Is the element's centre on screen and not covered by something else?
	const usable = (p, sel) => p.evaluate((sel) => {
		const el = document.querySelector(sel);
		if (!el || el.hidden) return false;
		const r = el.getBoundingClientRect();
		if (r.width < 1 || r.top < 0 || r.bottom > innerHeight) return false;
		const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
		return el === hit || el.contains(hit);
	}, sel);

	const A = await open('Анна', '?unlockall=1');
	await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
	const code = await A.evaluate(() => __nh.state.lobby.code);
	const B = await open('Боб', '');
	await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
	await B.waitForFunction(() => __nh.state.lobby?.players?.length === 2);
	await A.waitForFunction(() => __nh.state.lobby?.players?.length === 2);
	await wait(500);

	// 1. The look picker from the own closeup.
	await A.locator('[data-camp-seat].mine').click();
	await A.waitForFunction(() => document.getElementById('screen-lobby').classList.contains('camp-focus'));
	await A.locator('.camp-socket[data-slot="look"]').click();
	const pick = await A.evaluate(() => {
		const el = document.getElementById('camp-pick'), r = el.getBoundingClientRect(), cs = getComputedStyle(el);
		const ready = document.getElementById('lobby-ready').getBoundingClientRect();
		return { shown: !el.hidden && cs.display !== 'none' && r.height > 40, top: r.top, bottom: r.bottom, readyTop: ready.top, scroll: cs.overflowY,
			looks: el.querySelectorAll('#lobby-cosmetics .cos-btn').length,
			hatsShown: !!el.querySelector('#lobby-hats:not([hidden])') };
	});
	check('1. гнездо облика открывает видимую панель на 320 px', pick.shown && pick.looks > 0, JSON.stringify(pick));
	check('1. выбора шапки в лобби нет', !pick.hatsShown);
	check('1. панель прокручивается и кончается над «Готов»', pick.scroll === 'auto' && pick.top >= 0 && pick.bottom <= pick.readyTop, `${Math.round(pick.bottom)} ≤ ${Math.round(pick.readyTop)}`);
	check('1. «Готов» доступна при открытой панели', await usable(A, '#lobby-ready'));
	check('1. «В ночь» доступна при открытой панели', await usable(A, '#lobby-start'));
	await A.screenshot({ path: path.join(out, 'a11y-1-pick-320x568.png') });
	// The path is checked up to the choice sent; whether the server takes a look is the server's test.
	await A.evaluate(() => { const n = __nh.net, send = n.send.bind(n); window.__sent = []; n.send = (m) => { __sent.push(m); return send(m); }; });
	const target = A.locator('#lobby-cosmetics .cos-btn:not(.selected):not(.cos-locked)').first();
	await target.click();
	const sent = await A.evaluate(() => __sent.filter((m) => m.t === 'cos'));
	check('1. выбор облика уходит на сервер', sent.length === 1 && sent[0].id, JSON.stringify(sent));
	const pickOpen = await A.evaluate(() => !document.getElementById('camp-pick').hidden);
	check('1. панель остаётся открытой после выбора', pickOpen);
	await A.locator('#camp-pick-close').click();
	const back1 = await active(A);
	const still = await A.evaluate(() => ({ hidden: document.getElementById('camp-pick').hidden, focus: document.getElementById('screen-lobby').classList.contains('camp-focus') }));
	check('1. × закрывает панель и возвращает фокус на гнездо облика', still.hidden && back1.slot === 'look', JSON.stringify(back1));
	check('1. крупный план остаётся открытым', still.focus);

	// 2. Rules on request: a closed hat, room conditions (guest), a thing of another player, a closed hero.
	// The rule of a closed look (Боб has none open): own closeup → look socket → a closed look → a note over the picker;
	// Esc closes the note only, the focus back on that look; the next Esc closes the picker, the focus on the socket.
	await B.locator('[data-camp-seat].mine').click();
	await B.waitForFunction(() => document.getElementById('screen-lobby').classList.contains('camp-focus'));
	await B.locator('.camp-socket[data-slot="look"]').click();
	const lockedHat = B.locator('#lobby-cosmetics .cos-btn.cos-locked').first();
	if (await lockedHat.count()) {
		const hatKey = await lockedHat.getAttribute('data-rule-key');
		await lockedHat.focus(); await B.keyboard.press('Enter');
		const rh = await B.evaluate(() => { const n = document.querySelector('.camp-rule'); return { shown: !n.hidden, text: n.textContent }; });
		check('2. Enter на закрытом облике открывает его правило', rh.shown && rh.text.length > 10, rh.text.slice(0, 80));
		await B.keyboard.press('Escape');
		const bh = await active(B);
		check('2. Esc закрывает правило облика, фокус на нём, панель открыта', bh.key === hatKey && await B.evaluate(() => !document.getElementById('camp-pick').hidden), `${bh.key} = ${hatKey}`);
	} else check('2. в панели есть закрытый облик', false);
	await B.keyboard.press('Escape');
	check('2. второй Esc закрывает панель, фокус на гнезде облика', (await active(B)).slot === 'look' && await B.evaluate(() => document.getElementById('camp-pick').hidden));
	await B.keyboard.press('Escape');
	const lobbyBefore = await B.evaluate(() => JSON.stringify({ m: __nh.state.lobby.mode, map: __nh.state.lobby.map, r: __nh.state.lobby.ruleset, d: __nh.state.lobby.daily }));
	await B.locator('.camp-conds-row').focus();
	await B.keyboard.press('Enter');
	const r1 = await B.evaluate(() => { const n = document.querySelector('.camp-rule'); return { shown: !!n && !n.hidden, text: n?.textContent ?? '' }; });
	check('2. условия комнаты открываются с клавиатуры', r1.shown && /Условия комнаты/.test(r1.text), r1.text.slice(0, 80));
	await B.screenshot({ path: path.join(out, 'a11y-2-conditions-320x568.png') });
	await B.keyboard.press('Escape');
	const back2 = await active(B);
	check('2. Esc закрывает записку и возвращает фокус на условия', back2.key === 'conds' && await B.evaluate(() => document.querySelector('.camp-rule').hidden), JSON.stringify(back2));
	const lobbyAfter = await B.evaluate(() => JSON.stringify({ m: __nh.state.lobby.mode, map: __nh.state.lobby.map, r: __nh.state.lobby.ruleset, d: __nh.state.lobby.daily }));
	check('2. настройки комнаты не изменились', lobbyBefore === lobbyAfter);

	const heroBefore = await B.evaluate(() => __nh.state.lobby.players.find((p) => p.pid === __nh.state.me)?.hero);
	const locked = B.locator('.hero-card.locked').first();
	const lockedKey = await locked.getAttribute('data-rule-key');
	// aria-disabled: Playwright does not tap it; the keyboard path is the same handler.
	await locked.focus();
	await B.keyboard.press('Enter');
	const r2 = await B.evaluate(() => { const n = document.querySelector('.camp-rule'); return { shown: !n.hidden, text: n.textContent }; });
	check('2. Enter на закрытом герое открывает правило', r2.shown && /закрыт/.test(r2.text), r2.text.slice(0, 80));
	await B.locator('.camp-rule-close').tap();
	await wait(100);
	const back3 = await active(B);
	check('2. × возвращает фокус на карточку героя', back3.key === lockedKey, `${back3.key} = ${lockedKey}`);
	const heroAfter = await B.evaluate(() => __nh.state.lobby.players.find((p) => p.pid === __nh.state.me)?.hero);
	check('2. выбор героя не изменился', heroBefore === heroAfter, `${heroBefore}`);

	await B.locator('[data-camp-seat]:not(.mine)[data-pid]').first().tap();
	await B.waitForFunction(() => document.getElementById('screen-lobby').classList.contains('camp-focus'));
	const sock = B.locator('.camp-socket[data-slot="sign"]');
	await sock.tap();
	const r3 = await B.evaluate(() => { const n = document.querySelector('.camp-rule'); return { shown: !n.hidden, text: n.textContent }; });
	check('2. касание гнезда чужого игрока открывает правило вещи', r3.shown && /Знак/.test(r3.text), r3.text.slice(0, 80));
	await B.screenshot({ path: path.join(out, 'a11y-2-thing-320x568.png') });
	await B.keyboard.press('Escape');
	const back4 = await active(B);
	check('2. Esc возвращает фокус на гнездо, крупный план остаётся', back4.slot === 'sign' && await B.evaluate(() => document.getElementById('screen-lobby').classList.contains('camp-focus')), JSON.stringify(back4));
	await B.keyboard.press('Escape');

	// 3. Accessible names of the hero row on 320 px: free, chosen, closed and taken heroes.
	const snap = await B.locator('#lobby-heroes').ariaSnapshot();
	const names = [...snap.matchAll(/- button "([^"]+)"/g)].map((m) => m[1]);
	const heroes = await B.evaluate(async () => Object.values((await import('/shared/content.js')).HEROES).map((h) => h.name));
	check('3. у каждой кнопки героя есть имя', names.length === heroes.length && heroes.every((h) => names.some((n) => n.startsWith(h))), names.join(' | '));
	check('3. имена различимы', new Set(names).size === names.length);
	check('3. закрытые названы словом, без значка', names.filter((n) => /закрыт/.test(n)).length > 0 && !names.some((n) => n.includes('🔒')));
	check('3. выбранный герой отмечен нажатым', /- button "[^"]+" \[pressed\]/.test(snap), (snap.match(/- button "[^"]+" \[pressed\]/) || [''])[0]);
	const states = await B.evaluate(() => [...document.querySelectorAll('#lobby-heroes .hero-card')].map((c) => c.className));
	check('3. в ряду есть свободный, выбранный, закрытый и занятый', ['selected', 'locked', 'taken'].every((k) => states.some((s) => s.includes(k))) && states.some((s) => !/selected|locked|taken/.test(s)));
	fs.writeFileSync(path.join(out, 'a11y-320.json'), JSON.stringify({ checks, names, errors }, null, '\t') + '\n');
} finally {
	await browser?.close().catch(() => {});
	child.kill();
}
if (errors.length) console.log('page errors:', errors);
const failed = checks.filter((c) => !c.ok).length;
console.log(`${checks.length - failed}/${checks.length} passed`);
process.exit(failed || errors.length ? 1 : 0);
