// Frames of #231 wave 1 in the real client: for every duo a scene server (pm/duo-wave1-scene.mjs), desktop 1280×800,
// phones 390×844 and 320×568; each frame is taken within 10 s of the run's start — the duo must read by then.
// REVIEW_OUTPUT=/tmp/duo-wave1 node pm/duo-wave1-browser.mjs [duo ids csv]
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'duo-wave1');
fs.mkdirSync(out, { recursive: true });
const SCENES = {
	thundermarks: { env: { ALLY: '1' }, at: 7 },
	nighthunter: { env: { SNIPERS: '1' }, at: 6, wait: () => window.__review.game.duoFx.some((f) => f.kind === 'hook' && f.t > f.fly + 0.08) },
	icefortress: { env: { CROWD: '1' }, at: 7 },
	firestep: { env: {}, at: 5, dash: true },
	// #436: Громилы pinned where they stand, a Плевун dragged to `stop`; the frame waits for a landed hook.
	nighthunter436: { duo: 'nighthunter', env: { BRUTES: '1' }, at: 5, wait: () => {
		const g = window.__review.game, half = [innerWidth / 2 - 30, innerHeight / 2 - 60].map((v) => v / (window.__review.renderer.zoom || 1));
		return g.duoFx.some((f) => {
			const e = f.kind === 'hook' && f.t > f.fly + 0.1 && g.enemyPos(f.eid, { x: 0, y: 0 });
			return e && Math.abs(e.x - g.local.x) < half[0] && Math.abs(e.y - g.local.y) < half[1];
		});
	} },
};
const only = process.argv[2]?.split(',') ?? Object.keys(SCENES).filter((id) => !SCENES[id].duo);
// REVIEW_SIZES="1280x800,320x568" limits the frame sizes.
const SIZES = [[1280, 800, false], [390, 844, true], [320, 568, true]]
	.filter(([w, hh]) => !process.env.REVIEW_SIZES || process.env.REVIEW_SIZES.split(',').includes(`${w}x${hh}`));
const results = [];
let browser;
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = 34700;
	for (const duo of only) {
		const sc = SCENES[duo];
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-scene-')), url = `http://127.0.0.1:${++port}`;
		const child = spawn(process.execPath, ['pm/duo-wave1-scene.mjs'], { cwd: root, stdio: 'ignore',
			env: { ...process.env, ...sc.env, DUO: sc.duo ?? duo, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' } });
		const exited = once(child, 'exit');
		try {
			let ready = false;
			for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'scene server is up');
			for (const [width, height, touch] of SIZES) {
				const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
				const page = await context.newPage();
				const errors = [];
				page.on('pageerror', (e) => errors.push(e.message));
				await page.route('**/js/main.js', async (route) => {
					const res = await route.fetch();
					return route.fulfill({ response: res, body: (await res.text()) + '\nwindow.__review={game,net,input,ui,state,renderer};' });
				});
				await page.goto(url);
				await page.waitForFunction(() => window.__review?.net.connected);
				await page.locator('#menu-create').click();
				await page.waitForSelector('#screen-lobby:not([hidden])');
				await page.locator('#lobby-start').click();
				await page.waitForFunction(() => window.__review?.game.running && window.__review.game.latest());
				const t0 = Date.now();
				// Walk in a slow circle like a player keeping the crowd at bay.
				const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
				let k = 0;
				while (Date.now() - t0 < sc.at * 1000) {
					await page.keyboard.down(keys[k % 4]); await wait(600); await page.keyboard.up(keys[k % 4]); k++;
				}
				if (sc.dash) {
					await page.keyboard.down('ArrowRight');
					await page.keyboard.press('Space');
					await page.waitForFunction(() => window.__review.game.duoFx.some((f) => f.kind === 'cut'), null, { timeout: 2000 });
					await page.keyboard.up('ArrowRight');
				}
				if (sc.wait) await page.waitForFunction(sc.wait, null, { timeout: 4000, polling: 16 }).catch(() => {});
				const took = (Date.now() - t0) / 1000;
				const file = path.join(out, `${duo}-${width}.png`);
				await page.screenshot({ path: file });
				const state = await page.evaluate(() => {
					const { game } = window.__review, b = game.view.b, E = 6;
					const hooks = game.duoFx.filter((f) => f.kind === 'hook').map((f) => {
						const i = b.eIdx.get(f.eid), e = game.enemyPos(f.eid, { x: 0, y: 0 });
						return { eid: f.eid, type: i === undefined ? null : b.e[i + 1], st: i === undefined ? null : b.e[i + 5], at: e && [Math.round(e.x), Math.round(e.y)] };
					});
					let statues = 0, frozen = 0;
					for (let i = 0; i < b.e.length; i += E) { if (b.e[i + 5] & 262144) statues++; if (b.e[i + 5] & 4) frozen++; }
					return { statues, frozen, poles: b.pol?.length ?? 0, arcs: b.pla?.length ?? 0, fx: game.duoFx.map((f) => f.kind), hooks, me: [Math.round(game.local.x), Math.round(game.local.y)] };
				});
				assert.deepEqual(errors, [], `${duo} ${width}: no page errors`);
				assert.ok(took <= 10.5, `${duo} ${width}: the frame is within 10 s (${took})`);
				results.push({ duo, width, height, took, file, ...state });
				await context.close();
			}
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
	console.log(JSON.stringify(results, null, 1));
} finally { await browser?.close(); }
