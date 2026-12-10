// #453: «макет | игра» side by side — the frames of the design system (#449) next to the shots of pm/lobby453-browser.mjs.
// PLAYWRIGHT_MODULE=<path to playwright/index.mjs> node pm/lobby453-compare.mjs [dir=qa-evidence/453]
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir = path.resolve(process.argv[2] || new URL('../qa-evidence/453/', import.meta.url).pathname);
const url = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64');
// [file, crop x, y, w, h] — the phone mockup holds three frames in one picture; the left and the middle ones.
const sets = {
	'compare-1280.png': { w: 1280, h: 800, pairs: [[['target-lobby-1280.png', 0, 0, 1280, 800], ['after-03-closeup-other-1280x800.png', 0, 0, 1280, 800]]] },
	'compare-phone.png': {
		w: 320, h: 568, pairs: [
			[['target-lobby-phone.png', 36, 93, 306, 556], ['after-02-lobby8-320x568.png', 0, 0, 640, 1136]],
			[['target-lobby-phone.png', 413, 93, 306, 556], ['after-03-closeup-other-320x568.png', 0, 0, 640, 1136]],
		],
	},
};
const browser = await chromium.launch();
try {
	for (const [out, set] of Object.entries(sets)) {
		const gap = 24, label = 32, cols = set.pairs.length * 2;
		const W = cols * set.w + (cols + 1) * gap, H = set.h + label + gap * 2;
		const page = await browser.newPage({ viewport: { width: W, height: H } });
		const cells = set.pairs.flat().map(([f, x, y, w, h], i) => ({ src: url(f), x, y, w, h, title: i % 2 ? 'игра' : 'макет' }));
		await page.setContent('<body style="margin:0;background:#050403"><canvas id="c"></canvas></body>');
		await page.evaluate(async ({ cells, W, H, gap, label, cw, ch }) => {
			const c = document.getElementById('c');
			c.width = W; c.height = H;
			const g = c.getContext('2d');
			g.fillStyle = '#050403'; g.fillRect(0, 0, W, H);
			g.imageSmoothingEnabled = false;
			for (const [i, cell] of cells.entries()) {
				const img = new Image();
				img.src = cell.src;
				await img.decode();
				const x = gap + i * (cw + gap);
				g.fillStyle = '#efe3cc'; g.font = '700 22px Georgia'; g.fillText(cell.title, x, gap + 20);
				const k = Math.min(cw / cell.w, ch / cell.h);
				g.imageSmoothingEnabled = k < 1;
				g.drawImage(img, cell.x, cell.y, cell.w, cell.h, x, gap + label, cell.w * k, cell.h * k);
			}
		}, { cells, W, H, gap, label, cw: set.w, ch: set.h });
		await page.locator('#c').screenshot({ path: path.join(dir, out) });
		await page.close();
		console.log('compare', out, W + '×' + H);
	}
} finally {
	await browser.close();
}
