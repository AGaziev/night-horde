// #139: the pixel atlas of «Лавка Свечника» (Codex, sprites/BRIEF-shop139.md): a horizontal strip of 32×32 cells —
// the огарок coin in three flicker frames and the player signs (the Raven has two frames). sprites/shop139.json lists
// the same order. Drawn at whole multiples only: 16 or 32 CSS px, image-rendering: pixelated.
export const SHOP_ATLAS_FILE = '/sprites/shop139.png';
export const SHOP_BOARD_FILE = '/sprites/shop139_board.png';
export const SHOP_ORDER = Object.freeze([
	'coin:0', 'coin:1', 'coin:2',
	'sign:candle', 'sign:key', 'sign:owl', 'sign:moon', 'sign:mug', 'sign:lantern', 'sign:raven0', 'sign:raven1',
]);

export const shopCell = (key) => SHOP_ORDER.indexOf(key);

// Background offsets in percent, so one rule fits any whole-pixel box.
export function shopCellStyle(key) {
	const i = Math.max(0, shopCell(key)), n = SHOP_ORDER.length;
	return {
		backgroundImage: `url(${SHOP_ATLAS_FILE})`,
		backgroundSize: `${n * 100}% 100%`,
		backgroundPosition: `${+((i / (n - 1)) * 100).toFixed(4)}% 0`,
	};
}
