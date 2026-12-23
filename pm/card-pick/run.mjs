// Shots of the choice panel in the real client, 1280x720.
//   PLAYWRIGHT=/path/to/playwright/index.mjs [APP=/other/checkout/app] node pm/card-pick/run.mjs <out dir> [scene,scene]
// APP selects another revision for a before/after pair. proof.json keeps the page errors, the box sizes and the picks.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), app = process.env.APP ?? path.join(here, '../../app');
const [out, wanted] = process.argv.slice(2);
const base = ['cord', 'blast', 'teeth', 'edge', 'ratchet', 'blast', 'width'];
const scenes = {
	plain: { hero: 'ranger', cards: base.slice(0, 4), queue: 0 },
	queue: { hero: 'smith', cards: base.slice(0, 5), queue: 6 },
	evolution: { hero: 'witch', cards: base, queue: 1 },
	knight: { hero: 'knight', cards: base, queue: 0 },
	down: { hero: 'smith', cards: base, queue: 2, ally: 'witch', down: true },
	// Ten quick presses of one key start on an ordinary hand. The next hand holds evolutions.
	burst: { hero: 'witch', cards: base.slice(0, 6), queue: 3, async play({ p, shot, sleep }) {
		const taken = () => p.evaluate(() => __nh.game.smithy.items.length);
		const from = await taken(), log = [];
		for (let i = 0; i < 10; i++) {
			await p.keyboard.press('Digit2');
			await sleep(150);
			log.push(await taken() - from);
		}
		await shot('covered');
		await sleep(700);
		await p.keyboard.press('Digit2');
		await sleep(450);
		await shot('taken');
		return { afterEachPress: log, afterSilence: await taken() - from, items: await p.evaluate(() => __nh.game.smithy.items.slice(-2)) };
	} },
	reading: { hero: 'knight', cards: base, queue: 1, async play({ p, shot, sleep }) {
		await p.keyboard.press('KeyR');
		await sleep(400);
		await shot('paused');
	} },
};
const viewport = { width: 1280, height: 720 }, proof = {};
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
try {
	for (const name of wanted ? wanted.split(',') : Object.keys(scenes)) {
		const s = scenes[name], home = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR ?? '/tmp'), 'card-pick-'));
		const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'server-scene.mjs')).href, 'server/server.js'], {
			cwd: app, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
			env: { PATH: process.env.PATH, HOME: home, TMPDIR: home, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: '19692', HORDE_RUNS_DIR: home + '/runs',
				HERO: s.hero, CARDS: s.cards.join(','), QUEUE: String(s.queue ?? 0), ...(s.picks == null ? {} : { PICKS: String(s.picks) }),
				...(s.ally ? { ALLY: s.ally } : {}), ...(s.down ? { DOWN: '1' } : {}), ...(s.seed ? { SEED: String(s.seed) } : {}) },
		});
		const errors = [];
		let state = null;
		child.on('message', m => { if (m.f) state = m.f; });
		child.stderr.on('data', d => { if (/Error|^\s+at /m.test(d)) errors.push('server: ' + String(d).slice(0, 600)); });
		try {
			const { ready } = await Promise.race([once(child, 'message').then(a => a[0]), sleep(30000, {}, { ref: false })]);
			assert(ready, 'сервер не поднялся: ' + errors.join('\n'));
			const url = 'http://127.0.0.1:' + ready;
			const ctx = await browser.newContext({ viewport, screen: viewport, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block' });
			const p = await ctx.newPage();
			p.setDefaultTimeout(40000);
			p.on('pageerror', e => errors.push(e.stack.slice(0, 600)));
			await p.route('**/*', r => (r.request().url().startsWith(url + '/') ? r.continue() : r.abort()));
			await p.addInitScript(id => { for (const [k, v] of Object.entries({ name: 'Проверка', mode: 'night', hero: id, unlockall: '1' })) localStorage.setItem('nh.' + k, v); }, s.hero);
			await p.goto(url + '/');
			await p.waitForFunction(() => window.__nh?.net.connected && __nh.renderer.sprites.ready);
			await p.locator('#menu-create').click();
			await p.waitForFunction(() => __nh.state.lobby?.code);
			await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.smithy?.choice);
			await p.mouse.move(8, 295);
			const shot = tag => p.screenshot({ path: path.join(out, name + (tag ? '-' + tag : '') + '.png') });
			const box = sel => p.evaluate(q => { const n = document.querySelector(q); if (!n || !n.getClientRects().length) return null; const b = n.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round); }, sel);
			await sleep(s.wait ?? 2600);
			await shot('');
			proof[name] = {
				panel: await box('#smithy-choices'), down: await box('#hud-down'), text: (await p.locator('#smithy-options').innerText().catch(() => '')).split('\n'),
				picks: await s.play?.({ p, shot, sleep, state: () => state }) ?? null, errors,
			};
			await ctx.close();
		} finally {
			child.kill();
			fs.rmSync(home, { recursive: true, force: true });
		}
	}
} finally {
	await browser.close();
	fs.writeFileSync(path.join(out, 'proof.json'), JSON.stringify(proof, null, '\t'));
}
for (const [name, x] of Object.entries(proof)) console.log(name, JSON.stringify(x));
if (Object.values(proof).some(x => x.errors.length)) process.exitCode = 1;
