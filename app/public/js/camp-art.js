// #453 «Ночной лагерь»: Codex's interface art, driven only by /sprites/ui_key.json. Every sheet there is a strip of
// `frames` cells; a sheet with `slice` becomes a 9-slice frame for CSS border-image (one custom property per frame),
// a sheet without it is a picture (one property per frame). New or redrawn sheets of #452 come in without code:
//  - ui_<name> with slice → --ui-<name>-<k>-bi (the whole border-image value) and --ui-<name>-bw (border widths);
//  - icon_<name> → --ui-icon-<name> (the first frame, a background image); a strip with `keys` (#486) gives one per key;
//  - sit_<hero> → the sitting pose of a hero at the fire ({file, cell, frames, fps, anchor, mask, hat, pose}); camp.js
//    takes it instead of the standing sheet as soon as it is listed. The form Codex builds in #452 (the `sit` record of
//    sprites/ui.json, <hero>_sit.png, hat-anchors-sit.json) is read as well, see sitFromAtlas.
// Art is shown at whole multiples only (UI_SCALE), with image-rendering: pixelated (camp.css).

export const UI_KEY_URL = '/sprites/ui_key.json';
export const UI_SCALE = 2;
export const UI_ATLAS_URL = '/sprites/ui.json';
export const SIT_ANCHORS_URL = '/sprites/hat-anchors-sit.json';
// #452 by the rule of #468 (components.md §10): the hats of the sitting heroes, drawn for the 40 px art, and where each
// sits on each hero: place.<hero>.<hat> = { rule, sheet: base | mount | <hero>, points: one per frame in the hero's cell }.
// A hat may have its own anchor (hats.<hat>.anchor, else the common one) and sheets of its own for some heroes
// (hats.<hat>.variants.<hero>, the pair's sheet is then the hero's name).
// #502 uses only the halo points. The signs use the same strips as standing heroes.
export const HATS_SIT_URL = '/sprites/hats-sit.json';
export const HAT_RULES = Object.freeze(['full', 'part', 'cover', 'float', 'no']);
const BASE = '/sprites/';

// CSS property names and values of one sheet. Pure: the test checks them without a browser.
export function sheetVars(name, entry, frameUrls) {
	const out = {};
	const short = name.replace(/^ui_/, '');
	if (/^icon_/.test(name)) {
		out[`--ui-${name.replace(/_/g, '-')}`] = `url("${frameUrls[0]}")`;
		return out;
	}
	if (Array.isArray(entry.keys)) {
		entry.keys.forEach((id, k) => { out[`--ui-icon-${id.replace(/_/g, '-')}`] = `url("${frameUrls[k]}")`; });
		return out;
	}
	if (!Array.isArray(entry.slice) || entry.slice.length !== 4) {
		frameUrls.forEach((url, k) => { out[`--ui-${short}-${k}`] = `url("${url}")`; });
		return out;
	}
	const [t, r, b, l] = entry.slice.map((n) => Math.max(0, n | 0));
	const bw = [t, r, b, l].map((n) => `${n * UI_SCALE}px`).join(' ');
	out[`--ui-${short}-bw`] = bw;
	frameUrls.forEach((url, k) => {
		out[`--ui-${short}-${k}-bi`] = `url("${url}") ${t} ${r} ${b} ${l} fill / ${bw} stretch`;
	});
	return out;
}

// The sitting poses of #452 as Codex builds them: one `sit` record in sprites/ui.json for all heroes
// ({cell, frames, fps, loop, anchor, heroes}), sheets <hero>_sit.png / <hero>_sit_mask.png and the hat points per frame
// in hat-anchors-sit.json. Gives { knight: entry, … } in the form of the atlas manifest; `pose` — the resting frame.
export function sitFromAtlas(ui, anchors) {
	const out = {};
	const sit = ui?.sit;
	if (!sit || !Array.isArray(sit.cell) || !Array.isArray(sit.heroes)) return out;
	for (const hero of sit.heroes) {
		if (typeof hero !== 'string' || !/^[a-z]+$/.test(hero)) continue;
		const entry = { file: `${hero}_sit.png`, mask: `${hero}_sit_mask.png`, cell: sit.cell, frames: sit.frames | 0 || 1 };
		if (Array.isArray(sit.anchor)) entry.anchor = sit.anchor;
		if (sit.fps) entry.fps = sit.fps;
		if (Array.isArray(anchors?.[hero])) entry.hat = anchors[hero];
		entry.pose = Array.isArray(sit.loop) && Number.isInteger(sit.loop[0]) ? sit.loop[0] : 0;
		out[hero] = entry;
	}
	return out;
}

// The checked form of hats-sit.json: { sheets: [{ id, file, anchor }], place: { hero: { hat: { rule, sheet, points } } } }.
// Sheet ids: hatsit_<hat>, hatsit_<hat>_mount, hatsit_<hat>_<hero>. A pair with a broken record is left out: the hero
// keeps the old point.
export function hatsSit(json) {
	const out = { cell: null, frames: 0, anchor: null, sheets: [], place: {} };
	if (!json || !Array.isArray(json.cell) || !Array.isArray(json.anchor) || !json.hats || !json.place) return out;
	out.cell = json.cell;
	out.frames = Math.max(1, json.frames | 0);
	out.anchor = json.anchor;
	const ok = (f) => typeof f === 'string' && /^[a-z0-9_]+\.png$/.test(f);
	const point = (q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite);
	const variants = {};
	for (const [hat, h] of Object.entries(json.hats)) {
		if (!/^[a-z]+$/.test(hat) || !h) continue;
		const anchor = point(h.anchor) ? h.anchor : json.anchor;
		if (ok(h.file)) out.sheets.push({ id: `hatsit_${hat}`, file: h.file, anchor });
		if (ok(h.mount)) out.sheets.push({ id: `hatsit_${hat}_mount`, file: h.mount, anchor });
		for (const [hero, file] of Object.entries(h.variants ?? {})) {
			if (!/^[a-z]+$/.test(hero) || !ok(file)) continue;
			out.sheets.push({ id: `hatsit_${hat}_${hero}`, file, anchor });
			(variants[hat] ??= new Set()).add(hero);
		}
	}
	for (const [hero, hats] of Object.entries(json.place)) {
		if (!/^[a-z]+$/.test(hero) || !hats) continue;
		for (const [hat, p] of Object.entries(hats)) {
			if (!p || !HAT_RULES.includes(p.rule)) continue;
			const pts = Array.isArray(p.points) && p.points.every(point) ? p.points : null;
			if (p.rule !== 'no' && !pts) continue;
			const sheet = p.sheet === 'mount' ? `hatsit_${hat}_mount`
				: p.sheet === hero && variants[hat]?.has(hero) ? `hatsit_${hat}_${hero}` : `hatsit_${hat}`;
			(out.place[hero] ??= {})[hat] = { rule: p.rule, sheet, points: pts };
		}
	}
	return out;
}

// Names of the sitting sheets in the key: { knight: entry, … }.
export function sitSheets(key) {
	const out = {};
	for (const [name, entry] of Object.entries(key ?? {})) {
		const m = /^sit_([a-z]+)$/.exec(name);
		if (m && entry && typeof entry.file === 'string' && Array.isArray(entry.cell)) out[m[1]] = entry;
	}
	return out;
}

function loadImage(src) {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = reject;
		img.src = src;
	});
}

// One cell of a strip as a PNG data URL (cropping, no drawing of its own).
function frameUrl(doc, img, cw, ch, k) {
	const c = doc.createElement('canvas');
	c.width = cw;
	c.height = ch;
	const x = c.getContext('2d');
	x.imageSmoothingEnabled = false;
	x.drawImage(img, k * cw, 0, cw, ch, 0, 0, cw, ch);
	return c.toDataURL();
}

// Loads the key, sets the custom properties on :root and registers the sitting sheets in the sprite atlas.
// Resolves with { key, sit } (sit — Map hero → resting frame of the sitting pose); never rejects: no key — no art, the CSS fallbacks stay.
export async function loadCampArt({ doc = document, sprites = null, fetchFn = fetch, assets = null } = {}) {
	const read = async url => {
		if (assets?.art[url]) return assets.art[url];
		const res = await fetchFn(url);
		return res.ok ? res.json() : null;
	};
	let key = null;
	try {
		key = await read(UI_KEY_URL);
	} catch {
		return { key: null, sit: new Map() };
	}
	if (!key || typeof key !== 'object') return { key: null, sit: new Map() };
	const root = doc.documentElement;
	async function applySheet(name, entry) {
		if (!entry || typeof entry.file !== 'string' || !Array.isArray(entry.cell) || /^sit_/.test(name)) return;
		try {
			const img = await loadImage(assets?.images[entry.file] ?? BASE + entry.file);
			const [cw, ch] = entry.cell;
			const n = Math.max(1, entry.frames | 0);
			const urls = Array.from({ length: n }, (_, k) => frameUrl(doc, img, cw, ch, k));
			for (const [prop, value] of Object.entries(sheetVars(name, entry, urls))) root.style.setProperty(prop, value);
			root.classList.add(`has-${name.replace(/_/g, '-')}`);
		} catch {
			// A missing sheet keeps its CSS fallback.
		}
	}
	// A missing optional decoration may still arrive later. Never hold the poses for its network request.
	const interfaceArt = [];
	for (const [name, entry] of Object.entries(key)) {
		const loaded = applySheet(name, entry);
		if (!assets || assets.images[entry?.file]) interfaceArt.push(loaded);
	}
	const sit = new Map();
	if (sprites) {
		const [ui, anchors, hats] = await Promise.all([UI_ATLAS_URL, SIT_ANCHORS_URL, HATS_SIT_URL].map(url => read(url).catch(() => null)));
		const { place } = hatsSit(hats);
		const sheets = { ...sitFromAtlas(ui, anchors), ...sitSheets(key) };
		await Promise.all(Object.entries(sheets).map(async ([hero, entry]) => {
			if (assets && (!assets.images[entry.file] || (entry.mask && !assets.images[entry.mask]))) return;
			try {
				const m = { anchor: [entry.cell[0] / 2, entry.cell[1] - 2], ...entry, hatHalo: place[hero]?.halo?.points };
				const sheet = await sprites.decode('sit_' + hero, m, BASE + entry.file, entry.mask ? BASE + entry.mask : null);
				sprites.map.set('sit_' + hero, sheet);
				sit.set(hero, Math.min(Math.max(0, entry.pose | 0), Math.max(1, entry.frames | 0) - 1));
			} catch {
				// No sitting pose: the hero stands at the fire.
			}
		}));
	}
	await Promise.all(interfaceArt);
	return { key, sit };
}
