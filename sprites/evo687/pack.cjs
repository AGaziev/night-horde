// Cuts a generated sheet into game strips: crop, nearest-neighbour shrink, project palette. Paints nothing.
//   node sprites/evo687/pack.cjs <recipe.json>
// recipe: { "source": "/abs/source.png", "grid": [4,4], "strips": [
//   { "out": "evo_ranger_plume", "cell": [32,32], "frames": [0,1,2], "fit": 30, "align": "center|bottom", "same": true, "colors": 16 } ] }
// "same" keeps one scale for the whole strip, for the phases of one object.
const writeStrip = require('./write-strip.cjs');
const { PNG } = require(process.env.PNGJS || 'pngjs');
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '../..');
const publicDir = path.join(root, 'app/public/sprites');
const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, 'manifest.json'), 'utf8'));
const recipe = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const src = PNG.sync.read(fs.readFileSync(recipe.source));
const [cols, rows] = recipe.grid;
const palette = [...new Set((fs.readFileSync(path.join(root, 'sprites/PALETTE.md'), 'utf8').match(/#[0-9a-f]{6}\b/gi) || []).map(s => s.toLowerCase()))]
	.map(s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)));
const solid = (x, y) => src.data[4 * (y * src.width + x) + 3] >= 140;
function box(id) {
	const l = Math.floor(src.width * (id % cols) / cols), t = Math.floor(src.height * Math.floor(id / cols) / rows);
	const r = Math.floor(l + src.width / cols), b = Math.floor(t + src.height / rows);
	let x0 = r, y0 = b, x1 = l - 1, y1 = t - 1;
	for (let y = t; y < b; y++) for (let x = l; x < r; x++) if (solid(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
	if (x1 < x0) throw Error('пустая клетка ' + id);
	return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
const near = (c, set) => set.reduce((a, b) => { const d = p => 2 * (p[0] - c[0]) ** 2 + 4 * (p[1] - c[1]) ** 2 + 3 * (p[2] - c[2]) ** 2; return d(a) <= d(b) ? a : b; });
for (const s of recipe.strips) {
	const [cw, ch] = s.cell, fit = s.fit ?? Math.min(cw, ch) - 2, boxes = s.frames.map(box);
	const png = new PNG({ width: cw * boxes.length, height: ch });
	const own = b => Math.max(b.w / (cw - 2), b.h / (ch - 2), Math.max(b.w, b.h) / Math.max(fit, 1));
	const common = Math.max(...boxes.map(own));
	const pixels = [];
	boxes.forEach((b, slot) => {
		const k = s.same ? common : own(b), w = b.w / k, h = b.h / k;
		const ox = (cw - w) / 2, oy = s.align === 'bottom' ? ch - 1 - h : (ch - h) / 2;
		for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
			// The colour of most opaque samples in this cell, so one-pixel outlines survive.
			const votes = new Map(); let hit = 0;
			for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
				const u = Math.floor(b.x0 + (x + (i + .5) / 4 - ox) * k), v = Math.floor(b.y0 + (y + (j + .5) / 4 - oy) * k);
				if (u < b.x0 || u > b.x1 || v < b.y0 || v > b.y1 || !solid(u, v)) continue;
				hit++;
				const at = 4 * (v * src.width + u), c = near([...src.data.subarray(at, at + 3)], palette);
				votes.set(c, (votes.get(c) || 0) + 1);
			}
			if (hit < 7) continue;
			pixels.push([slot * cw + x, y, [...votes].sort((a, b) => b[1] - a[1])[0][0]]);
		}
	});
	const use = new Map();
	for (const p of pixels) use.set(p[2], (use.get(p[2]) || 0) + 1);
	const keep = [...use].sort((a, b) => b[1] - a[1]).slice(0, s.colors ?? 16).map(p => p[0]);
	for (const [x, y, c] of pixels) { const q = near(c, keep), at = 4 * (y * png.width + x); png.data.set([...q, 255], at); }
	const dir = s.dir ?? publicDir;
	const name = path.resolve(dir) === publicDir ? manifest[s.out]?.file : null;
	writeStrip(path.join(dir, name ?? s.out + '.png'), PNG.sync.write(png));
	console.log(s.out, cw * boxes.length + '×' + ch, keep.length + ' цветов');
}
