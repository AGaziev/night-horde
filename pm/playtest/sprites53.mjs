// v53 (#123, #122): pickups and gems on the map, Трубач and Щитоносец — on the real client, full and lite effects.
// 1. Eight pickups (dew, magnet, rage, cracker, slowtime, feather, chest, star) in a ring of R px around the first hero,
//    gems of the four tiers inside it; shots 0.4 s apart (animation), sprites loaded or the vector stand-in.
// 2. Трубачи and Щитоносцы (tough) around the hero: every 150 ms for 6 s — each Трубач's windup flag and the sprite frame
//    the renderer picks (attackFrame vs walkFrame), each Щитоносец's guarded angle vs the side its sprite is drawn
//    (flip = cos(a) < 0), and how far the guarded front is from horizontal. Works on v52 (the sprites there are older).
// VIEWS=desk,p320 PORT=… TAG=sp53 [LITE=1] node pm/playtest/sprites53.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'sp53', VIEWS = (process.env.VIEWS || 'desk,p320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'];
const issues = [], out = {};
const S = await stand(TAG, +(process.env.PORT || 38241));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	await room(pages, { heroes: ['Страж', 'Ведьма'], mode: 'lunch' });
	const ns = names.slice(0, pages.length);
	for (const n of ns) S.cmd(['god', n, 1], ['build', n, 'ward:1']);
	if (process.env.LITE) for (const p of pages) await p.evaluate(() => { const r = document.querySelector('input[name="vfx-effects"][value="lite"]'); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } });
	await wait(1500);
	// Other heroes away, so the first hero's ring is clean.
	for (const n of ns.slice(1)) S.cmd(['pos', n, '900,0']);
	S.cmd(['clear']); await wait(300);
	S.cmd(['drop', 'dew,magnet,rage,cracker,slowtime,feather,chest,star', 150], ['gems', '0,1,2,3,0,1,2,3', 75]);
	await wait(700);
	out.loaded = await pages[0].evaluate(() => { const s = window.__nh.renderer.sprites; return Object.fromEntries(['gems', 'item_dew', 'item_magnet', 'item_rage', 'item_cracker', 'item_slowtime', 'item_feather', 'item_chest', 'item_star', 'sniper', 'shield'].map((k) => { const x = s?.get?.(k); return [k, x ? { frames: x.frames ?? x.n ?? null, w: x.img?.width ?? x.width ?? null } : null]; })); });
	out.lite = await pages[0].evaluate(() => window.__nh.renderer.lite ?? null);
	for (let k = 0; k < 3; k++) { S.cmd(['clear']); await wait(120); for (const p of pages) await shot(p, `${TAG}-items-${k}-${p.view}`); await wait(400); }
	// Bugler and Shieldbearer.
	S.cmd(['clear']); await wait(300);
	S.cmd(['spawn', 'sniper:4:1e7', 380], ['spawn', 'shield:8:1e7', 170]);
	for (const p of pages) await p.evaluate(async () => { const C = await import('/shared/content.js'); window.__ptTypes = { sniper: C.ENEMY_TYPES.indexOf('sniper'), shield: C.ENEMY_TYPES.indexOf('shield') }; window.__ptST = C.ST.windup; window.__ptSS = C.SHIELD_SHIFT; window.__ptSD = C.SHIELD_DIRS; });
	const samples = [];
	for (let k = 0; k < 40; k++) {
		await wait(150);
		const smp = await pages[0].evaluate(() => {
			const R = window.__nh.renderer, { ENEMY_TYPES } = R.constructor.__ct ?? {};
			const types = window.__ptTypes; if (!types) return null;
			const res = { sn: [], sh: [] };
			const STW = window.__ptST;
			for (const [ty, key] of [[types.sniper, 'sn'], [types.shield, 'sh']]) {
				const n = R.ecount[ty];
				for (let i = 0; i < Math.min(n, 12); i++) {
					const st = R.est[ty][i];
					if (key === 'sn') res.sn.push({ wind: (st & STW) !== 0 });
					else { const a = (((st >> window.__ptSS) & (window.__ptSD - 1)) / window.__ptSD) * 360; res.sh.push({ a: Math.round(a), flipLeft: Math.cos(a * Math.PI / 180) < 0, offH: Math.round(Math.min(Math.abs(a % 180), 180 - Math.abs(a % 180))) }); }
				}
			}
			return res;
		}).catch((e) => ({ err: e.message }));
		samples.push(smp);
		if (k === 0 || k === 12 || k === 25) for (const p of pages) await shot(p, `${TAG}-specials-${k}-${p.view}`);
	}
	out.samples = samples.filter(Boolean).slice(0, 3);
	const sn = samples.flatMap((x) => x?.sn ?? []), sh = samples.flatMap((x) => x?.sh ?? []);
	out.summary = { snSamples: sn.length, snWind: sn.filter((x) => x.wind).length, shSamples: sh.length, shOffH45: sh.filter((x) => x.offH > 45).length, shOffH67: sh.filter((x) => x.offH >= 67).length, angles: [...new Set(sh.map((x) => x.a))].sort((a, b) => a - b) };
	console.log(JSON.stringify(out.summary), JSON.stringify(out.loaded), out.lite);
	out.issues = issues;
} catch (e) { console.log('ERROR', e.stack); out.error = e.message; }
finally { fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ out, issues }, null, 1)); await S.stop(); await browser.close(); }
