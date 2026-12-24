// #709. Looks for a meadow: gravestones and stumps along the edge of the frame, nothing under the feet.
//   node pm/reels/meadow.mjs [frame width] [how many]     -> centres of the frame for `place` minus `look`
import { BREAK_TILE, breakableAt } from '../../app/public/shared/content.js';
const W = +process.argv[2] || 480, H = W * 9 / 16, want = +process.argv[3] || 8, CELL = 200;
// The same scatter as drawDecor in app/public/js/render.js.
const hash2 = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const kinds = ['gravestone', 'stump', 'mushrooms'], decor = [];
for (let cy = -60; cy < 60; cy++) for (let cx = -60; cx < 60; cx++) {
	const v = hash2(cx * 7 + 3301, cy * 13 - 911);
	if (v % 9) continue;
	const x = cx * CELL + 30 + ((v >>> 12) % (CELL - 60)), y = cy * CELL + 30 + ((v >>> 20) % (CELL - 60));
	const b = breakableAt(Math.floor(x / BREAK_TILE), Math.floor(y / BREAK_TILE));
	if (!b || (b.x - x) ** 2 + (b.y - y) ** 2 >= 4900) decor.push([x, y, kinds[(v >>> 8) % 3]]);
}
const found = [];
for (let y = -9000; y < 9000; y += 30) for (let x = -9000; x < 9000; x += 30) {
	const seen = decor.filter(d => Math.abs(d[0] - x) < W / 2 - 24 && Math.abs(d[1] - y) < H / 2 - 12);
	if (seen.length < 2) continue;
	if (seen.some(d => Math.abs(d[0] - x) < W * .4 && Math.abs(d[1] - y - H * .08) < H * .3)) continue;
	let clear = true;
	for (let ty = Math.floor((y - H / 2 - 40) / BREAK_TILE); ty <= Math.floor((y + H / 2 + 40) / BREAK_TILE); ty++)
		for (let tx = Math.floor((x - W / 2 - 40) / BREAK_TILE); tx <= Math.floor((x + W / 2 + 40) / BREAK_TILE); tx++) {
			const b = breakableAt(tx, ty);
			if (b && Math.abs(b.x - x) < W / 2 + 30 && Math.abs(b.y - y) < H / 2 + 30) clear = false;
		}
	if (clear) found.push([seen.length, x, y, seen.map(d => d[2] + '@' + Math.round(d[0] - x) + ',' + Math.round(d[1] - y)).join(' ')]);
}
found.sort((a, b) => b[0] - a[0]);
const shown = [];
for (const f of found) if (shown.length < want && !shown.some(s => Math.hypot(s[1] - f[1], s[2] - f[2]) < 500)) shown.push(f);
for (const f of shown) console.log(f.join('  '));
