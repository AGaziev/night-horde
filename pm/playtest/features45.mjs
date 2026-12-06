// v45 changelog checks on one stand (scenes are for layout and readability only, not balance):
// Подкова / Клевер pixel icons (HUD, cards, «Кузня удачи» result), the level-up panel on phones (whole panel, «Перебросить»
// and «Отказаться» under the title, «▾ ещё ниже»), the final HUD on phones (boss bar vs finale lines, measured at rest),
// «Предрассветный натиск через 4 с», «Ни царапины» on the results.
// . pm/playtest/env.sh; VIEWS=p390,p320,land,land320 PORT=35461 TAG=f45a node pm/playtest/features45.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, stopBot, shot, overflow, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'f45', VIEWS = (process.env.VIEWS || 'desk,p390,p320,land').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length), heroes = ['Страж', 'Ведьма', 'Звонарь', 'Следопыт'];
const issues = [], facts = {};
const fact = (k, v) => { facts[k] = v; console.log(k, JSON.stringify(v).slice(0, 600)); };
const S = await stand(TAG, +(process.env.PORT || 35461));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const box = (r) => [r.left, r.top, r.right, r.bottom].map(Math.round);
// Icons of Подкова / Клевер wherever they are on screen: <img.px-icon> loaded or the font symbol.
const icons = (p) => p.evaluate(() => [...document.querySelectorAll('#hud-passives .hud-icon, #levelup-cards .card-icon')].map((e) => {
	const img = e.querySelector('img.px-icon'), r = e.getBoundingClientRect();
	return { where: e.closest('#hud-passives') ? 'hud' : 'card', title: (e.title || e.closest('.card')?.querySelector('.card-name')?.textContent || '').slice(0, 30), img: img ? img.getAttribute('src') : null, loaded: img ? img.complete && img.naturalWidth : null, imgBox: img ? [Math.round(img.getBoundingClientRect().width), Math.round(img.getBoundingClientRect().height)] : null, text: img ? null : e.firstChild?.textContent, box: [r.left, r.top, r.width, r.height].map(Math.round) };
}).filter((x) => /Подков|Клевер/.test(x.title)));
// The level-up panel: fits or scrolls with «▾ ещё ниже», where the two buttons are, what lies under it.
const panel = (p) => p.evaluate(() => {
	const L = document.getElementById('levelup'), q = (s) => L.querySelector(s), r = (e) => e ? (({ left, top, right, bottom }) => [left, top, right, bottom].map(Math.round))(e.getBoundingClientRect()) : null;
	const after = getComputedStyle(L, '::after').content;
	return { vw: innerWidth, vh: innerHeight, panel: r(L), scrollH: L.scrollHeight, clientH: L.clientHeight, overflowY: getComputedStyle(L).overflowY, more: L.classList.contains('more'), after,
		title: r(q('.levelup-title')), reroll: r(document.getElementById('levelup-reroll')), skip: r(document.getElementById('levelup-skip')), cards: [...L.querySelectorAll('.card')].map(r),
		top: getComputedStyle(document.documentElement).getPropertyValue('--levelup-top'), time: r(document.getElementById('hud-time')), boss: document.getElementById('hud-boss').hidden ? null : r(document.getElementById('hud-boss')) };
});
// Final HUD: every visible HUD line vs the boss bar; transform of each, so animation is told apart (role p. 10).
const finalHud = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const content = (e) => { const g = document.createRange(); g.selectNodeContents(e); const b = e.firstChild ? g.getBoundingClientRect() : e.getBoundingClientRect(); return b; };
	const parts = [...document.querySelectorAll('.hud-center > *, .hud-left > *, #hud-allies, #hud-pause, #snd, #hud-support, .hud-challenge > *, #toasts > *, #banner')].filter(vis);
	const B = document.getElementById('hud-boss'), bb = vis(B) ? B.getBoundingClientRect() : null;
	const rows = parts.map((e) => { const b = content(e); return { id: e.id || e.className.split(' ')[0], txt: e.innerText.replace(/\s+/g, ' ').slice(0, 40), box: [b.left, b.top, b.right, b.bottom].map(Math.round), tf: getComputedStyle(e).transform, hit: bb ? b.width > 0 && b.left < bb.right && b.right > bb.left && b.top < bb.bottom && b.bottom > bb.top : false }; });
	return { vw: innerWidth, vh: innerHeight, boss: bb ? { box: [bb.left, bb.top, bb.right, bb.bottom].map(Math.round), name: document.getElementById('hud-boss-name').innerText, tf: getComputedStyle(B).transform } : null, hits: rows.filter((r) => r.hit), peak: document.getElementById('hud-peak').hidden ? null : document.getElementById('hud-peak').innerText, banner: document.getElementById('banner')?.hidden ? null : document.getElementById('banner')?.innerText, time: document.getElementById('hud-time').innerText, rows };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 70 + i });
	await wait(5000);
	// --- 1. Подкова and Клевер in the HUD
	for (const p of pages) await p.evaluate(() => { window.__ptNoPick = true; });
	for (const n of names) S.cmd(['passive', n, 'luck:2'], ['passive', n, 'clover:2']);
	await wait(1500);
	for (const p of pages) { fact(`hud icons ${p.view}`, await icons(p)); await shot(p, `${TAG}-icons-hud-${p.view}`); }
	// --- 2. Offer with both cards and «Кузня удачи»: icons on cards, the panel on phones
	for (const p of pages) await p.evaluate(() => { const L = document.getElementById('levelup'); if (!L.hidden) document.getElementById('levelup-skip').click(); });
	await wait(600);
	for (const n of names) S.cmd(['offer', n, 'luck,clover,forge']);
	await wait(1500);
	for (const p of pages) {
		fact(`card icons ${p.view}`, await icons(p));
		fact(`panel ${p.view}`, await panel(p));
		await shot(p, `${TAG}-offer-${p.view}`);
		await p.evaluate(() => { const L = document.getElementById('levelup'); L.scrollTop = L.scrollHeight; });
		await wait(400);
		fact(`panel scrolled ${p.view}`, await panel(p));
		await shot(p, `${TAG}-offer-scrolled-${p.view}`);
		await p.evaluate(() => { document.getElementById('levelup').scrollTop = 0; });
	}
	// --- 3. «Кузня удачи» upgrades Подкова: the result card's icon
	for (const n of names) S.cmd(['forgepool', n, 'passive:luck']);
	await wait(400);
	const p0 = pages[0];
	const forgeBtn = p0.locator('#levelup-cards .card', { hasText: 'Кузня удачи' }).first();
	await forgeBtn.click({ force: true });
	const flips = [];
	for (let i = 0; i < 6; i++) {
		await wait(500);
		flips.push(await p0.evaluate(() => { const c = document.querySelector('#levelup-cards .card-back') || document.querySelector('#levelup-cards .card'); const ic = c?.querySelector('.card-icon'); return c ? { kind: c.querySelector('.card-kind')?.textContent, name: c.querySelector('.card-name')?.textContent, icon: ic?.querySelector('img') ? ic.querySelector('img').getAttribute('src') : ic?.textContent, level: c.querySelector('.card-level')?.textContent } : null; }));
		if (i === 1) await shot(p0, `${TAG}-forge-result-${p0.view}`);
	}
	fact('forge result', flips);
	for (const n of names) S.cmd(['forgepool', n, '']);
	for (const p of pages) await p.evaluate(() => { document.getElementById('levelup-continue')?.click(); window.__ptNoPick = false; });
	await wait(1500);
	// --- 4. The final: the Lord's prelude, his bar vs the finale lines on every view, at rest (two shots 1.5 s apart)
	S.cmd(['finale']);
	const fin = [];
	for (let i = 0; i < 40; i++) {
		await wait(2000);
		const st = await Promise.all(pages.map(finalHud));
		fin.push({ i, st: st.map((s) => ({ time: s.time, boss: s.boss, peak: s.peak, banner: s.banner, hits: s.hits })) });
		const lord = st.some((s) => s.boss);
		if (lord && (i % 3 === 0)) for (const p of pages) await shot(p, `${TAG}-final-${String(i).padStart(2, '0')}-${p.view}`);
		if (st.some((s) => /Предрассветн/.test(s.banner || '') || /Предрассветн/.test(s.peak || ''))) {
			for (const p of pages) await shot(p, `${TAG}-dawn-${String(i).padStart(2, '0')}-${p.view}`);
			fin[fin.length - 1].dawnText = st.map((s) => [s.banner, s.peak]);
		}
		if (await p0.evaluate(() => !document.getElementById('screen-over').hidden)) break;
	}
	fact('final', fin);
	// rows of the final HUD once, in full, for the report
	fact('final rows', await Promise.all(pages.map(finalHud)));
	// --- 5. Results: «Ни царапины», time in the header vs the tile
	await wait(2500);
	for (const p of pages) {
		const over = await p.evaluate(() => !document.getElementById('screen-over').hidden);
		if (!over) continue;
		const res = await p.evaluate(() => { const S = document.getElementById('screen-over'); const t = S.innerText; return { awards: [...S.querySelectorAll('.res-award, [class*=award]')].map((a) => a.innerText.replace(/\s+/g, ' ')).slice(0, 12), clean: t.split('\n').filter((l) => /царапин/i.test(l)), timeLines: t.split('\n').filter((l) => /\d\d?:\d\d/.test(l)).slice(0, 6) }; });
		fact(`results ${p.view}`, res);
		fact(`results overflow ${p.view}`, await overflow(p, '#screen-over'));
		await shot(p, `${TAG}-results-${p.view}`);
		await p.evaluate(() => { const a = [...document.querySelectorAll('#screen-over *')].find((e) => /Ни царапины/.test(e.textContent) && e.children.length < 3); a?.scrollIntoView({ block: 'center' }); });
		await wait(300); await shot(p, `${TAG}-results-clean-${p.view}`);
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 20)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
