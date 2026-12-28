// Pixel-art sprite atlas: frame strips facing right, plus mirrored copies and per-colour hero tints.
// Everything is optional: until a sheet loads, get() returns null and the renderer keeps its vector art.
// Enemies never go blank (#125): visual() falls back to the embedded silhouette strips of fallback-sprites.js, which
// need no network, and a sheet that failed to load is requested again a few times.
import { FALLBACK_SPRITES } from './fallback-sprites.js';

const optional = id => id.startsWith('blade_') || id.startsWith('hat_');
const BASE = '/sprites/';
// #125: pauses before the repeated requests of a missing manifest or sheet; after the last one the silhouette stays.
export const RETRY_MS = [1500, 4000, 9000];

function canvas(w, h) {
	if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	return c;
}

function ctx2d(c) {
	const x = c.getContext('2d');
	x.imageSmoothingEnabled = false;
	return x;
}

// Immutable GPU-friendly copy; canvases touched by getImageData would otherwise be re-uploaded on every draw.
const bitmap = (src) => (typeof createImageBitmap === 'function' ? createImageBitmap(src).catch(() => src) : Promise.resolve(src));

function loadImage(src) {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = reject;
		// Keep the sheet URL in decode() for the usual edge cleanup.
		img.src = src.startsWith(BASE) ? (campAssets?.images[src.slice(BASE.length)] ?? src) : src;
	});
}

// Each cell mirrored in place, so frame k stays at column k.
function mirror(img, cw, ch, frames) {
	const c = canvas(cw * frames, ch);
	const x = ctx2d(c);
	for (let k = 0; k < frames; k++) {
		x.setTransform(-1, 0, 0, 1, (k + 1) * cw, 0);
		x.drawImage(img, k * cw, 0, cw, ch, 0, 0, cw, ch);
	}
	return c;
}

// Drops small detached blobs touching a cell's side edge: slivers of a neighbouring frame left by slicing.
function cleanEdges(img, cw, ch, frames) {
	const W = cw * frames;
	const c = canvas(W, ch);
	const x = ctx2d(c);
	x.drawImage(img, 0, 0);
	const data = x.getImageData(0, 0, W, ch);
	const a = data.data;
	const label = new Int32Array(cw * ch);
	const stack = [];
	let dirty = false;
	for (let f = 0; f < frames; f++) {
		label.fill(0);
		const comps = [];
		for (let i = 0; i < cw * ch; i++) {
			if (label[i] || a[((i / cw | 0) * W + f * cw + i % cw) * 4 + 3] === 0) continue;
			const id = comps.length + 1;
			const comp = { size: 0, edge: false, px: [] };
			comps.push(comp);
			label[i] = id;
			stack.push(i);
			while (stack.length) {
				const j = stack.pop();
				const cx = j % cw, cy = j / cw | 0;
				comp.size++;
				comp.px.push(j);
				if (cx < 2 || cx > cw - 3) comp.edge = true;
				for (let dy = -1; dy <= 1; dy++) {
					for (let dx = -1; dx <= 1; dx++) {
						const nx = cx + dx, ny = cy + dy;
						if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
						const n = ny * cw + nx;
						if (label[n] || a[(ny * W + f * cw + nx) * 4 + 3] === 0) continue;
						label[n] = id;
						stack.push(n);
					}
				}
			}
		}
		const big = comps.reduce((m, q) => Math.max(m, q.size), 0);
		for (const q of comps) {
			if (!q.edge || q.size >= big * 0.15) continue;
			dirty = true;
			for (const j of q.px) a[((j / cw | 0) * W + f * cw + j % cw) * 4 + 3] = 0;
		}
	}
	if (!dirty) return img;
	x.putImageData(data, 0, 0);
	return c;
}

// Union of opaque pixels over `n` frames, so a cropped portrait does not jump while walking.
function opaqueBox(img, cw, ch, n, first = 0) {
	const c = canvas(cw * n, ch);
	const x = ctx2d(c);
	x.drawImage(img, -first * cw, 0);
	const a = x.getImageData(0, 0, cw * n, ch).data;
	let x0 = cw, y0 = ch, x1 = -1, y1 = -1;
	for (let y = 0; y < ch; y++) {
		for (let i = 0; i < cw * n; i++) {
			if (a[(y * cw * n + i) * 4 + 3] < 20) continue;
			const px = i % cw;
			if (px < x0) x0 = px;
			if (px > x1) x1 = px;
			if (y < y0) y0 = y;
			if (y > y1) y1 = y;
		}
	}
	return x1 < 0 ? [0, 0, cw, ch] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

export class Sprites {
	constructor() {
		this.map = new Map();
		this.tints = new Map();
		this.ready = false;
		this.waiters = [];
		this.heroListeners = new Set();
		this.portraits = new Map();
		this.fallback = new Map();
	}

	async load() {
		this.loadFallback();
		let manifest = null;
		try {
			const res = await fetch(BASE + 'manifest.json');
			if (res.ok) manifest = await res.json();
		} catch {
			// No manifest: retried below, the silhouettes cover the enemies meanwhile.
		}
		if (!manifest) return this.retry(null, 0);
		// A slow sign must not hold back the heroes, including portraits already shown on the results.
		const missing = await this.loadMany(manifest, this.baseSheets(manifest, 0));
		this.settle();
		if (missing.length) this.retry(manifest, 0, missing);
	}

	baseSheets(manifest, attempt) {
		// Older manifests still contain the retired shoulder strips and picker icons.
		const ids = Object.keys(manifest).filter(id => !id.startsWith('cos_') && !campAssets?.heroes[id]);
		for (const id of ids.filter(optional)) {
			this.loadOne(id, manifest[id]).catch(() => this.retry(manifest, attempt, [id]));
		}
		return ids.filter(id => !optional(id));
	}

	// Loads the listed sheets; returns the ids that failed.
	async loadMany(manifest, ids) {
		const failed = [];
		await Promise.all(ids.map((id) => this.loadOne(id, manifest[id]).catch(() => failed.push(id))));
		return failed;
	}

	settle() {
		this.ready = this.map.size > 0;
		if (this.ready) for (const f of this.waiters.splice(0)) f();
	}

	// #125: a partial or failed atlas is requested again after RETRY_MS; offline, the next try waits for `online`.
	retry(manifest, attempt, ids) {
		if (attempt >= RETRY_MS.length) return;
		const again = async () => {
			if (globalThis.navigator?.onLine === false && typeof addEventListener === 'function') {
				addEventListener('online', again, { once: true });
				return;
			}
			if (!manifest) {
				try {
					const res = await fetch(BASE + 'manifest.json');
					if (res.ok) manifest = await res.json();
				} catch {
					// Still no manifest.
				}
				if (!manifest) return this.retry(null, attempt + 1);
				ids = this.baseSheets(manifest, attempt + 1);
			}
			const missing = await this.loadMany(manifest, ids);
			this.settle();
			if (missing.length) this.retry(manifest, attempt + 1, missing);
		};
		const t = setTimeout(again, RETRY_MS[attempt]);
		t?.unref?.();
	}

	// Embedded silhouettes (data URLs): decoded once, independent of /sprites/.
	loadFallback() {
		if (this.fallbackLoading) return this.fallbackLoading;
		return this.fallbackLoading = Promise.all(Object.entries(FALLBACK_SPRITES).map(([id, m]) =>
			this.decode(id, m, m.file).then((s) => { this.fallback.set(id, s); }).catch(() => {})));
	}

	whenReady(f) {
		if (this.ready) f();
		else this.waiters.push(f);
	}

	async loadOne(id, m) {
		this.map.set(id, await this.decode(id, m, BASE + m.file, m.mask ? BASE + m.mask : null));
		// A late sign (including a retry) appears on existing figures without invalidating the hero cache.
		if (id.startsWith('hat_') && !campAssets?.images[m.file]) globalThis.document?.documentElement?.style.setProperty('--' + id, `url("${BASE + m.file}")`);
		if ((this.ready || campAssets) && m.mask && !this.refresh && this.heroListeners.size) {
			this.refresh = requestAnimationFrame(() => {
				this.refresh = null;
				for (const fn of this.heroListeners) fn();
			});
		}
	}

	async decode(id, m, src, maskSrc = null) {
		const [raw, mask] = await Promise.all([loadImage(src), maskSrc ? loadImage(maskSrc) : null]);
		const [cw, ch] = m.cell;
		const frames = Math.max(1, m.frames | 0);
		// Silhouettes are drawn with clean cell edges; only atlas sheets carry slicing slivers.
		// #181: pre-checked clear margins, radial strips never face left. Avoid a 26 MiB mirror pair.
		const radial = id.startsWith('blade_') || id.startsWith('evo_smith_ring') || id === 'item_smoke' || id === 'item_horn';
		const clean = !radial && frames > 1 && cw >= 64 && src.startsWith(BASE) ? cleanEdges(raw, cw, ch, frames) : raw;
		const box = mask ? opaqueBox(clean, cw, ch, frames - 1) : null;
		const img = await bitmap(clean);
		const flip = !radial && frames > 1 ? await bitmap(mirror(img, cw, ch, frames)) : img;
		return {
			id, img, mask, cw, ch, frames, box,
			fallenBox: mask ? opaqueBox(clean, cw, ch, 1, frames - 1) : null,
			fps: m.fps || 0,
			ax: m.anchor[0], ay: m.anchor[1],
			body: m.bodyRadius || 0,
			attack: Array.isArray(m.attackFrames) ? m.attackFrames : null,
			hat: Array.isArray(m.hat) ? m.hat : null, // #138: hero sheets — where a hat sits, per frame (cell px)
			hatHalo: Array.isArray(m.hatHalo) ? m.hatHalo : null, // #138: the halo floats above the head, its own points
			// Heroes keep the fallen pose in the last frame; bosses keep attack frames at the end.
			walk: m.attackFrames ? Math.min(...m.attackFrames) : m.mask ? frames - 1 : frames,
			flip,
		};
	}

	get(id) {
		return this.map.get(id) || null;
	}

	// Enemy art: the atlas sheet, else the embedded silhouette (#125), so a type is never left blank or in vector.
	visual(id) {
		return this.map.get(id) || this.fallback.get(id) || null;
	}

	// Hero sheet with the mask area multiplied by the player's colour; built once per hero+colour.
	tinted(id, color) {
		const s = this.map.get(id);
		if (!s) return null;
		if (!s.mask) return s;
		const key = id + '|' + color;
		let t = this.tints.get(key);
		if (t) return t;
		const w = s.cw * s.frames, h = s.ch;
		const layer = canvas(w, h);
		const lx = ctx2d(layer);
		lx.drawImage(s.img, 0, 0);
		lx.globalCompositeOperation = 'multiply';
		lx.fillStyle = color;
		lx.fillRect(0, 0, w, h);
		lx.globalCompositeOperation = 'destination-in';
		lx.drawImage(s.mask, 0, 0);
		lx.drawImage(s.img, 0, 0);
		const out = canvas(w, h);
		const ox = ctx2d(out);
		ox.drawImage(s.img, 0, 0);
		ox.drawImage(layer, 0, 0);
		t = { ...s, img: out, flip: mirror(out, s.cw, s.ch, s.frames) };
		this.tints.set(key, t);
		bitmap(t.img).then((b) => { t.img = b; });
		bitmap(t.flip).then((b) => { t.flip = b; });
		return t;
	}

}

// Hero portrait as a data URL: frame cropped to the walk-cycle box, square, native art pixels.
Sprites.prototype.portrait = function (id, color, frame = 0) {
	const key = id + '|' + color + '|' + frame;
	let url = this.portraits.get(key);
	if (url) return url;
	const s = this.tinted(id, color);
	if (!s || !s.box) return null;
	const [bx, by, bw, bh] = s.box;
	const side = Math.max(bw, bh);
	const c = document.createElement('canvas');
	c.width = side;
	c.height = side;
	const x = ctx2d(c);
	x.drawImage(s.img, frame * s.cw + bx, by, bw, bh, (side - bw) >> 1, side - bh, bw, bh);
	url = c.toDataURL();
	this.portraits.set(key, url);
	return url;
};

// One atlas for the renderer and the menus.
function readCampAssets() {
	try {
		const text = globalThis.document?.getElementById?.('camp-assets')?.textContent;
		const data = text && JSON.parse(text);
		if (data?.images && data.heroes && data.art) return data;
	} catch { /* The regular atlas and CSS URLs work without the embedded copy. */ }
	return null;
}
export const campAssets = readCampAssets();
export const sprites = new Sprites();
export const campHeroes = campAssets && sprites.loadMany(campAssets.heroes, Object.keys(campAssets.heroes)).then(missing => {
	if (missing.length) sprites.retry(campAssets.heroes, 0, missing);
});
sprites.load();

// Draws frame `k` with the anchor (feet) at x,y; `flip` mirrors to face left.
export function blit(ctx, s, k, x, y, scale, flip) {
	const w = s.cw * scale, h = s.ch * scale;
	const ax = (flip ? s.cw - s.ax : s.ax) * scale;
	ctx.drawImage(flip ? s.flip : s.img, k * s.cw, 0, s.cw, s.ch, x - ax, y - s.ay * scale, w, h);
}

// Светлая кромка повторяет позу врага, в том числе поворот и взмах крыла.
// Копии строятся средствами Canvas один раз на ленту, без чтения пикселей.
const smithRims = new WeakMap();
export function ringingSheet(sheet) {
	if (smithRims.has(sheet)) return smithRims.get(sheet);
	const pad = 3, cw = sheet.cw + 2 * pad, ch = sheet.ch + 2 * pad;
	const light = src => {
		const c = canvas(cw * sheet.frames, ch), ctx = ctx2d(c);
		const cells = (dx, dy) => {
			for (let k = 0; k < sheet.frames; k++)
				ctx.drawImage(src, k * sheet.cw, 0, sheet.cw, sheet.ch, k * cw + pad + dx, pad + dy, sheet.cw, sheet.ch);
		};
		cells(-pad, 0); cells(pad, 0); cells(0, -pad); cells(0, pad);
		ctx.globalCompositeOperation = 'source-in';
		ctx.fillStyle = '#fff2c7';
		ctx.fillRect(0, 0, c.width, c.height);
		ctx.globalCompositeOperation = 'source-over';
		cells(0, 0);
		return c;
	};
	const img = light(sheet.img);
	const lit = { ...sheet, img, flip: sheet.img === sheet.flip ? img : light(sheet.flip), cw, ch, ax: sheet.ax + pad, ay: sheet.ay + pad };
	smithRims.set(sheet, lit);
	return lit;
}

// Walk frame from time and id so neighbours are out of phase.
export function walkFrame(s, now, id) {
	const n = s.walk;
	if (n <= 1 || !s.fps) return 0;
	return (Math.floor(now * s.fps + id * 0.618 * n) % n + n) % n;
}

export function attackFrame(s, now) {
	const a = s.attack;
	return a ? a[Math.floor(now * s.fps * 1.5) % a.length] : 0;
}
