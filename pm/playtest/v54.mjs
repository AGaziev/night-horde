// v54 scenes on the local stand (never prod). SCENE=lobby|verbs|items|chest|awaken|traps|props PORT=… TAG=… node pm/playtest/v54.mjs
//  lobby  — hero cards: «★ приём: строка», own weapons under the card (count), clipping, per screen (#356)
//  verbs  — 4 heroes per room (HEROES=…), bot + a dash every 2.5 s; verb row of the snapshot every 0.5 s on every client,
//           the start toast, frames; then everyone down → the results line of the verb (#356)
//  items  — Фонарь, Соляной круг, Костёр, Оберег, накидка: given, used (F), frames at 0.3 / 1.5 s, HUD button (#357)
//  chest  — full belts, the first boss chest: «Заменит: …», «Против: …», «Вместо «…»», pick, the item on the ground,
//           an ally takes it (#357)
//  awaken — Оберег + Крепость 5 → «Бастион», Фонарь + Подкова 5 → «Маяк»: the card, the pick, HUD, the beams (#357)
//  traps  — Капканы 5, Минное поле, Волчья яма, Шипы: enemies around, frames zoomed, trap rows of the snapshot (#354)
//  props  — tombs, barrels, lamps near the start, broken ones; an outpost (hero moved to it) (#358)
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, stopBot, shot, hudState, overflow, wait, OUT } from './lib.mjs';
const SCENE = process.env.SCENE || 'lobby', TAG = process.env.TAG || 'v54-' + SCENE, PORT = +(process.env.PORT || 39301);
const VIEWS = (process.env.VIEWS || 'desk,p320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'];
const issues = [], res = { scene: SCENE, views: VIEWS, steps: [] };
const S = await stand(TAG, PORT);
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const note = (o) => { res.steps.push(o); console.log(JSON.stringify(o).slice(0, 400)); };
const clip = async (p, file, w = 360, h = 300) => {
	const vw = p.viewportSize().width, vh = p.viewportSize().height;
	const W = Math.min(w, vw), H = Math.min(h, vh);
	await p.screenshot({ path: path.join(OUT, 'shots', file + '.png'), clip: { x: Math.round(vw / 2 - W / 2), y: Math.round(vh / 2 - H / 2), width: W, height: H } }).catch(() => {});
};
const meRow = (p) => p.evaluate(() => {
	const { game, P } = window.__nh; const s = game.latest(); const rec = s?.pMap?.get?.(game.me);
	return rec ? { verb: rec[P.verb] ?? null, hp: rec[P.hp], x: Math.round(rec[P.x]), y: Math.round(rec[P.y]), ward: rec[P.ward] } : null;
}).catch(() => null);
// walk the local hero to (x, y) with the held keys, like a player (the server takes the client's movement)
const walkTo = (p, x, y, near = 60, maxMs = 30000) => p.evaluate(async ({ x, y, near, maxMs }) => {
	const { game, P, input } = window.__nh; const t0 = performance.now();
	while (performance.now() - t0 < maxMs) {
		const rec = game.latest()?.pMap?.get?.(game.me);
		if (rec) { const dx = x - rec[P.x], dy = y - rec[P.y], d = Math.hypot(dx, dy); if (d < near) break;
			input.held.left = dx < -8; input.held.right = dx > 8; input.held.up = dy < -8; input.held.down = dy > 8; }
		await new Promise((r) => setTimeout(r, 50));
	}
	for (const k in input.held) input.held[k] = false;
	const rec = game.latest()?.pMap?.get?.(game.me); return rec ? [Math.round(rec[P.x]), Math.round(rec[P.y])] : null;
}, { x, y, near, maxMs });
const toasts = (p) => p.evaluate(() => [...document.querySelectorAll('#toasts > *')].map((t) => t.innerText.replace(/\s+/g, ' ')));
const cards = (p) => p.evaluate(() => [...document.querySelectorAll('#levelup-cards .card-wrap')].map((w) => {
	const c = w.querySelector('.card'); const r = c?.getBoundingClientRect();
	return { cls: c?.className, text: c?.innerText.replace(/\s+/g, ' ').slice(0, 260), buttons: [...w.querySelectorAll('.card-swap-button')].map((b) => b.innerText), box: r && [r.left, r.top, r.right, r.bottom].map(Math.round), sh: c?.scrollHeight, ch: c?.clientHeight, overflowY: c && getComputedStyle(c).overflowY };
})).catch(() => []);
const watchToasts = (p) => p.evaluate(() => {
	window.__ptToasts = [];
	new MutationObserver(() => { for (const t of document.querySelectorAll('#toasts > *')) { const s = t.innerText.replace(/\s+/g, ' '); if (!window.__ptToasts.includes(s)) window.__ptToasts.push(s); } }).observe(document.getElementById('toasts'), { childList: true, subtree: true });
}).catch(() => {});
try {
	if (SCENE === 'lobby') {
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
		await pages[0].locator('#menu-create').click();
		await pages[0].waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
		const code = (await pages[0].textContent('#lobby-code')).trim();
		for (const p of pages.slice(1)) { await p.fill('#menu-code', code); await p.click('#menu-join'); await p.waitForFunction(() => !document.getElementById('screen-lobby').hidden); }
		for (const p of pages) {
			const heroes = await p.evaluate(() => [...document.querySelectorAll('#lobby-heroes .hero-card')].map((c) => {
				const t = c.querySelector('.hero-trait'), kin = c.querySelector('.hero-kin');
				const tr = t?.getBoundingClientRect(), cr = c.getBoundingClientRect();
				return { name: c.querySelector('.hero-name')?.textContent, trait: t?.textContent, kin: kin ? kin.children.length : null, kinTitle: kin?.title,
					kinIcons: kin ? [...kin.children].map((x) => x.textContent || getComputedStyle(x).backgroundPosition) : null,
					traitClip: t ? [t.scrollWidth > t.clientWidth + 1, t.scrollHeight > t.clientHeight + 1] : null, card: [cr.width, cr.height].map(Math.round), traitBox: tr && [tr.top - cr.top, tr.bottom - cr.top].map(Math.round), hp: c.innerText.match(/(\d+)\s*(зд|hp|❤)/i)?.[0] ?? null, text: c.innerText.replace(/\s+/g, ' ').slice(0, 200) };
			}));
			note({ step: 'heroes', view: p.view, heroes });
			await shot(p, `${TAG}-lobby-${p.view}`);
			await p.evaluate(() => document.querySelector('#lobby-heroes .hero-card:last-child')?.scrollIntoView());
			await shot(p, `${TAG}-lobby2-${p.view}`);
			note({ step: 'overflow', view: p.view, o: await overflow(p, '#screen-lobby') });
		}
		// hero story (the ⓘ / story card) for Звонарь
		const A = pages[0];
		const story = await A.evaluate(() => { const b = document.querySelector('#lobby-heroes .hero-card .hero-story-btn, #lobby-heroes [data-story]'); b?.click(); return !!b; });
		await wait(500); if (story) await shot(A, `${TAG}-story-${A.view}`);
		note({ step: 'story', opened: story, text: story ? await A.evaluate(() => document.querySelector('.hero-story, #hero-story, dialog[open]')?.innerText.slice(0, 600)) : null });
	}
	if (SCENE === 'verbs') {
		const HEROES = (process.env.HEROES || 'Страж,Ведьма,Следопыт,Копейщица').split(',');
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
		await room(pages, { heroes: HEROES, mode: process.env.MODE || 'lunch' });
		for (const p of pages) await watchToasts(p);
		await wait(600);
		note({ step: 'start-toasts', t: await Promise.all(pages.map(toasts)) });
		for (const p of pages) await shot(p, `${TAG}-start-${p.tagName}-${p.view}`);
		if (process.env.BUILD) for (let i = 0; i < pages.length; i++) S.cmd(['build', names[i], process.env.BUILD.split('|')[i] ?? process.env.BUILD.split('|')[0]]);
		for (const n of names.slice(0, pages.length)) S.cmd(['god', n, 1]);
		if (process.env.WARP) S.cmd(['warp', +process.env.WARP]);
		for (let i = 0; i < pages.length; i++) await bot(pages[i], { seed: i + 3 });
		// dash every 2.5 s (the bot does not dash); Страж stands still 1.5 s out of every 5 (stance)
		for (const p of pages) await p.evaluate(() => {
			window.__ptVerb = [];
			window.__ptDash = setInterval(() => window.__nh.input.onDash?.(), 2500);
			const { game, P } = window.__nh;
			window.__ptVerbT = setInterval(() => { const rec = game.latest()?.pMap?.get?.(game.me); if (rec) window.__ptVerb.push(rec[P.verb] ? [...rec[P.verb]] : null); }, 500);
		});
		const DUR = +(process.env.DUR || 60);
		for (let k = 1; k <= DUR / 10; k++) {
			await wait(10000);
			for (const p of pages) { await clip(p, `${TAG}-c${k}-${p.tagName}-${p.view}`, 420, 340); if (k % 3 === 0) await shot(p, `${TAG}-t${k}-${p.tagName}-${p.view}`); }
			S.cmd(['verbs']);
		}
		await wait(400);
		const series = await Promise.all(pages.map((p) => p.evaluate(() => window.__ptVerb)));
		note({ step: 'verb-series', heroes: HEROES, series: series.map((s) => ({ n: s.length, nulls: s.filter((x) => !x).length, max: s.reduce((m, x) => (x ? [Math.max(m[0], x[0]), Math.max(m[1], x[1])] : m), [-1e9, -1e9]), uniq0: new Set(s.map((x) => x?.[0])).size, sample: s.filter((_, i) => i % 12 === 0) })) });
		note({ step: 'all-toasts', t: await Promise.all(pages.map((p) => p.evaluate(() => window.__ptToasts))) });
		for (const p of pages) { await p.evaluate(() => { clearInterval(window.__ptDash); clearInterval(window.__ptVerbT); }); await stopBot(p); }
		for (const n of names.slice(0, pages.length)) { S.cmd(['god', n, 0]); S.cmd(['down', n]); }
		await wait(4000);
		for (const p of pages) {
			const over = await p.evaluate(() => !document.getElementById('screen-over').hidden);
			const verbLines = await p.evaluate(() => [...document.querySelectorAll('.res-verb')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.innerText, w: Math.round(r.width), clip: e.scrollWidth > e.clientWidth + 1 }; }));
			note({ step: 'results', n: p.tagName, view: p.view, over, verbLines, o: over ? await overflow(p, '#screen-over') : null });
			await p.evaluate(() => document.querySelector('.res-verb')?.scrollIntoView({ block: 'center' }));
			await shot(p, `${TAG}-over-${p.tagName}-${p.view}`);
		}
	}
	if (SCENE === 'items' || SCENE === 'awaken') {
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
		await room(pages, { heroes: ['Ведьма', 'Страж', 'Следопыт', 'Кузнец'].slice(0, pages.length), mode: 'night' });
		for (const n of names.slice(0, pages.length)) S.cmd(['god', n, 1]);
		for (const p of pages) await watchToasts(p);
		S.cmd(['warp', 4]); await wait(9000); S.cmd(['warp', 1]); // a crowd around
		const A = pages[0];
		const hud = (p) => p.evaluate(() => { const b = document.getElementById('hud-item'); const r = b?.getBoundingClientRect(); return { item: b && !b.hidden ? b.innerText.replace(/\s+/g, ' ') : null, aria: b?.getAttribute('aria-label') ?? b?.title, box: r && [r.left, r.top, r.right, r.bottom].map(Math.round), relics: document.getElementById('hud-relics')?.innerText.replace(/\s+/g, ' '), relicIcons: [...document.querySelectorAll('#hud-relics .hud-icon-relic, #hud-relics > *')].map((e) => [e.title?.slice(0, 40), getComputedStyle(e).backgroundImage.includes('icons') || [...e.querySelectorAll('*')].some((x) => getComputedStyle(x).backgroundImage.includes('icons'))]) }; });
		if (SCENE === 'items') {
			// one active item per hero (the belt holds one active): Анна Фонарь, Боб Соляной круг, Вера Костёр; Гоша Оберег
			const ITEMS = ['lantern', 'salt', 'camp', 'ward'];
			for (const p of pages) await p.evaluate(() => { window.__ptPick = setInterval(() => { const lv = document.getElementById('levelup'); if (lv && !lv.hidden) document.querySelector('#levelup-cards .card-wrap:not(.card-veil) button.card')?.click(); }, 400); });
			pages.forEach((p, i) => S.cmd(['relic', names[i], ITEMS[i]]));
			await wait(1500);
			for (const p of pages) { note({ step: 'hud', view: p.view, n: p.tagName, hud: await hud(p) }); await shot(p, `${TAG}-hud-${p.tagName}-${p.view}`); }
			for (let i = 0; i < Math.min(3, pages.length); i++) {
				const p = pages[i];
				S.cmd(['spawn', 'ghoul:12:3000,ram:1:30000', '180']); await wait(500);
				await p.evaluate(() => window.__nh.input.onUse?.()); // as F / the button
				if (ITEMS[i] === 'camp') { S.cmd(['god', names[i], 0]); S.cmd(['heal', names[i]]); }
				await wait(300); await clip(p, `${TAG}-${ITEMS[i]}-a-${p.tagName}-${p.view}`, 560, 440);
				await wait(1300); await clip(p, `${TAG}-${ITEMS[i]}-b-${p.tagName}-${p.view}`, 560, 440); await shot(p, `${TAG}-${ITEMS[i]}-full-${p.tagName}-${p.view}`);
				note({ step: 'used', id: ITEMS[i], view: p.view, hud: await hud(p), toasts: await p.evaluate(() => window.__ptToasts.slice(-4)) });
				await wait(2500); S.cmd(['god', names[i], 1]); S.cmd(['clear']); S.cmd(['killboss']); await wait(600);
			}
			// Оберег (Гоша): snipers around, honest hp; ward charges from the snapshot
			const G = pages[3];
			if (G) {
				S.cmd(['clear']); S.cmd(['god', 'Гоша', 0]); S.cmd(['heal', 'Гоша']); S.cmd(['spawn', 'sniper:4', '260']);
				const rows = [];
				for (let i = 0; i < 16; i++) { await wait(500); rows.push(await meRow(G)); if (i === 3 || i === 9) await clip(G, `${TAG}-ward-${i}-${G.tagName}-${G.view}`, 360, 300); }
				S.cmd(['god', 'Гоша', 1]);
				note({ step: 'ward-rows', rows: rows.map((r) => r && [r.hp, r.ward]) });
			}
			S.cmd(['relics']);
		} else {
			for (const p of pages) await p.evaluate(() => { window.__ptPick = setInterval(() => { const lv = document.getElementById('levelup'); if (lv && !lv.hidden) document.querySelector('#levelup-cards .card-wrap:not(.card-veil) button.card')?.click(); }, 300); });
			await wait(2500);
			for (const p of pages) await p.evaluate(() => clearInterval(window.__ptPick));
			S.cmd(['warp', 1]); await wait(600);
			S.cmd(['relic', 'Анна', 'ward']); S.cmd(['passive', 'Анна', 'vigor:5']);
			if (pages[1]) { S.cmd(['relic', 'Боб', 'lantern']); S.cmd(['passive', 'Боб', 'luck:5']); }
			await wait(600);
			for (const [i, n] of [[0, 'Анна'], [1, 'Боб']]) {
				const p = pages[i]; if (!p) continue;
				await stopBot(p);
				let cs = [];
				for (let tries = 0; tries < 6; tries++) {
					if (await p.evaluate(() => document.getElementById('levelup').hidden)) { S.cmd(['grant', n]); await wait(900); }
					cs = await cards(p);
					if (cs.some((c) => /Пробуждение/.test(c.text))) break;
					note({ step: 'not-yet', n, cards: cs.map((c) => c.text.slice(0, 40)) });
					await p.locator('#levelup-cards .card-wrap .card').first().click().catch(() => {}); await wait(500);
				}
				note({ step: 'awaken-offer', n, view: p.view, cards: cs });
				await shot(p, `${TAG}-offer-${n}-${p.view}`);
				const idx = cs.findIndex((c) => /Пробуждение/.test(c.text));
				if (idx >= 0) await p.locator('#levelup-cards .card-wrap .card').nth(idx).click();
				await wait(800);
				note({ step: 'awaken-hud', n, hud: await hud(p), toasts: await p.evaluate(() => window.__ptToasts), banner: await p.evaluate(() => document.getElementById('banner')?.innerText) });
				await shot(p, `${TAG}-after-${n}-${p.view}`);
			}
			S.cmd(['relics']);
			if (pages[1]) {
				S.cmd(['spawn', 'ghoul:10:3000,ram:1:30000', '200']); await wait(600);
				await pages[1].evaluate(() => window.__nh.input.onUse?.());
				for (const k of [0.4, 1.5, 3]) { await wait(k * 1000 - (k > 0.4 ? 0 : 0)); await clip(pages[1], `${TAG}-beacon-${k}-${pages[1].view}`, 560, 460); }
				note({ step: 'beacon-used', hud: await hud(pages[1]) });
			}
			// Бастион: a shot at Анна, ally Боб next to her
			S.cmd(['moveto', 'Боб', 'Анна']); S.cmd(['god', 'Анна', 0]); S.cmd(['spawn', 'sniper:3', '260']);
			const rows = []; for (let i = 0; i < 12; i++) { await wait(500); rows.push([await meRow(A), pages[1] ? await meRow(pages[1]) : null]); S.cmd(['moveto', 'Боб', 'Анна']); }
			note({ step: 'bastion-rows', rows: rows.map(([a, b]) => [a?.hp, a?.ward, b?.ward]) });
			await clip(A, `${TAG}-bastion-${A.view}`, 360, 300);
			S.cmd(['god', 'Анна', 1]); S.cmd(['relics']);
		}
	}
	if (SCENE === 'chest') {
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
		await room(pages, { heroes: ['Ведьма', 'Страж', 'Звонарь', 'Кузнец'].slice(0, pages.length), mode: process.env.MODE || 'lunch' });
		for (const n of names.slice(0, pages.length)) S.cmd(['god', n, 1]);
		for (const p of pages) await watchToasts(p);
		// belts: Анна — active + passive (one swap target each); Боб — two passives (two buttons); others empty
		const belts = [process.env.BELT_A ?? 'horn,cloak', process.env.BELT_B ?? 'cloak', process.env.BELT_C ?? ''];
		pages.forEach((p, i) => { for (const id of belts[i].split(',').filter(Boolean)) S.cmd(['relic', names[i], id]); });
		for (let i = 0; i < pages.length; i++) await bot(pages[i], { seed: i + 1 });
		S.cmd(['warp', 6]);
		await pages[0].waitForFunction(() => !document.getElementById('hud-boss').hidden, null, { timeout: 120000 }).catch(() => {});
		S.cmd(['warp', 1]);
		for (const p of pages) await p.evaluate(() => { window.__ptNoPick = true; });
		await wait(1500);
		for (const p of pages) await p.evaluate(() => { const lv = document.getElementById('levelup'); if (lv && !lv.hidden) document.querySelector('#levelup-cards .card')?.click(); });
		await wait(800);
		S.cmd(['killboss']);
		const got = [];
		for (const p of pages) {
			await p.waitForFunction(() => [...document.querySelectorAll('#levelup-cards .card-relic')].length > 0, null, { timeout: 8000 }).catch(() => {});
			await p.waitForFunction(() => !document.querySelector('#levelup-cards .card-veil') && [...document.querySelectorAll('#levelup-cards .card')].every((c) => c.innerText.trim()), null, { timeout: 8000 }).catch(() => {});
			await wait(600);
			const cs = await cards(p); got.push(cs);
			await p.evaluate(() => { const c = document.querySelector('#levelup-cards .card-relic'); c?.scrollIntoView({ block: 'center' }); });
			note({ step: 'chest', n: p.tagName, view: p.view, cards: cs });
			await shot(p, `${TAG}-chest-${p.tagName}-${p.view}`);
		}
		// Анна takes the swap card that names «Боевой рог» if any, else the first item card
		const A = pages[0];
		const ai = got[0].findIndex((c) => /Заменит/.test(c.text) && /card-relic/.test(c.cls));
		if (ai >= 0 && got[0][ai].buttons.length > 1) await A.locator('#levelup-cards .card-wrap').nth(ai).locator('.card-swap-button').first().click();
		else if (ai >= 0) await A.locator('#levelup-cards .card-wrap').nth(ai).locator('.card').click();
		await wait(700);
		note({ step: 'anna-after', toasts: await A.evaluate(() => window.__ptToasts), relics: await A.evaluate(() => document.getElementById('hud-relics')?.innerText) });
		await clip(A, `${TAG}-drop-${A.view}`, 360, 300);
		await shot(A, `${TAG}-drop-full-${A.view}`);
		S.cmd(['relics']);
		if (pages[1]) {
			const B = pages[1];
			const bi = process.env.B_SKIP ? -2 : got[1].findIndex((c) => c.buttons.length > 1);
			if (bi >= 0) { await B.locator('#levelup-cards .card-wrap').nth(bi).locator('.card-swap-button').first().click(); }
			else if (bi === -2) { const j = got[1].findIndex((c) => !/card-relic/.test(c.cls)); await B.locator('#levelup-cards .card-wrap').nth(Math.max(0, j)).locator('.card').click(); }
			else { const j = got[1].findIndex((c) => /card-relic/.test(c.cls)); if (j >= 0) await B.locator('#levelup-cards .card-wrap').nth(j).locator('.card').click(); }
			await wait(800);
			note({ step: 'bob-after', toasts: await B.evaluate(() => window.__ptToasts), relics: await B.evaluate(() => document.getElementById('hud-relics')?.innerText) });
			await shot(B, `${TAG}-bob-after-${B.view}`);
			S.cmd(['relics']);
			// an ally with room in the belt walks onto Анна's dropped item (Вера in a trio, else Боб)
			const C = pages[+(process.env.TAKER ?? 2)];
			if (C) {
				for (const p of pages) await stopBot(p);
				await wait(2500);
				S.cmd(['moveto', C.tagName, 'Анна']);
				await wait(1200);
				S.cmd(['relics']);
				note({ step: 'vera-after', toasts: await C.evaluate(() => window.__ptToasts), relics: await C.evaluate(() => document.getElementById('hud-relics')?.innerText), anna: await A.evaluate(() => window.__ptToasts) });
				await shot(C, `${TAG}-vera-after-${C.view}`);
			}
		}
	}
	if (SCENE === 'traps') {
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
		await room(pages, { heroes: ['Следопыт', 'Копейщица', 'Кузнец', 'Ведьма'].slice(0, pages.length), mode: 'night' });
		for (const n of names.slice(0, pages.length)) S.cmd(['god', n, 1]);
		S.cmd(['build', 'Анна', process.env.BUILD_A || 'traps:5']);
		if (pages[1]) S.cmd(['build', 'Боб', process.env.BUILD_B || 'spear:5:1,minefield:3']);
		if (pages[2]) S.cmd(['build', 'Вера', process.env.BUILD_C || 'pitfall:1']);
		await wait(800);
		for (let k = 0; k < 6; k++) {
			S.cmd(['spawn', 'ghoul:14:400', String(150 + k * 20)]);
			await wait(1500);
			for (const p of pages) {
				const tr = await p.evaluate(() => { const s = window.__nh.game.latest(); const t = s?.tr ?? []; const o = []; for (let i = 0; i + 6 <= t.length; i += 6) o.push([t[i + 3], t[i + 5]]); return o; });
				note({ step: 'traps', k, view: p.view, kinds: tr.reduce((m, [kind, r]) => { m[kind] = m[kind] ?? []; if (!m[kind].includes(r)) m[kind].push(r); return m; }, {}) });
				await clip(p, `${TAG}-k${k}-${p.tagName}-${p.view}`, 420, 340);
			}
		}
		await shot(pages[0], `${TAG}-full-${pages[0].view}`);
	}
	if (SCENE === 'traps2') {
		// one kind of trap per hero, heroes 1500 px apart, few enemies; an overlay ring of the snapshot radius on every trap
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
		await room(pages, { heroes: ['Следопыт', 'Кузнец', 'Ведьма', 'Копейщица'].slice(0, pages.length), mode: 'night' });
		for (const n of names.slice(0, pages.length)) S.cmd(['god', n, 1]);
		const builds = (process.env.BUILDS || 'traps:5|minefield:3|pitfall:1|spear:5:1').split('|');
		pages.forEach((p, i) => { S.cmd(['build', names[i], builds[i]]); if (i) S.cmd(['pos', names[i], `${i * 1500},0`]); });
		for (const p of pages) await p.evaluate(() => { window.__ptPick = setInterval(() => { const lv = document.getElementById('levelup'); if (lv && !lv.hidden) document.querySelector('#levelup-cards .card-wrap:not(.card-veil) button.card')?.click(); }, 300); });
		const ring = (p) => p.evaluate(() => {
			const R = window.__nh.renderer, s = window.__nh.game.latest(), cv = document.querySelector('canvas'), b = cv.getBoundingClientRect();
			document.querySelectorAll('.pt-ring').forEach((e) => e.remove());
			const kx = b.width / (R.vx1 - R.vx0), ky = b.height / (R.vy1 - R.vy0), t = s?.tr ?? [], out = [];
			for (let i = 0; i + 6 <= t.length; i += 6) {
				const x = b.left + (t[i + 1] - R.vx0) * kx, y = b.top + (t[i + 2] - R.vy0) * ky, r = t[i + 5];
				const d = document.createElement('div'); d.className = 'pt-ring';
				Object.assign(d.style, { position: 'fixed', left: x - r * kx + 'px', top: y - r * ky + 'px', width: 2 * r * kx + 'px', height: 2 * r * ky + 'px', border: '1px dashed #0ff', borderRadius: '50%', pointerEvents: 'none', zIndex: 99 });
				document.body.appendChild(d); out.push([t[i + 3], r, Math.round(x), Math.round(y)]);
			}
			setTimeout(() => document.querySelectorAll('.pt-ring').forEach((e) => e.remove()), 300);
			return { kx: +kx.toFixed(3), traps: out };
		});
		for (let k = 0; k < 5; k++) {
			S.cmd(['spawn', process.env.MOBS || 'ghoul:5:300', '230']);
			await wait(2200);
			for (const p of pages) {
				await clip(p, `${TAG}-k${k}-${p.tagName}-${p.view}`, 420, 340);
				const rr = await ring(p);
				note({ step: 'rings', k, view: p.view, n: p.tagName, kx: rr.kx, kinds: rr.traps.map((t) => t[0] + ':' + t[1]).join(' ') });
				await clip(p, `${TAG}-k${k}-ring-${p.tagName}-${p.view}`, 420, 340);
			}
		}
	}
	if (SCENE === 'props2') {
		// one phone (DPR 2), bot off: each prop kind whole and broken, then an outpost (night 2/3) up close
		const A = await client(browser, S.url, names[0], VIEWS[0], issues, TAG);
		await room([A], { heroes: ['Кузнец'], mode: 'night' });
		S.cmd(['god', 'Анна', 1]); S.cmd(['build', 'Анна', 'bolt:1']);
		await A.evaluate(() => { window.__ptPick = setInterval(() => { const lv = document.getElementById('levelup'); if (lv && !lv.hidden) document.querySelector('#levelup-cards .card-wrap:not(.card-veil) button.card')?.click(); }, 300); });
		const near = await A.evaluate(async () => {
			const m = await import('/shared/content.js'); const out = []; const T = m.BREAK_TILE;
			for (let tx = -14; tx <= 14; tx++) for (let ty = -14; ty <= 14; ty++) { const b = m.breakableAt(tx, ty); if (b) out.push({ kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), d: Math.round(Math.hypot(b.x, b.y)) }); }
			return out.sort((a, b) => a.d - b.d);
		});
		const firstOf = {}; for (const b of near) firstOf[b.kind] ??= b;
		for (const [kind, b] of Object.entries(firstOf)) {
			const at = await walkTo(A, b.x, b.y + 70, 25); S.cmd(['clear']);
			await wait(700);
			await clip(A, `${TAG}-${kind}-whole-${A.view}`, 240, 220);
			S.cmd(['build', 'Анна', 'aura:5']); await wait(2500); S.cmd(['build', 'Анна', 'bolt:1']); S.cmd(['clear']); await wait(600);
			const broken = await A.evaluate(() => window.__nh.game.broken.size);
			await clip(A, `${TAG}-${kind}-broken-${A.view}`, 240, 220);
			// walk away and back: does the wreck stay?
			await walkTo(A, b.x + 900, b.y + 70, 40, 8000); await walkTo(A, b.x, b.y + 70, 25); S.cmd(['clear']); await wait(900);
			await clip(A, `${TAG}-${kind}-back-${A.view}`, 240, 220);
			note({ step: 'prop', kind, at: b, heroAt: at, brokenTiles: broken });
		}
		S.cmd(['warp', 12]);
		await A.waitForFunction(() => !!window.__nh.game.latest()?.op, null, { timeout: 150000 }).catch(() => {});
		S.cmd(['warp', 1]);
		const op = await A.evaluate(() => window.__nh.game.latest()?.op);
		note({ step: 'outposts', op });
		if (op?.posts?.length) {
			const [id, x, y] = op.posts[0];
			note({ step: 'walk-outpost', at: await walkTo(A, x, y + 260, 40, 60000) });
			await wait(800);
			await clip(A, `${TAG}-outpost-a-${A.view}`, 390, 600); await shot(A, `${TAG}-outpost-full-${A.view}`);
			S.cmd(['build', 'Анна', 'aura:5,orbit:5,lightning:5,knives:5']);
			await wait(12000);
			await clip(A, `${TAG}-outpost-b-${A.view}`, 390, 600);
			note({ step: 'outpost-after', op: await A.evaluate(() => window.__nh.game.latest()?.op) });
		}
	}
	if (SCENE === 'props') {
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
		await room(pages, { heroes: ['Кузнец', 'Ведьма'].slice(0, pages.length), mode: 'night' });
		for (const n of names.slice(0, pages.length)) S.cmd(['god', n, 1]);
		const A = pages[0];
		// props near: the client's own breakableAt, searched around the hero
		const near = await A.evaluate(async () => {
			const m = await import('/shared/content.js'); const { game, P } = window.__nh; const rec = game.latest().pMap.get(game.me);
			const out = []; const T = m.BREAK_TILE;
			for (let tx = -12; tx <= 12; tx++) for (let ty = -12; ty <= 12; ty++) { const b = m.breakableAt(Math.floor(rec[P.x] / T) + tx, Math.floor(rec[P.y] / T) + ty); if (b) out.push({ kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), d: Math.round(Math.hypot(b.x - rec[P.x], b.y - rec[P.y])) }); }
			return out.sort((a, b) => a.d - b.d);
		});
		note({ step: 'props-near', n: near.length, kinds: near.reduce((m, b) => ((m[b.kind] = (m[b.kind] ?? 0) + 1), m), {}), first: near.slice(0, 8) });
		const firstOf = {}; for (const b of near) firstOf[b.kind] ??= b;
		for (const [kind, b] of Object.entries(firstOf)) {
			S.cmd(['pos', 'Анна', '0,0']);
			const me = await meRow(A);
			S.cmd(['pos', 'Анна', `${b.x - me.x},${b.y - me.y + 40}`]);
			await wait(900);
			for (const p of pages) await clip(p, `${TAG}-${kind}-whole-${p.view}`, 300, 240);
			S.cmd(['build', 'Анна', 'orbit:5,aura:5']); S.cmd(['pos', 'Анна', '0,0']);
			await wait(4000);
			const broken = await A.evaluate(() => window.__nh.game.broken.size);
			for (const p of pages) await clip(p, `${TAG}-${kind}-after-${p.view}`, 300, 240);
			note({ step: 'prop', kind, at: b, brokenTiles: broken });
			S.cmd(['build', 'Анна', 'orbit:1']);
		}
		// outposts: where the snapshot puts them
		S.cmd(['warp', 6]); await wait(20000); S.cmd(['warp', 1]);
		const ops = await A.evaluate(() => { const s = window.__nh.game.latest(); return { op: s?.op ?? null, keys: Object.keys(window.__nh.game).filter((k) => /outpost|caravan/i.test(k)) }; });
		note({ step: 'outposts', ops: JSON.stringify(ops).slice(0, 800) });
	}
	res.issues = issues;
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify(res, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 10)));
} catch (e) { console.log('SCENE ERROR', e.stack); res.error = e.message; res.issues = issues; fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify(res, null, 1)); }
finally { await S.stop(); await browser.close(); }
