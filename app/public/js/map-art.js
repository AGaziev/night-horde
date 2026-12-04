// Ground art of run maps (Issue #34). «Гиблая топь» pools are pixel art in the atlas style (pm/sprite-audit.md §3):
// 2 art pixels per world unit, a dark 1 px outline, a small fixed palette, no smoothing and no own shadow.
// Each pool is generated once from its deterministic shape (shared/maps.js) and cached; at most one new pool is built
// per frame, ahead of the visible area, so walking into new ground does not stall a frame.
import { MIRE_TILE, mirePoolAt } from '/shared/maps.js';

const ART = 2; // art pixels per world unit
const LOOKAHEAD = 420; // world units beyond the view where pools are prepared
const CACHE_MAX = 96;
// Deep water, shallow water, mud rim, outline, glints.
const MIRE_RGB = [[12, 22, 24], [19, 34, 33], [36, 44, 33], [6, 10, 10], [52, 78, 74]];
const MIRE_TINT = 'rgba(28,54,70,0.12)';

function hash(x, y, s) {
	let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s | 0, 2246822519)) | 0;
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return (h ^ (h >>> 16)) >>> 0;
}

function makeCanvas(w, h) {
	if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
	if (typeof document === 'undefined') return null;
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	return c;
}

// RGBA pixels of one pool: chunky irregular edge (4×4 art-pixel blocks), rim, outline and a few glints.
export function mirePoolPixels(p) {
	const w = Math.ceil(p.rx * ART) * 2 + 8, h = Math.ceil(p.ry * ART) * 2 + 8;
	const cx = w / 2, cy = h / 2, ax = p.rx * ART, ay = p.ry * ART;
	const inside = new Uint8Array(w * h), depth = new Float32Array(w * h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const u = (x + 0.5 - cx) / ax, v = (y + 0.5 - cy) / ay;
			const d = u * u + v * v;
			const edge = ((hash(x >> 2, y >> 2, p.seed) % 100) / 100 - 0.5) * 0.16;
			if (d <= 0.92 + edge) { inside[y * w + x] = 1; depth[y * w + x] = d; }
		}
	}
	const px = new Uint8ClampedArray(w * h * 4);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			if (!inside[i]) continue;
			const out = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !inside[i - 1] || !inside[i + 1] || !inside[i - w] || !inside[i + w];
			const d = depth[i];
			const glint = !out && d < 0.7 && hash(x >> 1, y, p.seed ^ 0x5bd1) % 97 === 0;
			const c = out ? MIRE_RGB[3] : glint ? MIRE_RGB[4] : d > 0.74 ? MIRE_RGB[2] : d > 0.4 ? MIRE_RGB[1] : MIRE_RGB[0];
			px.set([c[0], c[1], c[2], 255], i * 4);
		}
	}
	return { w, h, px };
}

export class MapArt {
	constructor() {
		this.pools = new Map(); // "tx,ty" -> { img, w, h } | null (no pool on this tile)
	}

	pool(tx, ty) {
		const key = tx + ',' + ty;
		if (this.pools.has(key)) {
			const v = this.pools.get(key);
			this.pools.delete(key); // LRU: re-insert as the newest
			this.pools.set(key, v);
			return v;
		}
		return undefined;
	}

	build(tx, ty) {
		const p = mirePoolAt(tx, ty);
		let v = null;
		if (p) {
			const { w, h, px } = mirePoolPixels(p);
			const c = makeCanvas(w, h);
			const g = c?.getContext('2d');
			if (g) {
				g.putImageData(new ImageData(px, w, h), 0, 0);
				v = { img: c, x: p.x, y: p.y, w, h };
			}
		}
		this.pools.set(tx + ',' + ty, v);
		while (this.pools.size > CACHE_MAX) this.pools.delete(this.pools.keys().next().value);
		return v;
	}

	// Tint and pools of «Гиблая топь» on the ground, in world coordinates (the caller's transform).
	drawMire(ctx, x0, y0, x1, y1) {
		ctx.fillStyle = MIRE_TINT;
		ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
		let built = false;
		const t0x = Math.floor((x0 - LOOKAHEAD) / MIRE_TILE), t1x = Math.floor((x1 + LOOKAHEAD) / MIRE_TILE);
		const t0y = Math.floor((y0 - LOOKAHEAD) / MIRE_TILE), t1y = Math.floor((y1 + LOOKAHEAD) / MIRE_TILE);
		for (let ty = t0y; ty <= t1y; ty++) {
			for (let tx = t0x; tx <= t1x; tx++) {
				let v = this.pool(tx, ty);
				const visible = (tx + 1) * MIRE_TILE >= x0 && tx * MIRE_TILE <= x1 && (ty + 1) * MIRE_TILE >= y0 && ty * MIRE_TILE <= y1;
				// One new pool per frame; a pool that is already on screen is built at once so it never pops in.
				if (v === undefined && (visible || !built)) { v = this.build(tx, ty); built = true; }
				if (v && visible) ctx.drawImage(v.img, v.x - v.w / ART / 2, v.y - v.h / ART / 2, v.w / ART, v.h / ART);
			}
		}
	}
}
