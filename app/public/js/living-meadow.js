import { BREAK_TILE, breakableAt } from '../shared/content.js';
import { mapSpeedAt } from '../shared/maps.js';

// Flat scenery, below objects and danger markers. Adjacent patches share a
// theme across the world, so revisiting a clearing or reconnecting is stable.
const cell = 128;
let sheet;
export function drawMeadow(ctx, x0, y0, x1, y1, mire, hash) {
	if (!sheet && typeof Image === 'function') {
		sheet = new Image();
		sheet.src = '/sprites/living-meadow.png';
	}
	if (sheet?.naturalWidth !== 16 * 64 || sheet.naturalHeight !== 64) return;
	ctx.save();
	const alpha = ctx.globalAlpha;
	for (let cy = Math.floor((y0-60)/cell); cy <= Math.floor((y1+60)/cell); cy++) {
		for (let cx = Math.floor((x0-60)/cell); cx <= Math.floor((x1+60)/cell); cx++) {
			const h = hash(cx-413, cy+173);
			if (h % 10 < 3) continue;
			const x = cx*cell + 21 + (h >>> 8) % 86;
			const y = cy*cell + 21 + (h >>> 16) % 86;
			const patch = hash(Math.floor(cx/3)+59, Math.floor(cy/3)-37) % 8;
			// Clumps of flowers alternate with ferns, bones and old battlefields.
			const base = patch < 3 ? 0 : patch < 6 ? 4 : patch === 6 ? 8 : 12;
			const kind = (h >>> 7) % 5 === 3 ? (h >>> 19) & 15 : base + (h >>> 5 & 3);
			const size = (kind >= 12 ? 48 : kind < 4 ? 36 : 30) + (h >>> 27 & 7)*2;
			paint(ctx, kind, x, y, size, mire, alpha * (kind < 4 ? .88 : kind < 8 ? .74 : .59));
			if (h & 128) {
				const side = h & 16 ? 1 : -1;
				paint(ctx, kind < 4 ? kind : 4+(h&3), x+side*(size/2+8), y+((h>>>23)%31)-15,
					24, mire, alpha * .59);
			}
		}
	}
	ctx.restore();
}

function paint(ctx, kind, x, y, size, mire, alpha) {
	if (mire) {
		const r = size/2;
		if (mapSpeedAt('mire', x-r, y-r) < 1 || mapSpeedAt('mire', x+r, y-r) < 1 ||
			mapSpeedAt('mire', x-r, y+r) < 1 || mapSpeedAt('mire', x+r, y+r) < 1) return;
	}
	// Props are inset by at least 50 units from their tile borders.
	const prop = breakableAt(Math.floor(x/BREAK_TILE), Math.floor(y/BREAK_TILE));
	if (prop && (prop.x-x)**2 + (prop.y-y)**2 < 50**2) return;
	ctx.globalAlpha = alpha;
	ctx.drawImage(sheet, kind*64, 0, 64, 64, x-size/2, y-size/2, size, size);
}
