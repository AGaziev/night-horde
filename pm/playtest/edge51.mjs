// v51 (#311) on the playtest stand: the edge pointers to allies and the Lord against the left HUD (sound buttons, the left
// column, the support line, chat, the command row, the item, «Рывок») — with the worst column (role p. 30): 6/6 weapons
// with a fused duo, 6/6 artifacts, embers, «Слаженность», an item. Two allies are put off-screen at 1200 px and swept round
// the hero every 15° (the second 40° further), then the finale: the Lord off-screen too. Per spot: every visible pointer
// (icon and caption boxes), what it crosses (hard = the left HUD, soft = the Lord's bar, banner, toasts; other pointers),
// off-viewport. Two reads 1.2 s apart (role p. 10): a hard crossing counts only when it is in both.
// Runs on any tag (v50 for the comparison, p. 25–26). FULL=0 — the plain column.
// . pm/playtest/env.sh; VIEWS=land320,p320 PORT=37201 TAG=e51 node pm/playtest/edge51.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'e51', VIEWS = (process.env.VIEWS || 'land320').split(','), FULL = process.env.FULL !== '0';
const issues = [], out = [];
const HARD = '#snd, .snd, .hud-left > *, #hud-support, #chat-toggle, #hud-marks, #hud-item, #hud-dash';
const SOFT = '#hud-boss, #banner, #toasts > *';
const read = (p) => p.evaluate(({ HARD, SOFT }) => {
	const vis = (e) => e && !e.hidden && !e.closest('[hidden]') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none' && +getComputedStyle(e).opacity > 0;
	const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
	const nm = (e) => e.id || String(e.className).split(' ')[0] || e.tagName.toLowerCase();
	const boxes = (sel) => [...new Set(document.querySelectorAll(sel))].filter(vis).map((e) => ({ id: nm(e), tf: getComputedStyle(e).transform, ...R(e) })).filter((b) => b.r - b.x > 1 && b.b - b.y > 1);
	const cross = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1;
	const hard = boxes(HARD), soft = boxes(SOFT);
	const arrows = [...document.querySelectorAll('.fx-arrow')].filter((a) => a.style.display !== 'none' && a.getClientRects().length).map((a) => {
		const icon = R(a.querySelector('polygon') ?? a.firstChild), lab = R(a.lastChild);
		return { kind: a.className.replace('fx-arrow', '').trim(), text: a.lastChild.textContent, icon, lab };
	}).filter((a) => !/caravan|chat/.test(a.kind));
	for (const a of arrows) {
		const parts = [['icon', a.icon], ['lab', a.lab]].filter(([, b]) => b.r > b.x);
		a.hard = parts.flatMap(([k, b]) => hard.filter((o) => cross(o, b)).map((o) => `${k}×${o.id}[${o.x},${o.y},${o.r},${o.b}]${o.tf !== 'none' ? '~tf' : ''}`));
		a.soft = parts.flatMap(([k, b]) => soft.filter((o) => cross(o, b)).map((o) => `${k}×${o.id}`));
		a.off = parts.some(([, b]) => b.x < 0 || b.y < 0 || b.r > innerWidth || b.b > innerHeight);
	}
	for (const a of arrows) a.peer = arrows.filter((o) => o !== a && [a.icon, a.lab].some((b) => [o.icon, o.lab].some((c) => cross(b, c)))).map((o) => o.text);
	return { arrows, support: document.getElementById('hud-support')?.innerText.replace(/\s+/g, ' ') };
}, { HARD, SOFT });
try {
	for (const [vi, view] of VIEWS.entries()) {
		const S = await stand(`${TAG}-${view}`, +(process.env.PORT || 37201) + vi);
		const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
		try {
			const A = await client(browser, S.url, 'Анна', view, issues, TAG), B = await client(browser, S.url, 'Боб', 'desk', issues, TAG), C = await client(browser, S.url, 'Вера', 'desk', issues, TAG);
			await room([A, B, C], { heroes: ['Кузнец', 'Ведьма', 'Звонарь'], mode: 'night' });
			for (const p of [A, B, C]) await p.evaluate(() => setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150));
			for (const n of ['Анна', 'Боб', 'Вера']) S.cmd(['god', n, 1]);
			await wait(1500);
			if (FULL) {
				S.cmd(['build', 'Анна', 'thunderslash:1,aura:3,frost:3,ward:3,knives:3,swarm:1']);
				for (const x of ['echo:3', 'might:3', 'mail:3', 'luck:3', 'clover:3', 'frostcore:3']) S.cmd(['passive', 'Анна', x]);
				S.cmd(['embers', 'Анна', 'ember_dmg:2,ember_cd:1,ember_hp:1'], ['relic', 'Анна', 'horn']);
			}
			await wait(2000);
			const sweep = async (label) => {
				for (let deg = 0; deg < 360; deg += 15) {
					const a = deg * Math.PI / 180, b = (deg + 40) * Math.PI / 180;
					S.cmd(['pos', 'Боб', `${Math.round(1200 * Math.cos(a))},${Math.round(1200 * Math.sin(a))}`], ['pos', 'Вера', `${Math.round(1200 * Math.cos(b))},${Math.round(1200 * Math.sin(b))}`]);
					await wait(700);
					const r1 = await read(A); await wait(1200); const r2 = await read(A);
					const steady = r2.arrows.map((x) => { const y = r1.arrows.find((z) => z.text === x.text); return { ...x, hard: x.hard.filter((h) => y?.hard.includes(h)) }; });
					out.push({ view, label, deg, support: r2.support, arrows: steady });
					if (steady.some((x) => x.hard.length || x.peer.length) || deg % 90 === 0) await shot(A, `${TAG}-${view}-${label}-${deg}`);
				}
			};
			await sweep('run');
			S.cmd(['finale'], ['traptargets', '0,0,0']);
			await A.waitForFunction(() => !document.getElementById('hud-boss').hidden && /Владыка/.test(document.getElementById('hud-boss-name')?.innerText || ''), null, { timeout: 90000 }).catch(() => {});
			await wait(8000);
			// the hero walks off from the Lord (to the ring's edge), so his pointer shows too
			S.cmd(['pos', 'Анна', '-500,300']);
			await sweep('fin');
		} finally { await browser.close(); await S.stop(); }
	}
	const bad = out.flatMap((o) => o.arrows.filter((a) => a.hard.length || a.off).map((a) => ({ view: o.view, label: o.label, deg: o.deg, text: a.text, hard: a.hard, off: a.off, icon: a.icon, lab: a.lab })));
	const peers = out.flatMap((o) => o.arrows.filter((a) => a.peer.length).map((a) => ({ view: o.view, label: o.label, deg: o.deg, text: a.text, peer: a.peer })));
	const soft = out.flatMap((o) => o.arrows.filter((a) => a.soft.length).map((a) => ({ view: o.view, label: o.label, deg: o.deg, text: a.text, soft: a.soft })));
	const seen = out.reduce((n, o) => n + o.arrows.length, 0);
	const lord = out.reduce((n, o) => n + o.arrows.filter((a) => /Владыка/.test(a.text)).length, 0);
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, seen, lord, bad, peers, soft, out }, null, 1));
	console.log('pointers seen', seen, 'lord', lord, 'hard', bad.length, 'peer', peers.length, 'soft', soft.length);
	for (const b of bad) console.log('HARD', b.view, b.label, b.deg, b.text, b.hard.join(' '), b.off ? 'OFF' : '');
	for (const b of peers.slice(0, 20)) console.log('PEER', b.view, b.label, b.deg, b.text, '×', b.peer.join(','));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 6)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, out }, null, 1)); }
