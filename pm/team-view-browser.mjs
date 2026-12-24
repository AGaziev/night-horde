// Five players on 1280×720 in the real client: what the edge pointers and a fallen ally look like and where they are.
//   PLAYWRIGHT=/path/to/playwright/index.mjs node pm/team-view-browser.mjs <scene,scene|all> <out dir>
// APP=/other/checkout/app runs another version of the game on the same scenes.
// Result: <scene>.png and <scene>.json (every pointer with its boxes, what it covers, jumps between frames).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const { scenes, CAST } = await import('./team-view-scenes.mjs');
const here = path.dirname(fileURLToPath(import.meta.url)), app = process.env.APP ?? path.join(here, '../app');
const [wanted = 'all', out = '/tmp/team-view'] = process.argv.slice(2);
const names = wanted === 'all' ? Object.keys(scenes) : wanted.split(',');
const viewport = { width: 1280, height: 720 };
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
let failed = 0;
async function play(name) {
	const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'team-view-')), errors = [];
	const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'team-view-server.mjs')).href, 'server/server.js'], {
		cwd: app, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
		env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: '19692', HORDE_RUNS_DIR: dir + '/runs', SCENE: name },
	});
	child.stderr.on('data', (d) => { const s = d.toString(); if (/Error|^\s+at /m.test(s)) errors.push('server: ' + s.slice(0, 600)); });
	let ctx;
	try {
		const { ready } = await Promise.race([once(child, 'message').then((a) => a[0]), once(child, 'exit').then(() => ({})), sleep(15000, {}, { ref: false })]);
		if (!ready) throw new Error('server is not up: ' + errors.join('\n'));
		const base = 'http://127.0.0.1:' + ready;
		ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block' });
		const p = await ctx.newPage();
		p.setDefaultTimeout(60000);
		p.on('pageerror', (e) => errors.push(e.stack.slice(0, 600)));
		await p.route('**/*', (r) => (r.request().url().startsWith(base + '/') ? r.continue() : r.abort()));
		await p.addInitScript(([who, hero]) => { for (const [k, v] of Object.entries({ name: who, mode: 'lunch', hero, unlockall: '1' })) localStorage.setItem('nh.' + k, v); }, CAST[0]);
		await p.goto(base + '/');
		await p.waitForFunction(() => window.__nh?.net.connected && __nh.renderer.sprites.ready);
		await p.locator('#menu-create').click();
		await p.waitForFunction(() => __nh.state.lobby?.code);
		await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest()?.p.length === 5);
		if (scenes[name].chat) await p.locator('#chat-toggle').click();
		await p.mouse.move(8, 295);
		await sleep(scenes[name].wait ?? 3500);
		// Every drawn frame for four seconds: the place of each pointer by its caption.
		const track = await p.evaluate(() => new Promise((done) => {
			const rows = [], t0 = performance.now(), o = __nh.renderer.overlay, draw = o.arrows;
			o.arrows = function (list, bounds) {
				draw.call(this, list, bounds);
				if (list) rows.push([performance.now() - t0, list.map((a) => [a.kind ?? '', a.name, +a.x.toFixed(1), +a.y.toFixed(1), +a.ang.toFixed(3)])]);
				if (performance.now() - t0 > 2500) { o.arrows = draw; done(rows); }
			};
		}));
		await p.screenshot({ path: path.join(out, name + '.png') });
		const seen = await p.evaluate(() => {
			const box = (r) => [r.x, r.y, r.width, r.height].map(Math.round);
			const hud = [];
			for (const n of document.querySelectorAll('.hud-left > *, .hud-center > *, #hud-allies, #hud-pause, #hud-boss, #hud-support, #hud-marks, #hud-dash, #hud-item, #snd, #chat-toggle, .fx-minimap, #smithy-dock, #hud-caravan, #banner, #chat-panel, #toasts > *')) {
				const r = n.getBoundingClientRect();
				if (r.width && r.height && getComputedStyle(n).visibility !== 'hidden') hud.push([n.id || n.className, ...box(r)]);
			}
			const arrows = [...document.querySelectorAll('.fx-arrow')].filter((n) => n.style.display !== 'none').map((n) => ({ kind: n.className, text: n.querySelector('span').textContent,
				icon: box((n.querySelector('polygon') ?? n.firstElementChild).getBoundingClientRect()), label: box(n.querySelector('span').getBoundingClientRect()) }));
			const g = __nh.game, r = __nh.renderer;
			const heroes = g.view.b.p.map((row) => { const q = g.playerPos(row[0], {}), s = r.toScreen(q.x, q.y, {}); return [g.meta(row[0]).name, row[5], Math.round(s.x), Math.round(s.y)]; });
			return { hud, arrows, heroes, box: { ...r.arrowBox, obs: undefined, soft: undefined }, dpr: r.dpr, zoom: r.zoom };
		});
		const hit = (a, b) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
		for (const a of seen.arrows) {
			a.covers = seen.hud.filter(([, ...b]) => hit(a.icon, b) || hit(a.label, b)).map(([n]) => n);
			a.over = seen.arrows.filter((b) => b !== a && (hit(a.icon, b.icon) || hit(a.icon, b.label) || hit(a.label, b.label))).map((b) => b.text);
			const dx = Math.max(a.label[0] - a.icon[0] - a.icon[2], a.icon[0] - a.label[0] - a.label[2], 0), dy = Math.max(a.label[1] - a.icon[1] - a.icon[3], a.icon[1] - a.label[1] - a.label[3], 0);
			a.gap = Math.round(Math.hypot(dx, dy)); // the caption away from its own arrow
		}
		const jumps = {}, last = new Map();
		for (const [, list] of track) for (const [kind, who, x, y] of list) {
			const k = kind + ' ' + who, q = last.get(k);
			if (q) { const d = Math.hypot(x - q[0], y - q[1]); if (d > 24) (jumps[k] ??= []).push(Math.round(d)); }
			last.set(k, [x, y]);
		}
		const sets = track.map(([, l]) => l.map((a) => a[0] + ' ' + a[1]).sort().join('|'));
		const flips = sets.filter((s, i) => i && s !== sets[i - 1]).length;
		fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify({ name, errors, ...seen, frames: track.length, jumps, flips, track }, null, 1));
		console.log(`\n## ${name}: кадров ${track.length}, перестановок набора ${flips}, скачки >24px ${JSON.stringify(jumps)}`);
		console.log('рамка', JSON.stringify(seen.box), 'герои', JSON.stringify(seen.heroes));
		for (const a of seen.arrows) console.log(` ${a.text.padEnd(18)} стрелка ${a.icon} подпись ${a.label} отрыв ${a.gap}`, a.covers.length ? 'НА ' + a.covers : '', a.over.length ? 'ЗАДЕВАЕТ ' + a.over : '');
		for (const e of errors.slice(0, 3)) console.log('ОШИБКА', e);
		failed += !!errors.length;
	} finally {
		child.kill('SIGKILL');
		await Promise.race([ctx?.close(), sleep(3000)]);
		fs.rmSync(dir, { recursive: true, force: true });
	}
}
try {
	// Two at a time: the machine is shared.
	for (let i = 0; i < names.length; i += 2) await Promise.all(names.slice(i, i + 2).map((n) => play(n).catch((e) => { failed++; console.log('\n## ' + n + ' упала', e.message); })));
} finally { await Promise.race([browser.close(), sleep(3000)]); }
process.exit(failed ? 1 : 0);
