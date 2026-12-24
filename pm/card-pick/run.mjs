// Shots of the choice panel in the real client, 1280x720.
//   PLAYWRIGHT=/path/to/playwright/index.mjs [APP=/other/checkout/app] node pm/card-pick/run.mjs <out dir> [scene,scene]
// The scenes film and filmdown record an mp4 (needs ffmpeg) and run only by name.
// APP selects another revision for a before/after pair. proof.json keeps the page errors, the box sizes and the picks.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), app = process.env.APP ?? path.join(here, '../../app');
const [out, wanted] = process.argv.slice(2);
// Seven taken cards: the next hand holds evolutions before #693. After it `evo` leaves one earned turn unspent.
const base = ['cord', 'blast', 'teeth', 'edge', 'ratchet', 'blast', 'width'];
const scenes = {
	plain: { hero: 'ranger', cards: base.slice(0, 4), queue: 0 },
	queue: { hero: 'smith', cards: base.slice(0, 5), queue: 6 },
	evolution: { hero: 'witch', cards: base, queue: 1, evo: true },
	knight: { hero: 'knight', cards: base, queue: 0, evo: true },
	// #693: ranks and what comes along on the cards, the survival line, the bandage with two charges.
	pace: { hero: 'knight', cards: base.slice(0, 2), queue: 0 },
	line: { hero: 'ranger', cards: base.slice(0, 4), queue: 0, ally: 'witch' },
	bandage: { hero: 'stormcaller', cards: base, queue: 0, hp: 0.4 },
	jump: { hero: 'smith', cards: base.slice(0, 2), queue: 3, async play({ p, shot, sleep }) {
		await p.keyboard.press('Digit1');
		await sleep(1500);
		await shot('next');
	} },
	down: { hero: 'smith', cards: base, queue: 2, evo: true, ally: 'witch', down: true },
	// Ten quick presses of one key start on an ordinary hand. The next hand holds evolutions.
	burst: { hero: 'witch', cards: base.slice(0, 6), queue: 3, async play({ p, shot, sleep }) {
		const taken = () => p.evaluate(() => __nh.game.smithy.stage);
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
	reading: { hero: 'knight', cards: base, queue: 1, evo: true, async play({ p, shot, sleep }) {
		await p.keyboard.press('KeyR');
		await sleep(400);
		await shot('paused');
	} },
};
// The same keys at the same moments on both revisions: a fight, a burst of picks, a chosen card, the evolution in use.
const film = keys => async ({ p, sleep }) => {
	const start = Date.now(), log = [];
	for (const [at, action, key] of keys) {
		await sleep(Math.max(0, at * 1000 - (Date.now() - start)));
		await p.keyboard[action](key);
		if (/Digit/.test(key)) log.push([at, await p.evaluate(() => __nh.game.smithy.stage)]);
	}
	return log;
};
const walk = (from, to) => Array.from({ length: Math.floor((to - from) / 1.2) }, (_, i) => {
	const key = ['KeyD', 'KeyS', 'KeyA', 'KeyW'][i % 4], at = from + i * 1.2;
	return [[at, 'down', key], [at + 1.15, 'up', key]];
}).flat();
const press = (from, n, key = 'Digit2') => Array.from({ length: n }, (_, i) => [from + i * 0.22, 'press', key]);
const order = (...lists) => lists.flat().sort((a, b) => a[0] - b[0]);
Object.assign(scenes, {
	film: { hero: 'witch', cards: base.slice(0, 5), queue: 5, wait: 300, video: 18, play: film(order(walk(0, 17.5), press(3, 9), press(8, 1), press(11, 2), press(14, 1), [[17.9, 'up', 'KeyW']])) },
	filmdown: { hero: 'smith', cards: base, queue: 2, ally: 'witch', down: true, wait: 300, video: 8, play: film(order(press(2.5, 1), press(4, 1), press(5.5, 1), [[7.9, 'up', 'KeyW']])) },
});
const viewport = { width: 1280, height: 720 }, proof = {};
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--window-size=1280,900', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
try {
	for (const name of wanted ? wanted.split(',') : Object.keys(scenes).filter(k => !scenes[k].video)) {
		const s = scenes[name], home = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR ?? '/tmp'), 'card-pick-'));
		const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'server-scene.mjs')).href, 'server/server.js'], {
			cwd: app, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
			env: { PATH: process.env.PATH, HOME: home, TMPDIR: home, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: process.env.PORT ?? '19692', HORDE_RUNS_DIR: home + '/runs',
				HERO: s.hero, CARDS: s.cards.join(','), QUEUE: String(s.queue ?? 0), ...(s.hp == null ? {} : { HP: String(s.hp) }), ...(s.evo ? { EVO: '1' } : {}),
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
			const ctx = await browser.newContext({ viewport, screen: viewport, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block', ...(s.video ? { recordVideo: { dir: out, size: viewport } } : {}) }), opened = Date.now();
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
			const at = (Date.now() - opened) / 1000;
			await (s.video ? null : shot(''));
			proof[name] = {
				panel: await box('#smithy-choices'), down: await box('#hud-down'), text: (await p.locator('#smithy-options').innerText().catch(() => '')).split('\n'),
				picks: await s.play?.({ p, shot, sleep, state: () => state }) ?? null, errors,
			};
			await ctx.close();
			if (s.video) {
				const raw = await p.video().path();
				execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(at), '-t', String(s.video), '-i', raw, '-an', '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', path.join(out, name + '.mp4')]);
				fs.rmSync(raw);
			}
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
