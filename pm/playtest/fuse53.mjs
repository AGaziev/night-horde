// v53 (#342): a hero with three ready pairs — two older (Шаровая молния, Коктейль) and a rule duo (Ночной ловчий) — takes
// three real level-up offers (the stand's `grant` → the game's grantOffer). Each time the duo card in the offer is
// clicked as a player would. Recorded: every #banner text (MutationObserver, from the start), the duo cards offered,
// the weapon row after each fusion (icons, overlaps, `duo-flash` 0.5 s and 1.6 s later), shots.
// Full column: 6/6 artifacts without an evolution partner of the parts, so no evolution card takes slot 1.
// VIEWS=desk,p390,p320,land320 PORT=… TAG=fu53 node pm/playtest/fuse53.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'fu53', VIEWS = (process.env.VIEWS || 'desk,p390,p320,land320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'];
const BUILD = process.env.BUILD || 'bolt:5,lightning:5,bomb:5,flask:5,sickle:5,traps:5';
const PAS = (process.env.PASSIVES || 'lens:5,coil:5,counterweight:5,ashseal:5,bond:5,clover:5').split(',');
const issues = [], out = { views: {} };
const S = await stand(TAG, +(process.env.PORT || 38221));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const row = (p) => p.evaluate(() => {
	const box = document.getElementById('hud-weapons'), icons = [...box.querySelectorAll('.hud-icon')];
	const rs = icons.map((i) => i.getBoundingClientRect());
	let over = 0; for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], b = rs[j]; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) over++; }
	return { n: icons.length, flash: box.classList.contains('duo-flash'), over, titles: icons.map((i) => (i.title || '').split(' — ')[0].split('\n')[0].slice(0, 30)),
		duo: icons.filter((i) => i.classList.contains('hud-icon-duo')).length, freed: box.querySelectorAll('.hud-freed, .freed, [data-freed]').length,
		scales: icons.map((i) => +(i.getBoundingClientRect().width / (i.offsetWidth || 1)).toFixed(2)), syn: document.getElementById('hud-syn')?.innerText ?? null,
		// The banner against every visible toast: share of the banner text box under toasts (layout in rest: transform reported).
		banner: (() => { const b = document.getElementById('banner'); if (!b || b.hidden || !b.innerText.trim()) return null; const r = b.getBoundingClientRect();
			const ts = [...document.querySelectorAll('#toasts > *')].filter((t) => getComputedStyle(t).display !== 'none').map((t) => ({ t: t.innerText.replace(/\s+/g, ' '), r: t.getBoundingClientRect(), tr: getComputedStyle(t).transform, op: getComputedStyle(t).opacity }));
			let cov = 0; for (const x of ts) { const w = Math.min(r.right, x.r.right) - Math.max(r.left, x.r.left), h = Math.min(r.bottom, x.r.bottom) - Math.max(r.top, x.r.top); if (w > 0 && h > 0) cov += w * h; }
			return { text: b.innerText.replace(/\s+/g, ' '), box: [r.left, r.top, r.right, r.bottom].map(Math.round), btr: getComputedStyle(b).transform, toasts: ts.map((x) => ({ t: x.t, box: [x.r.left, x.r.top, x.r.right, x.r.bottom].map(Math.round), tr: x.tr, op: x.op })), covered: +(cov / (r.width * r.height)).toFixed(2), zB: getComputedStyle(b).zIndex, zT: getComputedStyle(document.getElementById('toasts')).zIndex };
		})() };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	for (const p of pages) await p.evaluate(() => {
		window.__banners = [];
		window.__flash = [];
		const hw = document.getElementById('hud-weapons');
		new MutationObserver(() => { const on = hw.classList.contains('duo-flash'); if (window.__flash.at(-1)?.on !== on) window.__flash.push({ on, at: Math.round(performance.now()) }); }).observe(hw, { attributes: true, attributeFilter: ['class'] });
		new MutationObserver(() => { const b = document.getElementById('banner'); const t = b?.innerText?.replace(/\s+/g, ' ').trim(); if (t && window.__banners.at(-1)?.t !== t) window.__banners.push({ t, at: Math.round(performance.now()) }); }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] });
	});
	await room(pages, { heroes: ['Страж', 'Ведьма', 'Следопыт', 'Звонарь'], mode: 'lunch' });
	for (const n of names.slice(0, pages.length)) { S.cmd(['god', n, 1], ['build', n, BUILD]); for (const x of PAS) S.cmd(['passive', n, x]); }
	await wait(2500);
	for (const p of pages) { out.views[p.view] = { steps: [{ before: await row(p) }] }; await shot(p, `${TAG}-0-${p.view}`); }
	for (let k = 1; k <= 4; k++) {
		for (const n of names.slice(0, pages.length)) S.cmd(['grant', n]);
		await wait(1500);
		for (const p of pages) {
			const offer = await p.evaluate(() => [...document.querySelectorAll('#levelup-cards button.card')].map((c) => ({ duo: c.classList.contains('card-duo'), name: c.querySelector('.card-name')?.textContent, kind: c.querySelector('.card-kind')?.textContent })));
			await shot(p, `${TAG}-${k}-offer-${p.view}`);
			const picked = await p.evaluate(() => { const c = document.querySelector('#levelup-cards button.card.card-duo') ?? document.querySelector('#levelup-cards button.card'); const n = c?.querySelector('.card-name')?.textContent; c?.click(); return n ?? null; });
			out.views[p.view].steps.push({ k, offer, picked });
		}
		await wait(500);
		for (const p of pages) { out.views[p.view].steps.at(-1).at05 = await row(p); await shot(p, `${TAG}-${k}-fused-${p.view}`); }
		await wait(1100);
		for (const p of pages) out.views[p.view].steps.at(-1).at16 = await row(p);
		await wait(1500);
	}
	for (const p of pages) { out.views[p.view].banners = await p.evaluate(() => window.__banners); out.views[p.view].flash = await p.evaluate(() => window.__flash); await shot(p, `${TAG}-end-${p.view}`); }
	out.log = S.log().filter((l) => ['passive'].includes(l.k)).length;
} catch (e) { console.log('ERROR', e.stack); out.error = e.message; }
finally {
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ out, issues }, null, 1));
	console.log(JSON.stringify(out, null, 0).slice(0, 4000));
	await S.stop(); await browser.close();
}
