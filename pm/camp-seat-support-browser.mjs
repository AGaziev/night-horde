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
	for (const scene of ['full', 'mirror', 'single', 'director', 'standing']) {
		if (scene === 'standing') {
			// #645. Fail the embedded sitting strips before the module reads them.
			await page.addInitScript(() => document.addEventListener('readystatechange', () => {
				if (document.readyState !== 'interactive') return;
				const block = document.getElementById('camp-assets');
				if (!block) return;
				const data = JSON.parse(block.textContent);
				for (const file of Object.keys(data.images)) {
					if (file.endsWith('_sit.png')) data.images[file] = 'data:image/png;base64,AA==';
				}
				block.textContent = JSON.stringify(data);
			}));
			await page.route('**/sprites/*_sit.png', route => route.abort());
			await page.reload({ waitUntil: 'domcontentloaded' });
			await page.waitForFunction(() => window.__nh?.net.connected);
		}
		const result = await page.evaluate(async scene => {
			const { net, state } = window.__nh;
			state.me = 1;
			const heroes = ['stormcaller', 'knight', 'witch', 'ranger', 'herald', 'smith', 'alchemist', 'spearmaiden'];
			const players = heroes.slice(0, ['full', 'mirror'].includes(scene) ? 8 : 1).map((hero, seat) => ({
				hero, seat: scene === 'mirror' ? 7 - seat : seat, pid: seat + 1, name: 'Игрок', color: '#49aaff', role: scene === 'director' ? 'director' : 'hero',
			}));
			net.emit('lobby', { t: 'lobby', code: 'TEST', host: 1, mode: 'lunch', players });
			const seats = [...document.querySelectorAll('.camp-seat .camp-body')];
			const supports = seats.filter(body => getComputedStyle(body, '::before').backgroundImage !== 'none');
			const figures = [...document.querySelectorAll('.camp-seat .camp-hero:not([hidden])')];
			await Promise.all(figures.map(img => img.decode()));
			return [figures.length, supports.length];
		}, scene);
		const heroes = ['full', 'mirror'].includes(scene) ? 8 : Number(scene !== 'director');
		assert.deepEqual(result, [heroes, scene === 'standing' ? 0 : heroes], scene);
		if (result[1]) await checkVisibleSupports(page, scene, result[1]);
	}
} finally {
	await browser.close();
}

// A loaded image may be clipped or hidden by a cloak. Compare the rendered
// pixels behind the knees with and without the seat, keeping the hero in place.
async function checkVisibleSupports(page, scene, count) {
	const snap = async () => (await page.screenshot({ animations: 'disabled' })).toString('base64');
	// Isolate coverage from animated firelight and similar brown ground colours.
	const backdrop = await page.addStyleTag({ content: '.camp-body.seated { background: #808080 }' });
	const visible = await snap();
	const style = await page.addStyleTag({ content: '.camp-body.seated::before { visibility: hidden !important }' });
	const hidden = await snap();
	await style.evaluate(el => el.remove());
	await backdrop.evaluate(el => el.remove());
	const measurements = await page.evaluate(async frames => {
		const width = 60, height = 34; // include the ground below the original coverage window
		const images = await Promise.all(frames.map(async src => {
			const image = new Image();
			image.src = 'data:image/png;base64,' + src;
			await image.decode();
			const canvas = document.createElement('canvas');
			canvas.width = image.width;
			canvas.height = image.height;
			const ctx = canvas.getContext('2d', { willReadFrequently: true });
			ctx.drawImage(image, 0, 0);
			return ctx;
		}));
		return [...document.querySelectorAll('.camp-body.seated')].map(body => {
			const ring = body.parentElement.querySelector('.camp-ring').getBoundingClientRect();
			const face = Number(getComputedStyle(body).getPropertyValue('--face'));
			const x = Math.round(ring.left + ring.width / 2) - (face > 0 ? width : 0);
			const y = Math.round(ring.top + ring.height / 2) - 22;
			const [a, b] = images.map(ctx => ctx.getImageData(x, y, width, height).data);
			// The source sprite faces right before CSS mirroring. Check the boot
			// half so a stray pixel under the cloak cannot stand in for the sole.
			const hero = body.querySelector('.camp-hero');
			const rect = hero.getBoundingClientRect();
			const canvas = document.createElement('canvas');
			canvas.width = hero.naturalWidth;
			canvas.height = hero.naturalHeight;
			const ctx = canvas.getContext('2d');
			ctx.drawImage(hero, 0, 0);
			const half = canvas.width / 2;
			const pixels = ctx.getImageData(half, 0, half, canvas.height).data;
			const last = pixels.findLastIndex((v, i) => i % 4 === 3 && v > 0);
			const bottom = (Math.floor(last / (half * 4)) + 1) * rect.height / canvas.height;
			const sole = Math.round(rect.top + bottom) - y - 1;
			let solidRows = 0, root = -1;
			for (let row = 0; row < height; row++) {
				let exposed = 0;
				for (let i = row * width * 4; i < (row + 1) * width * 4; i += 4) {
					if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 50) exposed++;
				}
				if (exposed) root = row;
				if (row < 24 && exposed >= 24) solidRows++;
			}
			return { solidRows, root, sole };
		});
	}, [visible, hidden]);
	const rows = measurements.map(m => m.solidRows);
	console.log(scene, 'visible rows', rows, 'stump minus sole (px)', measurements.map(m => m.root - m.sole));
	assert.equal(rows.length, count);
	for (const { root, sole } of measurements) {
		assert.ok(sole >= 0 && root >= 0, scene + ': missing boot or stump');
		assert.equal(root, sole, scene + ': boots and stump must share a ground line');
	}
	assert.ok(rows.every(n => n >= 12), scene + ': too little support visible beneath a seated hero');
}
