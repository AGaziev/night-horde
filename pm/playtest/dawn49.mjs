// v49 on the playtest stand: «Рассветная метка» seen (toast ×N, the line under the Lord's bar, pips over the hero, after a
// reconnect), «Капкан!» banner gone as soon as the hero is free (timed from the server's own event, role p. 29), taps
// exactly on the drawn ◀ ▶ (elementFromPoint there, role p. 27), the Lord's phase on the bar.
// Scene of the stand (finale with the stand's mid build): layout, texts, timings — not balance.
// . pm/playtest/env.sh; VIEWS=desk,p390,land320 PORT=36221 TAG=d49-a node pm/playtest/dawn49.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'd49', VIEWS = (process.env.VIEWS || 'desk').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length);
const heroes = (process.env.HEROES || 'Страж,Ведьма,Звонарь,Кузнец').split(',');
const issues = [], facts = { steps: [], traps: [], reconnect: [], hud: [], honest: [] };
const S = await stand(TAG, +(process.env.PORT || 36221));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });

// Page watcher: banner, the trap's and the mark's toasts, the HUD line — every 50 ms on change, wall clock (Date.now) so it
// compares with the stand's log of the server's events.
const watch = (p) => p.evaluate(() => {
	if (window.__ptW) return;
	const { game } = window.__nh;
	const W = window.__ptW = { texts: {}, cut: {}, tl: [], dawnLine: [] };
	let lastKey = '', lastLine = '';
	const seen = (k, n) => {
		const t = n.innerText.replace(/\s+/g, ' ').trim(); if (!t) return;
		W.texts[k + ': ' + t] = (W.texts[k + ': ' + t] ?? 0) + 1;
		const cut = [n, ...n.querySelectorAll('*')].some((e) => (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis')
			|| (e.scrollHeight > e.clientHeight + 1 && !['none', ''].includes(getComputedStyle(e).webkitLineClamp)));
		if (cut) { const r = n.getBoundingClientRect(); W.cut[k + ': ' + t] = Math.round(r.width); }
	};
	setInterval(() => {
		const card = document.querySelector('#levelup-cards button.card'); if (card && card.offsetParent) card.click();
		const b = document.getElementById('banner'), bt = b && !b.hidden ? b.innerText.replace(/\s+/g, ' ') : '';
		if (bt) seen('баннер', b);
		for (const t of document.querySelectorAll('#toasts > *')) seen('тост', t);
		const tt = [...document.querySelectorAll('#toasts > *')].map((n) => n.innerText.replace(/\s+/g, ' ')).filter((x) => /капкан|Вырв|Цепь|метк/i.test(x));
		const t = game.myTrap();
		const key = `${t ? 1 : 0}|${bt}|${tt.join('/')}`;
		if (key !== lastKey) { lastKey = key; W.tl.push([Date.now(), t ? 'пойман' : '—', bt, tt]); }
		const dl = document.getElementById('hud-boss-dawn'), line = dl && !dl.hidden ? dl.innerText : '';
		if (line !== lastLine) { lastLine = line; W.dawnLine.push([Date.now(), line]); }
	}, 50);
});
const st = (p) => p.evaluate(() => { const g = window.__nh.game, q = (id) => document.getElementById(id);
	return { time: q('hud-time').innerText, boss: q('hud-boss-name')?.innerText.replace(/\s+/g, ' '), trap: !!g.myTrap(), dawn: g.dawnOf(g.me),
		line: q('hud-boss-dawn')?.hidden ? null : q('hud-boss-dawn')?.innerText,
		banner: q('banner') && !q('banner').hidden ? q('banner').innerText.replace(/\s+/g, ' ') : null,
		toasts: [...document.querySelectorAll('#toasts > *')].map((n) => n.innerText.replace(/\s+/g, ' ')) }; });
// The HUD line, the boss name with its phase, what they cross (role p. 10: transforms reported).
const hud = (p) => p.evaluate(() => {
	const q = (id) => document.getElementById(id);
	const box = (e) => { if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return r.width && r.height ? { x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), tf: getComputedStyle(e).transform } : null; };
	const line = q('hud-boss-dawn'), name = q('hud-boss-name'), title = q('hud-boss-title'), phase = q('hud-boss-phase');
	const L = line && !line.hidden ? box(line) : null, others = {};
	const cand = ['hud-boss-bar', 'hud-boss-name', 'hud-time', 'hud-support', 'hud-syn', 'hud-allies', 'hud-pause', 'hud-peak', 'chat-toggle', 'banner', 'hud-marks', 'hud-dash', 'hud-item'];
	const all = [...cand.map((id) => [id, q(id) ?? document.querySelector('.' + id)]), ['snd', document.querySelector('.snd')], ['netinfo', document.querySelector('.netinfo')],
		...[...document.querySelectorAll('.hud-left > *')].map((n, i) => ['left' + i + ':' + (n.id || n.className), n]), ...[...document.querySelectorAll('#toasts > *')].map((n, i) => ['toast' + i, n])];
	for (const [k, e] of all) { const b = box(e); if (!b || !L) continue; const ix = Math.min(L.r, b.r) - Math.max(L.x, b.x), iy = Math.min(L.b, b.b) - Math.max(L.y, b.y); if (ix > 1 && iy > 1) others[k] = { ...b, ix: Math.round(ix), iy: Math.round(iy) }; }
	const ph = box(phase), nm = box(name);
	return {
		line: L ? { text: line.innerText, box: L, sw: line.scrollWidth, cw: line.clientWidth, cut: line.scrollWidth > line.clientWidth + 1, crosses: others } : null,
		name: name?.innerText.replace(/\s+/g, ' '), title: title ? { text: title.innerText, cut: title.scrollWidth > title.clientWidth + 1 } : null,
		phase: phase && !phase.hidden ? { text: phase.innerText, box: ph, inside: !!(ph && nm && ph.x >= nm.x - 1 && ph.r <= nm.r + 1), clipped: phase.scrollWidth > phase.clientWidth + 1 } : null,
		vw: innerWidth, vh: innerHeight,
	};
});
// Where my hero is on the screen (CSS px) — for a zoomed frame of the pips, the name and the trap's caption.
const heroAt = (p) => p.evaluate(() => { const { game, renderer } = window.__nh, w = game.playerPos(game.me, {}); if (!w) return null; const s = renderer.toScreen(w.x, w.y, {}); return { x: Math.round(s.x), y: Math.round(s.y) }; });
const zoom = async (p, file) => {
	const h = await heroAt(p); if (!h) return;
	const { width, height } = p.viewportSize();
	const x = Math.max(0, Math.min(width - 200, h.x - 100)), y = Math.max(0, Math.min(height - 150, h.y - 110));
	await p.screenshot({ path: path.join(OUT, 'shots', file + '.png'), clip: { x, y, width: 200, height: 150 } }).catch(() => {});
};
const until = async (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false);
const step = async (name, pages, extra = {}) => { const s = { name, at: Date.now(), ...extra, pages: {} }; for (const p of pages) s.pages[`${p.tagName} ${p.view}`] = await st(p); facts.steps.push(s); console.log(name, JSON.stringify(s).slice(0, 300)); };
const snap = async (pages, id) => { for (const p of pages) { await shot(p, `${TAG}-${id}-${p.tagName}-${p.view}`); await zoom(p, `${TAG}-${id}-${p.tagName}-${p.view}-zoom`); } };
// Taps exactly on the drawn arrows (render.js drawTugZones: ◀ at (w/6, h/2), ▶ at (5w/6, h/2)); A/D on desktop.
async function tug(p, n = 20) {
	const { width, height } = p.viewportSize(), touch = p.view !== 'desk', pts = [[Math.round(width / 6), Math.round(height / 2)], [Math.round(width * 5 / 6), Math.round(height / 2)]];
	const hit = touch ? await p.evaluate((pts) => pts.map(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? (e.id || e.tagName.toLowerCase() + '.' + [...e.classList].join('.')) : null; }), pts) : null;
	let i = 0;
	for (; i < n; i++) {
		if (!(await p.evaluate(() => !!window.__nh.game.myTrap()))) break;
		const left = i % 2 === 0;
		if (!touch) { const key = left ? 'a' : 'd'; await p.keyboard.down(key); await wait(60); await p.keyboard.up(key); }
		else await p.touchscreen.tap(...pts[left ? 0 : 1]);
		await wait(110);
	}
	return { presses: i, at: pts, hit };
}
const srvTrap = (n, after) => S.log().filter((l) => l.k === 'trap' && l.n === n && l.how !== 'caught' && l.at >= after);
// After the server's release: when did the page's banner lose «Капкан!» (ms from the server event)?
async function bannerAfter(p, release) {
	await wait(1800);
	const tl = await p.evaluate(() => window.__ptW.tl);
	const gone = tl.find((r) => r[0] >= release.at - 200 && !/Капкан/.test(r[2]));
	const lastOn = [...tl].reverse().find((r) => /Капкан/.test(r[2]));
	return { how: release.how, srvAt: release.at, bannerGoneMs: gone ? gone[0] - release.at : null, lastBannerRow: lastOn, after: tl.filter((r) => r[0] >= release.at - 300).slice(0, 6) };
}
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: process.env.MODE || 'night' });
	for (const p of pages) await watch(p);
	for (const n of names) S.cmd(['god', n, 1]);
	await wait(1500);
	S.cmd(['finale']);
	const A = pages[0];
	// The Lord's bar (and the mark's line in it) is shown only while he is on the field: wait for the bar itself.
	await until(A, () => !document.getElementById('hud-boss').hidden && /Владыка/.test(document.getElementById('hud-boss-name')?.innerText || ''), null, 60000);
	// A slowing weapon: the support line «Контроль, с» in the left column (the drawn ◀ on 568×320 stood on it in v48).
	for (const n of names) S.cmd(['build', n, 'whip:3,frost:3,bolt:3']);
	for (let i = 0; i < 6 && !(await until(A, () => /фаза 2/.test(document.getElementById('hud-boss-name')?.innerText || ''), null, 1000)); i++) S.cmd(['lordcut', 0.6]);
	await step('phase2', pages);
	for (const p of pages) facts.hud.push({ step: 'phase2-nodawn', page: `${p.tagName} ${p.view}`, ...(await hud(p)) });

	// 1. Marks given by the stand (the game's own dawnMark, its fx and toast): 1, then 2, then 3 stacks; measured at once.
	S.cmd(['traptargets', '0,0,0'], ['beats', 'bow']);
	for (const k of [1, 2, 3]) {
		for (const n of names) S.cmd(['dawn', n, 1]);
		await wait(350);
		await Promise.all(pages.map(async (p) => facts.hud.push({ step: 'dawn' + k, page: `${p.tagName} ${p.view}`, ...(await hud(p)) })));
	}
	S.cmd(['clear']); await wait(250);
	await snap(pages, '2-dawn3');
	await step('dawn3', pages);
	// A refresh at the cap: no new toast, the seconds renew.
	for (const n of names) S.cmd(['dawn', n, 1]); await wait(350); await step('refresh-at-cap', pages);

	// 2. Caught with the mark on, each way out, all pages at once (the run's clock is short: the finale ends at dawn).
	const hows = ['rust', 'escaped', 'down', ...(pages.length > 1 ? ['freed'] : [])];
	for (const how of hows) {
		const t0 = Date.now();
		// «freed»: every second hero is caught, the hero before him walks up.
		// «down» goes one hero at a time in its own pass below: all of them down at once is a wipe and ends the run.
		if (how === 'down') continue;
		const caughtNames = how === 'freed' ? names.filter((_, i) => i % 2 === 1) : names;
		for (const me of caughtNames) S.cmd(['dawn', me, 1], ['trapnow', me]);
		await Promise.all(pages.map(async (p, i) => {
			const me = names[i];
			if (!caughtNames.includes(me)) return;
			if (!(await until(p, () => !!window.__nh.game.myTrap(), null, 4000))) { facts.traps.push({ page: `${me} ${p.view}`, how, error: 'not caught' }); return; }
			let t = null;
			if (how === 'rust') { S.cmd(['clear']); await wait(300); await shot(p, `${TAG}-4-caught-${me}-${p.view}`); await zoom(p, `${TAG}-4-caught-${me}-${p.view}-zoom`); }
			if (how === 'escaped') t = await tug(p, 30);
			if (how === 'down') { await wait(600); S.cmd(['god', me, 0], ['down', me]); }
			if (how === 'freed') { await wait(600); S.cmd(['moveto', names[i - 1], me]); }
			await until(p, () => !window.__nh.game.myTrap(), null, 6000);
			const rel = srvTrap(me, t0)[0];
			const r = rel ? await bannerAfter(p, rel) : { how, error: 'no server release' };
			facts.traps.push({ page: `${me} ${p.view}`, want: how, tug: t, ...r });
			console.log('trap', me, p.view, how, JSON.stringify(r).slice(0, 200));
		}));
		if (how === 'freed') for (const [i, n] of names.entries()) if (i) S.cmd(['pos', n, `${i * 150},0`]);
		await wait(600);
	}

	for (const [i, p] of pages.entries()) {
		const me = names[i], t0 = Date.now();
		S.cmd(['dawn', me, 1], ['trapnow', me]);
		if (!(await until(p, () => !!window.__nh.game.myTrap(), null, 4000))) { facts.traps.push({ page: `${me} ${p.view}`, how: 'down', error: 'not caught' }); continue; }
		await wait(600); S.cmd(['god', me, 0], ['down', me]);
		await until(p, () => !window.__nh.game.myTrap(), null, 6000);
		const rel = srvTrap(me, t0)[0];
		const r = rel ? await bannerAfter(p, rel) : { how: 'down', error: 'no server release' };
		facts.traps.push({ page: `${me} ${p.view}`, want: 'down', ...r });
		console.log('trap', me, p.view, 'down', JSON.stringify(r).slice(0, 200));
		S.cmd(['up', me], ['god', me, 1]); await wait(800);
	}

	// 3. A reconnect with the mark on: reload every page; the first frames of the line under the bar.
	for (const n of names) S.cmd(['dawn', n, 3]);
	await wait(400);
	for (const [i, p] of pages.entries()) {
		S.cmd(['dawn', names[i], 3]); await wait(300);
		const before = await st(p);
		const t0 = Date.now();
		await p.reload();
		await p.waitForFunction(() => window.__nh?.game?.me !== undefined && !!document.getElementById('hud-boss-dawn'), null, { timeout: 20000 }).catch(() => {});
		const frames = await p.evaluate(() => new Promise((res) => {
			const out = [], t0 = performance.now();
			const f = () => { const d = document.getElementById('hud-boss-dawn'); out.push([Math.round(performance.now() - t0), d && !d.hidden ? d.innerText : null, window.__nh.game.dawnOf(window.__nh.game.me), document.getElementById('hud-time')?.innerText]); if (performance.now() - t0 < 2500) requestAnimationFrame(f); else res(out); };
			f();
		}));
		await watch(p);
		const firstLine = frames.find((f) => f[1]);
		facts.reconnect.push({ page: `${names[i]} ${p.view}`, before: before.line, beforeTime: before.time, msToLoad: Date.now() - t0, firstFrame: frames[0], firstLine, distinct: [...new Set(frames.map((f) => f[1]))].slice(0, 8) });
		await shot(p, `${TAG}-5-reconnect-${names[i]}-${p.view}`); await zoom(p, `${TAG}-5-reconnect-${names[i]}-${p.view}-zoom`);
		console.log('reconnect', names[i], JSON.stringify(facts.reconnect.at(-1)).slice(0, 300));
	}
	for (const p of pages) facts[`${p.tagName} ${p.view}`] = await p.evaluate(() => window.__ptW);
	facts.server = S.log().filter((l) => ['trap', 'dawn'].includes(l.k));
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 8)));
} catch (e) { console.log('RUN ERROR', e.stack); facts.server = S.log().filter((l) => ['trap', 'dawn'].includes(l.k)); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
