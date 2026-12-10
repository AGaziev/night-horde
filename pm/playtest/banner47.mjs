// v47: the big banner (#banner) and the toasts (#toasts) vs the HUD (left column, centre lines, boss bar, allies, pause,
// sound and command buttons) on every phone screen with a full column, at rest (role pp. 10, 17, 18). A MutationObserver
// keeps the banner queue (every text with its life in ms) for the 5 s collision table (p. 23).
// . pm/playtest/env.sh; VIEWS=p390,p320,land,land320,land667 PORT=35711 node pm/playtest/banner47.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, wait, shot, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'b47', VIEWS = (process.env.VIEWS || 'p390,p320,land,land320,land667').split(',');
const MODE = process.env.MODE || 'lunch', MAX_S = +(process.env.MAX_S || 110);
const names = ['Анна', 'Боб', 'Вера', 'Гоша', 'Дина'].slice(0, VIEWS.length), heroes = ['Звонарь', 'Кузнец', 'Страж', 'Ведьма', 'Следопыт'];
const issues = [], out = [], toasts = [];
const S = await stand(TAG, +(process.env.PORT || 35711));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const measure = (p, sel) => p.evaluate((sel) => {
	const vis = (e) => e && !e.closest('[hidden]') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
	const content = (e) => { const g = document.createRange(); g.selectNodeContents(e); const b = e.firstChild ? g.getBoundingClientRect() : e.getBoundingClientRect(); return b; };
	const R = (b) => [b.left, b.top, b.right, b.bottom].map(Math.round);
	const els = sel === '#banner' ? [document.getElementById('banner')] : [...document.querySelectorAll('#toasts > *')];
	const shown = els.filter(vis);
	if (!shown.length) return null;
	const rows = [...document.querySelectorAll('.hud-left > *, #hud-support, #hud-boss, .hud-center > *, .hud-challenge > *')].filter(vis)
		.map((e) => ({ id: e.id || e.className.split(' ')[0], txt: e.innerText.replace(/\s+/g, ' ').slice(0, 30), box: R(content(e)) }))
		.concat([...document.querySelectorAll('#snd, #hud-marks button, #hud-dash, #hud-item, .chat-toggle, #hud-allies, #hud-pause')].filter(vis)
			.map((e) => ({ id: e.id || e.className.split(' ')[0], txt: (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 20), box: R(e.getBoundingClientRect()) })));
	return shown.map((B) => {
		const bb = R(content(B)), cs = getComputedStyle(B);
		const hits = rows.filter((r) => r.box[0] < bb[2] - 1 && r.box[2] > bb[0] + 1 && r.box[1] < bb[3] - 1 && r.box[3] > bb[1] + 1).map((r) => [r.id, r.txt, r.box]);
		return { vw: innerWidth, vh: innerHeight, text: B.innerText.replace(/\s+/g, ' '), box: bb, outer: R(B.getBoundingClientRect()), clip: B.scrollWidth > B.clientWidth + 1 || B.scrollHeight > B.clientHeight + 1,
			opacity: cs.opacity, tf: cs.transform, hits, time: document.getElementById('hud-time')?.innerText };
	});
}, sel);
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: heroes.slice(0, pages.length), mode: MODE });
	for (const p of pages) await p.evaluate(() => {
		window.__bq = []; const B = document.getElementById('banner'); let cur = null;
		const tick = () => { const t = B.hidden || getComputedStyle(B).opacity === '0' ? '' : B.innerText.replace(/\s+/g, ' ');
			if (t !== (cur?.text ?? '')) { if (cur) cur.life = performance.now() - cur.at; cur = t ? { text: t, at: performance.now(), clock: document.getElementById('hud-time')?.innerText } : null; if (cur) window.__bq.push(cur); } };
		new MutationObserver(tick).observe(B, { attributes: true, childList: true, subtree: true, characterData: true }); setInterval(tick, 100);
	});
	for (const n of names) S.cmd(['god', n, 1]);
	for (const [i, p] of pages.entries()) await bot(p, { seed: 90 + i });
	await wait(3000);
	S.cmd(['finale']);
	await wait(600);
	for (const n of names) {
		S.cmd(['build', n, 'whip:5,bolt:5,knives:5,aura:5,lightning:5,frost:5']);
		for (const id of ['mail', 'luck', 'clover', 'ember', 'counterweight', 'frostcore']) S.cmd(['passive', n, id + ':5']);
		S.cmd(['embers', n, 'ember_dmg:3,ember_cd:2,ember_hp:1']);
	}
	const seen = new Set();
	const t0 = Date.now();
	while ((Date.now() - t0) / 1000 < MAX_S) {
		await wait(350);
		for (const n of names.slice(1)) S.cmd(['moveto', n, names[0]]);
		for (const p of pages) for (const sel of ['#banner', '#toasts']) {
			const ms = await measure(p, sel).catch(() => null);
			for (const m of ms || []) {
				const key = sel + p.view + m.text;
				if (seen.has(key)) continue;
				seen.add(key);
				setTimeout(async () => {
					const r = (await measure(p, sel).catch(() => null))?.find((x) => x.text === m.text);
					if (!r) return;
					(sel === '#banner' ? out : toasts).push({ view: p.view, ...r });
					if (r.hits.length || sel === '#banner') await shot(p, `${TAG}-${sel === '#banner' ? 'ban' : 'toast'}-${p.view}-${out.length + toasts.length}`);
				}, 1000);
			}
		}
		if (await pages[0].evaluate(() => !document.getElementById('screen-over').hidden)) break;
	}
	await wait(1500);
	const queue = {};
	for (const p of pages) queue[p.view] = await p.evaluate(() => window.__bq.map((b) => ({ text: b.text, clock: b.clock, life: Math.round(b.life ?? -1) })));
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, out, toasts, queue }, null, 1));
	for (const o of out) console.log('BANNER', o.view, o.time, o.text, o.box, o.clip ? 'CLIP' : '', o.tf, JSON.stringify(o.hits));
	for (const o of toasts.filter((t) => t.hits.length)) console.log('TOAST', o.view, o.time, o.text, o.box, o.tf, JSON.stringify(o.hits));
	console.log('issues', issues.length);
} catch (e) { console.log('RUN ERROR', e.stack); }
finally { await S.stop(); await browser.close(); }
