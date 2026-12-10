// v55 scenes on the local stand (never prod). SCENE=lobby|fight|drop|forge|marks|bugler PORT=… TAG=… node pm/playtest/v55.mjs
//  lobby  — «Шапка» under «Облик» with browser totals (ACH=part|all|none): open / closed cards, progress lines, clipping,
//           scroll of the lobby, tap on a closed hat (toast), pick an open one (badge in «Игроки»), reload keeps it (#381)
//  fight  — every player wears a hat (HATS=crown,halo,hood…), frames of the heads in the run, a downed hero, the results
//           with a worn (not new) hat (#381)
//  drop   — Анна is 10 kills short of «Капюшон жнеца»: it opens mid-run (hatOpen, the drop in 0.6 s, toasts, chat),
//           the results card «Открыта шапка» with «Надеть», «Ещё раз» — the hat in the next run (#381)
//  forge  — «Кузня удачи» (stand `offer … forge`) at weapon level 1, 4 and an artifact: the flipped card, its title,
//           frame, the gain, «▾ ещё ниже», the HUD level after it (#380)
//  marks  — the Horde: director + heroes (VIEWS[0] is the director): the command row, Z/C/V and taps, who sees what;
//           a hero leaves — the row of the last hero (#376)
//  bugler — Трубачи around the hero at 0/90/180/270°: in the windup the side from the server bit vs the hero side (#377)
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, room, bot, stopBot, shot, hudState, overflow, wait, OUT, VIEW } from './lib.mjs';
const SCENE = process.env.SCENE || 'lobby', TAG = process.env.TAG || 'v55-' + SCENE, PORT = +(process.env.PORT || 40301);
const VIEWS = (process.env.VIEWS || 'desk,p320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'];
const issues = [], res = { scene: SCENE, views: VIEWS, steps: [] };
const S = await stand(TAG, PORT);
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const note = (o) => { res.steps.push(o); console.log(JSON.stringify(o).slice(0, 500)); };
// Hero unlocks open; hat totals as a returning player: crown 2/8, horns 214k, feather best 660, halo 37, hood 99 990.
const HEROS = { wins: 50, knightBest: 900, knifeKills: 1000, bosses: 20, lords: 3 };
const ACHS = {
	none: { ...HEROS, revives: 12 },
	part: { ...HEROS, revives: 37, lordHeroes: 5, lordDmg: 214000, cleanNight: 660, packFlawless: 0, kills: 99990 },
	mix: { ...HEROS, revives: 100, lordHeroes: 5, lordDmg: 214000, cleanNight: 660, packFlawless: 1, kills: 1234 },
	all: { ...HEROS, revives: 100, lordHeroes: 255, lordDmg: 1e6, cleanNight: 1000, packFlawless: 1, kills: 100000 },
};
// A real client with the browser totals `ach` (no ?unlockall: the server checks hats by these totals, as for a guest).
async function client(name, view, ach, hat = '') {
	const ctx = await browser.newContext(VIEW[view]);
	await ctx.addInitScript(({ ach, hat }) => { if (!sessionStorage.getItem('pt55')) { sessionStorage.setItem('pt55', '1'); localStorage.setItem('nh.unlockall', ''); localStorage.setItem('nh.ach', JSON.stringify(ach)); localStorage.setItem('nh.hat', hat); } }, { ach, hat });
	const p = await ctx.newPage();
	p.on('pageerror', (e) => issues.push({ name, kind: 'pageerror', text: e.message }));
	p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push({ name, kind: 'console.' + m.type(), text: m.text().slice(0, 300) }); });
	p.on('websocket', (ws) => ws.on('socketerror', (e) => issues.push({ name, kind: 'ws.error', text: String(e) })));
	p.on('response', (r) => { if (r.status() >= 400) issues.push({ name, kind: 'http' + r.status(), text: r.url() }); });
	await p.goto(S.url);
	await p.waitForFunction(() => window.__nh?.net.connected, null, { timeout: 15000 });
	await p.locator('#menu-name').fill(name); await p.locator('#menu-name').blur();
	p.tagName = name; p.view = view;
	return p;
}
const hatsBox = (p) => p.evaluate(() => {
	const root = document.getElementById('lobby-hats'), r = root.getBoundingClientRect();
	const lob = document.getElementById('screen-lobby'), sc = [lob, ...lob.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY));
	return { box: [r.left, r.top, r.right, r.bottom].map(Math.round), vw: innerWidth, vh: innerHeight,
		scroller: sc ? { id: sc.id || sc.className, sh: sc.scrollHeight, ch: sc.clientHeight } : null,
		cards: [...root.children].map((b) => { const q = b.getBoundingClientRect(); const kids = [...b.children].map((c) => ({ t: c.innerText, clipX: c.scrollWidth > c.clientWidth + 1, clipY: c.scrollHeight > c.clientHeight + 1, shown: getComputedStyle(c).display !== 'none' }));
			return { hat: b.dataset.hat || null, cls: b.className, checked: b.getAttribute('aria-checked'), label: b.getAttribute('aria-label'), box: [q.left, q.top, q.width, q.height].map(Math.round), kids, pic: getComputedStyle(b.querySelector('.hat-pic') ?? b).backgroundImage.slice(-24) }; }) };
});
const toasts = (p) => p.evaluate(() => [...document.querySelectorAll('#toasts > *')].map((t) => t.innerText.replace(/\s+/g, ' '))).catch(() => []);
const watchToasts = (p) => p.evaluate(() => { window.__ptT = []; new MutationObserver(() => { for (const t of document.querySelectorAll('#toasts > *')) { const s = t.innerText.replace(/\s+/g, ' '); if (!window.__ptT.includes(s)) window.__ptT.push(s); } }).observe(document.getElementById('toasts'), { childList: true, subtree: true }); }).catch(() => {});
const metaHats = (p) => p.evaluate(() => { const g = window.__nh.game; return [...(g.players?.values?.() ?? [])].map((m) => ({ n: m.name, hat: g.meta(m.pid).hat ?? null, hatTop: g.meta(m.pid).hatTop ?? null })); }).catch((e) => String(e));
// clip around the own hero on the screen
const heroClip = async (p, file, half = 70) => {
	const c = await p.evaluate(() => { const R = window.__nh.renderer, g = window.__nh.game; const s = R.toScreen(g.local.x, g.local.y, { x: 0, y: 0 }); return { x: s.x, y: s.y }; }).catch(() => null);
	const vw = p.viewportSize().width, vh = p.viewportSize().height, cx = c?.x ?? vw / 2, cy = c?.y ?? vh / 2;
	await p.screenshot({ path: path.join(OUT, 'shots', file + '.png'), clip: { x: Math.max(0, cx - half), y: Math.max(0, cy - half * 1.3), width: Math.min(half * 2, vw), height: Math.min(half * 2, vh) } }).catch(() => {});
};
const allDown = async (pages) => { for (const p of pages) S.cmd(['god', p.tagName, 0], ['down', p.tagName]); };
const overState = (p) => p.evaluate(() => {
	const box = document.getElementById('over-hats'); const r = box.getBoundingClientRect();
	return { over: !document.getElementById('screen-over').hidden, title: document.getElementById('over-title').innerText, hatsHidden: box.hidden, hats: box.innerText.replace(/\s+/g, ' '), box: [r.left, r.top, r.right, r.bottom].map(Math.round),
		buttons: [...box.querySelectorAll('button')].map((b) => ({ t: b.innerText, dis: b.disabled, w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) })),
		portraits: [...document.querySelectorAll('#screen-over img.portrait, #screen-over .portrait')].length, hatPicsOnResults: document.querySelectorAll('#screen-over .hat-pic').length,
		chat: [...document.querySelectorAll('#chat-log > *, .chat-log > *')].map((x) => x.innerText.replace(/\s+/g, ' ')).filter((x) => x.includes('шапк')).slice(-3) };
}).catch((e) => String(e));
async function lobbyOnly(pages, mode = 'lunch') {
	const [A] = pages;
	await A.locator('#menu-create').click();
	await A.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()), null, { timeout: 10000 });
	const code = (await A.textContent('#lobby-code')).trim();
	for (const p of pages.slice(1)) { await p.fill('#menu-code', code); await p.click('#menu-join'); await p.waitForFunction(() => !document.getElementById('screen-lobby').hidden, null, { timeout: 10000 }); }
	return code;
}
async function start(pages, heroes, mode) {
	const [A] = pages;
	for (let i = 0; i < pages.length; i++) if (heroes[i]) { await pages[i].evaluate((n) => { for (const c of document.querySelectorAll('#lobby-heroes .hero-card')) if (c.querySelector('.hero-name')?.textContent === n) c.click(); }, heroes[i]); await wait(250); }
	const open = await A.evaluate(() => document.getElementById('lobby-settings').open);
	if (!open) await A.locator('#lobby-settings > summary').click();
	await A.locator(`#lobby-mode [data-mode="${mode}"]`).click(); await A.locator('#lobby-settings > summary').click();
	for (const p of pages.slice(1)) { const b = p.locator('#lobby-ready'); if (await b.isVisible()) await b.click(); }
	await wait(400); await A.locator('#lobby-start').click();
	for (const p of pages) await p.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 20000 });
}
const pickHat = (p, id) => p.evaluate((id) => document.querySelector(`#lobby-hats [data-hat="${id}"]`)?.click(), id);
try {
	if (SCENE === 'lobby') {
		const ACH = process.env.ACH || 'part';
		for (const view of VIEWS) {
			const p = await client(names[0], view, ACHS[ACH]);
			await lobbyOnly([p]);
			await wait(400);
			const before = await hatsBox(p);
			await p.evaluate(() => document.getElementById('lobby-hats').scrollIntoView({ block: 'center' }));
			await wait(200); await shot(p, `${TAG}-${view}-hats`);
			// tap a closed hat → toast with the progress
			const closed = before.cards.find((c) => c.cls.includes('hat-locked'));
			let lockedToast = null;
			if (closed) { await watchToasts(p); await (VIEW[view].hasTouch ? p.locator(`#lobby-hats [data-hat="${closed.hat}"]`).tap({ force: true }) : p.locator(`#lobby-hats [data-hat="${closed.hat}"]`).click({ force: true })); await wait(350); lockedToast = await toasts(p); await shot(p, `${TAG}-${view}-locked-toast`); }
			// pick the first open hat
			const openHat = before.cards.find((c) => c.hat && !c.cls.includes('hat-locked'));
			let after = null, badge = null;
			if (openHat) {
				await (VIEW[view].hasTouch ? p.locator(`#lobby-hats [data-hat="${openHat.hat}"]`).tap() : p.locator(`#lobby-hats [data-hat="${openHat.hat}"]`).click());
				await wait(500);
				after = (await hatsBox(p)).cards.map((c) => [c.hat, c.checked]);
				badge = await p.evaluate(() => [...document.querySelectorAll('#lobby-players li')].map((li) => ({ text: li.innerText.replace(/\s+/g, ' '), hat: !!li.querySelector('.tag-hat'), clip: [...li.querySelectorAll('*')].some((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible'), w: Math.round(li.getBoundingClientRect().width), sw: li.scrollWidth })));
				await p.evaluate(() => document.getElementById('lobby-players').scrollIntoView({ block: 'center' })); await wait(150); await shot(p, `${TAG}-${view}-players`);
			}
			const of = await overflow(p, '#screen-lobby');
			// reload → the menu remembers the hat; back in a lobby it is still picked
			await p.reload(); await p.waitForFunction(() => window.__nh?.net.connected, null, { timeout: 15000 });
			const kept = await p.evaluate(() => localStorage.getItem('nh.hat'));
			await wait(1500);
			const backIn = await p.evaluate(() => !document.getElementById('screen-lobby').hidden);
			if (!backIn) await lobbyOnly([p]);
			await wait(400);
			const relobby = (await hatsBox(p)).cards.filter((c) => c.checked === 'true').map((c) => c.hat);
			note({ step: 'lobby', view, ACH, before, lockedToast, openHat: openHat?.hat ?? null, after, badge, overflow: of, kept, backIn, relobby });
			await p.context().close();
		}
	}
	if (SCENE === 'fight') {
		const HATS = (process.env.HATS || 'crown,halo,hood').split(',');
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(names[i], VIEWS[i], ACHS.all, HATS[i] ?? ''));
		await lobbyOnly(pages); await wait(500);
		for (let i = 0; i < pages.length; i++) await pickHat(pages[i], HATS[i]);
		await wait(600);
		note({ step: 'lobby-players', list: await pages[0].evaluate(() => [...document.querySelectorAll('#lobby-players li')].map((li) => li.innerText.replace(/\s+/g, ' '))) });
		await shot(pages[0], `${TAG}-lobby-${pages[0].view}`);
		await start(pages, (process.env.HEROES || 'Страж,Ведьма,Копейщица,Звонарь').split(','), 'lunch');
		for (const p of pages) S.cmd(['god', p.tagName, 1]);
		// everyone near Анна, a clean field
		for (const [i, p] of pages.entries()) if (i) S.cmd(['pos', p.tagName, `${i * 46 - 20},${i % 2 ? 26 : -18}`]);
		S.cmd(['clear']); await wait(1200);
		note({ step: 'meta', views: await Promise.all(pages.map(async (p) => ({ view: p.view, hats: await metaHats(p) }))) });
		for (const p of pages) { await shot(p, `${TAG}-still-${p.view}`); await heroClip(p, `${TAG}-still-clip-${p.view}`, 110); }
		// walking: the hat follows the frames (a few frames 150 ms apart on the first page)
		for (const p of pages) await bot(p, { seed: 3 });
		for (let k = 0; k < 6; k++) { await wait(150); await heroClip(pages[0], `${TAG}-walk-${k}-${pages[0].view}`, 90); }
		await wait(4000);
		for (const p of pages) await shot(p, `${TAG}-fight-${p.view}`);
		for (const p of pages) await stopBot(p);
		// a downed hero: the hat beside the body
		S.cmd(['god', names[1], 0], ['down', names[1]]); await wait(900);
		for (const p of pages) await shot(p, `${TAG}-downed-${p.view}`);
		note({ step: 'downed', hats: await metaHats(pages[0]) });
		S.cmd(['up', names[1]], ['god', names[1], 1]); await wait(500);
		// results with worn hats that are not new
		await allDown(pages); await pages[0].waitForFunction(() => !document.getElementById('screen-over').hidden, null, { timeout: 20000 }).catch(() => {});
		await wait(1200);
		for (const p of pages) { note({ step: 'over', view: p.view, o: await overState(p) }); await shot(p, `${TAG}-over-${p.view}`); }
	}
	if (SCENE === 'drop') {
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(names[i], VIEWS[i], i === 0 ? ACHS.part : ACHS.none));
		await lobbyOnly(pages); await wait(400);
		await start(pages, ['Страж', 'Ведьма', 'Звонарь'], 'lunch');
		for (const p of pages) { S.cmd(['god', p.tagName, 1]); await watchToasts(p); await p.evaluate(() => { window.__ptHat = []; window.__nh.net.on('hatOpen', (m) => window.__ptHat.push({ ...m, at: performance.now() })); }); }
		for (const [i, p] of pages.entries()) if (i) S.cmd(['pos', p.tagName, `${i * 50},0`]);
		S.cmd(['build', names[0], 'whip:5,aura:5']); S.cmd(['clear']); await wait(500);
		await shot(pages[0], `${TAG}-before-${pages[0].view}`);
		S.cmd(['spawn', 'ghoul:14:1', 60]);
		// frames of the drop every 100 ms from the first hatOpen
		let t0 = Date.now(), got = false;
		while (Date.now() - t0 < 15000 && !got) { await wait(60); got = await pages[0].evaluate(() => window.__ptHat.length > 0); if (!got && Date.now() - t0 > 5000) S.cmd(['spawn', 'ghoul:14:1', 60]); }
		for (let k = 0; k < 9; k++) { await heroClip(pages[0], `${TAG}-drop-${k}-${pages[0].view}`, 80); await wait(90); }
		await wait(300);
		// the hat toasts as they are on screen: full text, cut by the line clamp or not, covered by the level-up panel or not
		const toastCut = (p) => p.evaluate(() => [...document.querySelectorAll('#toasts > *')].map((t) => { const r = t.getBoundingClientRect(), lv = document.getElementById('levelup'), lr = !lv.hidden ? lv.getBoundingClientRect() : null;
			const under = lr && !(r.right <= lr.left || lr.right <= r.left || r.bottom <= lr.top || lr.bottom <= r.top);
			return { full: t.textContent, cut: t.scrollHeight > t.clientHeight + 2 || t.scrollWidth > t.clientWidth + 2, shown: getComputedStyle(t).display !== 'none', box: [r.left, r.top, r.width, r.height].map(Math.round), underLevelup: !!under }; }));
		for (const p of pages) { note({ step: 'hat-toasts', view: p.view, t: await toastCut(p) }); await shot(p, `${TAG}-after-${p.view}`); }
		note({ step: 'hatOpen', got, views: await Promise.all(pages.map(async (p) => ({ view: p.view, msgs: await p.evaluate(() => window.__ptHat.map((m) => ({ name: m.name, hat: m.hat }))), toasts: await p.evaluate(() => window.__ptT), hats: await metaHats(p) }))) });
		await wait(2000);
		await allDown(pages);
		await pages[0].waitForFunction(() => !document.getElementById('screen-over').hidden, null, { timeout: 20000 }).catch(() => {});
		await wait(1500);
		for (const p of pages) {
			await p.evaluate(() => document.getElementById('over-hats')?.scrollIntoView({ block: 'center' }));
			note({ step: 'over', view: p.view, o: await overState(p), of: await overflow(p, '#screen-over') }); await shot(p, `${TAG}-over-${p.view}`);
		}
		const wear = pages[0].locator('#over-hats .hat-wear');
		if (await wear.count()) { await wear.first().click(); await wait(500); note({ step: 'wear', o: await overState(pages[0]), stored: await pages[0].evaluate(() => localStorage.getItem('nh.hat')) }); await shot(pages[0], `${TAG}-worn-${pages[0].view}`); }
		// «Ещё раз» → the next run starts: Анна's hat there
		if (await pages[0].locator('#over-again').isVisible().catch(() => false)) {
			await pages[0].locator('#over-again').click(); await wait(3000);
			note({ step: 'again', views: await Promise.all(pages.map(async (p) => ({ view: p.view, hud: await p.evaluate(() => !document.getElementById('hud').hidden), lobby: await p.evaluate(() => !document.getElementById('screen-lobby').hidden), hats: await metaHats(p), lobbyHat: await p.evaluate(() => [...document.querySelectorAll('#lobby-hats [aria-checked="true"]')].map((b) => b.dataset.hat)) }))) });
			for (const p of pages) S.cmd(['god', p.tagName, 1]);
			S.cmd(['clear']); await wait(800);
			for (const p of pages) await shot(p, `${TAG}-again-${p.view}`);
			await heroClip(pages[0], `${TAG}-again-clip-${pages[0].view}`, 90);
		}
	}
	if (SCENE === 'forge') {
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(names[i], VIEWS[i], ACHS.none));
		await lobbyOnly(pages); await wait(300);
		await start(pages, ['Страж', 'Ведьма', 'Звонарь', 'Кузнец'], 'lunch');
		for (const p of pages) S.cmd(['god', p.tagName, 1]);
		const cases = [['w1', 'whip:1,bolt:5', 'weapon:whip'], ['w4', 'whip:4,bolt:5', 'weapon:whip'], ['art', 'bolt:5', 'passive:might']];
		for (const [cname, build, pool] of cases) {
			for (const p of pages) { S.cmd(['build', p.tagName, build], ['passive', p.tagName, 'might:2'], ['forgepool', p.tagName, pool], ['offer', p.tagName, 'forge,haste,mail']); }
			await wait(900);
			for (const p of pages) {
				const pre = await p.evaluate(() => ({ rerolls: document.getElementById('levelup-reroll')?.innerText, open: !document.getElementById('levelup').hidden, cards: [...document.querySelectorAll('#levelup-cards .card')].map((c) => c.innerText.replace(/\s+/g, ' ').slice(0, 200)) }));
				const forge = p.locator('#levelup-cards .card-wrap', { hasText: 'Кузня удачи' }).locator('.card').first();
				if (!(await forge.count())) { note({ step: 'forge-missing', c: cname, view: p.view, pre }); continue; }
				await shot(p, `${TAG}-${cname}-offer-${p.view}`);
				await (VIEW[p.view].hasTouch ? forge.tap() : forge.click());
				await wait(1700);
				const back = await p.evaluate(() => {
					const c = document.querySelector('#levelup-cards .card-back'), lv = document.getElementById('levelup'), cont = document.getElementById('levelup-continue');
					const r = c?.getBoundingClientRect(), cr = cont?.getBoundingClientRect();
					const gain = [...document.querySelectorAll('#levelup .card-forge-gain, #levelup .card-forge-bonus')].map((e) => { const q = e.getBoundingClientRect(); return { t: e.innerText, top: Math.round(q.top), bottom: Math.round(q.bottom), fs: getComputedStyle(e).fontSize }; });
					const more = [...document.querySelectorAll('#levelup *')].filter((e) => e.children.length === 0 && /ещё ниже/.test(e.textContent) && e.offsetParent).map((e) => e.textContent);
					const scr = [lv, ...lv.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => ({ id: e.id || e.className, sh: e.scrollHeight, ch: e.clientHeight }));
					return { title: document.getElementById('levelup-title-text')?.innerText, titleColor: getComputedStyle(document.querySelector('#levelup .levelup-title') ?? document.body).color, cls: c?.className, text: c?.innerText.replace(/\s+/g, ' '), box: r && [r.left, r.top, r.right, r.bottom].map(Math.round), borderColor: c && getComputedStyle(c).borderColor, gain, more, scr, cont: cr && { t: cont.innerText, box: [cr.left, cr.top, cr.right, cr.bottom].map(Math.round), inside: cr.bottom <= innerHeight && cr.top >= 0 }, vh: innerHeight };
				});
				await shot(p, `${TAG}-${cname}-back-${p.view}`);
				const cont = p.locator('#levelup-continue');
				if (await cont.isVisible().catch(() => false)) await (VIEW[p.view].hasTouch ? cont.tap() : cont.click());
				await wait(600);
				const hud = await p.evaluate(() => ({ weapons: [...document.querySelectorAll('#hud-weapons > *')].map((e) => (e.getAttribute('aria-label') || e.title || e.innerText).replace(/\s+/g, ' ')), rerolls: document.getElementById('levelup-reroll')?.innerText ?? null }));
				note({ step: 'forge', c: cname, view: p.view, pre: pre.cards, rerollsBefore: pre.rerolls, back, hud });
			}
			S.cmd(['verbs']);
		}
		await shot(pages[0], `${TAG}-hud-after-${pages[0].view}`);
	}
	if (SCENE === 'marks') {
		// VIEWS[0] is the director; the rest are heroes
		const pages = [];
		for (let i = 0; i < VIEWS.length; i++) pages.push(await client(i ? names[i - 1] : 'Полководец', VIEWS[i], ACHS.all, (process.env.HATS || '').split(',')[i] ?? ''));
		const [D, ...H] = pages;
		for (const p of pages) await p.addInitScript(() => {});
		await D.evaluate(() => window.__nh.net.send({ t: 'create', hero: 'knight', ruleset: 'horde' }));
		await D.waitForFunction(() => window.__nh.state.lobby?.code);
		const code = await D.evaluate(() => window.__nh.state.lobby.code);
		const heroes = ['witch', 'knight', 'herald'];
		for (const [i, p] of H.entries()) await p.evaluate(([c, h]) => window.__nh.net.send({ t: 'join', code: c, hero: h, hat: localStorage.getItem('nh.hat') || null, ach: JSON.parse(localStorage.getItem('nh.ach') || '{}') }), [code, heroes[i]]); // as main.js joinRoom sends it
		await D.waitForFunction((n) => window.__nh.state.lobby?.players?.length === n, pages.length, { timeout: 8000 }).catch(() => {});
		await wait(400); await shot(D, `${TAG}-lobby-${D.view}`);
		await D.evaluate(() => window.__nh.net.send({ t: 'start' }));
		for (const p of pages) await p.waitForFunction(() => window.__nh.game.running && window.__nh.game.latest(), null, { timeout: 15000 });
		await wait(1500);
		note({ step: 'horde-hats', views: await Promise.all(pages.map(async (p) => ({ view: p.view, hats: await metaHats(p) }))) });
		for (const p of pages) await p.evaluate(() => { window.__mkSeen = 0; setInterval(() => { const s = window.__nh.game.latest(); if (s?.mk?.length) window.__mkSeen++; }, 100); });
		const panel = (p) => p.evaluate(() => {
			const r = document.getElementById('hud-marks'); if (!r) return { missing: true };
			const b = r.getBoundingClientRect(), cs = getComputedStyle(r);
			const boxes = [...document.querySelectorAll('#hud *, #horde-controls *, #snd, #chat-toggle, .fx-minimap')].filter((e) => !r.contains(e) && !e.contains(r) && e.offsetParent && e.getBoundingClientRect().width > 4 && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.05);
			const hit = (x, y) => !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top);
			const btns = [...r.querySelectorAll('button')].map((x) => { const q = x.getBoundingClientRect(); return { t: x.innerText.replace(/\s+/g, ' '), label: x.getAttribute('aria-label'), box: [q.left, q.top, q.width, q.height].map(Math.round), over: boxes.filter((e) => hit(q, e.getBoundingClientRect())).map((e) => e.id || String(e.className).slice(0, 40)).slice(0, 6) }; });
			return { hidden: r.hidden || cs.display === 'none', transform: cs.transform, box: [b.left, b.top, b.right, b.bottom].map(Math.round), btns, inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, director: window.__nh.game.isDirector(), canMark: window.__nh.game.canMark() };
		}).catch((e) => String(e));
		for (const p of pages) { note({ step: 'panel', view: p.view, n: p.tagName, panel: await panel(p) }); await shot(p, `${TAG}-panel-${p.tagName}-${p.view}`); }
		await wait(1500); // second measure (role p. 10)
		for (const p of pages) note({ step: 'panel2', view: p.view, n: p.tagName, panel: await panel(p) });
		// H[0] presses C (desktop key) or taps «Нужна помощь»; H[1] taps «Сюда»
		const markBy = async (p, i) => {
			const btns = p.locator('#hud-marks button');
			if (VIEW[p.view].hasTouch) await btns.nth(i).tap(); else { await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press(['KeyZ', 'KeyC', 'KeyV'][i]); }
		};
		await markBy(H[0], 1); await wait(700);
		if (H[1]) await markBy(H[1], 0);
		await wait(900);
		const seen = await Promise.all(pages.map(async (p) => ({ view: p.view, n: p.tagName, live: await p.evaluate(() => window.__nh.game.liveMarks(window.__nh.game.view.tm).map((m) => ({ pid: m.pid, id: m.def.id }))).catch((e) => String(e)), mkSeen: await p.evaluate(() => window.__mkSeen), toasts: await toasts(p) })));
		note({ step: 'marks', seen });
		for (const p of pages) await shot(p, `${TAG}-marked-${p.tagName}-${p.view}`);
		// the director tries a key: nothing
		await D.keyboard.press('KeyV'); await wait(500);
		note({ step: 'director-key', live: await H[0].evaluate(() => window.__nh.game.liveMarks(window.__nh.game.view.tm).length) });
		// all heroes but one leave → the last hero's row
		for (const p of H.slice(1)) await p.evaluate(() => window.__nh.net.send({ t: 'leave' }));
		await wait(2500);
		note({ step: 'after-leave', panel: await panel(H[0]), heroes: await H[0].evaluate(() => window.__nh.game.latest()?.p?.length) });
		await shot(H[0], `${TAG}-alone-${H[0].tagName}-${H[0].view}`);
	}
	if (SCENE === 'banner362') {
		// #362 re-check: the own «Новая связка» banner and two allies' duo toasts in the same second, through the game's own
		// ui.banner / ui.toast (the calls main.js makes on `duo`); covered share of the banner, two measures 0.35 and 1.5 s later
		for (const view of VIEWS) {
			const p = await client(names[0], view, ACHS.none);
			await lobbyOnly([p]); await start([p], ['Страж'], 'lunch'); S.cmd(['god', names[0], 1]); await wait(2500);
			await p.evaluate(() => { const { ui } = window.__nh; ui.banner('Новая связка: Ночной ловчий · слот освобождён'); ui.toast('Боб: связка «Шаровая молния»', 'info'); ui.toast('Вера: связка «Коктейль»', 'info'); });
			for (const ms of [350, 1500]) {
				await wait(ms === 350 ? 350 : 1150);
				const m = await p.evaluate(() => { const b = document.getElementById('banner'), r = b.getBoundingClientRect();
					const ts = [...document.querySelectorAll('#toasts > *')].filter((t) => getComputedStyle(t).display !== 'none').map((t) => t.getBoundingClientRect());
					let cov = 0; for (const t of ts) { const w = Math.max(0, Math.min(r.right, t.right) - Math.max(r.left, t.left)), h = Math.max(0, Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top)); cov += w * h; }
					return { banner: b.hidden ? null : b.innerText.replace(/\s+/g, ' '), box: [r.left, r.top, r.right, r.bottom].map(Math.round), btr: getComputedStyle(b).transform, toasts: ts.map((t) => [t.left, t.top, t.right, t.bottom].map(Math.round)), covered: r.width ? +(cov / (r.width * r.height)).toFixed(2) : 0 }; });
				note({ step: 'banner362', view, ms, ...m });
				await shot(p, `${TAG}-${view}-${ms}`);
			}
			await p.context().close();
		}
	}
	if (SCENE === 'bugler') {
		const p = await client(names[0], VIEWS[0], ACHS.none);
		await lobbyOnly([p]); await start([p], ['Страж'], 'lunch');
		S.cmd(['god', names[0], 1]);
		await wait(1000);
		await p.evaluate(async () => { const C = await import('/shared/content.js'); window.__pt = { t: C.ENEMY_TYPES.indexOf('sniper'), w: C.ST.windup, L: C.ST.aimLeft }; });
		S.cmd(['clear'], ['spawn', `sniper:${process.env.N || 4}:1e7`, 300]);
		const frames = [];
		for (let k = 0; k < +(process.env.K || 90); k++) {
			await wait(110);
			const f = await p.evaluate(() => {
				const R = window.__nh.renderer, { t, w, L } = window.__pt, n = R.ecount[t]; if (!n) return null;
				const me = window.__nh.game.local, all = [];
				for (let i = 0; i < n; i++) {
					const wind = (R.est[t][i] & w) !== 0, aimL = (R.est[t][i] & L) !== 0, dx = R.edx[t][i];
					const flip = wind ? aimL : dx < -0.3; // render.js drawEnemySprites (v55)
					const rx = R.ex[t][i] - me.x, ry = R.ey[t][i] - me.y;
					all.push({ i, wind, aimL, dx: +dx.toFixed(2), drawnLeft: flip, heroSide: Math.abs(rx) < 40 ? 'above/below' : rx > 0 ? 'left' : 'right', ang: Math.round(Math.atan2(-ry, -rx) * 57.3) });
				}
				return all;
			});
			if (!f) continue;
			frames.push({ k, f });
			if (f.some((x) => x.wind) && frames.filter((x) => x.f.some((y) => y.wind)).length <= 8) {
				await shot(p, `${TAG}-wind-${String(k).padStart(2, '0')}-${p.view}`);
				// clip of each Трубач in its windup (sprite + trumpet side)
				const boxes = await p.evaluate(() => { const R = window.__nh.renderer, { t, w } = window.__pt, out = []; for (let i = 0; i < R.ecount[t]; i++) if (R.est[t][i] & w) { const q = R.toScreen(R.ex[t][i], R.ey[t][i], { x: 0, y: 0 }); out.push({ i, x: q.x, y: q.y, z: R.zoom || 1 }); } return out; });
				for (const b of boxes) { const half = 64 * b.z, vw = p.viewportSize().width, vh = p.viewportSize().height; const x = Math.max(0, Math.min(vw - 2 * half, b.x - half)), y = Math.max(0, Math.min(vh - 2 * half, b.y - half * 1.3)); await p.screenshot({ path: path.join(OUT, 'shots', `${TAG}-clip-${String(k).padStart(2, '0')}-b${b.i}-${f[b.i].heroSide}-${p.view}.png`), clip: { x, y, width: 2 * half, height: 2 * half } }).catch(() => {}); }
			}
		}
		const w = frames.flatMap((x) => x.f).filter((x) => x.wind);
		const judged = w.filter((x) => x.heroSide !== 'above/below');
		res.summary = { samples: w.length, judged: judged.length, wrong: judged.filter((x) => x.drawnLeft !== (x.heroSide === 'left')).length, aboveBelow: w.length - judged.length, aboveBelowDrawnLeft: w.filter((x) => x.heroSide === 'above/below' && x.drawnLeft).length };
		note({ step: 'summary', ...res.summary });
		res.frames = frames;
	}
} catch (e) { console.log('ERROR', e.stack); res.error = e.message; }
finally {
	res.issues = issues;
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify(res, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 8)));
	await S.stop(); await browser.close();
}
