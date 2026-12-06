// v47: the support hint (#267) by a tap on the line's text on every phone screen, while the bot plays and picks.
// The anchor gives «Контроль, с»; a scene waits for the level-up to close before each tap.
// . pm/playtest/env.sh; VIEWS=land,land667,land320,p320 PORT=35771 node pm/playtest/hint47.mjs
// «Слаженность»: HINT=hud-syn BUILD=whip:5,lightning:5,bolt:5 (duos in the party)
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'hn47', VIEWS = (process.env.VIEWS || 'land,land667,land320,p320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'].slice(0, VIEWS.length), heroes = ['Звонарь', 'Страж', 'Ведьма', 'Кузнец'];
const HINT = process.env.HINT || 'hud-support', BUILD = process.env.BUILD || '';
const issues = [], facts = {};
const fact = (k, v) => { (facts[k] ??= []).push(v); console.log(k, JSON.stringify(v).slice(0, 600)); };
const S = await stand(TAG, +(process.env.PORT || 35771));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const tapSupport = async (p, id = HINT) => {
	const at = await p.evaluate((id) => {
		const b = document.getElementById(id); if (!b || b.hidden || !b.getClientRects().length) return null;
		const g = document.createRange(); g.selectNodeContents(b); const r = g.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
		const t = document.elementFromPoint(x, y); return { x, y, top: t?.id || t?.className, onBtn: b.contains(t), text: b.innerText };
	}, id);
	if (!at) return 'строки поддержки нет';
	await p.touchscreen.tap(at.x, at.y);
	await wait(500);
	const r = await p.evaluate((id) => {
		const b = document.getElementById(id), tip = document.getElementById(id + '-tip');
		const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length;
		const box = (e) => vis(e) ? (({ left, top, right, bottom }) => [left, top, right, bottom].map(Math.round))(e.getBoundingClientRect()) : null;
		const tb = box(tip);
		const under = tb ? [...document.querySelectorAll('#snd-toggle, #snd-more, #hud-marks button, #hud-dash, #hud-item, .chat-toggle, #hud-pause, #hud-boss, .hud-center, .fx-minimap')].filter((e) => vis(e))
			.map((e) => [e.id || e.className.split(' ')[0], box(e)]).filter(([, q]) => q && tb[0] < q[2] && tb[2] > q[0] && tb[1] < q[3] && tb[3] > q[1]) : null;
		return { expanded: b.getAttribute('aria-expanded'), tip: tb, tight: tip.classList.contains('tight'), inView: tb ? tb[0] >= 0 && tb[2] <= innerWidth && tb[1] >= 0 && tb[3] <= innerHeight : null, under };
	}, id);
	return { ...at, ...r };
};
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1], ['relic', n, 'anchor']);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 50 + i });
	await wait(4000);
	if (BUILD) for (const n of names) S.cmd(['build', n, BUILD]);
	await wait(1500);
	for (let round = 0; round < 3; round++) {
		for (const p of pages) await p.evaluate(() => { const b = document.getElementById('hud-item'); if (b && !b.disabled) b.click(); });
		await wait(5000);
		for (const p of pages) {
			for (let k = 0; k < 40 && await p.evaluate(() => !document.getElementById('levelup').hidden); k++) await wait(250);
			const r = await tapSupport(p);
			fact(`hint ${p.view}`, r);
			if (r?.tip || round === 0) await shot(p, `${TAG}-${round}-${p.view}`);
			if (r?.expanded === 'true') { await p.touchscreen.tap(r.x, r.y); await wait(300); }
		}
	}
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
