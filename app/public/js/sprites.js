// Pixel-art sprite atlas: frame strips facing right, plus mirrored copies and per-colour hero tints.
// Everything is optional: until a sheet loads, get() returns null and the renderer keeps its vector art.
// Enemies never go blank (#125): visual() falls back to the embedded silhouette strips of fallback-sprites.js, which
// need no network, and a sheet that failed to load is requested again a few times.
import { FALLBACK_SPRITES } from './fallback-sprites.js';

const optional = id => id.startsWith('hat_') || id.startsWith('evolution_');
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

// У симметричного звона в PNG хранится нижняя правая четверть каждой фазы.
// Собираем лист один раз, чтобы в бою рисовать целый гребень за один вызов.
function expandQuarters(img, { cell: [cw, ch], quarters }) {
	const sheet = canvas(cw * quarters.length, ch);
	const ctx = ctx2d(sheet);
	for (const [col, r] of quarters.entries()) {
		for (let y = 0; y < ch; y += cw) {
			for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
				ctx.setTransform(dx, 0, 0, dy, col * cw + r, y + r);
				ctx.drawImage(img, col * cw / 2, y / 2, r, r, 0, 0, r, r);
			}
		}
	}
	return sheet;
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
	constructor(preload = campAssets?.preload) {
		this.map = new Map();
		this.tints = new Map();
		this.ready = false;
		this.waiters = [];
		this.heroListeners = new Set();
		this.portraits = new Map();
		this.fallback = new Map();
		this.partial = new Map();
		this.groups = new Map();
		this.wanted = new Set();
		this.deferred = new Set();
		this.remaining = preload?.remaining ?? 0;
		this.costs = preload?.costs ?? {};
	}

	load() {
		this.loadFallback();
		return this.loading ??= this.loadManifest(0);
	}

	async loadManifest(attempt) {
		let manifest;
		try {
			const res = await fetch(BASE + 'manifest.json');
			if (res.ok) manifest = await res.json();
		} catch { /* Пока манифест недоступен, остаются встроенные силуэты. */ }
		if (!manifest) return this.later(attempt, () => this.loadManifest(attempt + 1));

		this.manifest = manifest;
		const base = this.loadMany(manifest, this.baseSheets(manifest));
		for (const group of this.wanted) this.startGroup(group);
		this.wanted.clear();
		const missing = await base;
		this.settle();
		if (missing.length) this.retry(manifest, 0, missing);
	}

	baseSheets(manifest) {
		const base = [];
		for (const [id, sheet] of Object.entries(manifest)) {
			if (id.startsWith('cos_') || campAssets?.heroes[id]) continue;
			if (sheet.load) {
				if (!this.groups.has(sheet.load)) this.groups.set(sheet.load, []);
				this.groups.get(sheet.load).push(id);
			} else if (optional(id)) {
				this.loadOne(id, sheet).catch(() => this.retry(manifest, 0, [id]));
			} else base.push(id);
		}
		return base;
	}

	// Сигнал может прийти раньше манифеста. Каждая группа стартует один раз за жизнь вкладки.
	warm(group) {
		if (this.manifest) this.startGroup(group);
		else this.wanted.add(group);
	}

	startGroup(group) {
		const ids = this.groups.get(group);
		if (!ids) return;
		if (this.remaining !== Infinity) {
			const cost = this.costs[group] ?? Infinity;
			if (cost > this.remaining) {
				this.deferred.add(group);
				return;
			}
			this.remaining -= cost;
		}
		this.groups.delete(group);
		this.loadMany(this.manifest, ids).then(missing => {
			if (missing.length) this.retry(this.manifest, 0, missing);
		});
	}

	afterFirstFrame() {
		this.remaining = Infinity;
		for (const group of this.deferred) this.startGroup(group);
		this.deferred.clear();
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

	retry(manifest, attempt, ids) {
		if (attempt >= RETRY_MS.length) {
			for (const id of ids) this.partial.delete(id);
			return;
		}
		this.later(attempt, async () => {
			const missing = await this.loadMany(manifest, ids);
			this.settle();
			if (missing.length) this.retry(manifest, attempt + 1, missing);
		});
	}

	later(attempt, fn) {
		if (attempt >= RETRY_MS.length) return;
		const again = () => {
			if (globalThis.navigator?.onLine === false && typeof addEventListener === 'function') {
				addEventListener('online', again, { once: true });
			} else return fn();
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
		// Если отказала только маска, повтор использует уже полученный рисунок (и наоборот).
		let read = loadImage;
		if (m.mask) {
			const pair = this.partial.get(id) ?? new Map();
			this.partial.set(id, pair);
			read = src => {
				if (!pair.has(src)) pair.set(src, loadImage(src).catch(err => { pair.delete(src); throw err; }));
				return pair.get(src);
			};
		}
		this.map.set(id, await this.decode(id, m, BASE + m.file, m.mask ? BASE + m.mask : null, read));
		this.partial.delete(id);
		// A late sign (including a retry) appears on existing figures without invalidating the hero cache.
		if (id.startsWith('hat_') && !campAssets?.images[m.file]) globalThis.document?.documentElement?.style.setProperty('--' + id, `url("${BASE + m.file}")`);
		if (id.startsWith('path_cards_')) {
			const style = globalThis.document?.documentElement?.style;
			style?.setProperty('--' + id, `url("${BASE + m.file}")`);
			style?.setProperty('--' + id + '-icon', 'hidden');
		}
		if ((this.ready || campAssets) && m.mask && !this.refresh && this.heroListeners.size) {
			this.refresh = requestAnimationFrame(() => {
				this.refresh = null;
				for (const fn of this.heroListeners) fn();
			});
		}
	}

	async decode(id, m, src, maskSrc = null, read = loadImage) {
		const [raw, mask] = await Promise.all([read(src), maskSrc ? read(maskSrc) : null]);
		const [cw, ch] = m.cell;
		const frames = Math.max(1, m.frames | 0);
		// Silhouettes are drawn with clean cell edges; only atlas sheets carry slicing slivers.
		// #181: pre-checked clear margins, radial strips never face left. Avoid a 26 MiB mirror pair.
		const radial = id.startsWith('evolution_') || id.startsWith('bi_fx_') || id.startsWith('blade_') || id.startsWith('evo_smith_ring') || id === 'item_smoke' || id === 'item_horn' || id === 'salt_ring' || id.startsWith('path_peal') || id === 'ember_ground';
		const clean = !radial && frames > 1 && cw >= 64 && src.startsWith(BASE) ? cleanEdges(raw, cw, ch, frames) : raw;
		// У одиночной позы с маской весь рисунок помещается в единственном кадре.
		const poses = mask ? Math.max(1, frames - 1) : frames;
		const box = mask ? opaqueBox(clean, cw, ch, poses) : null;
		const img = await bitmap(m.quarters ? expandQuarters(clean, m) : clean);
		const flip = !radial && frames > 1 ? await bitmap(mirror(img, cw, ch, frames)) : img;
		return {
			id, img, mask, cw, ch, frames, box, tops:m.tops,
			fallenBox: mask && frames > 1 ? opaqueBox(clean, cw, ch, 1, frames - 1) : box,
			fps: m.fps || 0,
			ax: m.anchor[0], ay: m.anchor[1],
			body: m.bodyRadius || 0,
			attack: Array.isArray(m.attackFrames) ? m.attackFrames : null,
			hat: Array.isArray(m.hat) ? m.hat : null, // #138: hero sheets — where a hat sits, per frame (cell px)
			hatHalo: Array.isArray(m.hatHalo) ? m.hatHalo : null, // #138: the halo floats above the head, its own points
			// Heroes keep the fallen pose in the last frame; bosses keep attack frames at the end.
			walk: m.attackFrames ? Math.min(...m.attackFrames) : poses,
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
		// Анфас один для обоих направлений. Восемь цветов не требуют восьми зеркальных копий.
		const front = id === 'evolution_heroes';
		t = { ...s, img: out, flip: front ? out : mirror(out, s.cw, s.ch, s.frames) };
		this.tints.set(key, t);
		bitmap(out).then((b) => { t.img = b; if (front) t.flip = b; });
		if (!front) bitmap(t.flip).then((b) => { t.flip = b; });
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
