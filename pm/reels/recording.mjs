// Воспроизводит штатные снимки забега в игровом клиенте, по одному кадру.
// Все запросы обслуживаются локальными файлами, без подключения к комнате.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

export async function filmRecording(browser, scene, dir, publicDir) {
	const { rows, seed, impact, glazed } = JSON.parse(await fs.readFile(new URL(scene.recording, import.meta.url)));
	const viewport = { width: 1280, height: 720 };
	const ctx = await browser.newContext({ viewport, screen: viewport, deviceScaleFactor: 1, serviceWorkers: 'block', locale: 'ru-RU' });
	const name = path.basename(dir), errors = [];
	try {
		const page = await ctx.newPage();
		page.on('pageerror', err => errors.push(err.message));
		page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
		await page.route('**/*', async route => {
			const url = new URL(route.request().url());
			if (url.origin !== 'http://127.0.0.1') return route.abort();
			if (url.pathname === '/api/session') return route.fulfill({ json: { sid: 'replay', portal: false } });
			const file = path.resolve(publicDir, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
			if (!file.startsWith(publicDir + path.sep)) return route.abort();
			try { await fs.access(file); } catch { return route.fulfill({ status: 404, body: '' }); }
			await route.fulfill({ path: file });
		});
		await page.addInitScript(() => {
			// До загрузки часы идут обычно. После остановки кадры двигает съёмка.
			const now = performance.now.bind(performance), date = Date.now, raf = requestAnimationFrame.bind(window);
			let clock = null, origin = 0, queue = [];
			performance.now = () => clock ?? now();
			Date.now = () => clock === null ? date() : Math.round(origin + clock);
			window.requestAnimationFrame = cb => clock === null
				? raf(t => clock === null ? cb(t) : queue.push(cb)) : (queue.push(cb), 0);
			window.replayClock = {
				stop() { clock = now(); origin = date() - clock; },
				step(ms) {
					clock += ms;
					const callbacks = queue;
					queue = [];
					for (const cb of callbacks) cb(clock);
				},
			};
			localStorage.setItem('nh.name', 'Алхимик');
			window.WebSocket = class {
				static OPEN = 1;
				readyState = 1;
				constructor() { window.replaySocket = this; setTimeout(() => this.onopen?.({}), 0); }
				send(raw) {
					const m = JSON.parse(raw);
					if (m.t === 'ping') this.onmessage?.({ data: JSON.stringify({ t: 'pong', c: m.c }) });
				}
				close() { this.readyState = 3; }
			};
		});
		await page.goto('http://127.0.0.1/');
		await page.waitForFunction(() => window.__nh?.renderer.sprites.ready && window.replaySocket?.onmessage);
		await page.evaluate(() => {
			const { game, renderer } = window.__nh, update = game.update;
			renderer.dprCtl.lock(1);
			game.update = function (...args) {
				update.apply(this, args);
				const { a, b, t } = this.view, to = b?.p.find(row => row[0] === this.me);
				if (!to) return;
				const from = a?.p.find(row => row[0] === this.me) ?? to;
				this.local.x = from[1] + (to[1] - from[1]) * (t ?? 1);
				this.local.y = from[2] + (to[2] - from[2]) * (t ?? 1);
			};
		});
		// Останавливаем часы после загрузки арта. На каждые 100 мс приходят
		// те же снимки, что в бою. Между ними клиент сам рисует движение.
		await page.evaluate(seed => {
			replayClock.stop();
			// Клиентские искры в обоих дублях получают одну последовательность.
			Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
		}, seed);
		await page.waitForTimeout(100);
		const frames = path.join(dir, 'frames');
		await fs.mkdir(frames, { recursive: true });
		const total = Math.round(scene.length * 30), warm = Math.round(scene.offset * 30);
		let row = 0, clock = 0;
		for (let i = 0; i < warm + total; i++) {
			const ms = Math.round(i * 1000 / 30), due = [];
			while (row < rows.length && rows[row][0] <= ms) due.push(rows[row++][1]);
			if (due.length) await page.evaluate(batch => {
				for (const msg of batch) window.replaySocket.onmessage({ data: JSON.stringify(msg) });
			}, due);
			await page.evaluate(dt => { replayClock.step(dt / 2); replayClock.step(dt / 2); }, ms - clock);
			clock = ms;
			if (i < warm) continue;
			const png = await page.evaluate(() => {
				const { game, renderer } = __nh;
				if (!game.running || !game.myRow()) throw Error('Нет играющего Алхимика в снимке');
				return renderer.canvas.toDataURL('image/png').split(',')[1];
			});
			await fs.writeFile(path.join(frames, String(i - warm).padStart(4, '0') + '.png'), Buffer.from(png, 'base64'));
		}
		assert.deepEqual(errors, []);
		const master = path.join(dir, 'master.mp4');
		execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(frames, '%04d.png'),
			'-frames:v', String(total), '-an', '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', master]);
		const lobby = path.join(dir, '..', name + '.mp4');
		execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', master, '-vf', 'scale=864:486:flags=area', '-an',
			'-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-maxrate', '520k', '-bufsize', '160k',
			'-pix_fmt', 'yuv420p', '-movflags', '+faststart', lobby]);
		assert((await fs.stat(lobby)).size < 420000, 'Ролик лобби превысил лимит');
		await fs.writeFile(path.join(dir, 'reel.json'), JSON.stringify({ name, seed, impact, glazed, seconds: scene.length,
			cues: scene.steps.map(step => step[0]), errors }));
	} finally { await ctx.close(); }
}
