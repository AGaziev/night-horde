// v53 (#133, #134): «Открытая комната» и «Вход во время забега» — every entry path a player has.
// Host H (VIEW_H), guest G already in the room (VIEW_G), newcomers N (by code, list) and L (by link ?room=CODE).
// Each step records what the newcomer sees (toast, screen), the guest's conditions line, the host's hints, and a shot.
// PORT=… VIEW_H=desk VIEW_G=p320 TAG=ac53 node pm/playtest/access53.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, pickHero, shot, wait, OUT, overflow } from './lib.mjs';
const TAG = process.env.TAG || 'ac53', VH = process.env.VIEW_H || 'desk', VG = process.env.VIEW_G || 'p320';
const issues = [], steps = [];
const S = await stand(TAG, +(process.env.PORT || 38201));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const toasts = (p) => p.evaluate(() => [...document.querySelectorAll('#toasts > *')].map((t) => t.innerText.replace(/\s+/g, ' ')));
const screen = (p) => p.evaluate(() => ['menu', 'lobby', 'over', 'late'].find((s) => !document.getElementById('screen-' + s)?.hidden) ?? (!document.getElementById('hud').hidden ? 'hud' : document.querySelector('.screen:not([hidden])')?.id ?? '?'));
const cond = (p) => p.evaluate(() => ({ line: document.getElementById('lobby-conditions')?.textContent, settingsLine: document.getElementById('lobby-settings-conditions')?.textContent, settingsVisible: !document.getElementById('lobby-settings').hidden, boxVisible: !document.getElementById('lobby-conditions-box').hidden }));
const hostUi = (p) => p.evaluate(() => ({ open: document.getElementById('lobby-open').checked, openDis: document.getElementById('lobby-open').disabled, openHint: document.getElementById('lobby-open-hint').textContent,
	late: document.getElementById('lobby-late').checked, lateDis: document.getElementById('lobby-late').disabled, lateHint: document.getElementById('lobby-late-hint').textContent, lateBoxHidden: document.getElementById('lobby-late-box').hidden }));
const list = (p) => p.evaluate(() => [...document.querySelectorAll('#menu-rooms li')].map((li) => ({ text: li.innerText.replace(/\s+/g, ' '), btn: li.querySelector('button')?.textContent, dis: li.querySelector('button')?.disabled })));
const rec = async (name, o) => { steps.push({ step: name, ...o }); console.log(name, JSON.stringify(o).slice(0, 400)); };
const openSettings = async (p) => { if (!(await p.evaluate(() => document.getElementById('lobby-settings').open))) await p.locator('#lobby-settings > summary').click(); };
const setBox = async (p, id, on) => {
	await openSettings(p);
	const now = await p.evaluate((id) => document.getElementById(id).checked, id);
	if (now !== on) { await p.locator('#' + id).scrollIntoViewIfNeeded(); await p.locator('#' + id).click(); }
	await p.waitForTimeout(400);
};
const joinCode = async (p, code) => { await p.fill('#menu-code', code); await p.click('#menu-join'); await p.waitForTimeout(900); };
try {
	const H = await client(browser, S.url, 'Хост', VH, issues, TAG);
	const G = await client(browser, S.url, 'Гость', VG, issues, TAG);
	const N = await client(browser, S.url, 'Новичок', 'desk', issues, TAG);
	await H.locator('#menu-create').click();
	await H.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code = (await H.textContent('#lobby-code')).trim();
	await joinCode(G, code);
	await pickHero(H, 'Страж'); await pickHero(G, 'Ведьма');
	// 1. Defaults: both boxes on, the host's hints; the guest has no settings panel.
	await openSettings(H);
	await H.locator('#lobby-open').scrollIntoViewIfNeeded();
	await rec('1-default', { host: await hostUi(H), guest: await cond(G), hostCond: await cond(H) });
	await shot(H, `${TAG}-1-host-settings-${VH}`); await shot(G, `${TAG}-1-guest-${VG}`);
	// The guest cannot switch it either (the server answer if a stale client tries).
	await G.evaluate(() => window.__nh.net.send({ t: 'room-open', open: false })); await G.waitForTimeout(500);
	await rec('1b-guest-tries', { guestToasts: await toasts(G), host: await hostUi(H) });
	// 2. Close the room in the lobby.
	await N.evaluate(() => window.__nh.net.send({ t: 'list' })); await N.waitForTimeout(400);
	const listBefore = await list(N);
	await setBox(H, 'lobby-open', false);
	await N.waitForTimeout(800);
	await rec('2-closed', { host: await hostUi(H), guest: await cond(G), hostCond: await cond(H), listBefore, listLive: await list(N) });
	await shot(H, `${TAG}-2-host-closed-${VH}`); await shot(G, `${TAG}-2-guest-closed-${VG}`); await shot(N, `${TAG}-2-newcomer-list-desk`);
	await joinCode(N, code);
	await rec('3-join-code-closed', { screen: await screen(N), toasts: await toasts(N) });
	await shot(N, `${TAG}-3-newcomer-refused-desk`);
	// By link: a fresh tab opened at ?room=CODE.
	const Lctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
	const L = await Lctx.newPage();
	L.on('pageerror', (e) => issues.push({ tag: TAG, name: 'Ссылка', kind: 'pageerror', text: e.message }));
	await L.goto(S.url + '?unlockall=1&room=' + code); await L.waitForFunction(() => window.__nh?.net.connected, null, { timeout: 15000 }); await L.waitForTimeout(1500);
	await rec('3b-join-link-closed', { screen: await screen(L), toasts: await toasts(L) });
	await shot(L, `${TAG}-3b-link-refused-p390`);
	// List button: disabled, a click does nothing.
	const btnState = await N.evaluate((code) => { for (const li of document.querySelectorAll('li')) if (li.innerText.includes(code) || li.innerText.includes('Хост')) { const b = li.querySelector('button'); if (b) { b.click(); return { text: b.textContent, dis: b.disabled }; } } return null; }, code);
	await N.waitForTimeout(700);
	await rec('3c-list-click', { btnState, screen: await screen(N), toasts: await toasts(N) });
	// 4. Open again: the list in the newcomer's menu follows without a refresh.
	await setBox(H, 'lobby-open', true); await N.waitForTimeout(800);
	await rec('4-reopened', { listLive: await list(N), guest: await cond(G) });
	await setBox(H, 'lobby-open', false); await N.waitForTimeout(500);
	// 5. Start closed: the run refuses the newcomer, the guest reloads (drop) and comes back into the run.
	await G.locator('#lobby-ready').click().catch(() => {}); await H.waitForTimeout(400);
	await H.locator('#lobby-start').click();
	for (const p of [H, G]) await p.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 20000 });
	await wait(2500);
	await joinCode(N, code);
	await rec('5-run-closed-newcomer', { screen: await screen(N), toasts: await toasts(N) });
	await shot(N, `${TAG}-5-run-closed-refused-desk`);
	await G.reload(); await G.waitForFunction(() => window.__nh?.net.connected, null, { timeout: 15000 }); await G.waitForTimeout(2500);
	await rec('5b-guest-reload', { screen: await screen(G), time: await G.textContent('#hud-time').catch(() => null) });
	await shot(G, `${TAG}-5b-guest-back-${VG}`);
	// The host tries to switch in the run (no UI: a stale message) — must change nothing.
	await H.evaluate(() => { window.__nh.net.send({ t: 'room-open', open: true }); window.__nh.net.send({ t: 'late-join', allow: false }); }); await H.waitForTimeout(500);
	await joinCode(N, code);
	await rec('5c-after-host-msg-in-run', { screen: await screen(N), toasts: await toasts(N) });
	// 6. End the run (everyone down), «Ещё раз» → the lobby keeps the choice.
	S.cmd(['down', 'Хост'], ['down', 'Гость']);
	await H.waitForFunction(() => !document.getElementById('screen-over').hidden, null, { timeout: 30000 }).catch(() => {});
	await H.waitForTimeout(1500);
	await H.locator('#over-again').click().catch(() => {}); await H.waitForTimeout(2500);
	await rec('6-again', { hostScreen: await screen(H), guestScreen: await screen(G), host: await hostUi(H).catch((e) => String(e)), guest: await cond(G) });
	await shot(H, `${TAG}-6-again-host-${VH}`);
	// 7. Open room, late entry off: the lobby takes N, the run refuses M; the guest's drop comes back.
	await setBox(H, 'lobby-open', true); await setBox(H, 'lobby-late', false);
	await rec('7-late-off', { host: await hostUi(H), guest: await cond(G) });
	await shot(H, `${TAG}-7-host-lateoff-${VH}`); await shot(G, `${TAG}-7-guest-lateoff-${VG}`);
	await joinCode(N, code);
	await rec('7b-lobby-takes-newcomer', { screen: await screen(N), toasts: await toasts(N) });
	const M = await client(browser, S.url, 'Опоздал', 'p390', issues, TAG);
	for (const p of [G, N]) await p.locator('#lobby-ready').click().catch(() => {});
	await H.waitForTimeout(400); await H.locator('#lobby-start').click();
	for (const p of [H, G, N]) await p.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 20000 }).catch(() => {});
	await wait(2500);
	await joinCode(M, code);
	await rec('7c-run-lateoff-refused', { screen: await screen(M), toasts: await toasts(M) });
	await shot(M, `${TAG}-7c-lateoff-refused-p390`);
	await G.reload(); await G.waitForFunction(() => window.__nh?.net.connected, null, { timeout: 15000 }); await G.waitForTimeout(2500);
	await rec('7d-guest-reload', { screen: await screen(G) });
	// 8. Control on the same server: a default room takes a latecomer into the run.
	const H2 = await client(browser, S.url, 'Хост2', 'desk', issues, TAG);
	await H2.locator('#menu-create').click();
	await H2.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code2 = (await H2.textContent('#lobby-code')).trim();
	await H2.locator('#lobby-start').click(); await H2.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 20000 }); await wait(2000);
	await M.evaluate(() => document.querySelectorAll('#toasts > *').forEach((t) => t.remove()));
	await joinCode(M, code2); await M.waitForTimeout(1500);
	await rec('8-control-late-ok', { screen: await screen(M), toasts: await toasts(M), late: await M.evaluate(() => document.querySelector('#late, #screen-late, .late')?.innerText?.slice(0, 200) ?? null) });
	await shot(M, `${TAG}-8-control-late-p390`);
	// 9. Horde: the late switch is hidden, «Открытая комната» stays.
	const H3 = await client(browser, S.url, 'Хост3', VH, issues, TAG);
	await H3.locator('#menu-create').click(); await H3.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	await H3.evaluate(() => window.__nh.net.send({ t: 'ruleset', id: 'horde' })); await H3.waitForTimeout(600);
	await openSettings(H3);
	await rec('9-horde', { host: await hostUi(H3), cond: await cond(H3) });
	await H3.locator('#lobby-open').scrollIntoViewIfNeeded(); await shot(H3, `${TAG}-9-horde-host-${VH}`);
	// Settings panel on the host's screen: overflow and scroll.
	await rec('10-overflow', { host: await overflow(H, '#screen-lobby'), scroll: await H.evaluate(() => { const s = document.getElementById('screen-lobby'); return { sh: s.scrollHeight, ch: s.clientHeight, ov: getComputedStyle(s).overflowY }; }) });
} catch (e) { console.log('ERROR', e.stack); steps.push({ error: e.message }); }
finally {
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ steps, issues }, null, 1));
	await S.stop(); await browser.close();
}
