// «Гиблая топь» (#34, #157). Only geometry comes from gameplay. The four materials
// are the cells of sprites/mire.png, sampled at two art pixels per world unit.
import { MIRE_TILE, mirePoolAt, mireDepth } from '/shared/maps.js';

const ART = 2; // art pixels per world unit
const LOOKAHEAD = 420; // world units beyond the view where pools are prepared
const CACHE_MAX = 96;
const CELL = 128;
const STRIDE = CELL * 4;
const MIRE_TINT = 'rgba(28,54,70,0.12)';
// Original flat colours, without procedural glints, for the interval before the sheet is available.
const FALLBACK = new Uint32Array(new Uint8Array([
	11, 21, 24, 255, 18, 34, 35, 255, 48, 57, 40, 255, 6, 10, 10, 255,
]).buffer);

function makeCanvas(w, h) {
	if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
	if (typeof document === 'undefined') return null;
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	return c;
}

// Decode once, outside the draw loop. Never let a damaged sheet cut holes in the slowing zone.
function loadMire(ready) {
	if (typeof Image !== 'function') return;
	const img = new Image();
	img.onload = () => {
		if (img.naturalWidth !== STRIDE || img.naturalHeight !== CELL) return;
		try {
			const ctx = makeCanvas(STRIDE, CELL).getContext('2d');
			ctx.drawImage(img, 0, 0);
			const { data } = ctx.getImageData(0, 0, STRIDE, CELL);
			for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return;
			ready(new Uint32Array(data.buffer));
		} catch {
			// Canvas readback can be unavailable. Keep the exact fallback mask.
		}
	};
	img.src = '/sprites/mire.png';
}

const SHALLOW = Math.sqrt(0.42), MUD = Math.sqrt(0.8);

// Jump across runs that cannot cross a material boundary. Inside the ellipse sqrt(mireDepth)
// is r / lobe(theta). Its gradient in normalised coordinates has length at most
// hypot(1/0.8, (3*0.06 + 5*0.04)/0.8²) < 1.4 (shared/maps.js). Outside, skip only
// to the ellipse itself. At a threshold always sample the actual centre.
function poolMask(p, w, h) {
	const mask = new Uint8Array(w * h); // 0 dry, 1 deep, 2 shallow, 3 mud
	const ox = p.x - w / ART / 2, oy = p.y - h / ART / 2;
	const scale = p.rx * ART / 1.4;
	for (let y = 0; y < h; y++) {
		const v = oy + (y + 0.5) / ART;
		for (let x = 0; x < w;) {
			const d = mireDepth(p, ox + (x + 0.5) / ART, v);
			const r = Math.sqrt(d);
			const gap = d > 1 ? r - 1 : Math.min(Math.abs(r - SHALLOW), Math.abs(r - MUD), 1 - r);
			const end = Math.min(w, x + Math.max(1, Math.floor(gap * scale)));
			if (d <= 1) mask.fill(d > 0.8 ? 3 : d > 0.42 ? 2 : 1, y * w + x, y * w + end);
			x = end;
		}
	}
	return mask;
}

export function mirePoolPixels(p, sheet = null) {
	const w = Math.ceil(p.rx * ART) * 2 + 8, h = Math.ceil(p.ry * ART) * 2 + 8;
	const mask = poolMask(p, w, h);
	const px = new Uint8ClampedArray(w * h * 4);
	const pixels = new Uint32Array(px.buffer);
	// The four-pixel padding is always dry. The one-pixel shore belongs to the water.
	for (let y = 0; y < h; y++) {
		const row = (y % CELL) * STRIDE;
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			if (!mask[i]) continue;
			const edge = !mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w];
			const layer = edge ? 3 : mask[i] - 1;
			pixels[i] = sheet ? sheet[row + layer * CELL + x % CELL] : FALLBACK[layer];
		}
	}
	return { w, h, px };
}

export class MapArt {
	constructor() {
		this.sheet = null;
		loadMire(sheet => { this.sheet = sheet; });
		this.pools = new Map(); // "tx,ty" -> rasterised pool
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

	build(p) {
		const { w, h, px } = mirePoolPixels(p, this.sheet);
		const img = makeCanvas(w, h);
		const g = img?.getContext('2d');
		if (!g) return null;
		g.putImageData(new ImageData(px, w, h), 0, 0);
		const v = { img, p, w, h, textured: !!this.sheet };
		this.pools.set(p.tx + ',' + p.ty, v);
		while (this.pools.size > CACHE_MAX) this.pools.delete(this.pools.keys().next().value);
		return v;
	}

	// Tint and pools of «Гиблая топь» on the ground, in world coordinates (the caller's transform).
	drawMire(ctx, x0, y0, x1, y1) {
		ctx.fillStyle = MIRE_TINT;
		ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
		let built = false, pending = null;
		const t0x = Math.floor((x0 - LOOKAHEAD) / MIRE_TILE), t1x = Math.floor((x1 + LOOKAHEAD) / MIRE_TILE);
		const t0y = Math.floor((y0 - LOOKAHEAD) / MIRE_TILE), t1y = Math.floor((y1 + LOOKAHEAD) / MIRE_TILE);
		for (let ty = t0y; ty <= t1y; ty++) {
			for (let tx = t0x; tx <= t1x; tx++) {
				let v = this.pool(tx, ty);
				const p = v?.p ?? mirePoolAt(tx, ty);
				if (!p) continue;
				// A tile can overlap the view while its entire pool is off screen.
				if (p.x + p.rx < x0 || p.x - p.rx > x1 || p.y + p.ry < y0 || p.y - p.ry > y1) {
					if (!v) pending ??= p;
					continue;
				}
				if (!v) {
					v = this.build(p);
					if (!v) continue;
					built = true;
				} else if (!v.textured && this.sheet) {
					pending = p; // visible fallback takes priority over lookahead
				}
				const x = p.x - v.w / ART / 2, y = p.y - v.h / ART / 2;
				ctx.drawImage(v.img, x, y, v.w / ART, v.h / ART);
			}
		}
		// Never defer a missing visible pool. On warm frames spend at most one build on lookahead or a late PNG.
		if (!built && pending) this.build(pending);
	}
}
