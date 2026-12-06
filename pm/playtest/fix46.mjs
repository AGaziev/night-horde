// v46 fixes, measured at rest (role pp. 10, 17, 18): lobby floats vs hero cards on phones (#194/#241); marks, item and
// «Рывок» vs the hero on 320×568 (#193/#240); desktop toasts vs timer and dawn plate (#191/#243); chat captions of
// off-screen allies at the edge (#192/#245); hints of «Блок»/«Контроль, с»/«Слаженность» by tap and hover (#200/#246);
// the full HUD column (6/6 weapons, 6/6 artifacts, embers, «Слаженность») vs the sound button (#250).
// . pm/playtest/env.sh; VIEWS=desk,p390,p320,land PORT=35621 node pm/playtest/fix46.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, stopBot, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'fx46', VIEWS = (process.env.VIEWS || 'desk,p390,p320,land').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length), heroes = ['Страж', 'Звонарь', 'Ведьма', 'Кузнец'];
const issues = [], facts = {};
const fact = (k, v) => { facts[k] = v; console.log(k, JSON.stringify(v).slice(0, 700)); };
const S = await stand(TAG, +(process.env.PORT || 35621));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const R = (b) => b ? [b.left, b.top, b.right, b.bottom].map(Math.round) : null;
const hit = (a, b) => a && b && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
// 1. Lobby on a phone: floats vs everything of the lobby, at several scroll positions.
const lobby = (p) => p.evaluate(async () => {
	const FL = ['#snd-toggle', '#snd-more', '#chat-toggle', '#netinfo'];
	const LB = '#screen-lobby .hero-card, #screen-lobby .hero-story-btn, #screen-lobby #lobby-players li, #screen-lobby button, #screen-lobby summary, #screen-lobby select, #screen-lobby input';
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const box = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
	const sc = document.getElementById('screen-lobby'), scroller = [sc, document.scrollingElement, ...sc.querySelectorAll('*')].find((e) => e && e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) || document.scrollingElement;
	const out = [];
	for (const f of [0, 0.25, 0.5, 0.75, 1]) {
		scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) * f;
		await new Promise((r) => setTimeout(r, 150));
		const fl = FL.map((s) => document.querySelector(s)).filter(vis).map((e) => ({ id: e.id, box: box(e) }));
		const lb = [...document.querySelectorAll(LB)].filter((e) => vis(e) && !FL.some((s) => e.matches(s))).map((e) => ({ what: (e.id || e.className.split(' ')[0]) + ':' + e.innerText.replace(/\s+/g, ' ').slice(0, 20), box: box(e) }))
			.filter((x) => x.box[3] > 0 && x.box[1] < innerHeight && x.box[2] > x.box[0]);
		const hits = [];
		for (const a of fl) for (const b of lb) if (a.box[0] < b.box[2] && a.box[2] > b.box[0] && a.box[1] < b.box[3] && a.box[3] > b.box[1]) hits.push([a.id, b.what, a.box, b.box]);
		out.push({ f, top: Math.round(scroller.scrollTop), max: scroller.scrollHeight - scroller.clientHeight, floats: fl, hits });
	}
	scroller.scrollTop = 0;
	return out;
});
// 2. Marks, item and dash vs the hero (screen centre) on phones.
const controls = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const cx = innerWidth / 2, cy = innerHeight / 2;
	const list = [...document.querySelectorAll('#hud-marks button'), document.getElementById('hud-dash'), document.getElementById('hud-item')].filter(vis);
	return list.map((e) => { const b = e.getBoundingClientRect(); const dx = Math.max(b.left - cx, 0, cx - b.right), dy = Math.max(b.top - cy, 0, cy - b.bottom);
		return { id: e.id || e.innerText.trim().slice(0, 10), box: [b.left, b.top, b.right, b.bottom].map(Math.round), w: Math.round(b.width), h: Math.round(b.height), fromHero: Math.round(Math.hypot(dx, dy)) }; });
});
// 3. Toasts vs timer, dawn plate, boss bar (desktop).
const toasts = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const box = (e) => vis(e) ? (({ left, top, right, bottom }) => [left, top, right, bottom].map(Math.round))(e.getBoundingClientRect()) : null;
	const t = [...document.querySelectorAll('#toasts > *')].filter(vis).map((e) => ({ txt: e.innerText.replace(/\s+/g, ' ').slice(0, 50), box: box(e), tf: getComputedStyle(e).transform }));
	return { toasts: t, time: box(document.getElementById('hud-time')), peak: box(document.getElementById('hud-peak')), boss: box(document.getElementById('hud-boss')), banner: box(document.getElementById('banner')) };
});
// 4. Chat captions at the edge.
const captions = (p) => p.evaluate(() => [...document.querySelectorAll('.fx-arrow-chat')].filter((e) => e.style.display !== 'none').map((e) => {
	const s = e.querySelector('span'), b = s.getBoundingClientRect(); return { txt: s.textContent.slice(0, 40), box: [b.left, b.top, b.right, b.bottom].map(Math.round), inView: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight }; }));
// 5. Hint of a support line: open by tap/click, where it is, what lies under it.
const hint = (p, id) => p.evaluate((id) => {
	const btn = document.getElementById(id), tip = document.getElementById(id + '-tip');
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const box = (e) => vis(e) ? (({ left, top, right, bottom }) => [left, top, right, bottom].map(Math.round))(e.getBoundingClientRect()) : null;
	const tb = box(tip);
	const under = tb ? [...document.querySelectorAll('#hud button, #hud .hud-icon, #hud-hp, #hud-time, .snd button, #chat-toggle, #hud-boss')].filter((e) => vis(e) && e !== btn && !tip.contains(e)).map((e) => [e.id || e.className.split(' ')[0], box(e)]).filter(([, b]) => b && tb[0] < b[2] && tb[2] > b[0] && tb[1] < b[3] && tb[3] > b[1]).map(([w]) => w) : null;
	return { btn: box(btn), btnTxt: vis(btn) ? btn.innerText.replace(/\s+/g, ' ').slice(0, 60) : null, tip: tb, inView: tb ? tb[0] >= 0 && tb[2] <= innerWidth && tb[1] >= 0 && tb[3] <= innerHeight : null, tipTxt: vis(tip) ? tip.innerText.replace(/\s+/g, ' ').slice(0, 300) : null, under, expanded: btn?.getAttribute('aria-expanded') };
}, id);
// 6. Full left column vs side buttons.
const column = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
	const content = (e) => { const g = document.createRange(); g.selectNodeContents(e); return e.firstChild ? g.getBoundingClientRect() : e.getBoundingClientRect(); };
	const R = (b) => [b.left, b.top, b.right, b.bottom].map(Math.round);
	const lines = [...document.querySelectorAll('.hud-left > *, #hud-support')].filter(vis).map((e) => ({ id: e.id || e.className.split(' ')[0], txt: e.innerText.replace(/\s+/g, ' ').slice(0, 40), box: R(content(e)), tf: getComputedStyle(e).transform }));
	const btns = [...document.querySelectorAll('#snd-toggle, #snd-more, #hud-pause, #chat-toggle')].filter(vis).map((b) => ({ id: b.id, box: R(b.getBoundingClientRect()) }));
	const hits = []; for (const l of lines) for (const b of btns) if (l.box[0] < b.box[2] && l.box[2] > b.box[0] && l.box[1] < b.box[3] && l.box[3] > b.box[1]) hits.push([l.id, l.txt, b.id, l.box, b.box]);
	return { vw: innerWidth, vh: innerHeight, hits, lines: lines.map((l) => [l.id, l.txt, l.box]) };
});
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	// lobby: create/join by hand so the phones are measured before the start
	const [A] = pages;
	await A.locator('#menu-create').click();
	await A.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()), null, { timeout: 10000 });
	const code = (await A.textContent('#lobby-code')).trim();
	for (const p of pages.slice(1)) { await p.fill('#menu-code', code); await p.click('#menu-join'); await p.waitForFunction(() => !document.getElementById('screen-lobby').hidden, null, { timeout: 10000 }); }
	await wait(800);
	for (const p of pages) { fact(`lobby ${p.view}`, await lobby(p)); await shot(p, `${TAG}-lobby-${p.view}`); }
	for (const p of pages) { await p.evaluate(() => { document.getElementById('chat-toggle')?.click(); }); await wait(300); fact(`lobby chat open ${p.view}`, (await lobby(p)).map((x) => x.hits)); await shot(p, `${TAG}-lobby-chat-${p.view}`); await p.evaluate(() => { document.getElementById('chat-toggle')?.click(); }); }
	for (const p of pages) await p.evaluate(() => { const s = document.getElementById('screen-lobby'); s.scrollTop = 0; document.scrollingElement.scrollTop = 0; });
	// start (lib.room continues from the joined lobby: pick heroes, mode, ready, start)
	const { pickHero, setMode } = await import('./lib.mjs');
	for (let i = 0; i < pages.length; i++) await pickHero(pages[i], heroes[i]);
	await setMode(A, 'lunch');
	for (const p of pages.slice(1)) { const b = p.locator('#lobby-ready'); if (await b.isVisible()) await b.click(); }
	await wait(400); await A.locator('#lobby-start').click();
	for (const p of pages) await p.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 20000 });
	for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 60 + i });
	await wait(5000);
	// 2. controls
	for (const n of names) S.cmd(['relic', n, 'anchor']);
	await wait(1200);
	for (const p of pages) { fact(`controls ${p.view}`, await controls(p)); await shot(p, `${TAG}-controls-${p.view}`); }
	// 4. chat captions: three allies far east of Анна write at once; Анна's screen (and a phone of a non-writer is not possible: all write)
	for (const p of pages.slice(1)) await stopBot(p);
	S.cmd(['pos', names[1], '900,-60']); if (names[2]) S.cmd(['pos', names[2], '900,0']); if (names[3]) S.cmd(['pos', names[3], '900,60']);
	await wait(800);
	const SAY = ['Иду к сундуку справа', 'Нужна помощь у камня', 'Сбор у алтаря через минуту'];
	await Promise.all(pages.slice(1).map((p, i) => p.evaluate((text) => __nh.net.send({ t: 'chat', text, cid: 'pt46-' + Math.random().toString(36).slice(2) }), SAY[i])));
	await wait(700);
	fact(`captions ${A.view}`, await captions(A)); await shot(A, `${TAG}-captions-a-${A.view}`);
	await wait(1500);
	fact(`captions ${A.view} +1.5s`, await captions(A)); await shot(A, `${TAG}-captions-b-${A.view}`);
	for (const n of names.slice(1)) S.cmd(['moveto', n, names[0]]);
	for (const [i, p] of pages.slice(1).entries()) await bot(p, { seed: 70 + i });
	// 6. full column (role p. 18): 6/6 weapons, 6/6 artifacts, embers, duos for «Слаженность», heroes together
	for (const p of pages) await p.evaluate(() => { window.__ptNoPick = true; });
	for (const n of names) {
		S.cmd(['build', n, 'arclaser:3,stormlight:3,bladestorm:3,whip:5,frost:5,ward:5']);
		for (const id of ['mail', 'luck', 'clover', 'ember', 'counterweight', 'frostcore']) S.cmd(['passive', n, id + ':5']);
		S.cmd(['embers', n, 'ember_dmg:3,ember_cd:2,ember_hp:1']);
	}
	for (let i = 0; i < 10; i++) { await wait(2500); for (const n of names.slice(1)) S.cmd(['moveto', n, names[0]]); }
	for (const p of pages) await p.evaluate(() => { const L = document.getElementById('levelup'); if (!L.hidden) document.getElementById('levelup-skip')?.click(); });
	await wait(1500);
	for (const p of pages) { const a = await column(p); await shot(p, `${TAG}-column-a-${p.view}`); await wait(1500); const b = await column(p); await shot(p, `${TAG}-column-b-${p.view}`); fact(`column ${p.view}`, { a: a.hits, b: b.hits, lines: b.lines }); }
	// 5. hints: tap on phones, hover + click on desktop
	for (const p of pages) {
		for (const id of ['hud-support', 'hud-syn']) {
			const vis = await p.evaluate((id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; }, id);
			if (!vis) { fact(`hint ${id} ${p.view}`, 'строки нет на экране'); continue; }
			if (p.view === 'desk') { await p.hover('#' + id).catch(() => {}); await wait(500); fact(`hint hover ${id} ${p.view}`, await hint(p, id)); await shot(p, `${TAG}-hint-hover-${id}-${p.view}`); await p.mouse.move(5, 790); await wait(300); }
			// an open level-up panel lies over the line on phones: close it first (scene, not the game)
			for (let k = 0; k < 6 && await p.evaluate(() => !document.getElementById('levelup').hidden); k++) { await p.evaluate(() => document.getElementById('levelup-skip')?.click()); await wait(250); }
			fact(`hint title ${id} ${p.view}`, await p.evaluate((id) => document.getElementById(id).title.slice(0, 80) || null, id));
			await p.locator('#' + id).tap().catch(async () => p.locator('#' + id).click({ force: true }));
			await wait(500);
			fact(`hint tap ${id} ${p.view}`, await hint(p, id)); await shot(p, `${TAG}-hint-${id}-${p.view}`);
			await p.locator('#' + id).tap().catch(async () => p.locator('#' + id).click({ force: true }));
			await wait(300);
		}
	}
	// 3. desktop toasts in the final: timer, dawn plate, boss bar
	for (const p of pages) await p.evaluate(() => { window.__ptNoPick = false; });
	S.cmd(['finale']);
	const tl = [];
	for (let i = 0; i < 45; i++) {
		await wait(2000);
		const d = await toasts(A);
		const bad = d.toasts.filter((t) => hit(t.box, d.time) || hit(t.box, d.peak) || hit(t.box, d.boss));
		tl.push({ i, n: d.toasts.length, bad, peak: d.peak, time: d.time });
		if (bad.length || i % 6 === 0) await shot(A, `${TAG}-toasts-${String(i).padStart(2, '0')}-${A.view}`);
		if (await A.evaluate(() => !document.getElementById('screen-over').hidden)) break;
	}
	fact('desk toasts', { samples: tl.length, withToasts: tl.filter((x) => x.n).length, maxToasts: Math.max(...tl.map((x) => x.n)), overlaps: tl.filter((x) => x.bad.length) });
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 10)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
