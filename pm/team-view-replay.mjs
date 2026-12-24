// Plays a recording of pm/team-view-record.mjs in a version of the client: the same fight on the same second for "before"
// and "after". The own hero follows the recording too.
// VIDEO=<dir> also writes a recording of the page.
//   PLAYWRIGHT=… [APP=/other/checkout/app] node pm/team-view-replay.mjs <file.rec.json> <out prefix> [second,second…]
// Result: <prefix>-<second>.png and the cost of renderer.draw.
// COVER=1 prints what lies over the own hero at these seconds instead of taking pictures.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), pub = path.resolve(process.env.APP ?? path.join(here, '../app'), 'public');
const [file, prefix, at = '11,15,18'] = process.argv.slice(2);
const rows = JSON.parse(fs.readFileSync(file, 'utf8')), shots = at.split(',').map(Number), errors = [], bench = [];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
// COVER=1: instead of pictures, what lies over the body of the own hero. The body is drawn alone and compared with the frame;
// then every layer is switched off in turn. `lost` is the share of the body one cannot recognise, a layer has the share it takes.
function coverOfOwnHero() {
	const { game, renderer: r } = __nh, c = r.canvas, ctx = c.getContext('2d'), b = game.view.b, t = performance.now(), now = performance.now, rnd = Math.random;
	const mine = b.p.filter((q) => q[0] === game.me), at = r.toScreen(game.local.x, game.local.y, {}), k = r.dpr * r.zoom;
	const box = [Math.round(at.x * r.dpr - 26 * k), Math.round(at.y * r.dpr - 32 * k), Math.round(52 * k), Math.round(51 * k)], px = () => ctx.getImageData(...box).data;
	const gait = new Map([...r.heroMotion].map(([pid, m]) => [pid, m.v > 25])), shake = game.shake;
	performance.now = () => t; Math.random = () => .5; r.heroMoving = (pid) => gait.get(pid) ?? false; game.shake = 0;
	if (r.squad) r.squad.update = () => {}; // without the companions it would take the run for a solo one
	const all = b.p, frame = () => { r.draw(game, 0); return px(); };
	frame();
	// On a clear canvas of its own: the one of the game is opaque, its background would count as the body.
	const alone = new OffscreenCanvas(c.width, c.height).getContext('2d'); alone.setTransform(r.k, 0, 0, r.k, r.ox, r.oy); alone.imageSmoothingEnabled = false;
	b.p = mine; r.drawPlayers(alone, game, t / 1000); if (r.apart) r.drawPlayers(alone, game, t / 1000, true); b.p = all;
	const body = alone.getImageData(...box).data, solid = []; for (let i = 0; i < body.length; i += 4) if (body[i + 3] > 230) solid.push(i);
	const lost = (d) => solid.filter((i) => Math.abs(d[i] - body[i]) + Math.abs(d[i + 1] - body[i + 1]) + Math.abs(d[i + 2] - body[i + 2]) > 90).length / solid.length;
	const base = lost(frame()), out = {}, note = (name, undo) => { const g = base - lost(frame()); undo(); if (g > .03) out[name] = +g.toFixed(2); };
	b.p = mine; note('напарники', () => { b.p = all; });
	const names = []; for (let o = Object.getPrototypeOf(r); o && o !== Object.prototype; o = Object.getPrototypeOf(o)) names.push(...Object.getOwnPropertyNames(o).filter((n) => /^draw./.test(n) && !/Players|Hero|Label|Ground|Enem|Type|Effects/.test(n)));
	for (const n of names) { const own = Object.hasOwn(r, n), was = r[n]; r[n] = () => {}; try { note(n, () => { if (own) r[n] = was; else delete r[n]; }); } catch { delete r[n]; } }
	for (const key of ['numbers', 'particles', 'rings', 'arcs', 'cones', 'crescents', 'zaps', 'ghosts', 'coals', 'coldWaves']) {
		const list = game[key]; if (!Array.isArray(list) || !list.length) continue;
		for (const own of [true, false]) {
			const who = (q) => key === 'numbers' ? !!q.mine : (q.by ?? q.pid) === game.me;
			game[key] = list.filter((q) => who(q) !== own); if (game[key].length !== list.length) note(key + (own ? ' свои' : ' чужие'), () => { game[key] = list; }); game[key] = list;
		}
	}
	// Everything off at once: what is still lost is the error of the meter, not a layer.
	const off = names.map((n) => [n, Object.hasOwn(r, n) ? r[n] : null]); for (const [n] of off) r[n] = () => {};
	const fx = r.drawEffects, en = r.drawEnemies; r.drawEffects = r.drawEnemies = () => {}; b.p = mine; const zero = lost(frame()); b.p = all;
	r.drawEffects = fx; r.drawEnemies = en; for (const [n, was] of off) if (was) r[n] = was; else delete r[n]; delete r.drawEffects; delete r.drawEnemies;
	performance.now = now; Math.random = rnd; delete r.heroMoving; delete r.squad?.update; game.shake = shake;
	return { lost: +base.toFixed(2), zero: +zero.toFixed(2), px: solid.length, near: all.filter((q) => q[0] !== game.me && Math.hypot(q[1] - game.local.x, q[2] - game.local.y) < 60).length, out };
}
const server = http.createServer((req, res) => {
	const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	if (p === '/api/session') { res.setHeader('Content-Type', 'application/json'); return res.end('{"sid":"replay","name":""}'); }
	const f = path.join(pub, p === '/' ? 'index.html' : p);
	if (!f.startsWith(pub) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
	res.setHeader('Content-Type', TYPES[path.extname(f)] ?? 'application/octet-stream');
	res.end(fs.readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--window-size=1280,900', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
try {
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block',
		...(process.env.VIDEO && { recordVideo: { dir: process.env.VIDEO, size: { width: 1280, height: 720 } } }) });
	const p = await ctx.newPage(), born = Date.now();
	p.on('pageerror', (e) => errors.push(e.stack.slice(0, 500)));
	p.on('console', (m) => { if (m.type() === 'error' && !/404|ERR_/.test(m.text())) errors.push(m.text().slice(0, 500)); });
	await p.addInitScript((rows) => {
		for (const [k, v] of Object.entries({ name: 'Анна', mode: 'lunch', hero: 'smith', unlockall: '1' })) localStorage.setItem('nh.' + k, v);
		// A clock that stops with the picture.
		const now = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window), date = Date.now;
		let lost = 0, stopped = 0, waiting = null;
		performance.now = () => (stopped || now()) - lost;
		Date.now = () => Math.round(date() - lost - (stopped ? now() - stopped : 0));
		window.requestAnimationFrame = (cb) => raf((t) => { if (stopped) waiting = cb; else cb(t - lost); });
		const hold = window.__hold = {
			now, still: () => !!stopped,
			stop() { stopped = now(); },
			go() { lost += now() - stopped; stopped = 0; const cb = waiting; waiting = null; if (cb) window.requestAnimationFrame(cb); },
		};
		// The recording instead of a socket.
		window.WebSocket = class {
			constructor() {
				this.readyState = 1;
				setTimeout(() => { this.onopen?.({}); for (const [t, d] of rows) if (t < -4) this.onmessage({ data: d }); }, 30);
				let i = rows.findIndex(([t]) => t >= -4), t0 = 0;
				const step = () => {
					if (!stopped && window.__nh?.renderer.sprites.ready) {
						t0 ||= performance.now() + 100;
						hold.t = (performance.now() - t0) / 1000;
						while (i < rows.length && rows[i][0] / 1000 <= hold.t) this.onmessage({ data: rows[i++][1] });
						if (hold.at?.length && hold.t >= hold.at[0]) { hold.at.shift(); hold.stop(); }
					}
				};
				this.timer = setInterval(step, 4);
			}
			send(raw) { const m = JSON.parse(raw); if (m.t === 'ping') this.onmessage({ data: JSON.stringify({ t: 'pong', c: m.c }) }); }
			close() { clearInterval(this.timer); }
		};
		window.WebSocket.OPEN = 1;
	}, rows);
	await p.goto(base + '/');
	await p.waitForFunction(() => window.__nh?.renderer.sprites.ready);
	await p.evaluate((shots) => {
		const { game, renderer } = __nh, update = game.update, draw = renderer.draw, cost = window.__cost = [];
		__hold.at = shots;

		game.update = function (...a) {
			update.apply(this, a);
			const { a: from, b: to, t } = this.view, mine = (s) => s?.p.find((r) => r[0] === this.me), q = mine(to), o = mine(from) ?? q;
			if (q) { this.local.x = +o[1] + (q[1] - o[1]) * (t ?? 1); this.local.y = +o[2] + (q[2] - o[2]) * (t ?? 1); }
		};
		renderer.draw = function (...a) { const t = performance.now(); draw.apply(this, a); if (__hold.t > 5 && !__hold.still()) cost.push(performance.now() - t); };
	}, process.env.VIDEO ? [] : shots);
	await p.mouse.move(8, 295);
	for (const s of process.env.VIDEO ? [] : shots) {
		await p.waitForFunction((s) => !__hold.at.includes(s), s, { timeout: 60000, polling: 20 });
		await sleep(80);
		if (process.env.COVER) { console.log(JSON.stringify({ s, ...await p.evaluate(coverOfOwnHero) })); await p.evaluate(() => __hold.go()); continue; }
		await p.screenshot({ path: `${prefix}-${s}.png` });
		// The same second drawn again and again: a busy machine hardly shakes the lower half of the times.
		bench.push(await p.evaluate(() => {
			const { game, renderer } = __nh, times = [], clock = __hold.now;
			for (let i = 0; i < 300; i++) { const t = clock(); renderer.draw(game, 0); times.push(clock() - t); }
			times.sort((a, b) => a - b);
			return [times[30], times[150]].map((v) => +v.toFixed(2));
		}));
		await p.evaluate(() => __hold.go());
	}
	if (process.env.VIDEO) await p.waitForFunction(() => __hold.t > 19.5, null, { timeout: 60000 });
	const start = (Date.now() - born) / 1000 - await p.evaluate(() => __hold.t); // where the fight begins in the video
	const cost = await p.evaluate(() => __cost.sort((a, b) => a - b)), q = (k) => cost[Math.floor(cost.length * k)]?.toFixed(2);
	const seen = await p.evaluate(() => ({ heroes: __nh.game.latest()?.p.length, enemies: __nh.game.latest()?.e.length, dpr: __nh.renderer.dpr }));
	console.log(JSON.stringify({ prefix: path.basename(prefix), frames: cost.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), bench, start: +start.toFixed(2), ...seen, errors: [...new Set(errors)].slice(0, 3) }));
	if (process.env.VIDEO) await Promise.race([ctx.close(), sleep(60000)]);
} catch (e) { console.log(e.message, errors.slice(0, 3)); process.exitCode = 1; } finally { await Promise.race([browser.close(), sleep(3000)]); }
process.exit();
