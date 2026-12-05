// v43 features in one co-op room: host desktop 1280×800, guests phone 390×844 and phone 320×568, then a landscape
// phone 844×390 joins a second room. Lobby settings (host/guest), chat bubbles, «К себе»/F of a downed hero,
// the 3+3 fusion card, phone buttons and the touch joystick. Shots + facts go to OUT; nothing is fixed here.
// . pm/playtest/env.sh; PORT=35151 node pm/playtest/features.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, bot, stopBot, shot, hudState, overflow, wait, setMode, pickHero, OUT } from './lib.mjs';
const issues = [], facts = {};
const S = await stand('features', +(process.env.PORT || 35151));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const fact = (k, v) => { facts[k] = v; console.log(k, JSON.stringify(v)); };
try {
	const A = await client(browser, S.url, 'Анна', 'desk', issues, 'feat');
	const B = await client(browser, S.url, 'Боб', 'p390', issues, 'feat');
	const C = await client(browser, S.url, 'Вера', 'p320', issues, 'feat');
	for (const p of [A, B, C]) await shot(p, `feat-menu-${p.view}`);
	fact('menu overflow', { A: await overflow(A, '#screen-menu'), B: await overflow(B, '#screen-menu'), C: await overflow(C, '#screen-menu') });
	// --- lobby: host settings folded, guests only see the line
	await A.locator('#menu-create').click();
	await A.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code = (await A.textContent('#lobby-code')).trim();
	for (const p of [B, C]) { await p.fill('#menu-code', code); await p.click('#menu-join'); }
	await wait(1000);
	await shot(A, 'feat-lobby-host-folded-desk');
	await A.locator('#lobby-settings > summary').click(); await wait(300);
	await shot(A, 'feat-lobby-host-open-desk');
	fact('lobby host settings', await A.evaluate(() => ({ open: document.getElementById('lobby-settings').open, summary: document.querySelector('#lobby-settings > summary').innerText })));
	await A.locator('#lobby-mode [data-mode="night"]').click(); await wait(500);
	for (const p of [B, C]) {
		fact(`lobby guest ${p.view}`, await p.evaluate(() => ({ settingsHidden: document.getElementById('lobby-settings').hidden, line: document.getElementById('lobby-conditions').innerText, flash: document.getElementById('lobby-conditions').className })));
		await shot(p, `feat-lobby-guest-${p.view}`);
		fact(`lobby overflow ${p.view}`, await overflow(p, '#screen-lobby'));
		await p.evaluate(() => document.getElementById('lobby-start')?.scrollIntoView({ block: 'center' })); await shot(p, `feat-lobby-guest-bottom-${p.view}`);
	}
	await setMode(A, 'lunch');
	await pickHero(B, 'Звонарь'); await pickHero(C, 'Следопыт');
	for (const p of [B, C]) { const b = p.locator('#lobby-ready'); if (await b.isVisible()) await b.tap(); }
	await wait(400); await shot(A, 'feat-lobby-host-ready-desk');
	await A.locator('#lobby-start').click();
	for (const p of [A, B, C]) await p.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 20000 });
	for (const n of ['Анна', 'Боб', 'Вера']) S.cmd(['god', n, 1]);
	for (const [i, p] of [A, B, C].entries()) await bot(p, { seed: 11 + i });
	await wait(8000);
	for (const p of [A, B, C]) await shot(p, `feat-run-${p.view}`);
	fact('hud overflow', { B: await overflow(B, '#hud'), C: await overflow(C, '#hud') });
	// --- chat bubbles: desktop types with Enter, phones open the chat button
	await A.keyboard.press('Enter'); await A.keyboard.type('Иду налево, прикройте'); await A.keyboard.press('Enter');
	await wait(300);
	await B.locator('#chat-toggle').tap(); await wait(300); await shot(B, 'feat-chat-open-p390');
	await B.locator('#chat-input').fill('Ок! Держу центр и лечу всех рядом, не разбегайтесь далеко'); await B.locator('#chat-input').press('Enter');
	await wait(200); await B.evaluate(() => document.getElementById('chat-close')?.click());
	await C.locator('#chat-toggle').tap(); await C.locator('#chat-input').fill('+'); await C.locator('#chat-input').press('Enter'); await C.evaluate(() => document.getElementById('chat-close')?.click());
	await wait(700);
	for (const p of [A, B, C]) await shot(p, `feat-bubbles-${p.view}`);
	fact('bubbles', await A.evaluate(() => [...document.querySelectorAll('.chat-bubble, [class*="bubble"]')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => ({ cls: e.className, txt: e.textContent.slice(0, 60), box: [e.getBoundingClientRect().left, e.getBoundingClientRect().top, e.getBoundingClientRect().width].map(Math.round) }))));
	await wait(6000); for (const p of [A, B]) await shot(p, `feat-bubbles-later-${p.view}`);
	// --- phone buttons: dash and marks by tap, touch joystick by CDP touch drag
	const before = await B.evaluate(() => [window.__nh.game.local.x, window.__nh.game.local.y]);
	await stopBot(B);
	const cdp = await B.context().newCDPSession(B);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: 120, y: 600 }] });
	for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: 120 + i * 5, y: 600 }] }); await wait(30); }
	await wait(300); await shot(B, 'feat-joystick-p390');
	await wait(1200);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	const after = await B.evaluate(() => [window.__nh.game.local.x, window.__nh.game.local.y]);
	fact('joystick moved right', { before: before.map(Math.round), after: after.map(Math.round) });
	const dashBox = await B.locator('#hud-dash').boundingBox();
	fact('dash button p390', dashBox);
	await B.locator('#hud-dash').tap(); await wait(200); await shot(B, 'feat-dash-tap-p390');
	fact('dash cooldown text', await B.locator('#hud-dash').innerText());
	const marks = await C.evaluate(() => [...document.querySelectorAll('#hud-marks button')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.innerText.replace(/\s+/g, ' '), w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top) }; }));
	fact('marks p320', marks);
	if (marks.length) { await C.locator('#hud-marks button').first().tap(); await wait(400); await shot(C, 'feat-mark-p320'); await shot(A, 'feat-mark-seen-desk'); }
	await bot(B, { seed: 12 });
	// --- downed hero: «К себе» and F
	S.cmd(['down', 'Анна'], ['down', 'Вера']);
	await wait(1500); await shot(A, 'feat-down-desk'); await shot(C, 'feat-down-p320');
	await A.keyboard.press('KeyE'); await wait(700); await shot(A, 'feat-down-watch-desk');
	fact('down desk after E', await A.evaluate(() => ({ watched: window.__nh.game.spectate, self: !document.getElementById('spectate-self').hidden, name: document.getElementById('spectate-name').innerText })));
	await A.keyboard.press('KeyF'); await wait(700);
	fact('down desk after F', await A.evaluate(() => ({ watched: window.__nh.game.spectate, self: !document.getElementById('spectate-self').hidden })));
	await C.locator('#spectate-next').tap(); await wait(700); await shot(C, 'feat-down-watch-p320');
	fact('spectate row p320', await C.evaluate(() => { const r = document.getElementById('hud-spectate').getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, txt: document.getElementById('hud-spectate').innerText.replace(/\s+/g, ' ') }; }));
	await C.locator('#spectate-self').tap(); await wait(600); await shot(C, 'feat-down-self-p320');
	// revive by the living ally standing on the body (Боб walks there): watch the bar
	S.cmd(['up', 'Анна'], ['up', 'Вера']);
	await wait(1200);
	// --- fusion 3+3: Искра 3 + Петарда 3 → the Ракетница card should come with the next level
	for (const p of [A, B, C]) await p.evaluate(() => { window.__ptNoPick = true; });
	S.cmd(['build', 'Анна', 'bolt:3,bomb:3,knives:2'], ['build', 'Боб', 'bolt:3,bomb:3'], ['build', 'Вера', 'bolt:3,bomb:3']);
	const got = await Promise.all([A, B, C].map((p) => p.waitForFunction(() => !document.getElementById('levelup').hidden && document.querySelector('#levelup-cards .card-duo'), null, { timeout: 90000 }).then(() => true, () => false)));
	fact('fusion card seen', got);
	for (const p of [A, B, C]) await shot(p, `feat-fusion-card-${p.view}`);
	fact('fusion card overflow', { A: await overflow(A, '#levelup'), B: await overflow(B, '#levelup'), C: await overflow(C, '#levelup') });
	for (const p of [A, B, C]) await p.evaluate(() => document.querySelector('#levelup-cards .card-duo')?.click());
	await wait(900);
	for (const p of [A, B, C]) await shot(p, `feat-fusion-done-${p.view}`);
	fact('fusion hud', await A.evaluate(() => ({ weapons: document.getElementById('hud-weapons').innerText.replace(/\s+/g, ' '), banner: document.getElementById('banner').hidden ? null : document.getElementById('banner').innerText })));
	for (const p of [A, B, C]) await p.evaluate(() => { window.__ptNoPick = false; });
	await wait(22000);
	for (const p of [A, B, C]) await shot(p, `feat-fusion-report-${p.view}`);
	fact('fusion report banner', await A.evaluate(() => document.getElementById('banner').hidden ? null : document.getElementById('banner').innerText));
	// --- landscape phones join a second room
	const L1 = await client(browser, S.url, 'Гоша', 'land', issues, 'feat');
	const L2 = await client(browser, S.url, 'Дина', 'land320', issues, 'feat');
	await shot(L1, 'feat-menu-land'); await shot(L2, 'feat-menu-land320');
	await L1.locator('#menu-create').tap();
	await L1.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code2 = (await L1.textContent('#lobby-code')).trim();
	await L2.fill('#menu-code', code2); await L2.locator('#menu-join').tap(); await wait(800);
	await shot(L1, 'feat-lobby-host-land'); await shot(L2, 'feat-lobby-guest-land320');
	fact('lobby overflow land', { L1: await overflow(L1, '#screen-lobby'), L2: await overflow(L2, '#screen-lobby') });
	const b2 = L2.locator('#lobby-ready'); if (await b2.isVisible()) await b2.tap();
	await wait(300); await L1.locator('#lobby-start').tap();
	for (const p of [L1, L2]) await p.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 20000 });
	for (const n of ['Гоша', 'Дина']) S.cmd(['god', n, 1]);
	await bot(L1, { seed: 21 }); await bot(L2, { seed: 22 });
	await wait(15000);
	await shot(L1, 'feat-run-land'); await shot(L2, 'feat-run-land320');
	fact('hud overflow land', { L1: await overflow(L1, '#hud'), L2: await overflow(L2, '#hud') });
	await L2.evaluate(() => { window.__ptNoPick = true; });
	await L2.waitForFunction(() => !document.getElementById('levelup').hidden, null, { timeout: 60000 }).catch(() => {});
	await shot(L2, 'feat-levelup-land320'); await shot(L1, 'feat-levelup-land');
	fact('levelup land320', await L2.evaluate(() => { const l = document.getElementById('levelup'); const cs = [...document.querySelectorAll('#levelup-cards .card')].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }); return { vh: innerHeight, scrollH: l.scrollHeight, cards: cs }; }));
	S.cmd(['down', 'Дина']); await wait(1500); await shot(L2, 'feat-down-land320');
	fs.writeFileSync(path.join(OUT, 'features.json'), JSON.stringify({ facts, issues }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 30)));
} catch (e) { console.log('ERROR', e.stack); fs.writeFileSync(path.join(OUT, 'features.json'), JSON.stringify({ error: e.message, facts, issues }, null, 1)); }
finally { await browser.close(); await S.stop(); }
