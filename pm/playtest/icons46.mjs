// v46: Подкова / Клевер pixel icons in every place an artifact icon is shown (role p. 16): HUD slot, level-up card,
// «Кузня удачи» result, the evolution card (Маяк needs Подкова), the Altar's artifact swap, the pause screen.
// Layout scenes of the stand only. . pm/playtest/env.sh; VIEWS=desk,p390,p320 PORT=35611 node pm/playtest/icons46.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'i46', VIEWS = (process.env.VIEWS || 'desk,p390,p320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length), heroes = ['Страж', 'Ведьма', 'Звонарь', 'Следопыт'];
const issues = [], facts = {};
const fact = (k, v) => { facts[k] = v; console.log(k, JSON.stringify(v).slice(0, 700)); };
const S = await stand(TAG, +(process.env.PORT || 35611));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
// Every icon box on screen that belongs to Подкова / Клевер: <img.px-icon> loaded or the font symbol.
const icons = (p, where) => p.evaluate((where) => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const out = [];
	for (const ic of document.querySelectorAll('.hud-icon, .card-icon, .duo-part, .duo-main')) {
		if (!vis(ic)) continue;
		const card = ic.closest('.card');
		const img = ic.querySelector('img.px-icon');
		const src = img?.getAttribute('src') || '';
		const own = ic.classList.contains('card-icon') && card ? card.querySelector('.card-name')?.textContent || '' : ic.title || '';
		if (!/Подков|Клевер/.test(own) && !/icon_(luck|clover)/.test(src) && !/^(Ω|🍀)$/.test(ic.textContent.trim())) continue;
		const r = (img || ic).getBoundingClientRect();
		out.push({ where, cls: ic.className, of: own.slice(0, 40), img: src || null,
			loaded: img ? img.complete && img.naturalWidth : null, text: img ? null : ic.textContent.trim(), size: [Math.round(r.width), Math.round(r.height)] });
	}
	return out;
}, where);
const skip = (p) => p.evaluate(() => { const L = document.getElementById('levelup'); if (!L.hidden) document.getElementById('levelup-skip')?.click(); });
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 46 + i });
	for (const p of pages) await p.evaluate(() => { window.__ptNoPick = true; });
	await wait(4000);
	// 1. HUD slots
	for (const n of names) S.cmd(['passive', n, 'luck:2'], ['passive', n, 'clover:2']);
	await wait(1500);
	for (const p of pages) await skip(p);
	await wait(500);
	for (const p of pages) { fact(`hud ${p.view}`, await icons(p, 'hud')); await shot(p, `${TAG}-hud-${p.view}`); }
	// 2. Level-up cards
	for (const n of names) S.cmd(['offer', n, 'luck,clover,forge']);
	await wait(1500);
	for (const p of pages) { fact(`card ${p.view}`, await icons(p, 'card')); await shot(p, `${TAG}-card-${p.view}`); }
	// 3. «Кузня удачи» result on Подкова
	for (const n of names) S.cmd(['forgepool', n, 'passive:luck']);
	await wait(400);
	for (const p of pages) await p.locator('#levelup-cards .card', { hasText: 'Кузня удачи' }).first().click({ force: true }).catch((e) => issues.push({ forge: e.message }));
	await wait(1300);
	for (const p of pages) { fact(`forge ${p.view}`, await icons(p, 'forge')); await shot(p, `${TAG}-forge-${p.view}`); }
	for (const n of names) S.cmd(['forgepool', n, '']);
	for (const p of pages) await p.evaluate(() => document.getElementById('levelup-continue')?.click());
	await wait(1000);
	for (const p of pages) await skip(p);
	// 4. Evolution card Маяк = Фонарь + Подкова
	for (const n of names) S.cmd(['evo', n, 'beacon']);
	await wait(1500);
	for (const p of pages) { fact(`evo ${p.view}`, await icons(p, 'evo')); await shot(p, `${TAG}-evo-${p.view}`); }
	for (const p of pages) await skip(p);
	await wait(800);
	// 5. The Altar's swap: six artifacts without Подкова / Клевер, the swap offers both
	for (const n of names) S.cmd(['passive', n, 'luck:0'], ['passive', n, 'clover:0']);
	for (const n of names) for (const id of ['mail', 'ember', 'counterweight', 'frostcore', 'magnet', 'crit']) S.cmd(['passive', n, id + ':3']);
	await wait(800);
	for (const n of names) S.cmd(['swap', n, 'luck,clover']);
	await wait(1500);
	for (const p of pages) { fact(`altar ${p.view}`, await icons(p, 'altar')); await shot(p, `${TAG}-altar-${p.view}`); }
	for (const p of pages) await skip(p);
	// 6. Pause screen with Подкова / Клевер in the build
	for (const n of names) S.cmd(['passive', n, 'crit:0'], ['passive', n, 'magnet:0']);
	for (const n of names) S.cmd(['passive', n, 'luck:2'], ['passive', n, 'clover:2']);
	await wait(1000);
	for (const p of pages) {
		await p.evaluate(() => { const b = document.getElementById('hud-pause'); if (b && !b.hidden) b.click(); });
		await p.keyboard.press('Escape').catch(() => {});
		await wait(700);
		fact(`pause ${p.view}`, { icons: await icons(p, 'pause'), open: await p.evaluate(() => [...document.querySelectorAll('section:not([hidden]), .screen:not([hidden]), dialog[open], [id*=pause]:not([hidden])')].map((e) => e.id + ': ' + e.innerText.replace(/\s+/g, ' ').slice(0, 160))) });
		await shot(p, `${TAG}-pause-${p.view}`);
		await p.keyboard.press('Escape').catch(() => {});
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 10)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
