// The same scenes as run.mjs, filmed frame by frame: the server and the page share a clock that moves only between
// two frames, so a loaded machine cannot spoil the recording.
//   PLAYWRIGHT=/path/to/playwright/index.mjs node pm/evo687/steps.mjs <hero> <scene,scene> [out dir]
// KEYS=1 shows the held keys and the title of the scene. Result: play.mp4 (1280x720, 30 frames a second, normal speed), proof.json.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), app = path.join(here, '../../app');
const [hero, wanted, out = path.join(here, '../../../horde-687/shots')] = process.argv.slice(2);
const { scenes } = await import(pathToFileURL(path.join(here, hero + '.mjs')).href);
const viewport = { width: 1280, height: 720 }, TICK = 1000 / 30;

function stopwatch(keys) {
	const now = performance.now.bind(performance), date = Date.now, raf = window.requestAnimationFrame.bind(window), Real = window.WebSocket;
	let frozen = null, base = 0, queue = [];
	performance.now = () => frozen ?? now();
	Date.now = () => (frozen === null ? date() : Math.round(base + frozen));
	window.requestAnimationFrame = cb => {
		if (frozen !== null) { queue.push(cb); return 0; }
		return raf(t => { if (frozen !== null) queue.push(cb); else cb(t); });
	};
	const film = window.__film = { sent: 0, got: 0,
		freeze() { frozen = now(); base = date() - frozen; },
		step(ms) { frozen += ms; const q = queue; queue = []; for (const cb of q) cb(frozen); } };
	window.WebSocket = class extends Real {
		constructor(...a) { super(...a); this.addEventListener('message', () => film.got++); }
		send(d) { film.sent++; super.send(d); }
	};
	if (keys) addEventListener('DOMContentLoaded', () => {
		const box = document.createElement('div');
		box.style.cssText = 'position:fixed;left:230px;top:620px;z-index:99999;font:700 34px/48px Arial;color:#ffe14d;background:#000c;padding:0 14px;border-radius:8px;pointer-events:none';
		film.keys = text => { box.textContent = 'клавиши: ' + (text || '—'); };
		film.keys('');
		const title = document.createElement('div');
		title.style.cssText = 'position:fixed;left:0;right:0;top:86px;z-index:99999;text-align:center;font:700 30px/44px Arial;color:#fff;text-shadow:0 0 6px #000,0 2px 3px #000;pointer-events:none';
		title.textContent = keys.title ?? '';
		document.body.append(box, title);
	});
}
function look() {
	const g = __nh.game, r = g.myRow(), s = g.latest(), me = g.playerPos(g.me, {}) || { x: 0, y: 0 }, foes = [], e = s.e;
	const step = window.__estride ??= [6, 7, 8, 5].find(n => e.length % n === 0 && g.enemyPos(e[n] ?? e[0], {})) || 6;
	for (let i = 0; i + step <= e.length; i += step) { const q = g.enemyPos(e[i], {}); if (q && Math.abs(q.x - me.x) < 640 && Math.abs(q.y - me.y) < 360) foes.push({ id: e[i], type: e[i + 1], x: q.x - me.x, y: q.y - me.y }); }
	return { me, foes, state: r?.[16]?.[8] ?? null, extra: r?.[16]?.[9] ?? null, t: s.tm };
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
try {
	for (const name of wanted.split(',')) {
		const scene = scenes[name];
		assert(scene, 'нет сцены ' + name);
		const dir = path.join(out, hero, name);
		fs.rmSync(dir, { recursive: true, force: true });
		fs.mkdirSync(dir, { recursive: true });
		const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'server-steps.mjs')).href, 'server/server.js'], {
			cwd: app, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
			env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: '19687', HORDE_RUNS_DIR: dir + '/runs', HERO: hero, SCENE: name },
		});
		const frames = [], errors = [], waiting = new Map();
		let id = 0, ctx;
		child.stderr.on('data', d => { if (/Error|^\s+at /m.test(d)) errors.push('server: ' + d.toString().slice(0, 600)); });
		child.on('message', m => { if (m.f) frames.push(m.f); waiting.get(m.id)?.(m); waiting.delete(m.id); });
		const ask = m => new Promise(done => { waiting.set(++id, done); child.send({ ...m, id }); });
		const mp4 = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', dir + '/play.mp4'], { stdio: ['pipe', 'ignore', 'inherit'] });
		try {
			const ready = await new Promise((done, fail) => { child.on('message', m => m.ready && done(m.ready)); child.on('exit', () => fail(Error('сервер остановился ' + errors))); });
			ctx = await browser.newContext({ viewport, screen: viewport, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block' });
			const p = await ctx.newPage();
			p.setDefaultTimeout(90000);
			p.on('pageerror', e => errors.push(e.stack.slice(0, 600)));
			await p.addInitScript(stopwatch, process.env.KEYS ? { title: scene.title } : null);
			await p.addInitScript(id => { for (const [k, v] of Object.entries({ name: 'Проверка', mode: 'lunch', hero: id, unlockall: '1' })) localStorage.setItem('nh.' + k, v); }, hero);
			await p.goto('http://127.0.0.1:' + ready + '/');
			await p.waitForFunction(() => window.__nh?.net.connected && __nh.renderer.sprites.ready);
			await p.locator('#menu-create').click();
			await p.waitForFunction(() => __nh.state.lobby?.code);
			await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.latest()?.p.length && __nh.game.smithy?.levels);
			await p.mouse.move(8, 295);
			await p.evaluate(() => __film.freeze());
			await sleep(100);
			await ask({ freeze: true });
			const settle = async () => {
				for (let n = 0; n < 3000; n++) {
					const mine = await p.evaluate(() => [__film.sent, __film.got]), theirs = await ask({});
					if (theirs.got >= mine[0] && mine[1] >= theirs.sent) return;
					await sleep(1);
				}
				throw Error('сообщения не дошли');
			};
			const wait = async ms => {
				for (let i = 0; i < Math.round(ms / TICK); i++) {
					await ask({ tick: TICK });
					await settle();
					await p.evaluate(ms => { __film.step(ms / 2); __film.step(ms / 2); }, TICK);
					const jpg = await p.screenshot({ type: 'jpeg', quality: 88 });
					if (!mp4.stdin.write(jpg)) await once(mp4.stdin, 'drain');
				}
			};
			const names = { W: '↑', A: '←', S: '↓', D: '→' };
			let held = '';
			const keys = async (next, dash = false) => {
				for (const c of held) if (!next.includes(c)) await p.keyboard.up('Key' + c);
				for (const c of next) if (!held.includes(c)) await p.keyboard.down('Key' + c);
				held = next;
				if (dash) await p.keyboard.press('Space');
				await p.evaluate(s => __film.keys?.(s), [...held].map(c => names[c]).join(' ') + (dash ? ' рывок' : ''));
			};
			const press = async (k, ms) => { await keys(k); await wait(ms); await keys(''); };
			const dash = async (k, ms = 260) => { await keys(k); await wait(40); await keys(k, true); await wait(ms); await keys(''); };
			const shot = file => p.screenshot({ path: path.join(dir, file + '.png') });
			// Every 180 ms looks only at what is drawn on the screen and picks a direction, see run.mjs.
			const human = async (ms, think) => {
				for (let spent = 0; spent < ms; spent += 180) {
					const v = await p.evaluate(look);
					v.walk = () => {
						let x = 0, y = 0, close = 0;
						for (const f of v.foes) { const d = Math.hypot(f.x, f.y) || 1; if (d > 230) continue; const k = (1 - d / 230) ** 2; x -= f.x / d * k; y -= f.y / d * k; close += d < 60; }
						const l = Math.hypot(x, y);
						return l < .05 ? { x: Math.cos(v.t * .7), y: Math.sin(v.t * .7) } : { x: (x - y * .45) / l, y: (y + x * .45) / l, dash: close >= 3 };
					};
					const w = think?.(v) ?? v.walk(), l = Math.hypot(w.x, w.y) || 1;
					await keys(l < .02 ? '' : (w.x / l > .38 ? 'D' : w.x / l < -.38 ? 'A' : '') + (w.y / l > .38 ? 'S' : w.y / l < -.38 ? 'W' : ''), w.dash);
					await wait(166.7);
				}
				await keys('');
			};
			await scene.play({ p, wait, down: keys, up: () => keys(''), press, dash, shot, last: () => frames.at(-1), look: () => p.evaluate(look), human });
			mp4.stdin.end();
			await once(mp4, 'exit');
			fs.writeFileSync(dir + '/proof.json', JSON.stringify({ hero, name, errors, frames }, null, 1));
			console.log(errors.length ? 'ОШИБКИ' : 'ок', hero, name, JSON.stringify(frames.at(-1)), errors.slice(0, 2).join('\n'));
			if (errors.length) process.exitCode = 1;
		} finally {
			mp4.stdin.destroy();
			child.removeAllListeners('exit');
			child.kill('SIGKILL');
			await ctx?.close();
			fs.rmSync(dir + '/runs', { recursive: true, force: true });
		}
	}
} finally { await Promise.race([browser.close(), sleep(4000)]); }
process.exit();
