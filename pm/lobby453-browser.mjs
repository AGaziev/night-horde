// #453 «Ночной лагерь»: the lobby of eight players with their things, on 1280×800 and 320×568.
// Real server and eight real clients; the wrapper only dresses the members (hats and things of the shelf) so every
// slot is seen without playing for them. No game code changes.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> [ROOT=<checkout>] [PREFIX=before] REVIEW_OUTPUT=<dir> node pm/lobby453-browser.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(process.env.ROOT || new URL('../', import.meta.url).pathname) + '/';
const out = path.resolve(process.env.REVIEW_OUTPUT || new URL('../qa-evidence/453/', import.meta.url).pathname);
const prefix = process.env.PREFIX || 'after';
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 34453), url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'lobby453-'));
const imp = (p) => JSON.stringify(root + p);
// Who wears what: hats and the shelf of the closeup, so the frame shows every kind of thing.
const DRESS = {
	'Анна': { hat: 'crown', wear: { title: 't_midnight', sign: 's_candle', plate: 'p_iron' } },
	'Боб': { hat: 'halo', wear: { title: 't_sleepy', sign: 's_owl', plate: 'p_stars' } },
	'Вика': { hat: 'feather', wear: { title: 't_coffee', sign: 's_mug', plate: 'p_parchment' } },
	'Гоша': { hat: 'hood', wear: { title: 't_master', sign: 's_raven', plate: 'p_dawn' } },
	'Даша': { hat: null, wear: { title: null, sign: 's_moon', plate: null } },
	'Егор': { hat: 'horns', wear: { title: null, sign: 's_key', plate: null } },
	'Женя': { hat: null, wear: { title: null, sign: 's_lantern', plate: null } },
	'Зоя': { hat: 'banner', wear: null },
};
const wrapper = `const {Room}=await import(${imp('app/server/game.js')});
const rooms=new Map(),add=Room.prototype.addPlayer;
Room.prototype.addPlayer=function(...a){rooms.set(this.code,this);return add.apply(this,a);};
const D=${JSON.stringify(DRESS)};
process.on('message',m=>{const r=rooms.get(m.code);if(r&&m.t==='dress'){for(const x of r.members.values()){const d=D[x.name];if(!d)continue;x.hat=d.hat;if(d.wear)x.wear={...d.wear};}r.sendLobby();}
 process.send({request:m.request});});
await import(${imp('app/server/server.js')});`;
fs.writeFileSync(path.join(runs, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, `server-${prefix}.log`), 'w');
const child = spawn(process.execPath, [path.join(runs, 'server-wrapper.mjs')], { cwd: root, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
const ask = (code, t) => new Promise((resolve) => {
	const id = ++request, l = (m) => { if (m.request === id) { child.off('message', l); resolve(m); } };
	child.on('message', l); child.send({ request: id, code, t });
});
const NAMES = Object.keys(DRESS);
const VIEWS = [['1280x800', { width: 1280, height: 800 }, false], ['320x568', { width: 320, height: 568 }, true]];
const errors = [], texts = {};
try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [vname, viewport, touch] of VIEWS) {
		const pages = [];
		const open = async (who, vp, t) => {
			const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${vname} ${who}: ${e.message}`));
			// Every guest has every hero open, so the eight pick eight different heroes.
			await p.goto(url + '/?unlockall=1'); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
			pages.push(p);
			return p;
		};
		const shot = async (p, name, full = false) => {
			await wait(700);
			const file = `${prefix}-${name}-${vname}.png`;
			await p.screenshot({ path: path.join(out, file), fullPage: full });
			texts[file] = await p.evaluate(() => {
				// Hidden for the eye, kept for the screen reader (clip-path: inset(50%)): not seen text.
				const srOnly = (n) => { for (; n; n = n.parentElement) if (getComputedStyle(n).clipPath === 'inset(50%)') return true; return false; };
				const W = innerWidth, H = innerHeight, rows = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
				for (let t; (t = walk.nextNode());) {
					const s = t.textContent.replace(/\s+/g, ' ').trim(), el = t.parentElement;
					if (!s || !el || el.closest('[hidden],script,style,option,dialog:not([open]),.camp-sr,.lobby-conditions') || getComputedStyle(el).visibility === 'hidden' || +getComputedStyle(el).opacity === 0 || srOnly(el)) continue;
					const r = document.createRange(); r.selectNodeContents(t);
					if (![...r.getClientRects()].some((b) => b.width > 1 && b.bottom > 0 && b.top < H && b.right > 0 && b.left < W)) continue;
					rows.push(s);
				}
				return { words: rows.reduce((n, s) => n + (s.match(/[\p{L}\d]+/gu) || []).length, 0), list: rows };
			});
			// Proportions of the scene (#453 review): the visible body of every hero, the fire, and the plate centre against
			// the hero centre — the same height for all and plates centred are checked from these numbers.
			texts[file].seats = await p.evaluate(() => [...document.querySelectorAll('[data-camp-seat][data-name]')].map((n) => {
				const img = n.querySelector('.camp-hero'), plate = n.querySelector('.camp-plate');
				const r = img?.getBoundingClientRect(), q = plate?.getBoundingClientRect();
				const k = img && +img.style.getPropertyValue('--fh') ? r.height / +img.style.getPropertyValue('--fh') : 0;
				return { name: n.dataset.name, w: Math.round(r?.width ?? 0), h: Math.round(r?.height ?? 0), k: Math.round(k * 100) / 100, body: Math.round((+img?.dataset.body || 0) * k),
					cx: Math.round(r ? r.left + r.width / 2 : 0), plateDx: r && q ? Math.round(q.left + q.width / 2 - (r.left + r.width / 2)) : null };
			}));
			texts[file].fire = await p.evaluate(() => {
				const r = document.querySelector('.camp-fire')?.getBoundingClientRect();
				return r && r.width ? { w: Math.round(r.width), h: Math.round(r.height), cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) } : null;
			});
			const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
			if (overflow) errors.push(`${file}: horizontal scroll`);
			console.log('shot', file, texts[file].words, 'words');
		};
		const A = await open(NAMES[0], viewport, touch);
		await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
		const code = await A.evaluate(() => __nh.state.lobby.code);
		// Six join: the last two places stay empty for a moment, then two more come (the newcomer takes a free place).
		for (const who of NAMES.slice(1, 6)) {
			const p = await open(who, { width: 480, height: 700 }, false);
			await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click();
			await p.waitForFunction(() => __nh.state.lobby?.code);
		}
		await ask(code, 'dress');
		await shot(A, '01-lobby6');
		for (const who of NAMES.slice(6)) {
			const p = await open(who, { width: 480, height: 700 }, false);
			await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click();
			await p.waitForFunction(() => __nh.state.lobby?.code);
		}
		await ask(code, 'dress');
		// Some are ready, one writes to the chat.
		for (const p of pages.slice(1, 4)) await p.locator('#lobby-ready').click().catch(() => {});
		const B = pages[1];
		await B.locator('#chat-toggle').click().catch(() => {});
		await B.locator('#chat-input').fill('Кто на Владыку?').catch(() => {});
		await B.locator('#chat-input').press('Enter').catch(() => {});
		await A.waitForFunction(() => __nh.state.lobby?.players?.length === 8, null, { timeout: 8000 }).catch(() => {});
		await shot(A, '02-lobby8');
		// The closeup of another player: Гоша (legendary things).
		const seat = A.locator('[data-camp-seat][data-name="Гоша"]');
		if (await seat.count()) {
			await seat.first().click();
			await shot(A, '03-closeup-other');
		}
		// Check frames (#453 review, #468 rule): every sitting hero in every hat at ×2 (the resting frame), the rule of the pair
		// under it; then every frame of the sitting sheet at ×2 with one hat each — the hat sits on the head in all of them.
		if (viewport.width >= 1000) for (const [name, all] of [['04-heroes-hats', false], ['05-heroes-sit-frames', true]]) {
			await A.evaluate(async ({ all }) => {
				const { heroFigure } = await import('/js/camp.js');
				const { HEROES } = await import('/shared/content.js');
				const { HATS } = await import('/shared/hats.js');
				const { sprites } = await import('/js/sprites.js');
				const hats = Object.keys(HATS), colors = ['#4fc3f7', '#ff8a65', '#aed581', '#ba68c8', '#ffd54f', '#4db6ac', '#f06292', '#90a4ae'];
				const RULE = { full: 'целиком', part: 'на убор', cover: 'накрывает', float: 'парит', no: 'нет' };
				document.getElementById('check-sheet')?.remove();
				const box = document.createElement('div');
				box.id = 'check-sheet';
				box.style.cssText = 'position:absolute;left:0;top:0;right:0;min-height:100vh;z-index:999;background:#0c0f0d;display:grid;'
					+ `align-content:start;gap:2px 4px;padding:8px;grid-template-columns:120px repeat(${all ? 4 : hats.length},1fr);`
					+ 'font:15px Georgia;color:#efe3cc';
				const label = (t) => { const l = document.createElement('div'); l.textContent = t; l.style.alignSelf = 'center'; box.append(l); };
				const figure = (hero, i, hat, k, note) => {
					const fig = heroFigure(hero, colors[i], hat, new Map([[hero, k]]));
					const cell = document.createElement('div');
					cell.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:150px';
					const img = new Image();
					img.src = fig?.url ?? '';
					img.style.cssText = `width:${(fig?.w ?? 0) * 2}px;height:${(fig?.h ?? 0) * 2}px;image-rendering:pixelated`;
					cell.append(img);
					const l = document.createElement('div');
					l.textContent = note;
					l.style.cssText = 'font-size:13px;color:#a89a80';
					cell.append(l);
					box.append(cell);
				};
				Object.keys(HEROES).forEach((hero, i) => {
					const s = sprites.get('sit_' + hero);
					if (all) {
						const hat = hats[i % hats.length];
						label(`${hero} · ${hat}`);
						for (let k = 0; k < (s?.frames ?? 1); k++) figure(hero, i, hat, k, `кадр ${k}`);
					} else {
						label(hero);
						for (const hat of hats) figure(hero, i, hat, 1, `${hat} · ${RULE[s?.hatSit?.[hat]?.rule] ?? 'старая точка'}`);
					}
				});
				document.body.append(box);
			}, { all });
			await shot(A, name, true);
		}
		for (const p of pages) await p.context().close();
	}
} finally {
	await browser?.close().catch(() => {});
	child.kill();
	await exit;
	fs.writeFileSync(path.join(out, `texts-${prefix}.json`), JSON.stringify({ errors, texts }, null, '\t'));
	if (errors.length) console.log('errors:\n' + errors.join('\n'));
}
