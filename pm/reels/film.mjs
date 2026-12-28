// #709. Films the staged scenes in the real client, frame by frame.
//   PLAYWRIGHT=/path/to/playwright/index.mjs node pm/reels/film.mjs [scene,scene|all] [out dir] [--hd]
// The server and the page share a clock that moves only between two frames, so a loaded machine changes nothing
// and a scene plays the same way in every take. Only the phase of an animation may differ. Names, bars and the HUD stay out of the frame.
// Result: <scene>.mp4 (needs ffmpeg) and per scene frames/*.png, reel.json with what the server counted.
// `all` also puts the reels and their words into app/public, see pack.mjs.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { MOVES } from '../../app/public/shared/card-brief.js';
import { scenes } from './scenes.mjs';
import { filmRecording } from './recording.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), app = path.join(here, '../../app');
const [wanted = 'all', out = path.join(here, '../../../night-horde-media/в работе/horde-709/reels')] = process.argv.slice(2);
const moves = Object.keys(MOVES);
const names = wanted === 'all' ? Object.keys(scenes) : wanted.split(',');
const TICK = 1000 / 30, SIGN = 1.3, BRIGHT = 'brightness(1.45) saturate(1.1)';

// Where the camera stands at t: an easy glide between the keys [t, x, y, width].
function camera(keys, t) {
	const i = keys.findLastIndex(k => k[0] <= t), a = keys[Math.max(0, i)], b = keys[i + 1];
	if (i < 0 || !b) return a.slice(1);
	const u = (t - a[0]) / (b[0] - a[0]), k = u * u * (3 - 2 * u);
	return [1, 2, 3].map(j => a[j] + (b[j] - a[j]) * k);
}

// Runs in the page before the game: a clock that can be stopped and a counter of messages.
function stopwatch() {
	const now = performance.now.bind(performance), date = Date.now, raf = window.requestAnimationFrame.bind(window), Real = window.WebSocket;
	let frozen = null, base = 0, queue = [];
	performance.now = () => frozen ?? now();
	Date.now = () => (frozen === null ? date() : Math.round(base + frozen));
	window.requestAnimationFrame = cb => {
		if (frozen !== null) { queue.push(cb); return 0; }
		return raf(t => { if (frozen !== null) queue.push(cb); else cb(t); });
	};
	const film = window.__film = { sent: 0, got: 0,
		freeze() { frozen = now(); base = date() - frozen; let s = 709; Math.random = () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296); },
		step(ms) { frozen += ms; const q = queue; queue = []; for (const cb of q) cb(frozen); return film.sent; } };
	window.WebSocket = class extends Real {
		constructor(...a) { super(...a); this.addEventListener('message', () => film.got++); }
		send(d) { film.sent++; super.send(d); }
	};
}
// Runs in the page once the scene stands: a still camera, no name, no bars.
function direct({ origin, from, hide }) {
	const { game, renderer } = __nh;
	__film.step(1000 / 60);
	game.posTimer = .005; // the hero's place goes out on the same frames in every take
	Object.assign(game.local, { x: origin.x + from[0], y: origin.y + from[1] });
	renderer.dprCtl.lock(1);
	window.__aim = ([x, y, w]) => { renderer.baseZoom = innerWidth / w; game.cameraAnchor = () => ({ x: origin.x + x, y: origin.y + y }); };
	game.visual = { ...game.visual, numbers: 'off' };
	game.meta(game.me).name = '';
	renderer.drawVerbBar = () => {};
	const ctx = renderer.ctx, rect = ctx.fillRect;
	ctx.fillRect = function (x, y, w, h) { if (h !== 4 || w > 32) rect.call(this, x, y, w, h); };
	const box = ctx.rect;
	ctx.rect = function (x, y, w, h) { if (h !== 3) box.call(this, x, y, w, h); }; // health of a wounded enemy
	renderer.drawSigns = () => {};
	for (const what of hide) renderer[what] = () => {};
	const { rings } = game; // circles where an ordinary shot lands: they hide the enemies in a small frame
	rings.push = ring => (ring.fill && ring.life === .33 ? rings.length : Array.prototype.push.call(rings, ring));
}
// The frame: the game canvas a little brighter than the night, and the mark of the movement at the bottom, where it hides nobody.
function shoot({ sign, bright, compact }) {
	const { game, renderer } = __nh, f = window.__frame ??= Object.assign(document.createElement('canvas'), compact ? { width: 960, height: 540 } : { width: innerWidth, height: innerHeight });
	const c = f.getContext('2d'), at = renderer.toScreen(game.local.x, game.local.y, {});
	c.filter = bright;
	c.drawImage(renderer.canvas, 0, 0, f.width, f.height);
	c.filter = 'none';
	if (sign) {
		const { cell, word, k } = sign, icons = window.__moves, h = 60;
		c.save();
		const scale = f.width / 960;
		c.scale(scale, scale);
		c.font = '700 44px "Alegreya SC"';
		const text = cell < 0 ? 18 : 72, w = c.measureText(word).width + text + 16, x = (960 - w) / 2, y = f.height / scale - 72 - 14 * k;
		c.globalAlpha = k;
		c.fillStyle = '#12100e';
		c.fillRect(x, y, w, h);
		c.fillStyle = '#d9903a';
		c.fillRect(x, y + h, w, 5);
		c.imageSmoothingEnabled = false;
		if (cell >= 0) c.drawImage(icons, cell * 32, 0, 32, 32, x + 12, y + 4, 52, 52);
		c.fillStyle = '#ffe3ae';
		c.textBaseline = 'middle';
		c.fillText(word, x + text, y + h / 2 + 1);
		c.restore();
	}
	return { png: f.toDataURL('image/png'), hero: [Math.round(at.x), Math.round(at.y)] };
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
try {
	for (const name of names) {
		const scene = scenes[name];
		assert(scene, 'нет сцены ' + name);
		const hd = process.argv.includes('--hd');
		const size = hd || scene.hero === 'ranger' || scene.hero === 'spearmaiden'
			? { width: 1280, height: 720 } : { width: 960, height: 540 };
		const dir = path.resolve(out, name);
		fs.rmSync(dir, { recursive: true, force: true });
		fs.mkdirSync(dir + '/frames', { recursive: true });
		if (scene.recording) {
			await filmRecording(browser, scene, dir, path.join(app, 'public'));
			continue;
		}
		const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'stage-server.mjs')).href, 'server/server.js'], {
			cwd: app, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
			env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: '19709', HORDE_RUNS_DIR: dir + '/runs', SCENE: name },
		});
		const errors = [], waiting = new Map();
		let id = 0, ctx;
		child.stderr.on('data', d => errors.push('server: ' + d));
		child.on('message', m => { waiting.get(m.id)?.done(m); waiting.delete(m.id); });
		let gone = null;
		child.on('exit', code => { gone = Error('сервер остановился, код ' + code + ': ' + errors.join('').slice(0, 2000)); for (const { fail } of waiting.values()) fail(gone); });
		const ask = m => new Promise((done, fail) => {
			if (gone) return fail(gone);
			waiting.set(++id, { done, fail });
			child.send({ ...m, id });
		});
		try {
			const [{ ready }] = await Promise.race([once(child, 'message'), once(child, 'exit').then(() => [{}])]);
			assert(ready, 'сервер не поднялся: ' + errors.join(''));
			ctx = await browser.newContext({ viewport: scene.viewport ?? size, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block' });
			const p = await ctx.newPage();
			p.on('pageerror', e => errors.push(e.stack));
			p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
			await p.addInitScript(stopwatch);
			await p.addInitScript(hero => { for (const [k, v] of Object.entries({ name: 'Проба', mode: 'lunch', hero, unlockall: '1' })) localStorage.setItem('nh.' + k, v); }, scene.hero);
			await p.goto('http://127.0.0.1:' + ready + '/');
			await p.waitForFunction(() => window.__nh?.net.connected && __nh.renderer.sprites.ready);
			await p.locator('#menu-create').click();
			await p.waitForFunction(() => __nh.state.lobby?.code);
			await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.latest()?.p.length && __nh.game.smithy?.levels);

			await p.evaluate(() => __film.freeze());
			await sleep(100); // the last messages of the running clock land first
			const { origin } = await ask({ freeze: true });
			await p.evaluate(direct, { origin, from: scene.from, hide: scene.hide ?? [] });
			const settle = async () => {
				for (let n = 0; ; n++) {
					const [mine, theirs] = [await p.evaluate(() => [__film.sent, __film.got]), await ask({})];
					if (theirs.got >= mine[0] && mine[1] >= theirs.sent) return;
					assert(n < 2000, 'сообщения не дошли');
					await sleep(1);
				}
			};
			let held = '', last;
			await p.evaluate(async () => {
				await document.fonts.load('700 44px "Alegreya SC"', 'Рывок · пробел');
				window.__moves = Object.assign(new Image(), { src: '/sprites/evo_moves.png' });
				await window.__moves.decode();
			});
			const log = [], hand = scene.hand, warm = Math.round((scene.warm ?? 1) * 30), total = Math.round(scene.length * 30);
			let n = 0;
			const cues = scene.steps.map(() => null);
			for (let i = -warm; i < total; i++) {
				const t = i / 30;
				const keys = hand.filter(h => h.length === 3 && t >= h[0] && t < h[1]).map(h => h[2]).join('');
				for (const c of held) if (!keys.includes(c)) await p.keyboard.up('Key' + c);
				for (const c of keys) if (!held.includes(c)) await p.keyboard.down('Key' + c);
				held = keys;
				if (hand.some(h => h[1] === 'dash' && Math.round(h[0] * 30) === i)) await p.keyboard.press('Space');
				last = await ask({ tick: TICK });
				await settle();
				// In slow motion the same tick is drawn several times on the way.
				const slow = i < 0 ? 1 : scene.slow?.find(s => t >= s[0] && t < s[1])?.[2] ?? 1;
				for (let j = 0; j < slow; j++) {
					await p.evaluate(([ms, view]) => { __aim(view); __film.step(ms / 2); __film.step(ms / 2); }, [TICK / slow, camera(scene.camera, t + j / slow / 30)]);
					if (i < 0 || scene.cut?.some(c => t >= c[0] && t < c[1])) continue;
					scene.steps.forEach((s, x) => { if (t >= s[0] - 1e-6) cues[x] ??= +(n / 30).toFixed(3); });
					const x = scene.steps.findLastIndex((s, x) => (s[2] || s[4]) && cues[x] !== null), age = x < 0 ? 9 : n / 30 - cues[x];
					const long = scene.steps[x]?.[3] ?? SIGN;
					const sign = age < long ? { cell: moves.indexOf(scene.steps[x][2]), word: scene.steps[x][4] ?? MOVES[scene.steps[x][2]] + (scene.steps[x][2] === 'dash' ? ' · пробел' : ''), k: Math.min(1, age / .1 + .3, (long - age) / .2) } : null;
					const { png, hero } = await p.evaluate(shoot, { sign, bright: BRIGHT, compact: scene.hero === 'ranger' && !hd });
					fs.writeFileSync(path.join(dir, 'frames', String(n++).padStart(4, '0') + '.png'), Buffer.from(png.split(',')[1], 'base64'));
					log.push({ t: +t.toFixed(3), hero, ...last.state });
				}
				await settle();
			}
			fs.writeFileSync(dir + '/reel.json', JSON.stringify({ name, ...scene, seconds: n / 30, cues, errors, log }, null, 1));
			const end = n / 30 - .16;
			execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', dir + '/frames/%04d.png', '-vf', `scale=864:486:flags=area,fade=t=in:d=0.12,fade=t=out:st=${end.toFixed(3)}:d=0.16`,
				'-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'animation', '-crf', '34', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(out, name + '.mp4')]);
			console.log(errors.length ? 'ОШИБКИ' : 'ок', name, JSON.stringify(last.state), errors.slice(0, 2).join('\n'));
			if (errors.length) process.exitCode = 1;
		} finally {
			child.kill('SIGTERM');
			await ctx?.close();
			fs.rmSync(dir + '/runs', { recursive: true, force: true });
		}
	}
} finally { await Promise.race([browser.close(), sleep(5000)]); } // Chrome may leave a pipe open and never report its end
// The full set goes straight into the game.
if (wanted === 'all' && !process.exitCode) execFileSync(process.execPath, [path.join(here, 'pack.mjs'), out], { stdio: 'inherit' });
process.exit();
