// #552. Run from repository root with PLAYWRIGHT_MODULE and REVIEW_OUTPUT set. No system share or clipboard writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = process.env.REVIEW_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'results-png-'));
fs.mkdirSync(out, { recursive: true });
const port = process.env.PORT || '34552', base = 'http://127.0.0.1:' + port;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-552-'));
const server = spawn(process.execPath, ['app/server/server.js'], {
	env: { ...process.env, VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs, PORT: port }, stdio: 'ignore',
});
const exited = once(server, 'exit');
const fixtures = [
	{ wear: { sign: 's_owl', title: 't_clover', facets: { sign: 'copper', title: 'copper' } } },
	{ wear: { sign: 's_raven', title: 't_master', facets: { sign: 'dawn', title: 'lunar' } } },
	{ wear: { sign: 's_key', facets: { sign: 'dawn' } } },
	{ wear: { title: 't_afterlunch', facets: { title: 'blued' } } },
	{ hat: 'crown' },
	{ wear: { sign: 't_friday', title: 't_missing', plate: 'p_iron' } },
	{ wear: { sign: 'missing', title: 't_lunch' } },
	{ wear: { title: 's_moon', sign: 's_hourglass', facets: { sign: 'lunar' } } }
];
const errors = [], report = [];
// Set UI_BASE to capture the same fixtures before the change, without checking out another revision.
const baseline = process.env.UI_BASE;
let browser;
try {
	for (let i = 0; i < 100; i++) {
		if (await fetch(base + '/health').then(r => r.ok, () => false)) break;
		await wait(50);
	}
	browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
	for (const mobile of [false, true]) {
		const viewport = mobile ? { width: 320, height: 568 } : { width: 1280, height: 800 };
		const page = await browser.newPage({ viewport, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1 });
		page.setDefaultTimeout(6000);
		page.on('pageerror', e => errors.push(e.message));
		const downloads = [];
		page.on('download', d => downloads.push(d.suggestedFilename()));
		await page.addInitScript(() => {
			window.shared = [];
			Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } } });
			navigator.canShare = () => window.fallback !== true;
			navigator.share = async ({ files }) => {
				window.shared.push({ file: files[0], active: navigator.userActivation.isActive });
				if (window.cancel) throw new DOMException('Cancel', 'AbortError');
			};
		});
		if (baseline) for (const file of ['ui.js', 'results.js', 'main.js']) {
			const body = execFileSync('git', ['show', baseline + ':app/public/js/' + file]);
			await page.route(base + '/js/' + file + '*', r => r.fulfill({ contentType: 'text/javascript', body }));
		}
		await page.goto(base);
		await page.waitForFunction(() => window.__nh?.net.connected);
		const png = page.locator('#over-share-png');
		const act = locator => mobile ? locator.tap() : locator.click();
		async function show(n, me = 1, horde = false, wear = fixtures) {
			return page.evaluate(async ({ n, me, fixtures, horde }) => {
				const { HEROES, PLAYER_COLORS } = await import('/shared/content.js');
				const { cardText } = await import('/js/results.js');
				const players = Object.keys(HEROES).slice(0, n).map((hero, i) => ({
					pid: i + 1, hero, heroName: HEROES[hero].name, name: n === 2 ? 'Саша' : 'Александра Чернышева'.slice(0, 19) + (i + 1),
					level: 42, weapons: [['Хоровод', 100, 54]], kills: 1234 + i, dmg: 1876543 + i, downs: i, lifted: i, revives: 7 - i,
				}));
				const stats = players.map((p, i) => ({ ...p, color: PLAYER_COLORS[i], ...fixtures[i] })).reverse();
				const card = { id: 'TEST' + n, mode: 'night', time: 900, win: true, kills: 9876, group: { downs: 12, revives: 10 }, players };
				const msg = { ...card, stats, card, ruleset: horde ? 'horde' : 'classic' };
				const before = JSON.stringify(msg);
				const { ui } = __nh;
				ui.renderOver(msg, me, true);
				ui.show('over');
				if (JSON.stringify(msg) !== before || ui.screen !== 'over') throw Error('unexpected state');
				return cardText(card);
			}, { n, me, fixtures: wear, horde });
		}
		async function save(tag, download = !mobile) {
			const file = path.join(out, viewport.width + '-' + tag + '.png');
			const name = await page.evaluate(() => 'horde-' + __nh.ui.card.id + '.png');
			if (download) {
				const [d] = await Promise.all([page.waitForEvent('download'), tag === 'repeat' ? png.press('Enter') : act(png)]);
				await d.saveAs(file);
				assert.equal(d.suggestedFilename(), name);
			} else {
				const count = await page.evaluate(() => shared.length);
				await act(png);
				await page.waitForFunction(n => shared.length > n, count);
				const data = await page.evaluate(async () => {
					const { file, active } = shared.at(-1);
					return { name: file.name, type: file.type, active, bytes: [...new Uint8Array(await file.arrayBuffer())] };
				});
				assert.equal(data.type, 'image/png');
				assert.equal(data.name, name);
				assert.ok(data.active);
				fs.writeFileSync(file, Buffer.from(data.bytes));
			}
			const bytes = fs.readFileSync(file);
			assert.equal(bytes.readUInt32BE(16), 1080);
			report.push([viewport.width, tag, bytes.length, name]);
			return bytes;
		}
		// Hold only the callback, keeping the real encoder and download/share paths.
		async function saveAcrossResults(clear) {
			await page.evaluate(() => {
				const proto = HTMLCanvasElement.prototype, original = proto.toBlob;
				proto.toBlob = function (callback, ...args) {
					proto.toBlob = original;
					original.call(this, blob => { window.finishPng = () => callback(blob); }, ...args);
				};
			});
			async function changeResults() {
				await page.waitForFunction(() => !!window.finishPng);
				await show(1, 1, clear);
				assert.equal(await page.evaluate(() => __nh.ui.card?.id ?? null), clear ? null : 'TEST1');
				await page.evaluate(() => {
					const finish = window.finishPng;
					delete window.finishPng;
					return finish();
				});
			}
			const [bytes] = await Promise.all([save(clear ? 'slow-clear' : 'slow-next'), changeResults()]);
			return bytes;
		}
		// Read back the actual downloaded file / File, independent of the canvas that produced it.
		async function inspect(bytes, blocked = false) {
			const rows = await page.evaluate(async ({ data, blocked }) => {
				const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
				const canvas = document.createElement('canvas');
				canvas.width = image.width;
				canvas.height = image.height;
				const g = canvas.getContext('2d', { willReadFrequently: true });
				g.drawImage(image, 0, 0);
				// Compare every opaque pixel of frame zero against the source sheet.
				const matches = async (id, row, y) => {
					const sheet = new Image();
					sheet.src = '/sprites/ogranka/sign_' + id + '.png?reference';
					await sheet.decode();
					const src = document.createElement('canvas').getContext('2d');
					src.drawImage(sheet, 0, -32 * row);
					const ref = src.getImageData(0, 0, 32, 32).data;
					const got = g.getImageData(126, y, 32, 32).data;
					return ref.some((v, i) => i % 4 === 3 && v === 255) &&
						ref.every((v, i) => ref[i | 3] !== 255 || v === got[i]);
				};
				const contains = (x, y, color) => {
					const pixels = g.getImageData(x, y, 30, 26).data;
					return pixels.some((v, i) => i % 4 === 0 && v === color[0] && pixels[i + 1] === color[1] && pixels[i + 2] === color[2]);
				};
				return {
					copper: contains(blocked ? 122 : 166, 402, [226, 171, 120]),
					lunar: contains(166, 520, [245, 243, 236]),
					first: contains(78, 398, [79, 195, 247]), second: contains(78, 516, [255, 138, 101]),
					owlFrame: await matches('owl', 1, 396),
					ravenFrame: await matches('raven', 3, 514),
				};
			}, { data: bytes.toString('base64'), blocked });
			assert.deepEqual(rows, { copper: true, lunar: true, first: true, second: true, owlFrame: !blocked, ravenFrame: true });
		}
		for (const n of [1, 2, 8]) {
			const text = await show(n);
			await act(page.locator('#over-share-text'));
			assert.equal(await page.evaluate(() => window.copied), text);
			fs.writeFileSync(path.join(out, viewport.width + '-' + n + '.txt'), text);
			const bytes = await save(String(n));
			if (n === 2 && !baseline) {
				const detail = page.locator('.pl-head');
				assert.equal(await detail.locator('.shop-ico').getAttribute('data-sheet'), 'sign_owl');
				assert.equal(await detail.locator('.shop-ico').getAttribute('data-facet'), 'copper');
				assert.equal(await detail.locator('.shop-title').textContent(), 'Тот, кто взял Клевер');
				assert.equal(await detail.locator('.facet-initial').evaluate(n => getComputedStyle(n).color), 'rgb(226, 171, 120)');
				await inspect(bytes);
				await act(page.locator('.res-tab').last());
				assert.equal(await page.locator('.res-tab.on').getAttribute('data-pid'), '2');
				assert.ok(bytes.equals(await save('repeat')), 'tab selection changed PNG');
				await show(2, 2);
				await inspect(await save('sender2'));
				assert.ok(bytes.equals(await saveAcrossResults(false)), 'new results changed pending PNG');
				await show(2);
				assert.ok(bytes.equals(await saveAcrossResults(true)), 'clearing results changed pending PNG');
			}
		}
		await show(8, 1, false, Array(8).fill(fixtures[0]));
		const full = await save('full8');
		if (baseline) {
			await page.close();
			continue;
		}
		assert.equal(full.readUInt32BE(20), 1394);
		await show(2, 1, false, fixtures.slice(4, 6));
		const plain = await save('plain');
		await show(2, 1, false, []);
		assert.ok(plain.equals(await save('empty')), 'hat or invalid slots changed PNG');
		await page.route('**/sign_owl.png', route => route.abort());
		await page.reload();
		await page.waitForFunction(() => window.__nh?.net.connected);
		await show(2);
		const blocked = await save('blocked');
		await inspect(blocked, true);
		await page.unroute('**/sign_owl.png');
		await show(2);
		await inspect(await save('retry'));
		if (mobile) {
			await page.evaluate(() => { window.fallback = true; });
			await save('fallback', true);
			await page.evaluate(() => { window.fallback = false; window.cancel = true; });
			const count = await page.evaluate(() => shared.length);
			await act(png);
			await page.waitForFunction(n => shared.length > n, count);
			await wait(120);
			assert.equal(downloads.length, 1);
		}
		await show(2, 1, true);
		assert.equal(await png.isVisible(), false);
		await page.close();
	}
	assert.deepEqual(errors, []);
} finally {
	await browser?.close();
	server.kill();
	await exited;
	fs.rmSync(runs, { recursive: true, force: true });
	console.log({ report, errors });
}
