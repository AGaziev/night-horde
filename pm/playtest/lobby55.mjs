// v55 (#381): lobby measures that also run on v54 (no hats there). Per screen: the toast of a closed look and of a closed
// hat — full text vs what is visible (line clamp / ellipsis); the name in «Игроки» with no tags, a look, a hat, both;
// where «Начать» is in the lobby scroll. VIEWS=… PORT=… TAG=… node pm/playtest/lobby55.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, shot, wait, OUT, VIEW } from './lib.mjs';
const TAG = process.env.TAG || 'lx55', VIEWS = (process.env.VIEWS || 'desk,p390,p320,p375,land,land320,land667').split(',');
const S = await stand(TAG, +(process.env.PORT || 40211));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const out = { steps: [] }, issues = [];
const HEROS = { wins: 50, knightBest: 900, knifeKills: 1000, bosses: 20, lords: +(process.env.LORDS ?? 3) }; // LORDS=0 — no «👑 N» tag
// looks need their own stats; `half` opens the look «Рассвет» (wins) and the hat «Знамя стаи»
const ACH = { none: { ...HEROS, wins: 1, revives: 9 }, half: { ...HEROS, revives: 12, packFlawless: 1, kills: 1234 } };
async function page(view, ach, look = '', hat = '') {
	const ctx = await browser.newContext(VIEW[view]);
	await ctx.addInitScript(({ ach, look, hat }) => { if (!sessionStorage.getItem('pt')) { sessionStorage.setItem('pt', '1'); localStorage.setItem('nh.unlockall', ''); localStorage.setItem('nh.ach', JSON.stringify(ach)); localStorage.setItem('nh.cos', look); localStorage.setItem('nh.hat', hat); } }, { ach, look, hat });
	const p = await ctx.newPage();
	p.on('pageerror', (e) => issues.push({ view, kind: 'pageerror', text: e.message }));
	await p.goto(S.url); await p.waitForFunction(() => window.__nh?.net.connected, null, { timeout: 15000 });
	await p.locator('#menu-name').fill('Анна'); await p.locator('#menu-name').blur();
	await p.locator('#menu-create').click(); await p.waitForFunction(() => !document.getElementById('screen-lobby').hidden, null, { timeout: 10000 });
	await wait(500);
	return p;
}
const toastOf = (p) => p.evaluate(() => [...document.querySelectorAll('#toasts > *')].map((t) => { const r = t.getBoundingClientRect(), cs = getComputedStyle(t);
	return { full: t.textContent, box: [r.left, r.top, r.width, r.height].map(Math.round), cut: t.scrollHeight > t.clientHeight + 2 || t.scrollWidth > t.clientWidth + 2, ws: cs.whiteSpace, clamp: cs.webkitLineClamp, lines: Math.round(t.clientHeight / parseFloat(cs.lineHeight || 16)) }; }));
const nameOf = (p) => p.evaluate(() => { const li = document.querySelector('#lobby-players li'); const n = li?.querySelector('.grow') ?? li?.querySelector('span');
	return { text: li?.innerText.replace(/\s+/g, ' '), name: n ? { w: n.clientWidth, sw: n.scrollWidth, cut: n.scrollWidth > n.clientWidth + 1 } : null, tags: [...(li?.querySelectorAll('.tag') ?? [])].map((t) => [t.innerText.replace(/\s+/g, ' '), Math.round(t.getBoundingClientRect().width)]) }; });
const startAt = (p) => p.evaluate(() => { const b = document.getElementById('lobby-start'), lob = document.getElementById('screen-lobby'); const r = b.getBoundingClientRect(), l = lob.getBoundingClientRect();
	return { startTop: Math.round(r.top - l.top + lob.scrollTop), scrollH: lob.scrollHeight, viewH: lob.clientHeight, screens: +(((r.top - l.top + lob.scrollTop) / lob.clientHeight)).toFixed(2) }; });
try {
	for (const view of VIEWS) {
		const step = { view };
		const p = await page(view, ACH.none);
		step.start = await startAt(p);
		const tap = async (sel) => { const l = p.locator(sel).first(); if (!(await l.count())) return null; await l.scrollIntoViewIfNeeded(); await wait(150);
			await (VIEW[view].hasTouch ? l.tap({ force: true }) : l.click({ force: true })); await wait(300); const t = await toastOf(p); return t; };
		step.lookToast = await tap('#lobby-cosmetics .hat-locked, #lobby-cosmetics [aria-disabled="true"], #lobby-cosmetics .cos-locked');
		await shot(p, `${TAG}-${view}-look-toast`);
		await wait(4500);
		step.hatToast = await tap(`#lobby-hats [data-hat="${process.env.HAT || 'crown'}"]`);
		if (step.hatToast) await shot(p, `${TAG}-${view}-hat-toast`);
		await p.context().close();
		// name in «Игроки» with tags: none / look / hat / both (an open look id read from the page)
		const variants = {};
		for (const [k, look, hat] of [['none', '', ''], ['look', 'dawn', ''], ['hat', '', 'banner'], ['both', 'dawn', 'banner']]) {
			const q = await page(view, ACH.half, look, hat);
			variants[k] = await nameOf(q);
			if (k === 'both') { await q.evaluate(() => document.getElementById('lobby-players').scrollIntoView({ block: 'center' })); await wait(150); await shot(q, `${TAG}-${view}-players-both`); }
			await q.context().close();
		}
		step.names = variants;
		out.steps.push(step); console.log(JSON.stringify(step).slice(0, 600));
	}
} catch (e) { console.log('ERROR', e.stack); out.error = e.message; }
finally { out.issues = issues; fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify(out, null, 1)); await S.stop(); await browser.close(); }
