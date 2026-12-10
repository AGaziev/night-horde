// v44 changelog checks on one stand (build/relic scenes are for layout and readability only, not balance):
// items belt (HUD, F / button, smoke, horn, anchor), Уголёк flames, Клинок arc (lvl 3 and 4), camera of a hero being
// revived, compact toasts on phones, neutral duo toast. Host desktop 1280×800, guests 390×844 and 320×568.
// . pm/playtest/env.sh; PORT=35221 node pm/playtest/features44.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, stopBot, shot, overflow, wait, OUT } from './lib.mjs';
const issues = [], facts = {};
const fact = (k, v) => { facts[k] = v; console.log(k, JSON.stringify(v)); };
const S = await stand('features44', +(process.env.PORT || 35221));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const cam = (p) => p.evaluate(() => { const { game, renderer } = window.__nh, q = (id) => document.getElementById(id);
	return { cam: [Math.round(renderer.camX), Math.round(renderer.camY)], me: [Math.round(game.local.x), Math.round(game.local.y)], watched: game.spectate,
		down: q('hud-down').hidden ? null : q('hud-down-text')?.innerText ?? null, levelup: !q('levelup').hidden, itemDisabled: q('hud-item').disabled, itemLabel: q('hud-item').getAttribute('aria-label'), item: q('hud-item').hidden ? null : q('hud-item').innerText.replace(/\s+/g, ' '), relics: q('hud-relics').innerText.replace(/\s+/g, ' '),
		toasts: [...document.querySelectorAll('#toasts > *')].map((t) => { const r = t.getBoundingClientRect(); return { t: t.innerText.replace(/\s+/g, ' '), box: [r.left, r.top, r.right, r.bottom].map(Math.round) }; }), vw: innerWidth, vh: innerHeight }; });
try {
	const A = await client(browser, S.url, 'Анна', 'desk', issues, 'f44'), B = await client(browser, S.url, 'Боб', 'p390', issues, 'f44'), C = await client(browser, S.url, 'Вера', 'p320', issues, 'f44');
	await room([A, B, C], { heroes: ['Страж', 'Ведьма', 'Звонарь'], mode: 'lunch' });
	for (const n of ['Анна', 'Боб', 'Вера']) S.cmd(['god', n, 1]);
	for (const [i, p] of [A, B, C].entries()) await bot(p, { seed: 60 + i });
	await wait(6000);
	// --- items: Анна smoke, Боб horn, Вера anchor + tuning (passive) — HUD, button, F
	for (const p of [A, B, C]) await p.evaluate(() => { window.__ptUseAt = 1e12; });
	S.cmd(['relic', 'Анна', 'smoke'], ['relic', 'Боб', 'horn'], ['relic', 'Вера', 'anchor'], ['relic', 'Вера', 'tuning']);
	await wait(1200);
	for (const p of [A, B, C]) { fact(`items hud ${p.view}`, await cam(p)); await shot(p, `f44-items-hud-${p.view}`); }
	fact('item button boxes', await Promise.all([A, B, C].map((p) => p.evaluate(() => { const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); }; return { item: r('hud-item'), dash: r('hud-dash'), vw: innerWidth, vh: innerHeight }; }))));
	await A.keyboard.press('KeyF'); await wait(250); await shot(A, 'f44-smoke-desk');
	const ready = (p) => p.waitForFunction(() => !document.getElementById('hud-item').disabled, null, { timeout: 8000 }).then(() => true, () => false);
	fact('horn enabled within 8 s', await ready(B));
	await B.locator('#hud-item').tap({ force: true }); await wait(250); await shot(B, 'f44-horn-p390'); await shot(A, 'f44-horn-seen-desk');
	fact('anchor enabled within 8 s', await ready(C));
	await C.locator('#hud-item').tap({ force: true }); await wait(350); await shot(C, 'f44-anchor-p320');
	await wait(400);
	for (const p of [A, B, C]) fact(`item after use ${p.view}`, await cam(p));
	await wait(2500); for (const p of [A, B, C]) await shot(p, `f44-items-cd-${p.view}`);
	// --- Уголёк and Клинок: Анна (Страж) gets ember 4 and whip 3, later whip 4 (arc behind)
	S.cmd(['passive', 'Анна', 'ember:4'], ['build', 'Анна', 'whip:3']);
	for (let i = 0; i < 4; i++) { await wait(1500); await shot(A, `f44-ember-whip3-${i}`); }
	S.cmd(['build', 'Анна', 'whip:4']);
	for (let i = 0; i < 4; i++) { await wait(1500); await shot(A, `f44-whip4-${i}`); }
	// --- camera of a downed hero being revived: Боб (390) watches Анна, then Вера walks to lift him
	for (const p of [A, B, C]) await p.evaluate(() => { window.__ptNoPick = false; });
	await stopBot(B);
	S.cmd(['down', 'Боб']);
	await wait(1200);
	await B.locator('#spectate-next').tap(); await wait(800);
	fact('down watching', await cam(B)); await shot(B, 'f44-down-watch-p390');
	const lift = [];
	for (let i = 0; i < 24; i++) { await wait(500); const s = await cam(B); lift.push({ i, down: s.down, watched: s.watched, camToMe: Math.round(Math.hypot(s.cam[0] - s.me[0], s.cam[1] - s.me[1])) }); if (s.down?.includes('поднимают') && !lift.shot) { lift.shot = true; await shot(B, 'f44-being-revived-p390'); await shot(C, 'f44-reviver-p320'); } if (!s.down) break; }
	fact('revive timeline', lift);
	await bot(B, { seed: 61 });
	// --- desktop: downed with an active item — F returns the camera (item cannot be used)
	S.cmd(['down', 'Анна']); await wait(1000);
	await A.keyboard.press('KeyE'); await wait(600); const w1 = await cam(A);
	await A.keyboard.press('KeyF'); await wait(600); const w2 = await cam(A);
	fact('downed desk E then F', { afterE: w1.watched, afterF: w2.watched, item: w2.item });
	await shot(A, 'f44-down-F-desk');
	S.cmd(['up', 'Анна']); await wait(800);
	// --- neutral duo toast: Боб and Вера take Ракетница
	for (const p of [A, B, C]) await p.evaluate(() => { window.__ptNoPick = true; });
	S.cmd(['build', 'Боб', 'bolt:3,bomb:3'], ['build', 'Вера', 'bolt:3,bomb:3']);
	await Promise.all([B, C].map((p) => p.waitForFunction(() => !document.getElementById('levelup').hidden && document.querySelector('#levelup-cards .card-duo'), null, { timeout: 90000 }).catch(() => {})));
	for (const p of [B, C]) { await shot(p, `f44-duo-card-${p.view}`); await p.evaluate(() => document.querySelector('#levelup-cards .card-duo')?.click()); }
	const seen = [];
	for (let i = 0; i < 10; i++) { await wait(300); for (const t of (await cam(A)).toasts) if (!seen.includes(t.t)) seen.push(t.t); if (i === 2) { await shot(A, 'f44-duo-toast-desk'); await shot(B, 'f44-duo-toast-p390'); await shot(C, 'f44-duo-toast-p320'); } }
	fact('duo toasts desk', seen);
	fact('phone toasts boxes', { B: (await cam(B)).toasts, C: (await cam(C)).toasts });
	for (const p of [A, B, C]) await p.evaluate(() => { window.__ptNoPick = false; });
	fact('hud overflow', { B: await overflow(B, '#hud'), C: await overflow(C, '#hud') });
	fs.writeFileSync(path.join(OUT, 'features44.json'), JSON.stringify({ facts, issues }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 20)));
} catch (e) { console.log('ERROR', e.stack); fs.writeFileSync(path.join(OUT, 'features44.json'), JSON.stringify({ error: e.message, facts, issues }, null, 1)); }
finally { await S.stop(); await browser.close(); }
