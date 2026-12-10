// #432: the pixel strip of the Candler's bundles (Codex, sprites/BRIEF-bundles432.md): 16 cells of 32×32 — the bundle in
// 4 opening frames, the wax seals and flames of the 4 rarities, the task tablet and the candle over the board.
// sprites/out/bundles432.json lists the same order. Drawn at whole multiples only, image-rendering: pixelated.
export const BUNDLE_ATLAS_FILE = '/sprites/bundles432.png';
export const BUNDLE_ORDER = Object.freeze([
	'bundle:0', 'bundle:1', 'bundle:2', 'bundle:3',
	'seal:soot', 'seal:candle', 'seal:flame', 'seal:star',
	'flame:soot', 'flame:candle', 'flame:flame', 'flame:star',
	'tablet:open', 'tablet:done', 'candle:off', 'candle:on',
]);
export const CAMPFIRE_FILE = '/sprites/campfire.png'; // 4 frames of 48×48 (#151 wave 2)

export const bundleCell = (key) => BUNDLE_ORDER.indexOf(key);

export function bundleCellStyle(key) {
	const i = Math.max(0, bundleCell(key)), n = BUNDLE_ORDER.length;
	return {
		backgroundImage: `url(${BUNDLE_ATLAS_FILE})`,
		backgroundSize: `${n * 100}% 100%`,
		backgroundPosition: `${+((i / (n - 1)) * 100).toFixed(4)}% 0`,
	};
}
