// #645. Run against an isolated local server with PORT set and Playwright on NODE_PATH.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const port = Number(process.env.PORT);
assert.ok(Number.isInteger(port) && port > 0);
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
try {
	for (const fault of ['none', 'corrupt', 'missing']) await checkCamp(fault);
} finally {
	await browser.close();
}

async function checkCamp(fault) {
	const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
	// No network PNG or font can help the first frame. Keep a battle sheet pending too.
	await page.route(/\.(png|woff2)$/, route => {
		if (route.request().url().endsWith('/sprites/bat.png')) return;
		return route.fulfill({ status: 404 });
	});
	await page.addInitScript(fault => {
		if (fault !== 'none') document.addEventListener('readystatechange', () => {
			if (document.readyState !== 'interactive') return;
			const node = document.getElementById('camp-assets');
			const data = JSON.parse(node.textContent);
			for (const file of ['ground.png', 'campfire.png', 'camp-stump.png']) {
				if (fault === 'missing') delete data.images[file];
				else data.images[file] = 'data:image/png;base64,AA==';
			}
			node.textContent = JSON.stringify(data);
		});
		localStorage.setItem('nh.hero', 'smith');
		localStorage.setItem('nh.hat', 'halo');
		localStorage.setItem('nh.og', JSON.stringify({
			own: ['s_owl', 't_window'], wear: { sign: 's_owl', title: 't_window' },
		}));
	}, fault);
	await page.goto('http://127.0.0.1:' + port + '/?unlockall=1', { waitUntil: 'domcontentloaded' });
	await page.waitForFunction(() => window.__nh?.net.connected && !document.querySelector('#screen-menu').hidden);
	const first = await page.evaluate(() => new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(Error('Lobby did not open')), 5000);
		const lobby = document.querySelector('#screen-lobby');
		function frame() {
			if (lobby.hidden || !lobby.checkVisibility({ opacityProperty: true })) return requestAnimationFrame(frame);
			clearTimeout(timer);
			const embedded = (node, pseudo) => node ? getComputedStyle(node, pseudo).backgroundImage.includes('data:image/png') : false;
			// Snapshot the actual first-frame URLs before doing any asynchronous decoding.
			const pictures = [getComputedStyle(lobby, '::before'), getComputedStyle(lobby.querySelector('.camp-fire')),
				getComputedStyle(lobby.querySelector('.camp-seat-empty'), '::before')].map(css => css.backgroundImage);
			resolve({
				pictures,
				hero: __nh.state.hero,
				title: lobby.querySelector('.camp-title')?.textContent,
				sign: embedded(lobby.querySelector('.camp-socket [data-sheet="sign_owl"]')),
				hat: embedded(lobby.querySelector('.camp-socket .hat-pic')),
				ground: embedded(lobby, '::before'),
				fire: embedded(lobby.querySelector('.camp-fire')),
				stumps: [...lobby.querySelectorAll('.camp-seat-empty')].filter(n => embedded(n, '::before')).length,
				seated: !!lobby.querySelector('.seated .camp-hero[src]:not([hidden])'),
				closeup: !!lobby.querySelector('.camp-cu-hero[src]:not([hidden])'),
				portraits: lobby.querySelectorAll('.hero-card .portrait[src]:not([hidden])').length,
				fonts: [...document.fonts].filter(f => f.family.includes('Alegreya') && f.status === 'loaded').length,
			});
		}
		document.querySelector('#menu-create').click();
		requestAnimationFrame(frame);
	}));
	const { pictures, ...scene } = first;
	const sizes = await page.evaluate(urls => Promise.all(urls.map(async url => {
		const image = new Image();
		image.src = url.match(/^url\("(.+)"\)$/)?.[1] ?? '';
		try {
			await image.decode();
			return [image.naturalWidth, image.naturalHeight];
		} catch { return null; }
	})), pictures);
	assert.deepEqual(sizes, [fault === 'none' ? [256, 256] : [64, 64], [192, 48], [34, 12]], fault);
	assert.deepEqual(scene, {
		hero: 'smith', title: 'Свет в окне', sign: true, hat: true,
		ground: true, fire: true, stumps: 7, seated: true, closeup: true, portraits: 8, fonts: 4,
	});
	await page.close();
}
