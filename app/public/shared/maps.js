// Run maps (Issue #34). A map changes the ground and adds soft zones; nothing blocks movement, so a map cannot
// create unreachable targets, stuck heroes or safe pockets. Everything here is deterministic (no Math.random):
// the server, the client prediction and the simulator see the same pools at the same coordinates.
export const DEFAULT_MAP = 'field';

// «Гиблая топь»: per MIRE_TILE square, with MIRE_CHANCE, one elliptic pool fully inside the square.
// Heroes and enemies alike move at MIRE_SLOW inside a pool; the start clearing stays dry.
export const MIRE_TILE = 520;
export const MIRE_CHANCE = 0.55;
export const MIRE_SLOW = 0.85;
export const MIRE_START_CLEAR = 420;
const MIRE_RX = [110, 200];

export const MAPS = {
	field: { id: 'field', name: 'Ночное поле', short: 'Поле', desc: 'Открытое поле: ничто не мешает движению' },
	mire: { id: 'mire', name: 'Гиблая топь', short: 'Топь', desc: 'Лужи топи замедляют героев и врагов на 15%' },
};
export const MAP_IDS = Object.keys(MAPS);
export const mapOf = (id) => MAPS[id] ?? MAPS[DEFAULT_MAP];
export const sanitizeMap = (id) => (typeof id === 'string' && Object.hasOwn(MAPS, id) ? id : null);

function mireHash(tx, ty) {
	let h = (Math.imul(tx | 0, 2246822519) + Math.imul(ty | 0, 3266489917) + 0x7f4a7c15) | 0;
	h = Math.imul(h ^ (h >>> 15), 2654435761);
	h = Math.imul(h ^ (h >>> 13), 1597334677);
	return (h ^ (h >>> 16)) >>> 0;
}

// The pool of tile (tx, ty) or null: { tx, ty, x, y, rx, ry, seed } in world units.
export function mirePoolAt(tx, ty) {
	const h = mireHash(tx, ty);
	if ((h % 1000) >= MIRE_CHANCE * 1000) return null;
	const rx = MIRE_RX[0] + ((h >>> 10) % (MIRE_RX[1] - MIRE_RX[0] + 1));
	const ry = Math.round(rx * (0.55 + ((h >>> 18) % 26) / 100));
	const mx = rx + 10, my = ry + 10;
	const x = tx * MIRE_TILE + mx + ((h >>> 4) % (MIRE_TILE - 2 * mx + 1));
	const y = ty * MIRE_TILE + my + ((h >>> 20) % (MIRE_TILE - 2 * my + 1));
	if (Math.hypot(x, y) < MIRE_START_CLEAR + rx) return null;
	return { tx, ty, x, y, rx, ry, seed: h };
}

// Normalised depth of a world point in pool p: ≤ 1 is water. The shore is an ellipse with two low lobes, so pools
// look uneven; the renderer draws exactly this shape, so the visible pool is the slowing zone.
export function mireDepth(p, x, y) {
	const u = (x - p.x) / p.rx, v = (y - p.y) / p.ry;
	const d = u * u + v * v;
	if (d > 1) return d; // the lobes only shrink the ellipse
	const th = Math.atan2(v, u), a1 = (p.seed % 628) / 100, a2 = ((p.seed >>> 9) % 628) / 100;
	const lobe = 0.9 + 0.06 * Math.sin(3 * th + a1) + 0.04 * Math.sin(5 * th + a2);
	return d / (lobe * lobe);
}

// Movement multiplier at (x, y) for heroes and enemies alike. A pool never leaves its tile, so one lookup is enough.
export function mapSpeedAt(mapId, x, y) {
	if (mapId !== 'mire') return 1;
	const p = mirePoolAt(Math.floor(x / MIRE_TILE), Math.floor(y / MIRE_TILE));
	return p && mireDepth(p, x, y) <= 1 ? MIRE_SLOW : 1;
}
