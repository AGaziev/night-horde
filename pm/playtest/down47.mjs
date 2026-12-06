// v47: a downed hero with an open level-up or «Кузня удачи» result (#225), the item button's name in every state (#227),
// the support hint by a tap on its text (#267). Анна (first view) stays up with the bot and lifts nobody: the others are
// downed by the stand with their offer open, then lifted by the stand.
// . pm/playtest/env.sh; VIEWS=land,land320,p320,land667,p390 PORT=35741 node pm/playtest/down47.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, stopBot, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'dn47', VIEWS = (process.env.VIEWS || 'land,land320,p320,land667,p390').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина'].slice(0, VIEWS.length), heroes = ['Звонарь', 'Страж', 'Ведьма', 'Кузнец', 'Следопыт'];
const issues = [], facts = {};
const fact = (k, v) => { facts[k] = v; console.log(k, JSON.stringify(v).slice(0, 700)); };
const S = await stand(TAG, +(process.env.PORT || 35741));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const state = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.05;
	const box = (e) => (({ left, top, right, bottom }) => [left, top, right, bottom].map(Math.round))(e.getBoundingClientRect());
	const reach = (id) => { const e = document.getElementById(id); if (!vis(e)) return 'hidden'; const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e.contains(t) ? 'reachable' : `covered by ${t?.closest('[id]')?.id}`; };
	const L = document.getElementById('levelup'), it = document.getElementById('hud-item'), dn = document.getElementById('hud-down');
	return { down: vis(dn), downText: vis(document.getElementById('hud-down-text')) ? document.getElementById('hud-down-text').innerText : null,
		offerLine: vis(document.getElementById('hud-down-offer')) ? document.getElementById('hud-down-offer').innerText : null, live: document.getElementById('offer-live').textContent,
		prev: reach('spectate-prev'), next: reach('spectate-next'), self: reach('spectate-self'),
		levelup: { hidden: L.hidden, defer: L.classList.contains('defer'), shown: vis(L), box: L.hidden ? null : box(L), cards: document.querySelectorAll('#levelup-cards button.card').length },
		downBox: vis(dn) ? box(dn) : null, item: it && !it.hidden ? { disabled: it.disabled, aria: it.getAttribute('aria-label'), text: it.innerText } : null, focus: document.activeElement?.id || document.activeElement?.tagName,
		forge: !!document.querySelector('.forge, #forge, .levelup-forge') && vis(document.querySelector('.forge, #forge, .levelup-forge')) };
});
const tapSupport = async (p) => {
	const at = await p.evaluate(() => {
		const b = document.getElementById('hud-support'); if (!b || b.hidden || !b.getClientRects().length) return null;
		const g = document.createRange(); g.selectNodeContents(b); const r = g.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
		const t = document.elementFromPoint(x, y); return { x, y, top: t?.id || t?.className, onBtn: b.contains(t), text: b.innerText };
	});
	if (!at) return 'строки поддержки нет';
	await p.touchscreen.tap(at.x, at.y);
	await wait(500);
	const r = await p.evaluate(() => {
		const b = document.getElementById('hud-support'), tip = document.getElementById('hud-support-tip');
		const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
		const box = (e) => vis(e) ? (({ left, top, right, bottom }) => [left, top, right, bottom].map(Math.round))(e.getBoundingClientRect()) : null;
		const tb = box(tip);
		const under = tb ? [...document.querySelectorAll('#snd-toggle, #snd-more, #hud-marks button, #hud-dash, #hud-item, .chat-toggle, #hud-pause, #hud-boss, .hud-center, .fx-minimap')].filter((e) => vis(e))
			.map((e) => [e.id || e.className.split(' ')[0], box(e)]).filter(([, q]) => q && tb[0] < q[2] && tb[2] > q[0] && tb[1] < q[3] && tb[3] > q[1]) : null;
		return { expanded: b.getAttribute('aria-expanded'), tip: tb, tight: tip.classList.contains('tight'), inView: tb ? tb[0] >= 0 && tb[2] <= innerWidth && tb[1] >= 0 && tb[3] <= innerHeight : null, under };
	});
	return { ...at, ...r };
};
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 20 + i });
	await wait(4000);
	for (const n of names) S.cmd(['relic', n, 'anchor']);
	await wait(1500);
	for (const p of pages) await p.evaluate(() => { window.__ptNoPick = true; for (let k = 0; k < 6; k++) if (!document.getElementById('levelup').hidden) document.getElementById('levelup-skip')?.click(); });
	await wait(800);
	fact('item ready', await Promise.all(pages.map(async (p) => [p.view, (await state(p)).item])));
	// support hint: a tap on the line's text
	for (const p of pages) {
		// the line shows once the support has worked; an open level-up lies over it on phones — close it right before the tap
		for (let k = 0; k < 40 && !(await p.evaluate(() => { const b = document.getElementById('hud-support'); return !!b && !b.hidden && b.getClientRects().length > 0; })); k++) await wait(250);
		await p.evaluate(() => { for (let k = 0; k < 6; k++) if (!document.getElementById('levelup').hidden) document.getElementById('levelup-skip')?.click(); });
		await wait(400);
		fact(`hint ${p.view}`, await tapSupport(p)); await shot(p, `${TAG}-hint-${p.view}`); await p.touchscreen.tap(5, 5); await wait(300); }
	// level-up open, then the hero falls (Анна stays up)
	const fallen = names.slice(1), fp = pages.slice(1);
	for (const p of fp) await stopBot(p);
	for (const n of fallen) S.cmd(['offer', n, 'forge,luck,clover']);
	await wait(1200);
	for (const p of fp) { fact(`offer ${p.view}`, await state(p)); }
	for (const n of fallen) S.cmd(['pos', n, '420,0'], ['god', n, 0]);
	await wait(300);
	for (const n of fallen) S.cmd(['down', n]);
	await wait(300);
	for (const n of fallen) S.cmd(['god', n, 1]);
	await wait(1500);
	for (const p of fp) { fact(`down+offer ${p.view}`, await state(p)); await shot(p, `${TAG}-down-offer-${p.view}`); }
	for (const p of fp) { await p.keyboard.press('Digit1'); await p.keyboard.press('Enter'); await p.keyboard.press('KeyR'); }
	await wait(800);
	fact('after keys while down', await Promise.all(fp.map(async (p) => [p.view, (await state(p)).levelup, (await state(p)).offerLine])));
	// ‹ › reachable: tap next
	for (const p of fp) await p.evaluate(() => document.getElementById('spectate-next')?.click());
	await wait(600);
	fact('spectate after next', await Promise.all(fp.map(async (p) => [p.view, await p.evaluate(() => document.getElementById('spectate-name')?.innerText)])));
	for (const n of fallen) S.cmd(['up', n]);
	await wait(1500);
	for (const p of fp) { fact(`up ${p.view}`, await state(p)); await shot(p, `${TAG}-up-${p.view}`); }
	for (const p of fp) await p.evaluate(() => [...document.querySelectorAll('#levelup-cards button.card')].find((b) => /Подкова|Клевер/.test(b.innerText))?.click());
	await wait(1200);
	fact('after pick', await Promise.all(fp.map(async (p) => [p.view, (await state(p)).levelup])));
	// «Кузня удачи»: the result is on screen when the hero falls
	for (const n of fallen) S.cmd(['offer', n, 'forge,luck,clover']);
	await wait(1200);
	for (const p of fp) await p.evaluate(() => [...document.querySelectorAll('#levelup-cards button.card')].find((b) => /Кузня/.test(b.innerText))?.click());
	await wait(500);
	for (const p of fp) { fact(`forge open ${p.view}`, await state(p)); await shot(p, `${TAG}-forge-${p.view}`); }
	for (const n of fallen) S.cmd(['god', n, 0]);
	await wait(200);
	for (const n of fallen) S.cmd(['down', n]);
	await wait(200);
	for (const n of fallen) S.cmd(['god', n, 1]);
	await wait(4000);
	for (const p of fp) { fact(`forge down ${p.view}`, await state(p)); await shot(p, `${TAG}-forge-down-${p.view}`); }
	for (const n of fallen) S.cmd(['up', n]);
	await wait(1500);
	for (const p of fp) { fact(`forge up ${p.view}`, await state(p)); await shot(p, `${TAG}-forge-up-${p.view}`); }
	await wait(6000);
	fact('forge closes', await Promise.all(fp.map(async (p) => [p.view, (await state(p)).levelup])));
	// item: use it, read the cooldown name
	for (const p of pages) await p.evaluate(() => { const b = document.getElementById('hud-item'); if (b && !b.disabled) b.click(); });
	await wait(700);
	fact('item cooldown', await Promise.all(pages.map(async (p) => [p.view, (await state(p)).item])));
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 10)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
