// Plays a prepared fight in the real client, 1280x720, normal speed.
//   node pm/evo687/run.mjs <hero> <scene|all> [out dir]
// PLAYWRIGHT=/path/to/playwright/index.mjs when the package is not installed next to the script.
// SLOW=3 runs the clocks of the server, the page and the player three times slower: a busy machine then still draws
// every frame. The recording is sped up back to the normal speed and saved as play.mp4.
// KEYS=1 shows the held keys in the corner.
// Result: play.webm, a PNG per shot('name'), proof.json with the server counters and page errors.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), app = path.join(here, '../../app');
const [hero, wanted = 'all', out = path.join(here, '../../../horde-687/shots')] = process.argv.slice(2);
const { scenes } = await import(pathToFileURL(path.join(here, hero + '.mjs')).href);
const names = wanted === 'all' ? Object.keys(scenes) : wanted.split(',');
const slow = Number(process.env.SLOW ?? 1);
const viewport = { width: 1280, height: 720 };
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
let failed = 0;
try {
	for (const name of names) {
		const scene = scenes[name];
		assert(scene, 'нет сцены ' + name);
		const dir = path.join(out, hero, name);
		fs.rmSync(dir, { recursive: true, force: true });
		fs.mkdirSync(dir, { recursive: true });
		const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'server-scene.mjs')).href, 'server/server.js'], {
			cwd: app, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
			env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, NODE_ENV: 'test', VIBE_APP_KEY: '', SLOW: String(slow), PORT: '19687', HORDE_RUNS_DIR: dir + '/runs', HERO: hero, SCENE: name },
		});
		const frames = [], errors = [];
		child.on('message', m => { if (m.f) frames.push(m.f); });
		child.stderr.on('data', d => { const s = d.toString(); if (/Error|^\s+at /m.test(s)) errors.push('server: ' + s.slice(0, 600)); });
		let ctx;
		try {
			const { ready } = await Promise.race([once(child, 'message').then(a => a[0]), once(child, 'exit').then(() => ({})), sleep(12000, {}, { ref: false })]);
			assert(ready, 'сервер не поднялся: ' + errors.join('\n'));
			const base = 'http://127.0.0.1:' + ready;
			ctx = await browser.newContext({ viewport, screen: viewport, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block', recordVideo: { dir, size: viewport } });
			const p = await ctx.newPage(), video = p.video(), opened = Date.now();
			// Headless Chrome keeps room for its own toolbar, which would cut the bottom of the recording.
			const cdp = await ctx.newCDPSession(p), { windowId } = await cdp.send('Browser.getWindowForTarget');
			await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: viewport.width, height: viewport.height + 87 } });
			p.setDefaultTimeout(slow === 1 ? 15000 : 60000);
			p.on('pageerror', e => errors.push(e.stack.slice(0, 600)));
			await p.route('**/*', r => (r.request().url().startsWith(base + '/') ? r.continue() : r.abort()));
			await p.addInitScript(id => { for (const [k, v] of Object.entries({ name: 'Проверка', mode: 'lunch', hero: id, unlockall: '1' })) localStorage.setItem('nh.' + k, v); }, hero);
			if (slow !== 1) await p.addInitScript(k => {
				const now = performance.now.bind(performance), date = Date.now.bind(Date), d0 = date(), raf = window.requestAnimationFrame.bind(window);
				performance.now = () => now() / k;
				Date.now = () => Math.round(d0 + (date() - d0) / k);
				window.requestAnimationFrame = f => raf(t => f(t / k));
				for (const name of ['setTimeout', 'setInterval']) { const own = window[name].bind(window); window[name] = (f, ms = 0, ...a) => own(f, ms * k, ...a); }
			}, slow);
			// KEYS=1 shows the held keys: a player knows what they press, a viewer of a recording does not.
			if (process.env.KEYS) await p.addInitScript(() => addEventListener('DOMContentLoaded', () => {
				const box = document.createElement('div'), held = new Set(), names = { KeyW: '\u2191', KeyA: '\u2190', KeyS: '\u2193', KeyD: '\u2192', Space: 'рывок' };
				box.style.cssText = 'position:fixed;left:230px;top:566px;z-index:99999;font:700 40px/56px Arial;color:#ffe14d;background:#000c;padding:0 14px;border-radius:8px;pointer-events:none';
				const show = () => { box.textContent = 'клавиши: ' + (['KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space'].filter(k => held.has(k)).map(k => names[k]).join(' ') || '—'); };
				addEventListener('keydown', e => { held.add(e.code); show(); }, true);
				addEventListener('keyup', e => { setTimeout(() => { held.delete(e.code); show(); }, e.code === 'Space' ? 250 : 0); }, true);
				show();
				document.body.append(box);
			}));
			await p.goto(base + '/');
			await p.waitForFunction(() => window.__nh?.net.connected && __nh.renderer.sprites.ready);
			await p.locator('#menu-create').click();
			await p.waitForFunction(() => __nh.state.lobby?.code);
			await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.latest()?.p.length && __nh.game.smithy?.levels);
			const from = (Date.now() - opened) / 1000 / slow, tick = frames.at(-1)?.t ?? 0; // the fight in the recording: second `from` is the game clock `tick`
			await p.mouse.move(8, 295);
			const wait = ms => sleep(ms * slow);
			// keys: 'W', 'A', 'S', 'D' or a pair such as 'WD'
			const down = async k => { for (const c of k) await p.keyboard.down('Key' + c); };
			const up = async k => { for (const c of k) await p.keyboard.up('Key' + c); };
			const press = async (k, ms) => { await down(k); await wait(ms); await up(k); };
			const dash = async (k, ms = 260) => { await down(k); await wait(40); await p.keyboard.press('Space'); await wait(ms); await up(k); };
			const shot = file => p.screenshot({ path: path.join(dir, file + '.png') });
			const last = () => frames.at(-1);
			const row = () => p.evaluate(() => { const g = __nh.game; return g.myRow()?.[16] ?? null; });
			// Plays like a person: every 180 ms looks only at what is drawn on the screen and picks a direction.
			// think({ me:{x,y}, foes:[{id,type,x,y}], extra, state, t, walk() }) => ({x,y,dash?}) ; coordinates relative to the hero.
			const look = () => p.evaluate(() => {
				const g = __nh.game, r = g.myRow(), s = g.latest(), me = g.playerPos(g.me, {}) || { x: 0, y: 0 }, foes = [], e = s.e;
				const step = window.__estride ??= [6, 7, 8, 5].find(n => e.length % n === 0 && g.enemyPos(e[n] ?? e[0], {})) || 6;
				for (let i = 0; i + step <= e.length; i += step) { const q = g.enemyPos(e[i], {}); if (q && Math.abs(q.x - me.x) < 640 && Math.abs(q.y - me.y) < 360) foes.push({ id: e[i], type: e[i + 1], x: q.x - me.x, y: q.y - me.y }); }
				return { me, foes, state: r?.[16]?.[8] ?? null, extra: r?.[16]?.[9] ?? null, t: s.tm };
			});
			const human = async (ms, think) => {
				let held = '';
				const until = Date.now() + ms * slow;
				while (Date.now() < until) {
					const v = await look();
					v.walk = () => {
						let x = 0, y = 0, close = 0;
						for (const f of v.foes) { const d = Math.hypot(f.x, f.y) || 1; if (d > 230) continue; const k = (1 - d / 230) ** 2; x -= f.x / d * k; y -= f.y / d * k; close += d < 60; }
						const l = Math.hypot(x, y);
						return l < .05 ? { x: Math.cos(v.t * .7), y: Math.sin(v.t * .7) } : { x: (x - y * .45) / l, y: (y + x * .45) / l, dash: close >= 3 };
					};
					const w = think?.(v) ?? v.walk(), l = Math.hypot(w.x, w.y) || 1;
					const keys = l < .02 ? '' : (w.x / l > .38 ? 'D' : w.x / l < -.38 ? 'A' : '') + (w.y / l > .38 ? 'S' : w.y / l < -.38 ? 'W' : '');
					for (const c of held) if (!keys.includes(c)) await p.keyboard.up('Key' + c);
					for (const c of keys) if (!held.includes(c)) await p.keyboard.down('Key' + c);
					held = keys;
					if (w.dash) await p.keyboard.press('Space');
					await wait(180);
				}
				await up(held);
			};
			await scene.play({ p, wait, down, up, press, dash, shot, last, row, look, human });
			const items = await p.evaluate(() => __nh.game?.smithy?.items ?? []);
			await ctx.close();
			ctx = null;
			await video.saveAs(dir + '/play.webm');
			await video.delete();
			if (slow !== 1) {
				fs.renameSync(dir + '/play.webm', dir + '/slow.webm');
				execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', dir + '/slow.webm', '-vf', `setpts=PTS/${slow},fps=30`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', dir + '/play.mp4']);
				fs.rmSync(dir + '/slow.webm');
			}
			fs.writeFileSync(dir + '/proof.json', JSON.stringify({ hero, name, from, tick, items, errors, frames }, null, 1));
			console.log(errors.length ? 'ОШИБКИ' : 'ок', hero, name, JSON.stringify(frames.at(-1)));
			for (const e of errors.slice(0, 3)) console.log(e);
			failed += !!errors.length;
		} finally {
			child.kill('SIGKILL');
			await ctx?.close();
		}
	}
} finally { await browser.close(); }
process.exitCode = failed ? 1 : 0;
