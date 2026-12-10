// v53 (#121): weapon and artifact atlas icons in every place they are drawn (role p. 16): lobby hero card, «Книга связок»,
// HUD 6/6 + 6/6, level-up cards — weapon, artifact, duo (parts), evolution (weapon + artifact), разгон, кузня, Алтарь
// (swap), «Кузня удачи» result. Real server cards where the game makes them (stand `offer`, `swap`, `grant`, `forgepool`);
// разгон and кузня cards through ui.showOffer (client layout only). For each scene: every visible .px-atlas (size, atlas
// loaded, which cell its background-position points at) and every weapon/artifact icon box still drawn as a font symbol.
// Also: are the 36 cells of icons.png all different (canvas hash). VIEWS=desk,p390x3,p320,land320 PORT=… TAG=ic53
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, shot, wait, OUT, VIEW, pickHero, setMode } from './lib.mjs';
VIEW.p390x3 = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }; // iPhone 12–15: DPR 3
const TAG = process.env.TAG || 'ic53', VIEWS = (process.env.VIEWS || 'desk,p390x3,p320,land320').split(',');
const names = ['Анна', 'Боб', 'Вера', 'Гоша'];
const issues = [], out = { scenes: [] };
const S = await stand(TAG, +(process.env.PORT || 38231));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const measure = (p, scope) => p.evaluate(async (scope) => {
	const { ICON_ORDER } = await import('/shared/icon-atlas.js');
	const vis = (n) => { const r = n.getBoundingClientRect(); if (!r.width || !r.height) return false; for (let e = n; e; e = e.parentElement) { if (e.hidden) return false; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; } return true; };
	const root = document.querySelector(scope) ?? document.body;
	const pics = [...root.querySelectorAll('.px-atlas')].filter(vis).map((n) => {
		const r = n.getBoundingClientRect(), s = getComputedStyle(n);
		const pos = parseFloat(s.backgroundPositionX), cell = Math.round(pos / 100 * (ICON_ORDER.length - 1));
		return { sym: n.ariaLabel, key: ICON_ORDER[cell], w: +r.width.toFixed(1), h: +r.height.toFixed(1), bg: /icons\.png/.test(s.backgroundImage), font: s.fontSize, where: n.closest('[id]')?.id ?? '', cls: n.parentElement.className };
	});
	// Weapon / artifact boxes still drawn with a font symbol: .card-icon, .duo-part, .hud-icon in the weapon/artifact rows.
	const sym = [];
	for (const n of root.querySelectorAll('#levelup-cards .card-icon, #levelup-cards .duo-part, #hud-weapons .hud-icon, #hud-passives .hud-icon')) {
		if (!vis(n) || n.querySelector('.px-atlas, .px-icon, img')) continue;
		const t = [...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join('').trim();
		if (t) sym.push({ text: t, cls: n.className, card: n.closest('.card')?.querySelector('.card-name')?.textContent ?? null, title: (n.title || '').slice(0, 40) });
	}
	return { ready: document.documentElement.classList.contains('icons-ready'), pics, sym, wide: document.documentElement.scrollWidth > innerWidth };
}, scope);
async function scene(name, pages, scope = 'body') {
	await wait(900);
	for (const p of pages) {
		const m = await measure(p, scope);
		out.scenes.push({ scene: name, view: p.view, ...m });
		await shot(p, `${TAG}-${name}-${p.view}`);
		const bad = m.pics.filter((x) => !x.bg || ![16, 32].includes(x.w) || x.w !== x.h || x.font !== '0px');
		console.log(name, p.view, 'ready', m.ready, 'pics', m.pics.length, 'bad', bad.length, 'symbols', JSON.stringify(m.sym).slice(0, 300));
	}
}
try {
	const pages = [];
	for (let i = 0; i < VIEWS.length; i++) pages.push(await client(browser, S.url, names[i], VIEWS[i], issues, TAG));
	// Cells of the atlas: all different?
	out.cells = await pages[0].evaluate(async () => {
		const img = new Image(); img.src = '/sprites/icons.png'; await img.decode();
		const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
		const hashes = []; for (let i = 0; i < img.width / 32; i++) { const d = g.getImageData(i * 32, 0, 32, 32).data; let h = 0; for (let k = 0; k < d.length; k++) h = (h * 31 + d[k]) >>> 0; hashes.push(h); }
		return { w: img.width, h: img.height, cells: hashes.length, unique: new Set(hashes).size };
	});
	console.log('cells', JSON.stringify(out.cells));
	// Lobby: hero cards, then «Книга связок» opened.
	const [A] = pages;
	await A.locator('#menu-create').click();
	await A.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code = (await A.textContent('#lobby-code')).trim();
	for (const p of pages.slice(1)) { await p.fill('#menu-code', code); await p.click('#menu-join'); await p.waitForFunction(() => !document.getElementById('screen-lobby').hidden); }
	for (const p of pages) await p.locator('#lobby-heroes').scrollIntoViewIfNeeded();
	await scene('lobby', pages, '#screen-lobby');
	for (const p of pages) await p.evaluate(() => { const d = document.getElementById('duo-book'); d.open = true; d.scrollIntoView(); });
	await scene('book', pages, '#duo-book');
	for (const p of pages) await p.evaluate(() => { document.getElementById('duo-book').open = false; });
	await setMode(A, 'lunch');
	for (const p of pages.slice(1)) await p.locator('#lobby-ready').click().catch(() => {});
	await A.waitForTimeout(400); await A.locator('#lobby-start').click();
	for (const p of pages) await p.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 20000 });
	const ns = names.slice(0, pages.length);
	for (const n of ns) { S.cmd(['god', n, 1], ['build', n, 'whip:5,sickle:5,traps:5,spear:3,lightning:2,prism:1']); for (const x of ['might:1', 'haste:2', 'lens:3', 'luck:4', 'clover:5', 'coil:1']) S.cmd(['passive', n, x]); }
	await wait(1500); S.cmd(['clear']);
	await scene('hud', pages, '#hud');
	for (const n of ns) S.cmd(['offer', n, 'w:bolt,frostcore,evo:crescent']);
	await scene('cards-weapon-artifact-evo', pages, '#levelup');
	for (const p of pages) await p.evaluate(() => document.querySelector('#levelup-cards button.card')?.click()); // take Полумесяц (whip → evolution)
	await wait(800);
	for (const n of ns) S.cmd(['passive', n, 'might:0'], ['grant', n]); // sickle 5 + traps 5 → «Ночной ловчий» card leads
	await scene('cards-duo', pages, '#levelup');
	for (const p of pages) await p.evaluate(() => { const c = [...document.querySelectorAll('#levelup-cards button.card')].find((c) => !c.classList.contains('card-duo')); c?.click(); });
	await wait(800);
	for (const n of ns) S.cmd(['swap', n, 'magnet,area,ember']);
	await scene('altar-swap', pages, '#levelup');
	for (const p of pages) await p.evaluate(() => window.__nh.ui.hideOffer());
	await wait(400);
	// Разгон and кузня: the client's own cards (layout only), as the server sends them.
	for (const p of pages) await p.evaluate(async () => {
		const C = await import('/shared/content.js');
		window.__nh.ui.showOffer({ t: 'lvl', choices: [
			{ kind: 'ovr', id: 'sickle', v: 1, name: C.OVERCLOCKS.sickle[0].name, desc: C.OVERCLOCKS.sickle[0].desc, wName: C.WEAPONS.sickle.name, icon: C.WEAPONS.sickle.icon },
			{ kind: 'ovr', id: 'sickle', v: 2, name: C.OVERCLOCKS.sickle[1].name, desc: C.OVERCLOCKS.sickle[1].desc, wName: C.WEAPONS.sickle.name, icon: C.WEAPONS.sickle.icon },
			{ kind: 'imprint', id: 'lightning', donor: 'flask', carrierName: C.WEAPONS.lightning.name, donorName: C.WEAPONS.flask.name, name: 'Ливень', desc: 'Первый удар Грозы оставляет лужу', icon: C.WEAPONS.lightning.icon },
		], pending: 0, rerolls: 0, bans: 0, skipXp: 0, slots: [6, 6, 6, 6], offerEpoch: Math.random() * 1e9 | 0 });
	});
	await scene('cards-ovr-forge', pages, '#levelup');
	for (const p of pages) await p.evaluate(() => window.__nh.ui.hideOffer());
	// «Кузня удачи»: a real card and its real result (the pool narrowed to Копьё).
	for (const n of ns) S.cmd(['forgepool', n, 'weapon:spear'], ['offer', n, 'forge,lens,coil']);
	await wait(900);
	for (const p of pages) await p.evaluate(() => [...document.querySelectorAll('#levelup-cards button.card')].find((c) => /Кузня удачи/.test(c.textContent))?.click());
	await scene('fortune-result', pages, '#levelup');
	out.issues = issues;
} catch (e) { console.log('ERROR', e.stack); out.error = e.message; }
finally { fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ out, issues }, null, 1)); await S.stop(); await browser.close(); }
