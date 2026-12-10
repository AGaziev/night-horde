// v47 fixes on phones, measured at rest (role pp. 10, 17, 18): marks, item and «Рывок» at the edges in landscape (#256);
// the full column vs the sound and side buttons (#250); the support hint vs the buttons (#267); «▾ ещё ниже» of the
// level-up panel in landscape (#248); a downed hero with an open choice (#225); the item button's name (#227).
// . pm/playtest/env.sh; VIEWS=land,land320,land667,p320,p390 PORT=35721 node pm/playtest/fix47.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, stopBot, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'fx47', VIEWS = (process.env.VIEWS || 'land,land320,land667,p320,p390').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина'].slice(0, VIEWS.length), heroes = ['Звонарь', 'Страж', 'Ведьма', 'Кузнец', 'Следопыт'];
const issues = [], facts = {};
const fact = (k, v) => { facts[k] = v; console.log(k, JSON.stringify(v).slice(0, 900)); };
const S = await stand(TAG, +(process.env.PORT || 35721));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
// 1. Marks, item, dash: distance from the hero (screen centre) and whether they lie in the central field
// (the middle 40% of the width × the middle 50% of the height).
const controls = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const W = innerWidth, H = innerHeight, cx = W / 2, cy = H / 2, C = [W * 0.3, H * 0.25, W * 0.7, H * 0.75];
	const list = [...document.querySelectorAll('#hud-marks button'), document.getElementById('hud-dash'), document.getElementById('hud-item')].filter(vis);
	return list.map((e) => { const b = e.getBoundingClientRect(); const dx = Math.max(b.left - cx, 0, cx - b.right), dy = Math.max(b.top - cy, 0, cy - b.bottom);
		return { id: e.id || e.innerText.trim().slice(0, 10), box: [b.left, b.top, b.right, b.bottom].map(Math.round), fromHero: Math.round(Math.hypot(dx, dy)),
			inCentre: b.left < C[2] && b.right > C[0] && b.top < C[3] && b.bottom > C[1], toEdge: Math.round(Math.min(b.left, W - b.right)), toBottom: Math.round(H - b.bottom) }; });
});
// 2. Every line of the left column and the support line vs the sound, pause, chat and control buttons.
const column = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const content = (e) => { const g = document.createRange(); g.selectNodeContents(e); return e.firstChild ? g.getBoundingClientRect() : e.getBoundingClientRect(); };
	const R = (b) => [b.left, b.top, b.right, b.bottom].map(Math.round);
	const lines = [...document.querySelectorAll('.hud-left > *, #hud-support')].filter(vis).map((e) => ({ id: e.id || e.className.split(' ')[0], txt: e.innerText.replace(/\s+/g, ' ').slice(0, 40), box: R(content(e)) }));
	const btns = [...document.querySelectorAll('#snd-toggle, #snd-more, #hud-pause, .chat-toggle, #hud-marks button, #hud-dash, #hud-item')].filter(vis).map((b) => ({ id: b.id || b.className.split(' ')[0], box: R(b.getBoundingClientRect()) }));
	const hits = []; for (const l of lines) for (const b of btns) if (l.box[0] < b.box[2] - 1 && l.box[2] > b.box[0] + 1 && l.box[1] < b.box[3] - 1 && l.box[3] > b.box[1] + 1) hits.push([l.id, l.txt, b.id, l.box, b.box]);
	return { vw: innerWidth, vh: innerHeight, hits, lines: lines.map((l) => [l.id, l.txt, l.box]), btns: btns.map((b) => [b.id, b.box]) };
});
// 3. The support hint: where it opens and what it covers.
const hint = (p) => p.evaluate(() => {
	const btn = document.getElementById('hud-support'), tip = document.getElementById('hud-support-tip');
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const box = (e) => vis(e) ? (({ left, top, right, bottom }) => [left, top, right, bottom].map(Math.round))(e.getBoundingClientRect()) : null;
	const tb = box(tip);
	const under = tb ? [...document.querySelectorAll('#snd-toggle, #snd-more, #hud-marks button, #hud-dash, #hud-item, .chat-toggle, #hud-pause, #hud-boss, .hud-center, .fx-minimap')].filter((e) => vis(e) && !tip.contains(e))
		.map((e) => [e.id || e.className.split(' ')[0], box(e)]).filter(([, b]) => b && tb[0] < b[2] && tb[2] > b[0] && tb[1] < b[3] && tb[3] > b[1]) : null;
	return { btn: box(btn), btnTxt: vis(btn) ? btn.innerText.replace(/\s+/g, ' ').slice(0, 60) : null, tip: tb, tight: tip.classList.contains('tight'), inView: tb ? tb[0] >= 0 && tb[2] <= innerWidth && tb[1] >= 0 && tb[3] <= innerHeight : null, under };
});
// 4. The level-up panel and its «▾ ещё ниже» (::after of #levelup.more).
const panel = (p) => p.evaluate(() => {
	const L = document.getElementById('levelup'), b = L.getBoundingClientRect(), a = getComputedStyle(L, '::after');
	return { hidden: L.hidden, more: L.classList.contains('more'), defer: L.classList.contains('defer'), box: [b.left, b.top, b.right, b.bottom].map(Math.round), scroll: [L.scrollTop, L.clientHeight, L.scrollHeight],
		after: { content: a.content, left: a.left, right: a.right, width: a.width, transform: a.transform, position: a.position, bottom: a.bottom, textAlign: a.textAlign }, opacity: getComputedStyle(L).opacity, vis: getComputedStyle(L).visibility };
});
const downState = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.05;
	const reach = (id) => { const e = document.getElementById(id); if (!vis(e)) return 'hidden'; const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e.contains(t) ? 'reachable' : `covered by ${t?.closest('[id]')?.id}`; };
	const it = document.getElementById('hud-item');
	return { downText: vis(document.getElementById('hud-down-text')) ? document.getElementById('hud-down-text').innerText : null, offerLine: vis(document.getElementById('hud-down-offer')) ? document.getElementById('hud-down-offer').innerText : null,
		live: document.getElementById('offer-live').textContent, prev: reach('spectate-prev'), next: reach('spectate-next'), self: reach('spectate-self'), levelupVisible: vis(document.getElementById('levelup')),
		item: it ? { hidden: it.hidden, disabled: it.disabled, aria: it.getAttribute('aria-label'), text: it.innerText } : null, focus: document.activeElement?.id || document.activeElement?.tagName };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 40 + i });
	await wait(4000);
	for (const n of names) S.cmd(['relic', n, 'anchor']);
	await wait(1500);
	for (const p of pages) await p.evaluate(() => { for (let k = 0; k < 6; k++) if (!document.getElementById('levelup').hidden) document.getElementById('levelup-skip')?.click(); });
	await wait(800);
	for (const p of pages) { fact(`controls ${p.view}`, await controls(p)); await shot(p, `${TAG}-controls-${p.view}`); }
	// full column (role p. 18)
	for (const p of pages) await p.evaluate(() => { window.__ptNoPick = true; });
	for (const n of names) {
		S.cmd(['build', n, 'whip:5,bolt:5,knives:5,aura:5,lightning:5,frost:5']);
		for (const id of ['mail', 'luck', 'clover', 'ember', 'counterweight', 'frostcore']) S.cmd(['passive', n, id + ':5']);
		S.cmd(['embers', n, 'ember_dmg:3,ember_cd:2,ember_hp:1']);
	}
	for (let i = 0; i < 6; i++) { await wait(2000); for (const n of names.slice(1)) S.cmd(['moveto', n, names[0]]); }
	for (const p of pages) await p.evaluate(() => { for (let k = 0; k < 6; k++) if (!document.getElementById('levelup').hidden) document.getElementById('levelup-skip')?.click(); });
	await wait(1500);
	for (const p of pages) { const a = await column(p); await shot(p, `${TAG}-column-a-${p.view}`); await wait(1500); const b = await column(p); await shot(p, `${TAG}-column-b-${p.view}`); fact(`column ${p.view}`, { a: a.hits, b: b.hits, lines: b.lines, btns: b.btns }); }
	for (const p of pages) { fact(`controls full ${p.view}`, await controls(p)); }
	// support hint by tap
	for (const p of pages) {
		const on = await p.evaluate(() => { const e = document.getElementById('hud-support'); return !!e && !e.hidden && e.getClientRects().length > 0; });
		if (!on) { fact(`hint ${p.view}`, 'строки поддержки нет'); continue; }
		await p.locator('#hud-support').tap().catch(async () => p.locator('#hud-support').click({ force: true }));
		await wait(500);
		fact(`hint ${p.view}`, await hint(p)); await shot(p, `${TAG}-hint-${p.view}`);
		await p.locator('#hud-support').tap().catch(async () => p.locator('#hud-support').click({ force: true }));
		await wait(300);
	}
	// level-up panel with three cards: «▾ ещё ниже»
	for (const n of names) S.cmd(['offer', n, 'forge,luck,clover']);
	await wait(1200);
	for (const p of pages) { fact(`panel ${p.view}`, await panel(p)); await shot(p, `${TAG}-panel-${p.view}`); }
	fact('item while offer', await Promise.all(pages.map(async (p) => [p.view, (await downState(p)).item])));
	// downed with the offer open
	for (const p of pages) await stopBot(p);
	for (const n of names.slice(1)) S.cmd(['pos', n, '400,0']);
	for (const n of names) S.cmd(['god', n, 0]);
	await wait(300);
	for (const n of names) S.cmd(['down', n]);
	await wait(400);
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1200);
	for (const p of pages) { fact(`down+offer ${p.view}`, { ...(await downState(p)), panel: await panel(p) }); await shot(p, `${TAG}-down-offer-${p.view}`); }
	// the card keys do nothing while down
	for (const p of pages) { await p.keyboard.press('Digit1'); await p.keyboard.press('Enter'); }
	await wait(800);
	fact('after keys while down', await Promise.all(pages.map(async (p) => [p.view, (await panel(p)).defer, (await downState(p)).offerLine])));
	for (const n of names) S.cmd(['up', n]);
	await wait(1500);
	for (const p of pages) { fact(`up ${p.view}`, { ...(await downState(p)), panel: await panel(p) }); await shot(p, `${TAG}-up-${p.view}`); }
	// pick a card after the lift
	for (const p of pages) await p.evaluate(() => document.querySelector('#levelup-cards > button')?.click());
	await wait(1200);
	fact('after pick', await Promise.all(pages.map(async (p) => [p.view, (await panel(p)).hidden, (await downState(p)).item])));
	// the item button's name: ready, then cooldown
	for (const p of pages) await p.evaluate(() => document.getElementById('hud-item')?.click());
	await wait(500);
	fact('item after use', await Promise.all(pages.map(async (p) => [p.view, (await downState(p)).item])));
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 10)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
