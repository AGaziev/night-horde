// v44 «Трофей отряда»: in a party of 3 the boss chest item cards go to one hero (fewest items, then least damage).
// Three clients (desktop, 390, 320), «Обед», ×4 and no damage until the first boss, the stand kills the boss, the bots
// walk over the chest; then every offer is recorded card by card (kinds, names) before anyone picks, and the item is taken.
// . pm/playtest/env.sh; PORT=35241 ROUNDS=2 node pm/playtest/trophy44.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const issues = [], log = [];
const S = await stand('trophy44', +(process.env.PORT || 35241));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const offer = (p) => p.evaluate(() => { const l = document.getElementById('levelup'); if (l.hidden) return null;
	return { title: document.getElementById('levelup-title-text').innerText, slots: document.getElementById('levelup-slots').innerText,
		cards: [...document.querySelectorAll('#levelup-cards .card-wrap')].map((w) => { const c = w.querySelector('.card'); return { veil: w.classList.contains('card-veil'), cls: c?.className, kind: c?.querySelector('.card-kind')?.innerText, name: c?.querySelector('.card-name')?.innerText }; }) }; });
try {
	const pages = [await client(browser, S.url, 'Анна', 'desk', issues, 't44'), await client(browser, S.url, 'Боб', 'p390', issues, 't44'), await client(browser, S.url, 'Вера', 'p320', issues, 't44')];
	await room(pages, { heroes: ['Страж', 'Ведьма', 'Звонарь'], mode: 'lunch' });
	S.cmd(['warp', 4]); for (const n of ['Анна', 'Боб', 'Вера']) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 70 + i });
	for (let round = 0; round < +(process.env.ROUNDS || 2); round++) {
		await pages[0].waitForFunction(() => !document.getElementById('hud-boss').hidden, null, { timeout: 240000 });
		const boss = await pages[0].locator('#hud-boss-name').innerText();
		for (const p of pages) await p.evaluate(() => { window.__ptNoPick = true; });
		S.cmd(['warp', 1], ['killboss']);
		// Watch up to 25 s: whoever gets a chest offer with item cards — record and shoot it, then take the first item.
		const got = {};
		for (let i = 0; i < 100 && Object.keys(got).length < 3; i++) {
			await wait(250);
			for (const p of pages) {
				if (got[p.tagName]) continue;
				const o = await offer(p);
				if (o && /Сундук/.test(o.title) && !o.cards.some((c) => c.veil)) {
					got[p.tagName] = o; await shot(p, `t44-r${round}-chest-${p.tagName}-${p.view}`);
					await p.evaluate(() => { const c = document.querySelector('#levelup-cards .card-relic') ?? document.querySelector('#levelup-cards button.card'); c?.click(); });
				} else if (o && !/Сундук/.test(o.title)) await p.evaluate(() => document.querySelector('#levelup-cards button.card')?.click());
			}
		}
		const toasts = await Promise.all(pages.map((p) => p.evaluate(() => [...document.querySelectorAll('#toasts > *')].map((t) => t.innerText.replace(/\s+/g, ' ')))));
		await wait(800);
		const relics = await Promise.all(pages.map((p) => p.evaluate(() => document.getElementById('hud-relics').innerText.replace(/\s+/g, ' '))));
		log.push({ round, boss, chests: got, toasts, relics });
		console.log(JSON.stringify(log.at(-1)));
		for (const p of pages) { await shot(p, `t44-r${round}-after-${p.tagName}-${p.view}`); await p.evaluate(() => { window.__ptNoPick = false; }); }
		S.cmd(['warp', 4]);
	}
	fs.writeFileSync(path.join(OUT, 'trophy44.json'), JSON.stringify({ log, issues }, null, 1));
	console.log('issues', JSON.stringify(issues));
} catch (e) { console.log('ERROR', e.stack); fs.writeFileSync(path.join(OUT, 'trophy44.json'), JSON.stringify({ error: e.message, log, issues }, null, 1)); }
finally { await S.stop(); await browser.close(); }
