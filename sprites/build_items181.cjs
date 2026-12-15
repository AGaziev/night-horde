/* Import the unmodified RGBA sheets from Codex. The only operations are
   framing, registration, nearest sampling and palette quantization. */
const sharp = require('sharp');
const ink = '151320 ',
	steel = '4e4b62 81879d c5cfdb ',
	ice = '34638c 66a6cd b8e5f1 ',
	gold = '80521f c99643 f5d68a ',
	glint = 'f6f2e7',
	violet = '45305a 825bac be95db ';
const palettes = [
	steel + ice + glint,
	steel + violet + glint,
	steel + ice + glint,
	gold + '472a29 ' + glint,
	steel + gold + glint,
	steel + violet + glint,
];
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const generated = (file) => join(__dirname, '_generated', file);
const [size, frames] = [
	32,
	[
		[178, 44, 352, 483, 12, 28],
		[557, 39, 980, 495, 26, 28],
		[1084, 25, 1497, 485, 26, 28],
		[41, 580, 475, 940, 28, 24],
		[536, 548, 1002, 997, 28, 26],
		[1137, 539, 1427, 997, 18, 28],
	],
];
async function pack() {
	const width = size * frames.length,
		out = Buffer.alloc(width * size * 4);
	for (const [index, [left, top, right, bottom, w, h = w]] of frames.entries()) {
		const colors = (ink + palettes[index]).split(' ').map((s) => [...Buffer.from(s, 'hex')]);
		const sw = right - left + 1,
			sh = bottom - top + 1;
		const b = await sharp(generated('items181_icons_src.png'))
			.extract({ left, top, width: sw, height: sh })
			.ensureAlpha()
			.raw()
			.toBuffer();
		const sample = (x, y) => (Math.floor(((y + 0.5) * sh) / h) * sw + Math.floor(((x + 0.5) * sw) / w)) * 4;
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				let p = sample(x, y);
				if (b[p + 3] < 128) continue;
				for (const [dx, dy] of [
					[1, 0],
					[0, 1],
					[-1, 0],
					[0, -1],
				]) {
					const u = x + dx,
						v = y + dy;
					if (u >= 0 && u < w && v >= 0 && v < h && b[sample(u, v) + 3] >= 128) continue;
					for (let n = 1; n <= 12; n++) {
						const sx = x + (dx * n) / 12,
							sy = y + (dy * n) / 12;
						if (sx < -0.5 || sx >= w - 0.5 || sy < -0.5 || sy >= h - 0.5) break;
						const q = sample(sx, sy);
						if (b[q + 3] < 128) break;
						if (b[q] < 43 && b[q + 1] < 44) {
							p = q;
							break;
						}
					}
				}
				let best,
					score = Infinity;
				for (const c of colors) {
					const d = (b[p] - c[0]) ** 2 + (b[p + 1] - c[1]) ** 2 + (b[p + 2] - c[2]) ** 2;
					if (d < score) {
						score = d;
						best = c;
					}
				}
				out.set([...best, 255], ((y + (size - h) / 2) * width + index * size + x + (size - w) / 2) * 4);
			}
	}

	// Compare all four channels before using the supplied strip.
	const strip = await sharp(generated('items181_icons.png')).ensureAlpha().raw().toBuffer();
	assert.deepEqual(out, strip);
	const dir = join(__dirname, 'out');
	const manifest = JSON.parse(readFileSync(join(dir, 'icons.json')));
	const items = ['tuning', 'anchor', 'smoke', 'horn', 'cloak', 'totem'].map((id) => 'item:' + id);
	if (manifest.order.length === 40) manifest.order.push(...items);
	assert.deepEqual(manifest.order.slice(40), items);
	const base = await sharp(join(dir, 'icons.png'))
		.extract({ left: 0, top: 0, width: 40 * size, height: size })
		.ensureAlpha()
		.raw()
		.toBuffer();
	const rows = [];
	for (let y = 0; y < size; y++) {
		rows.push(
			base.subarray(y * 40 * size * 4, (y + 1) * 40 * size * 4),
			strip.subarray(y * width * 4, (y + 1) * width * 4),
		);
	}
	const png = await sharp(Buffer.concat(rows), { raw: { width: 40 * size + width, height: size, channels: 4 } })
		.png({ compressionLevel: 9 })
		.toBuffer();
	for (const target of [dir, join(__dirname, '../app/public/sprites')]) {
		writeFileSync(join(target, 'icons.png'), png);
		writeFileSync(join(target, 'icons.json'), JSON.stringify(manifest, null, 2) + '\n');
	}
}
pack().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
