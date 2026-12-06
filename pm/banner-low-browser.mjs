// Issue #249: the big banner («Явился …!», the Lord's phases, «Владыка повержен!», «Разгон: …», «Предрассветный натиск…»,
// items, duo reports…) at rest on a very short landscape (568×320) must not cross the clock, the mode line, the dawn
// plate, the boss bar or the slot rows; other screens keep it as it was. Real server (pm/final-hud-scene.mjs: the
// Lord's rage, 3 players, a full build) and client; every banner is shown through ui.banner, as main.js does.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/banner-low [UI_BASE=origin/main] node pm/banner-low-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'banner-low');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['568x320', { width: 568, height: 320 }, true], ['844x390', { width: 844, height: 390 }, true], ['390x844', { width: 390, height: 844 }, true],
	['320x568', { width: 320, height: 568 }, true], ['375x667', { width: 375, height: 667 }, true], ['desktop-1280x800', { width: 1280, height: 800 }, false]];
// #266: the banner stands under the HUD lines on these; the others keep it in the middle at 34% of the height.
const LOW = ['568x320', '844x390', '320x568', '375x667'];
// HUD parts a banner at rest must leave clear on 568×320.
const PARTS = { time: '#hud-time', mode: '#hud-mode', peak: '#hud-peak', outposts: '#hud-outposts', kills: '.hud-kills', bossName: '#hud-boss-name',
	bossBar: '.hud-boss-bar', hp: '.hud-hp', weapons: '#hud-weapons', passives: '#hud-passives', relics: '#hud-relics', syn: '#hud-syn', support: '#hud-support',
	embers: '#hud-embers', marks: '#hud-marks', dash: '#hud-dash', item: '#hud-item' };
const hit = (a, b) => a.x < b.x + b.w - 2 && b.x < a.x + a.w - 2 && a.y < b.y + b.h - 2 && b.y < a.y + a.h - 2;
let browser; const results = [], errors = [];
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	const port = +(process.env.PORT || 34249), url = `http://127.0.0.1:${port}`;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banner-low-'));
	const child = spawn(process.execPath, ['pm/final-hud-scene.mjs'], { cwd: root, env: { ...process.env, SCENE: 'lord', FULL: '1', PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
	const exited = once(child, 'exit');
	try {
		let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
		assert.ok(ready, 'server up');
		for (const [name, viewport, touch] of VIEWS) {
			if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
			const open = async (who, vp, t) => {
				const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
				const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name} ${who}: ${e.message}`));
				if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
				await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
				await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
				return p;
			};
			const pages = [await open('Анна', viewport, touch), await open('Боб', { width: 1280, height: 800 }, false), await open('Вера', { width: 1280, height: 800 }, false)];
			const [A] = pages;
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			for (const p of pages.slice(1)) { await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click(); }
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 3, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of pages) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await A.waitForFunction(() => __nh.game.finale()?.duel >= 2 && !document.getElementById('hud-outposts').hidden, null, { timeout: 90000, polling: 50 });
			await wait(1500); // the game's own banners pass
			const texts = await A.evaluate(async () => {
				const { OVERCLOCKS, WEAPONS, RELICS, DUOS } = await import('/shared/content.js');
				const oc = Object.entries(OVERCLOCKS).flatMap(([w, list]) => Object.values(list).map((o) => `Разгон: ${WEAPONS[w]?.name ?? w} — «${o.name}»`)).sort((a, b) => b.length - a.length)[0];
				const duo = Object.values(DUOS).map((d) => d.name).sort((a, b) => b.length - a.length)[0];
				const { duoReportText } = await import('/js/ui.js');
				return [['Явился Владыка ночи!'], ['Владыка звереет! Фаза 2'], ['Владыка в ярости! Фаза 3'], ['Владыка повержен!', 'banner-gold'],
					['Тьма смыкается!'], ['Владыка ночи идёт — соберитесь вместе'], ['Предрассветный натиск через 4 с'], ['Предрассветный натиск!'],
					['Рассвет! Ночь отступила'], [oc], [`Предмет: ${RELICS.anchor.icon} ${RELICS.anchor.name} — кнопка у рывка`], ['Орда смыкается кольцом!'],
					['Волна! Продержитесь 30 с'], ['Полночь! Бегите к свету'], ['Золотая тень! Догони за 20 с', 'banner-gold'], [duoReportText(duo, 1000, 1480), 'banner-report'], ['Сундук! Всем — улучшение']];
			});
			let shot = 0;
			for (const [text, cls] of texts) {
				await A.evaluate(({ text, cls }) => { document.getElementById('toasts').replaceChildren(); __nh.ui.banner(text, cls); }, { text, cls });
				await wait(700); // at rest
				const m = await A.evaluate((PARTS) => {
					const box = (n) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const r = document.createRange(); r.selectNodeContents(n); const b = n.firstChild && !n.matches('.hud-boss-bar, #hud-marks, #hud-dash, #hud-item') ? r.getBoundingClientRect() : n.getBoundingClientRect(); return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
					const b = document.getElementById('banner'), r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect();
					return { banner: { x: t.x, y: t.y, w: t.width, h: t.height }, cy: (t.top + t.bottom) / 2, font: parseFloat(getComputedStyle(b).fontSize), anim: getComputedStyle(b).animationName, parts: Object.fromEntries(Object.entries(PARTS).map(([k, s]) => [k, box(document.querySelector(s))]).filter(([, v]) => v)), H: innerHeight, W: innerWidth };
				}, PARTS);
				const covers = Object.entries(m.parts).filter(([, p]) => hit(m.banner, p)).map(([k]) => k);
				const head = m.H / 2 - 14, onHero = m.banner.y + m.banner.h > head && m.banner.y < m.H / 2 + 20 && m.banner.x < m.W / 2 + 20 && m.banner.x + m.banner.w > m.W / 2 - 20;
				if (shot++ < 3 || cls || /Полночь/.test(text)) await A.screenshot({ path: path.join(out, `${name}-${shot}${cls ? '-' + cls : ''}${/Полночь/.test(text) ? '-midnight' : ''}.png`) });
				results.push({ view: name, text, cls: cls ?? '', covers, onHero, anim: m.anim, banner: { y: Math.round(m.banner.y), h: Math.round(m.banner.h), w: Math.round(m.banner.w) }, cy: Math.round(m.cy), font: Math.round(m.font * 10) / 10, H: m.H });
			}
			const mine = results.filter((r) => r.view === name);
			console.log(name, JSON.stringify({ covered: mine.filter((r) => r.covers.length).map((r) => `${r.text.slice(0, 18)}: ${r.covers.join('+')}`), onHero: mine.filter((r) => r.onHero).length, ys: [...new Set(mine.map((r) => r.banner.y))].slice(0, 6), fonts: [...new Set(mine.map((r) => r.font))] }));
			for (const p of pages) await p.context().close();
		}
	} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results.filter((x) => LOW.includes(x.view))) {
		assert.deepEqual(r.covers, [], `${r.view} «${r.text}»: the banner covers HUD parts`);
		assert.equal(r.onHero, false, `${r.view} «${r.text}»: the banner on the hero`);
		assert.equal(r.anim, 'banner-low', `${r.view}: the low banner`);
	}
	// 390×844 and desktop keep the banner in the middle at 34% of the height.
	for (const r of results.filter((x) => !LOW.includes(x.view))) {
		assert.equal(r.anim, 'banner', `${r.view}: the base banner`);
		assert.ok(Math.abs(r.cy - 0.34 * r.H) <= 2, `${r.view} «${r.text}»: centred at 34% (${r.cy})`);
	}
	console.log('Low banner: every banner at rest clear of the clock, the boss bar, the slot rows and the controls on 568×320, 844×390, 320×568 and 375×667; 390×844 and desktop unchanged: OK');
}
