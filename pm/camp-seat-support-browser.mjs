// #599. Run against a local app server with Playwright on NODE_PATH.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const port = Number(process.env.PORT);
assert.ok(Number.isInteger(port) && port > 0, 'Set the local server PORT');
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
try {
	const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
	const url = 'http://127.0.0.1:' + port + '/';
	await page.goto(url, { waitUntil: 'networkidle' });
	for (const scene of ['full', 'single', 'director', 'standing']) {
		if (scene === 'standing') {
			await page.route('**/sprites/*_sit.png', route => route.abort());
			await page.reload({ waitUntil: 'networkidle' });
		}
		const result = await page.evaluate(async scene => {
			const { net, state } = window.__nh;
			state.me = 1;
			const heroes = ['stormcaller', 'knight', 'witch', 'ranger', 'herald', 'smith', 'alchemist', 'spearmaiden'];
			const players = heroes.slice(0, scene === 'full' ? 8 : 1).map((hero, seat) => ({
				hero, seat, pid: seat + 1, name: 'Игрок', color: '#49aaff', role: scene === 'director' ? 'director' : 'hero',
			}));
			net.emit('lobby', { t: 'lobby', code: 'TEST', host: 1, mode: 'lunch', players });
			const seats = [...document.querySelectorAll('.camp-seat .camp-body')];
			const barrels = seats.filter(body => getComputedStyle(body, '::before').backgroundImage.includes('prop_barrel.png'));
			if (barrels.length) {
				const image = new Image();
				image.src = '/sprites/prop_barrel.png';
				await image.decode();
			}
			return [document.querySelectorAll('.camp-seat .camp-hero:not([hidden])').length, barrels.length];
		}, scene);
		const heroes = scene === 'full' ? 8 : Number(scene !== 'director');
		assert.deepEqual(result, [heroes, scene === 'standing' ? 0 : heroes], scene);
	}
} finally {
	await browser.close();
}
