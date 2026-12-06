// v50 on the playtest stand, the worst HUD of a phone (role p. 30): 6/6 weapons with two duo pairs and evolutions, 6/6
// artifacts, embers, two items, «Слаженность», «Контроль», «Блок» and the Lord's bar. Measured: the evolution line under the
// slots (#234), the «Красный туман» pill with its second line, the duo frames and pair numbers on a wrapped slot row (#308),
// the trap's ◀ ▶ where they are drawn (renderer.tugBox; on v49 — w/6, h/2) with elementFromPoint and taps exactly there
// (role p. 27), the trap's caption and chain icon under the hero (#295). Runs on any tag (v49 for the comparison, p. 25–26).
// . pm/playtest/env.sh; VIEWS=land,land320,land667,p320,p375,p390,desk PORT=36521 TAG=h50 node pm/playtest/hud50.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'h50', VIEWS = (process.env.VIEWS || 'land,land320,p320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина', 'Ева', 'Жора'].slice(0, VIEWS.length);
const heroes = ['Страж', 'Ведьма', 'Звонарь', 'Кузнец', 'Следопыт', 'Страж', 'Ведьма'];
// The first hero carries a fused duo («Громовой разрез»): «Слаженность» for the whole team. The rest: two open duo pairs
// (Полярное сияние: aura+frost, Громоотвод: lightning+ward, both 3+3) and two evolutions — the longest «★ Эволюции: …».
const BUILD0 = 'thunderslash:1,aura:3,frost:3,ward:3,knives:3,swarm:1';
const BUILD = process.env.BUILD || 'aura:3,frost:3,lightning:3,ward:3,swarm:1,crescent:1';
const PASSIVES = ['echo', 'might', 'mail', 'luck', 'clover', 'frostcore'];
const issues = [], facts = { hud: [], traps: [], fog: [] };
const S = await stand(TAG, +(process.env.PORT || 36521));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const until = async (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false);

// Every visible HUD box, the new rows, what they cross, what is cut.
const hud = (p) => p.evaluate(() => {
	const vis = (e) => e && !e.hidden && !e.closest('[hidden]') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
	const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
	const name = (e) => e.id || (e.className && String(e.className).split(' ')[0]) || e.tagName.toLowerCase();
	const sel = '.hud-left > *, #hud-support, #hud-boss, .hud-center > *, .hud-right > *, #hud-allies, .hud-challenge > *, #snd, .snd, #chat-toggle, .netinfo, #hud-marks, #hud-dash, #hud-item, #joy, .joy, #hud-down, #banner, .fx-minimap, #toasts > *';
	const nodes = [...new Set(document.querySelectorAll(sel))].filter(vis);
	const boxes = nodes.map((e) => ({ id: name(e), ...R(e) })).filter((b) => b.r > b.x && b.b > b.y);
	const inside = (a, b) => a.x >= b.x && a.r <= b.r && a.y >= b.y && a.b <= b.b;
	const cross = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1;
	const q = (id) => document.getElementById(id);
	const of = (id) => { const e = q(id); if (!vis(e)) return null; const b = R(e);
		return { text: e.innerText.replace(/\s+/g, ' '), ...b, cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, off: b.r > innerWidth || b.b > innerHeight || b.x < 0,
			crosses: boxes.filter((o) => o.id !== id && !inside(o, b) && !inside(b, o) && cross(o, b)).map((o) => `${o.id} [${o.x},${o.y},${o.r},${o.b}]`) }; };
	const icons = [...document.querySelectorAll('#hud-weapons .hud-icon')];
	const rows = new Set(icons.map((n) => n.offsetTop)).size;
	const marks = [...document.querySelectorAll('#hud-weapons .duo-peer-mark')].map((m) => { const b = R(m); return { t: m.textContent, ...b, off: b.x < 0 || b.y < 0, crosses: boxes.filter((o) => o.id !== 'hud-weapons' && cross(o, b)).map((o) => o.id) }; });
	return { vw: innerWidth, vh: innerHeight, slotRows: rows, peers: document.querySelectorAll('#hud-weapons .duo-peer').length, lines: document.querySelectorAll('#hud-weapons .duo-link').length,
		marks, evo: of('hud-evo'), event: of('hud-event'), support: of('hud-support'), syn: of('hud-syn'), embers: of('hud-embers'), weapons: of('hud-weapons'), passives: of('hud-passives'),
		relics: of('hud-relics'), boss: of('hud-boss'), all: boxes };
});
const heroAt = (p, dy = 0) => p.evaluate((dy) => { const { game, renderer } = window.__nh, w = game.playerPos(game.me, {}); if (!w) return null; const s = renderer.toScreen(w.x, w.y + dy, {}); return { x: Math.round(s.x), y: Math.round(s.y) }; }, dy);
const zoom = async (p, file) => {
	const h = await heroAt(p); if (!h) return;
	const { width, height } = p.viewportSize();
	const x = Math.max(0, Math.min(width - 220, h.x - 110)), y = Math.max(0, Math.min(height - 200, h.y - 90));
	await p.screenshot({ path: path.join(OUT, 'shots', file + '.png'), clip: { x, y, width: 220, height: 200 } }).catch(() => {});
};
// Where ◀ ▶ are drawn: the renderer's own box (v50) or the old fixed points (v49); what is under the glyph centre and its probes.
const arrows = (p) => p.evaluate(() => {
	const { renderer } = window.__nh, T = renderer.tugBox, w = innerWidth, h = innerHeight;
	let pts, size;
	if (T && T.at >= 0) { pts = [[T.lx, T.ly], [T.rx, T.ry]]; size = T.size; } else { pts = [[Math.round(w / 6), Math.round(h / 2)], [Math.round(w * 5 / 6), Math.round(h / 2)]]; size = 44; }
	const id = (e) => e ? (e === renderer.canvas ? 'canvas' : e.id || e.tagName.toLowerCase() + '.' + [...e.classList].join('.')) : null;
	const k = size / 2 - 6, probes = [[0, 0], [-k, -k], [k, -k], [-k, k], [k, k]];
	return { size, src: T && T.at >= 0 ? 'tugBox' : 'w/6', pts: pts.map(([x, y]) => [Math.round(x), Math.round(y)]),
		under: pts.map(([x, y]) => probes.map(([dx, dy]) => id(document.elementFromPoint(x + dx, y + dy)))) };
});
async function tug(p, pts, n = 30) {
	let i = 0;
	for (; i < n; i++) {
		if (!(await p.evaluate(() => !!window.__nh.game.myTrap()))) break;
		const left = i % 2 === 0;
		if (p.view === 'desk') { const key = left ? 'a' : 'd'; await p.keyboard.down(key); await wait(60); await p.keyboard.up(key); }
		else await p.touchscreen.tap(...pts[left ? 0 : 1]);
		await wait(110);
	}
	return i;
}
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'night' });
	for (const p of pages) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
	for (const n of names) S.cmd(['god', n, 1]);
	const build = () => names.forEach((n, i) => {
		S.cmd(['build', n, i ? BUILD : BUILD0]);
		for (const id of PASSIVES) S.cmd(['passive', n, id + ':5']);
		S.cmd(['embers', n, 'ember_dmg:3,ember_cd:2,ember_hp:1'], ['relic', n, 'anchor'], ['relic', n, 'horn']);
	});
	build();
	await wait(4000);
	// 1. «Красный туман» on top of the full column (before the finale: no event during the Lord).
	S.cmd(['event', 'fog']);
	await until(pages[0], () => /туман/i.test(document.getElementById('hud-event')?.innerText || ''), null, 5000);
	await wait(600);
	for (const p of pages) { facts.fog.push({ page: `${p.tagName} ${p.view}`, ...(await hud(p)) }); await shot(p, `${TAG}-1-fog-${p.tagName}-${p.view}`); }
	// 2. The finale: the Lord's bar joins the full column; the build again (the stand's finale gives a mid build).
	S.cmd(['finale'], ['traptargets', '0,0,0']);
	await until(pages[0], () => !document.getElementById('hud-boss').hidden && /Владыка/.test(document.getElementById('hud-boss-name')?.innerText || ''), null, 60000);
	build();
	await wait(1500);
	// «Блок» needs real hits on the ward (the Lord hits for sure) and «Контроль» real slowed enemies: honest for a while,
	// healed every 0.3 s, until every page shows «Блок» (at most 40 s); the fallen are lifted.
	for (const n of names) S.cmd(['god', n, 0]);
	for (let i = 0; i < 130; i++) {
		for (const n of names) S.cmd(['heal', n], ['up', n]);
		await wait(300);
		if (i % 10 === 9 && (await Promise.all(pages.map((p) => p.evaluate(() => /Блок/.test(document.getElementById('hud-support')?.innerText || ''))))).every(Boolean)) break;
	}
	for (const n of names) S.cmd(['god', n, 1], ['up', n], ['heal', n]);
	await wait(1000);
	S.cmd(['clear']); await wait(400);
	for (const p of pages) { facts.hud.push({ page: `${p.tagName} ${p.view}`, ...(await hud(p)) }); await shot(p, `${TAG}-2-full-${p.tagName}-${p.view}`); }
	// 3. Caught, one page at a time: the arrows where drawn, taps exactly there; the caption and the chain under the hero.
	for (const [i, p] of pages.entries()) {
		const me = names[i];
		// a) Caught and left alone: what is drawn and where (the trap rusts in 3 s).
		S.cmd(['dawn', me, 3], ['trapnow', me]);
		if (await until(p, () => !!window.__nh.game.myTrap(), null, 4000)) {
			S.cmd(['clear']); await wait(500);
			const A = await arrows(p), H = await hud(p);
			// Caption «A ⇄ D» / «◀ тапайте ▶» at +62, chain icon at +88 (world px under the hero, v50); on v49 at −62 / −46.
			const cap = { hero: await heroAt(p), cap50: await heroAt(p, 62), chain50: await heroAt(p, 88) };
			cap.under = await p.evaluate(([a, b]) => [a, b].map((pt) => { if (!pt) return null; if (pt.y > innerHeight || pt.y < 0) return 'off-screen'; const e = document.elementFromPoint(pt.x, pt.y); return e ? (e === window.__nh.renderer.canvas ? 'canvas' : e.id || String(e.className)) : 'off-screen'; }), [cap.cap50, cap.chain50]);
			await shot(p, `${TAG}-3-caught-${me}-${p.view}`); await zoom(p, `${TAG}-3-caught-${me}-${p.view}-zoom`);
			facts.traps.push({ page: `${me} ${p.view}`, look: true, arrows: A, cap,
				arrowsCross: H.all.filter((o) => A.pts.some(([x, y]) => Math.min(o.r, x + A.size / 2) - Math.max(o.x, x - A.size / 2) > 1 && Math.min(o.b, y + A.size / 2) - Math.max(o.y, y - A.size / 2) > 1)).map((o) => o.id) });
			await until(p, () => !window.__nh.game.myTrap(), null, 6000);
			await wait(600);
		}
		// b) Caught again: taps right away, exactly on the drawn arrows.
		const t0 = Date.now();
		S.cmd(['trapnow', me]);
		if (!(await until(p, () => !!window.__nh.game.myTrap(), null, 4000))) { facts.traps.push({ page: `${me} ${p.view}`, error: 'not caught' }); continue; }
		await wait(80);
		const A = await arrows(p);
		const presses = await tug(p, A.pts);
		await until(p, () => !window.__nh.game.myTrap(), null, 6000);
		const rel = S.log().filter((l) => l.k === 'trap' && l.n === me && l.how !== 'caught' && l.at >= t0)[0] ?? null;
		facts.traps.push({ page: `${me} ${p.view}`, arrows: A, presses, release: rel && { how: rel.how, secs: rel.secs, msgs: rel.msgs, need: rel.need, done: rel.done } });
		console.log('trap', me, p.view, JSON.stringify(facts.traps.at(-1)).slice(0, 500));
		await wait(500);
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
	for (const h of facts.hud) console.log('hud', h.page, 'rows', h.slotRows, 'peers', h.peers, 'lines', h.lines, 'marks', JSON.stringify(h.marks.map((m) => m.t + (m.crosses.length ? '×' + m.crosses : ''))),
		'evo', JSON.stringify(h.evo && [h.evo.text, h.evo.cut, h.evo.off, h.evo.crosses]), 'support', JSON.stringify(h.support && [h.support.text, h.support.crosses]), 'syn', !!h.syn);
	for (const h of facts.fog) console.log('fog', h.page, JSON.stringify(h.event && [h.event.text, h.event.cut, h.event.off, h.event.crosses]));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 8)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
