// Shared helpers for the v43 playtest: a stand server, real browser clients and an in-page "human" bot.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { setTimeout as wait } from 'node:timers/promises';
const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const cr = pw.chromium ?? pw.default.chromium;
// CHROME_PATH: a headless shell from the local cache when the module's own build is not installed.
export const chromium = { launch: (o = {}) => cr.launch({ ...o, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) }) };
export const root = new URL('../../', import.meta.url).pathname;
export const OUT = process.env.OUT || path.join(os.tmpdir(), 'horde-playtest');
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
export { wait };

export const VIEW = {
	desk: { viewport: { width: 1280, height: 800 } },
	p390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	p320: { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	land: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	land320: { viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	land667: { viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	p375: { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, // v48: the short portrait of the low banner (role p. 24)
};

// Starts pm/playtest/server.mjs (or another stand script) and returns { url, cmd, log, stop }.
export async function stand(name, port, script = 'pm/playtest/server.mjs', env = {}) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-pt-'));
	const ctrl = path.join(dir, 'ctrl.json'), logf = path.join(OUT, `${name}.server.jsonl`), errf = path.join(OUT, `${name}.server.log`);
	fs.writeFileSync(ctrl, ''); fs.writeFileSync(logf, '');
	const err = fs.openSync(errf, 'w');
	const child = spawn(process.execPath, [script], { cwd: root, env: { ...process.env, CTRL: ctrl, LOG: logf, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '', ...env }, stdio: ['ignore', err, err] });
	const url = `http://127.0.0.1:${port}/`;
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + 'health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	if (!ready) throw new Error('stand did not start: ' + fs.readFileSync(errf, 'utf8'));
	const cmd = (...c) => { for (const x of c) fs.appendFileSync(ctrl, JSON.stringify(x) + '\n'); };
	const log = () => fs.readFileSync(logf, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
	return { url, cmd, log, errf, stop: async () => { child.kill(); await wait(200); } };
}

// A real client. Every page error, console error and failed/closed WebSocket goes to `issues` with the tag.
export async function client(browser, url, name, view, issues, tag) {
	const ctx = await browser.newContext(VIEW[view]);
	const p = await ctx.newPage();
	p.on('crash', () => issues.push({ tag, name, kind: 'crash', text: 'renderer crashed' }));
	p.on('close', () => issues.push({ tag, name, kind: 'page.close', text: 'page closed' }));
	p.on('pageerror', (e) => issues.push({ tag, name, kind: 'pageerror', text: e.message }));
	p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push({ tag, name, kind: 'console.' + m.type(), text: m.text().slice(0, 300) }); });
	p.on('websocket', (ws) => { ws.on('close', () => issues.push({ tag, name, kind: 'ws.close', text: ws.url(), t: Date.now() })); ws.on('socketerror', (e) => issues.push({ tag, name, kind: 'ws.error', text: String(e) })); });
	p.on('requestfailed', (r) => issues.push({ tag, name, kind: 'requestfailed', text: r.url() + ' ' + r.failure()?.errorText }));
	p.on('response', (r) => { if (r.status() >= 400) issues.push({ tag, name, kind: 'http' + r.status(), text: r.url() }); });
	await p.goto(url + '?unlockall=1');
	await p.waitForFunction(() => window.__nh?.net.connected, null, { timeout: 15000 });
	await p.locator('#menu-name').fill(name);
	await p.locator('#menu-name').blur();
	p.tagName = name; p.view = view;
	return p;
}

export async function shot(p, file) {
	const f = path.join(OUT, 'shots', file + '.png');
	await p.screenshot({ path: f }).catch(() => {});
	return f;
}

// Lobby: host creates, guests join by code, everyone picks a hero, host opens settings and picks the mode, starts.
export async function room(pages, { heroes = [], mode = 'lunch', shotPrefix = null } = {}) {
	const [A] = pages;
	await A.locator('#menu-create').click();
	await A.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()), null, { timeout: 10000 });
	const code = (await A.textContent('#lobby-code')).trim();
	for (const p of pages.slice(1)) { await p.fill('#menu-code', code); await p.click('#menu-join'); await p.waitForFunction(() => !document.getElementById('screen-lobby').hidden, null, { timeout: 10000 }); }
	await A.waitForFunction((n) => document.querySelectorAll('#lobby-players li').length >= n, pages.length, { timeout: 10000 }).catch(() => {});
	for (let i = 0; i < pages.length; i++) if (heroes[i]) await pickHero(pages[i], heroes[i]);
	await setMode(A, mode);
	if (shotPrefix) for (const p of pages) await shot(p, `${shotPrefix}-lobby-${p.tagName}-${p.view}`);
	for (const p of pages.slice(1)) { const b = p.locator('#lobby-ready'); if (await b.isVisible()) await b.click(); }
	await A.waitForTimeout(400);
	await A.locator('#lobby-start').click();
	for (const p of pages) await p.waitForFunction(() => !document.getElementById('hud').hidden, null, { timeout: 20000 });
	return code;
}
export async function pickHero(p, heroName) {
	await p.evaluate((n) => { for (const c of document.querySelectorAll('#lobby-heroes .hero-card')) if (c.querySelector('.hero-name')?.textContent === n) c.click(); }, heroName);
	await p.waitForTimeout(150);
}
export async function setMode(A, mode) {
	const open = await A.evaluate(() => document.getElementById('lobby-settings').open);
	if (!open) await A.locator('#lobby-settings > summary').click();
	await A.locator(`#lobby-mode [data-mode="${mode}"]`).click();
	await A.waitForTimeout(200);
	await A.locator('#lobby-settings > summary').click(); // fold back as a player would
}

// The "human": kites away from the nearest enemies with a slow circle, picks level-up cards after ~0.8 s by a
// preference order (new weapon while < 4, then an owned weapon, then the rest), never uses ban/reroll.
// v45 (role p. 11): bosses are kept at BOSS_KEEP px (default 220) so a death cause is not «the bot hugged the boss».
const BOSS_TYPES = await import('../../app/public/shared/content.js').then((m) => m.ENEMY_TYPES.map((t, i) => (m.ENEMIES[t].boss ? i : -1)).filter((i) => i >= 0));
export async function bot(p, { seed = 1, skill = 1, keep = +(process.env.BOSS_KEEP ?? 220) } = {}) {
	await p.evaluate(({ seed, skill, bossTypes, keep }) => {
		let r = seed; const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
		const { game, input } = window.__nh;
		let ang = rnd() * 6.28, cardSince = 0;
		window.__ptStats = { picks: [], skipped: 0 };
		clearInterval(window.__ptBot);
		window.__ptBot = setInterval(() => {
			const s = game.latest(), me = game.local;
			if (!s || !me) return;
			// Danger: enemies inside 65 px push away (1/d²). Otherwise orbit the nearest crowd at ~95 px so weapons
			// keep hitting, and walk over gems / items when nothing is close — roughly what a calm player does.
			let vx = 0, vy = 0, cx = 0, cy = 0, cn = 0, near = 1e9;
			const e = s.e || [];
			for (let j = 0; j + 6 <= e.length; j += 6) {
				const dx = me.x - e[j + 2], dy = me.y - e[j + 3], d = Math.hypot(dx, dy);
				const boss = bossTypes.includes(e[j + 1]);
				if (boss && d < keep && d > 0.5) { const w = 4 / (d * 65); vx += dx * w; vy += dy * w; }
				if (d < 65 && d > 0.5) { const w = 1 / (d * d); vx += dx * w; vy += dy * w; }
				if (d < 450 && !boss) { cx += e[j + 2]; cy += e[j + 3]; cn++; }
				near = Math.min(near, d);
			}
			ang += 0.02;
			const m = Math.hypot(vx, vy), danger = m > 0;
			let tx = 0, ty = 0;
			if (danger) { tx = vx / m * skill; ty = vy / m * skill; const t = [-ty, tx]; tx += t[0] * 0.5; ty += t[1] * 0.5; }
			else if (cn) {
				const ux = cx / cn - me.x, uy = cy / cn - me.y, ud = Math.hypot(ux, uy) || 1, rad = Math.max(-1, Math.min(1, (ud - 95) / 80));
				tx = -uy / ud + ux / ud * rad; ty = ux / ud + uy / ud * rad;
			} else { tx = Math.cos(ang); ty = Math.sin(ang); }
			let best = null, bd = 420;
			for (const arr of [s.g || [], s.it || []]) for (let j = 0; j + 4 <= arr.length; j += 4) {
				const d = Math.hypot(arr[j + 1] - me.x, arr[j + 2] - me.y); if (d < bd) { bd = d; best = [arr[j + 1], arr[j + 2]]; }
			}
			// A downed ally within 700 px and nothing in the face: go stand on the body (revive).
			const P = window.__nh.P, pl = s.p || [];
			if (P && near > 60) for (const [pid, rec] of s.pMap ?? []) {
				if (pid === game.me || rec[P.st] !== 1) continue;
				const dx = rec[P.x] - me.x, dy = rec[P.y] - me.y, d = Math.hypot(dx, dy);
				if (d < 700 && d > 15) { tx = dx / d; ty = dy / d; best = null; break; }
				if (d <= 15) { tx = ty = 0; best = null; break; }
			}
			// v46 «Полночь»: an island of light is drawn — run to the nearest one and stand in it (NO_ISLAND=1 — ignore them).
			const lights = window.__ptNoIsland ? [] : (game.lordLights ?? []).filter((l) => l.t < l.life);
			if (lights.length) {
				const l = lights.reduce((b, o) => (Math.hypot(o.x - me.x, o.y - me.y) < Math.hypot(b.x - me.x, b.y - me.y) ? o : b));
				const dx = l.x - me.x, dy = l.y - me.y, d = Math.hypot(dx, dy) || 1;
				[tx, ty] = d < 22 ? [0, 0] : [dx / d, dy / d]; best = null;
			}
			if (best && near > 70) { tx = (best[0] - me.x) / bd * 1.3 + tx * 0.4; ty = (best[1] - me.y) / bd * 1.3 + ty * 0.4; }
			const far = Math.hypot(me.x, me.y);
			if (far > 900) { tx -= me.x / far * 0.8; ty -= me.y / far * 0.8; }
			const f = game.finale?.();
			if (f) { const dx = me.x - f.cx, dy = me.y - f.cy, d = Math.hypot(dx, dy); if (d > f.r * 0.7) { tx -= dx / d; ty -= dy / d; } }
			input.held.left = tx < -0.3; input.held.right = tx > 0.3; input.held.up = ty < -0.3; input.held.down = ty > 0.3;
			// v44 items: the active item (F / «Предмет») goes off when the crowd is thick (≥ 8 enemies inside 220 px).
			const ib = document.getElementById('hud-item');
			if (ib && !ib.hidden && performance.now() - (window.__ptUseAt ?? 0) > 1500) {
				let crowd = 0; for (let j = 0; j + 6 <= e.length; j += 6) if (Math.hypot(me.x - e[j + 2], me.y - e[j + 3]) < 220) crowd++;
				if (crowd >= 8 || game.finale?.()) { window.__ptUseAt = performance.now(); if (window.__nh.input.onUse?.()) window.__ptStats.uses = (window.__ptStats.uses ?? 0) + 1; }
			}
			const lv = document.getElementById('levelup');
			if (lv && !lv.hidden && !window.__ptNoPick) {
				cardSince ||= performance.now();
				if (performance.now() - cardSince < 800) return;
				const wraps = [...document.querySelectorAll('#levelup-cards .card-wrap:not(.card-veil)')];
				const cards = wraps.map((w) => w.querySelector('button.card')).filter(Boolean);
				if (!cards.length) { const sk = document.getElementById('levelup-skip'); if (sk && !sk.hidden) { sk.click(); window.__ptStats.skipped++; } cardSince = 0; return; }
				const nW = document.querySelectorAll('#hud-weapons > *').length;
				const score = (c) => (c.textContent.includes('Новое') || c.classList.contains('card-new') ? (nW < 4 ? 3 : 0) : 0) + (c.classList.contains('card-duo') || c.classList.contains('card-evo') ? 4 : 0) + (c.classList.contains('card-relic') ? 3.5 : 0) + rnd();
				const best = cards.sort((a, b) => score(b) - score(a))[0];
				window.__ptStats.picks.push(best.querySelector('.card-name')?.textContent ?? best.textContent.slice(0, 30));
				best.click(); cardSince = 0;
			} else cardSince = 0;
		}, 100);
	}, { seed, skill, bossTypes: BOSS_TYPES, keep });
}
export async function stopBot(p) { await p.evaluate(() => { clearInterval(window.__ptBot); const i = window.__nh.input; for (const k in i.held) i.held[k] = false; }).catch(() => {}); }

export async function hudState(p) {
	if (p.isClosed()) return { closed: true };
	return p.evaluate(() => {
		const { game } = window.__nh, s = game.latest(), q = (id) => document.getElementById(id);
		const vis = (id) => { const e = q(id); if (!e || e.hidden) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
		return { time: q('hud-time')?.textContent, lvl: q('hud-level')?.textContent, hp: q('hud-hp-text')?.textContent, enemies: s ? s.e.length / 6 : null,
			boss: vis('hud-boss') ? q('hud-boss-name').textContent : null, banner: vis('banner') ? q('banner').textContent : null, down: vis('hud-down'),
			over: !q('screen-over').hidden, item: vis('hud-item') ? q('hud-item').innerText.replace(/\s+/g, ' ') : null, relics: q('hud-relics')?.innerText.replace(/\s+/g, ' ') || null, downText: vis('hud-down') ? q('hud-down-text')?.innerText : null, toasts: [...document.querySelectorAll('#toasts > *')].map((t) => t.innerText.replace(/\s+/g, ' ')).slice(0, 4), levelup: !q('levelup').hidden, finale: game.finale?.() ? { duel: game.finale().duel, phase: game.finale().phase } : null,
			scrollW: document.documentElement.scrollWidth, vw: innerWidth, scrollH: document.documentElement.scrollHeight, vh: innerHeight };
	}).catch((e) => ({ error: String(e.message).slice(0, 120) }));
}

// Overflow probe: visible elements whose box leaves the viewport or whose text is clipped by its own box.
export async function overflow(p, scope = 'body') {
	return p.evaluate((scope) => {
		const out = [], W = innerWidth, H = innerHeight;
		for (const e of document.querySelectorAll(scope + ' *')) {
			if (e.closest('[hidden]') || e.tagName === 'CANVAS' || e.tagName === 'OPTION') continue;
			const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
			const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
			const id = e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '');
			const txt = (e.textContent || '').trim().slice(0, 40);
			if (cs.position === 'fixed' || cs.position === 'absolute') if (r.right > W + 1 || r.left < -1 || r.bottom > H + 1 || r.top < -1) out.push({ id, why: 'out-of-viewport', box: [r.left, r.top, r.right, r.bottom].map(Math.round), txt });
			if (e.children.length === 0 && txt && (e.scrollWidth > e.clientWidth + 2 && (cs.overflow.includes('hidden') || cs.textOverflow === 'ellipsis'))) out.push({ id, why: 'text-clipped', w: [e.clientWidth, e.scrollWidth], txt });
		}
		return out.slice(0, 40);
	}, scope);
}
