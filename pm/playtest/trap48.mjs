// v48 «Вальс на всех» (#208 wave 2) on the playtest stand: «Капкан», «Цепь», «Метка», «Двойник», «Рассветная метка».
// Scene of the stand (finale with the stand's mid build, forced beats): layout, texts, counters — not balance.
// SCENE=solo: one hero on VIEWS[0]; traps one after another: stand still (rusts in 3 s), tear free (A⇄D on desktop, taps
//   on the halves on a phone), step out late (dawn mark); then the real combos for DOUBLE_S s («Двойник»).
// SCENE=group: N heroes on VIEWS; «Цепь» → «Капкан» with the allies AWAY px off, the caught tears free on a phone or an ally
//   walks up; then every circle aimed at everyone huddled (the cap of the caught); then «Метка» in phase 3.
// . pm/playtest/env.sh; SCENE=solo VIEWS=desk PORT=36101 TAG=tr48-solo-desk node pm/playtest/trap48.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'tr48', VIEWS = (process.env.VIEWS || 'desk').split(','), SCENE = process.env.SCENE || 'solo';
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length);
const heroes = (process.env.HEROES || 'Страж,Ведьма,Звонарь,Кузнец').split(',');
const issues = [], facts = { steps: [] };
const S = await stand(TAG, +(process.env.PORT || 36101));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const watch = (p) => p.evaluate(() => {
	const { game } = window.__nh;
	const W = window.__ptW = { texts: {}, cut: {}, trap: [], dawnMax: 0, cues: {}, tele: {}, tl: [] };
	let lastKey = '';
	const seen = (k, n) => {
		const t = n.innerText.replace(/\s+/g, ' ').trim(); if (!t) return;
		W.texts[k + ': ' + t] = (W.texts[k + ': ' + t] ?? 0) + 1;
		const cut = [n, ...n.querySelectorAll('*')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis');
		if (cut) { const r = n.getBoundingClientRect(); W.cut[k + ': ' + t] = Math.round(r.width); }
	};
	const mo = new MutationObserver(() => {
		const b = document.getElementById('banner'); if (b && !b.hidden) seen('баннер', b);
		for (const t of document.querySelectorAll('#toasts > *')) seen('тост', t);
	});
	mo.observe(document.body, { subtree: true, childList: true, characterData: true });
	const pf = window.__nh.sound.fx.bind(window.__nh.sound);
	window.__nh.sound.fx = (ev, g) => { if (['lcue', 'ltrapped', 'ltrapx'].includes(ev[0])) { const k = ev[0] + (ev[0] === 'lcue' ? ':' + ev[1] : ''); W.cues[k] = (W.cues[k] ?? 0) + 1; } return pf(ev, g); };
	setInterval(() => {
		// The stand's build levels up: take the first card so a solo game is not paused by the offer.
		const card = document.querySelector('#levelup-cards button.card'); if (card && card.offsetParent) card.click();
		const t = game.myTrap(); if (t) W.trap.push([+(performance.now() / 1000).toFixed(1), t.done, t.need]);
		W.dawnMax = Math.max(W.dawnMax, game.dawnOf(game.me));
		// Timeline: caught or not, the banner and the trap's toasts, on every change (seconds of the page clock).
		const b = document.getElementById('banner'), bt = b && !b.hidden ? b.innerText.replace(/\s+/g, ' ') : '';
		const tt = [...document.querySelectorAll('#toasts > *')].map((n) => n.innerText.replace(/\s+/g, ' ')).filter((x) => /капкан|Вырв|Цепь|метк/i.test(x));
		const key = `${t ? 1 : 0}|${/Капкан|метка/.test(bt) ? bt : ''}|${tt.join('/')}`;
		if (key !== lastKey) { lastKey = key; W.tl.push([+(performance.now() / 1000).toFixed(2), t ? 'пойман' : '—', /Капкан|метка/.test(bt) ? bt : '', tt]); }
		for (const k of ['lordTraps', 'lordChains', 'lordMarks', 'lordCones']) W.tele[k] = Math.max(W.tele[k] ?? 0, (game[k] ?? []).length);
	}, 100);
});
const st = (p) => p.evaluate(() => { const g = window.__nh.game, t = g.myTrap(), q = (id) => document.getElementById(id);
	return { time: q('hud-time').innerText, boss: q('hud-boss-name')?.innerText, trap: t && { done: t.done, need: t.need }, dawn: g.dawnOf(g.me),
		banner: q('banner') && !q('banner').hidden ? q('banner').innerText.replace(/\s+/g, ' ') : null,
		toasts: [...document.querySelectorAll('#toasts > *')].map((n) => n.innerText.replace(/\s+/g, ' ')),
		tele: { traps: g.lordTraps.length, chains: g.lordChains.length, marks: g.lordMarks.length, cones: g.lordCones.length } }; });
const until = async (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false);
const telK = (list, k) => `window.__nh.game.${list}.some(x => x.t / x.life > ${k})`;
const caught = (p) => until(p, () => !!window.__nh.game.myTrap(), null, 4000);
const free = (p, ms = 6000) => until(p, () => !window.__nh.game.myTrap(), null, ms);
async function tug(p, n = 14) {
	const { width, height } = p.viewportSize(), touch = p.view !== 'desk';
	for (let i = 0; i < n; i++) {
		if (!(await p.evaluate(() => !!window.__nh.game.myTrap()))) return i;
		const left = i % 2 === 0;
		if (!touch) { const key = left ? 'a' : 'd'; await p.keyboard.down(key); await wait(60); await p.keyboard.up(key); }
		else await p.touchscreen.tap(left ? width * 0.2 : width * 0.8, height * 0.45);
		await wait(100);
	}
	return n;
}
const step = async (name, pages, extra = {}) => { const s = { name, ...extra, pages: {} }; for (const p of pages) s.pages[`${p.tagName} ${p.view}`] = await st(p); facts.steps.push(s); console.log(name, JSON.stringify(s).slice(0, 400)); };
const snap = async (pages, id) => { for (const p of pages) await shot(p, `${TAG}-${id}-${p.tagName}-${p.view}`); };
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: process.env.MODE || 'lunch' });
	for (const p of pages) await watch(p);
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	S.cmd(['finale']);
	// The Lord's fight: the boss bar shows his name.
	await until(pages[0], () => /Владыка/.test(document.getElementById('hud-boss-name')?.innerText || ''), null, 40000);
	for (let i = 0; i < 20 && !(await until(pages[0], () => /фаза 2/.test(document.getElementById('hud-boss-name')?.innerText || ''), null, 1000)); i++) S.cmd(['lordcut', 0.6]);
	await step('phase2', pages);
	const A = pages[0];
	if (SCENE === 'solo') {
		// 0. The real combos of phase 2 first (bows): «Двойник» repeats «Поклон» from the far side.
		S.cmd(['beats', 'bow']);
		{ const t1 = Date.now(); let k = 0;
			while (Date.now() - t1 < +(process.env.DOUBLE_S || 30) * 1000) {
				if (await until(A, () => window.__nh.game.lordCones.length >= 2, null, 3000)) { await snap(pages, `0-double-${k++}`); await wait(1500); }
			}
			await step('double', pages, { frames: k }); }
		S.cmd(['beats', 'trap']);
		// 1. Stand still: the teeth shut, nothing pressed — it rusts in 3 s.
		await until(A, telK('lordTraps', 0.6), null, 30000); await snap(pages, '1-teeth');
		const c1 = await caught(A); await wait(300); await snap(pages, '2-caught'); await step('caught-still', pages, { caught: c1 });
		const t0 = Date.now(); await free(A, 6000); await step('rusted', pages, { secs: (Date.now() - t0) / 1000 }); await snap(pages, '3-rusted');
		// 2. Tear free.
		await until(A, telK('lordTraps', 0.2), null, 30000);
		const c2 = await caught(A); await wait(200); const n = await tug(A, 20); await snap(pages, '4-escaped'); await step('tugged', pages, { caught: c2, presses: n });
		// 3. Step out late: still until the teeth are K shut, then run right for 0.9 s (dawn mark: in its way, not hit).
		for (const [k, K] of [0.35, 0.45, 0.55, 0.62, 0.68].entries()) {
			await until(A, telK('lordTraps', K), null, 30000);
			await A.keyboard.down('d'); await wait(900); await A.keyboard.up('d');
			await wait(150); await step('late-step-' + K, pages); if (k === 1) await snap(pages, '5-dawn');
			if (await A.evaluate(() => !!window.__nh.game.myTrap())) { await tug(A, 20); }
		}
		await snap(pages, '6-dawn-after');
	} else {
		const AWAY = +(process.env.AWAY || 320);
		for (const [i, n] of names.slice(1).entries()) S.cmd(['pos', n, `${AWAY},${i * 60 - 60}`]);
		S.cmd(['beats', 'chain,trap']);
		await until(A, telK('lordChains', 0.5), null, 30000); await snap(pages, '1-chain'); await step('chain', pages);
		// Whoever is caught: a phone tears free by taps; on desktop he waits and the second hero walks up.
		for (let round = 0; round < 3; round++) {
			await until(A, () => window.__nh.game.lordTraps.length > 0, null, 30000);
			await wait(1700);
			const who = []; for (const p of pages) if (await p.evaluate(() => !!window.__nh.game.myTrap())) who.push(p);
			await snap(pages, `2-caught-${round}`); await step('caught-' + round, pages, { caught: who.map((p) => p.tagName) });
			for (const p of who) {
				if (round === 1 || p.view === 'desk') { const helper = names.find((n) => !who.some((w) => w.tagName === n)); await wait(800); S.cmd(['moveto', helper, p.tagName]); }
				else await tug(p, 24);
			}
			await wait(1500); await snap(pages, `3-after-${round}`); await step('after-' + round, pages);
			for (const [i, n] of names.slice(1).entries()) S.cmd(['pos', n, `${AWAY},${i * 60 - 60}`]);
		}
		// The cap: every hero under a circle (huddled at the first hero, targets = all) — never more than two, one free.
		S.cmd(['traptargets', '4,4,4'], ['beats', 'trap']);
		for (let round = 0; round < 3; round++) {
			for (const n of names.slice(1)) S.cmd(['pos', n, '0,0']);
			await until(A, () => window.__nh.game.lordTraps.length > 0, null, 30000);
			for (const n of names.slice(1)) S.cmd(['pos', n, '0,0']);
			await wait(1700); await snap(pages, `4-cap-${round}`); await step('cap-' + round, pages);
			await wait(3500);
		}
		// Phase 3: «Метка».
		S.cmd(['traptargets', '1,1,2'], ['beats', 'mark'], ['lordcut', 0.3]);
		for (const [i, n] of names.slice(1).entries()) S.cmd(['pos', n, `${60 + i * 30},0`]);
		await until(A, () => window.__nh.game.lordMarks.length > 0, null, 40000);
		await wait(900); await snap(pages, '5-mark'); await step('mark', pages);
		await wait(4000); await snap(pages, '6-mark-after'); await step('mark-after', pages);
	}
	for (const p of pages) facts[`${p.tagName} ${p.view}`] = await p.evaluate(() => window.__ptW);
	facts.server = S.log().filter((l) => ['trap', 'trapcast', 'chain', 'mark', 'double', 'dawn', 'lhit'].includes(l.k));
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 8)));
} catch (e) { console.log('RUN ERROR', e.stack); facts.server = S.log().filter((l) => ['trap', 'trapcast', 'chain', 'mark', 'double', 'dawn'].includes(l.k)); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
