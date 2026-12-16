// #337. PLAYWRIGHT_MODULE=<playwright/index.mjs> REVIEW_OUTPUT=<dir> node pm/results-damage-browser.mjs
// UI_BASE=v66 repeats the check with the old CSS. Synthetic cards use the real results screen and server names.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { DUO_IDS, EVO_IDS, HERO_VERBS, ITEM_ATTACKS, REACTION_IDS, ROLES, WEAPON_IDS } from '../app/public/shared/content.js';
import { srcName } from '../app/server/runlog.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const port = process.env.PORT || '34337', url = 'http://127.0.0.1:' + port;
const out = process.env.REVIEW_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'results-damage-'));
fs.mkdirSync(out, { recursive: true });
const base = process.env.UI_BASE && execFileSync('git', ['show', process.env.UI_BASE + ':app/public/style.css']);
const reactions = REACTION_IDS.map(id => srcName('r_' + id));
const names = [...WEAPON_IDS, ...DUO_IDS, ...EVO_IDS, ...Object.keys(ITEM_ATTACKS),
	...Object.keys(HERO_VERBS).map(id => 'verb_' + id), 'perk_witch', 'perk_ranger', 'perk_smith',
	'perk_stormcaller', 'perk_alchemist', 'perk_spearmaiden'].map(srcName);
names.push(...reactions, ...Object.values(ROLES).map(role => role.name));
const sample = [
	[srcName('spectral'), 1234567, 42], [srcName('r_cond'), 865432, 29], [srcName('r_flash'), 513456, 17],
	[srcName('guide'), 234567, 8], [srcName('bolt'), 98765, 3], [srcName('r_steam'), 23456, 1],
];
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-337-'));
const server = spawn(process.execPath, ['app/server/server.js'], {
	env: { ...process.env, PORT: port, VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs },
});
const exit = once(server, 'exit');
const errors = [], results = [];
let browser;
try {
	for (let i = 0; i < 100; i++) {
		assert.equal(server.exitCode, null, 'local server exited');
		if (await fetch(url + '/health').then(r => r.ok, () => false)) break;
		await wait(50);
	}
	browser = await chromium.launch({ args: ['--mute-audio'], executablePath: process.env.CHROME_PATH });
	for (const [width, height] of [[320, 568], [375, 667], [1280, 800]]) {
		const touch = width < 500;
		const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
		page.on('pageerror', e => errors.push(e.message));
		if (base) await page.route('**/style.css*', r => r.fulfill({ contentType: 'text/css', body: base }));
		await page.goto(url);
		await page.waitForFunction(() => window.__nh?.net.connected);
		const render = weapons => page.evaluate(({ weapons, reactions }) => {
			const players = [weapons, reactions.map((name, i) => [name, 80000 - 10000 * i, (8 - i) * 100 / 36])]
				.map((rows, i) => ({
					pid: i + 1, name: i ? 'Боб' : 'Анна', hero: i ? 'witch' : 'knight', heroName: i ? 'Ведьма' : 'Страж',
					level: 25, state: 'alive', downs: 0, lifted: 0, revives: 0, taken: 80, kills: 350,
					dmg: rows.reduce((sum, row) => sum + row[1], 0), weapons: rows,
				}));
			__nh.ui.show('over');
			__nh.ui.renderOver({ time: 900, win: true, card: { id: 'run337', time: 900, kills: 700, players } }, 1, true);
		}, { weapons, reactions });
		const measure = async () => {
			const rows = await page.evaluate(() => {
				const screen = document.querySelector('#screen-over');
				return [...screen.querySelectorAll('.res-bar')].map(row => {
					const [name, value] = row.firstElementChild.children;
					const n = name.getBoundingClientRect(), v = value.getBoundingClientRect();
					const track = row.lastElementChild.getBoundingClientRect();
					const fits = el => el.clientWidth > 0 && el.clientHeight > 0 && el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight;
					const ok = fits(name) && fits(value) && (n.right <= v.left || n.bottom <= v.top)
						&& n.left === track.left && v.right === track.right && v.left >= track.left && n.right <= track.right
						&& Math.max(n.bottom, v.bottom) <= track.top && track.left >= 0 && track.right <= innerWidth
						&& screen.scrollWidth <= screen.clientWidth && (innerWidth < 500 || n.right <= v.left);
					return { name: name.textContent, value: value.textContent, nameWidth: [name.scrollWidth, name.clientWidth],
						valueWidth: [value.scrollWidth, value.clientWidth], trackWidth: track.width, height: row.offsetHeight, wrapped: n.bottom <= v.top, ok };
				});
			});
			results.push({ width, rows });
			return rows;
		};
		await render(sample);
		await page.evaluate(() => document.fonts.ready);
		assert.equal(await page.evaluate(() => __nh.ui.screen), 'over');
		const initial = await measure();
		assert.equal(initial.length, sample.length);
		assert.equal(initial.at(-2).wrapped, false, 'short labels stay on one line');
		if (touch) await page.locator('#over-card .res-bar').first().evaluate(el => el.parentElement.scrollIntoView({ block: 'center' }));
		await page.screenshot({ path: path.join(out, width + 'x' + height + '.png') });
		await render([[srcName('guide'), 12345678, 100]]);
		const tabs = page.locator('#over-card').getByRole('tab');
		const first = await measure();
		assert.equal(first[0].value, '12 345 678 · 100%');
		if (touch) await tabs.nth(1).tap(); else await tabs.nth(1).click();
		const second = await measure();
		assert.deepEqual(second.map(row => row.name), reactions.map((name, i) => i ? name : '★ ' + name));
		await tabs.first().press('Enter');
		assert.deepEqual(await measure(), first);
		// Stress each possible leader (star, grouped digits and a three-digit share).
		for (const name of names) {
			await render([[name, 123456789, 100], [srcName('bolt'), 1, 0]]);
			const rows = await measure();
			assert.equal(rows[0].name, '★ ' + name);
			assert.equal(rows[0].value, '123 456 789 · 100%');
			assert.equal(rows[1].value, '1 · 0%');
		}
		await page.close();
	}
} finally {
	await browser?.close();
	server.kill();
	await exit;
	fs.rmSync(runs, { recursive: true, force: true });
	fs.writeFileSync(path.join(out, 'geometry.json'), JSON.stringify(results, null, 2));
}
assert.deepEqual(errors, []);
const failures = results.flatMap(({ width, rows }) => rows.filter(r => !r.ok).map(r => [width, r.name, r.nameWidth]));
assert.equal(failures.length, 0, JSON.stringify(failures.slice(0, 6)));
console.log(names.length, 'leaders, co-op tabs and damage rows OK:', out);
