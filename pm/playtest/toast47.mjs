// v47: the finale's instruction toasts on every screen at rest, the Lord on screen: how much of each text a player can
// read (box, one line or more, cut with «…»), and how many of two toasts that come together stay. Real texts of the
// finale are shown through the game's own ui.toast() (the stand cannot order the Lord's lines). Runs on any tag.
// . pm/playtest/env.sh; VIEWS=desk,p390,p320,land,land320,land667 PORT=35761 node pm/playtest/toast47.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'tt47', VIEWS = (process.env.VIEWS || 'desk,p390,p320,land,land320,land667').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина', 'Ева'].slice(0, VIEWS.length), heroes = ['Звонарь', 'Страж', 'Ведьма', 'Кузнец', 'Следопыт', 'Звонарь'];
const TEXTS = ['Сердце Владыки открыто — бейте из золотого круга, пока он не взмахнул', 'В островке света помещаются двое — третий гасит свет',
	'Теперь он бросается рывком — уходите с линии', 'Тьма смыкается — арена тесная, держите строй', 'Рассвет близко: добейте Владыку или продержитесь',
	...(process.env.EXTRA ? process.env.EXTRA.split('|') : [])]; // v48: more texts of the tag, e.g. «Капкан»
const issues = [], out = [];
const S = await stand(TAG, +(process.env.PORT || 35761));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const read = (p) => p.evaluate(() => [...document.querySelectorAll('#toasts > *')].filter((e) => getComputedStyle(e).display !== 'none' && e.getClientRects().length).map((e) => {
	const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
	return { text: e.innerText.replace(/\s+/g, ' '), box: [b.left, b.top, b.right, b.bottom].map(Math.round), cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
		ws: cs.whiteSpace, clamp: cs.webkitLineClamp, lines: Math.round(e.clientHeight / parseFloat(cs.lineHeight || 16)) };
}));
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: 'lunch' });
	for (const n of names) S.cmd(['god', n, 1]);
	// v49: DOWN=1 — no bots, so nobody lifts the downed while the toasts are read.
	if (!process.env.DOWN) for (const [i, p] of pages.entries()) await bot(p, { seed: 30 + i });
	await wait(2000);
	S.cmd(['finale']);
	if (process.env.NOTRAP) S.cmd(['traptargets', '0,0,0']); // v49: no «Капкан» toasts of the live fight crowding out the measured one
	await wait(600);
	for (const n of names) {
		S.cmd(['build', n, 'whip:5,bolt:5,knives:5,aura:5,lightning:5,frost:5']);
		for (const id of ['mail', 'luck', 'clover', 'ember', 'counterweight', 'frostcore']) S.cmd(['passive', n, id + ':5']);
		S.cmd(['embers', n, 'ember_dmg:3,ember_cd:2,ember_hp:1']);
	}
	for (const p of pages) await p.waitForFunction(() => !document.getElementById('hud-boss').hidden, null, { timeout: 90000 });
	await wait(9000); // the Lord's own toasts of his entrance are gone
	// v49: DOWN=1 — every hero but the first lies down (the downed panel at the bottom edge), the toasts read from there.
	if (process.env.DOWN) { for (const n of names.slice(1)) S.cmd(['god', n, 0], ['down', n]); await wait(1500); }
	for (const p of pages) await p.evaluate(() => { window.__ptNoPick = true; for (let k = 0; k < 6; k++) if (!document.getElementById('levelup').hidden) document.getElementById('levelup-skip')?.click(); });
	for (const [k, text] of TEXTS.entries()) {
		for (const p of pages) await p.evaluate((t) => { window.__nh.ui.toast(t, 'info'); }, text);
		await wait(1200);
		// v49: every page read at once, then the frames — read one by one, the last pages saw the toast already gone.
		const rs = await Promise.all(pages.map((p) => read(p)));
		for (const [i, p] of pages.entries()) out.push({ view: p.view, k, text, ...(rs[i].find((x) => x.text.startsWith(text.slice(0, 12))) ?? { missing: true }) });
		await Promise.all(pages.map((p) => shot(p, `${TAG}-${k}-${p.view}`)));
		await wait(5000); // the toast is gone before the next one
	}
	// two at once: what stays
	for (const p of pages) await p.evaluate((t) => { window.__nh.ui.toast(t[0], 'info'); window.__nh.ui.toast(t[1], 'info'); }, TEXTS.slice(0, 2));
	await wait(1200);
	const pair = {}, prs = await Promise.all(pages.map((p) => read(p)));
	for (const [i, p] of pages.entries()) pair[p.view] = prs[i];
	await Promise.all(pages.map((p) => shot(p, `${TAG}-pair-${p.view}`)));
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, out, pair }, null, 1));
	for (const o of out) console.log(o.view.padEnd(8), o.k, o.missing ? 'MISS' : o.cut ? 'CUT' : 'ok ', o.box, o.ws, o.clamp, o.text.slice(0, 30));
	for (const [v, l] of Object.entries(pair)) console.log('PAIR', v, l.length, l.map((x) => x.text.slice(0, 20)).join(' | '));
} catch (e) { console.log('RUN ERROR', e.stack); }
finally { await S.stop(); await browser.close(); }
