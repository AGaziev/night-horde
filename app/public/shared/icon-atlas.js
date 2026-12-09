// #121: one pixel atlas for the weapon and artifact icons instead of font symbols.
// sprites/icons.png is a horizontal strip of 32×32 cells in this order (sprites/icons.json lists the same order).
// Drawn at whole multiples only: 16 or 32 CSS px.
export const ICON_ATLAS_FILE = '/sprites/icons.png';
export const ICON_ORDER = [
	'weapon:bolt', 'weapon:whip', 'weapon:knives', 'weapon:orbit', 'weapon:aura', 'weapon:lightning', 'weapon:flask', 'weapon:sickle',
	'weapon:bomb', 'weapon:frost', 'weapon:traps', 'weapon:lantern', 'weapon:trail', 'weapon:spear', 'weapon:ward', 'weapon:prism',
	'passive:might', 'passive:haste', 'passive:vigor', 'passive:swift', 'passive:magnet', 'passive:area', 'passive:regen', 'passive:crit',
	'passive:echo', 'passive:hourglass', 'passive:mail', 'passive:ember', 'passive:frostcore', 'passive:luck', 'passive:clover', 'passive:lens',
	'passive:coil', 'passive:counterweight', 'passive:ashseal', 'passive:bond',
];
const INDEX = new Map(ICON_ORDER.map((key, i) => [key, i]));

// Cell of `kind:id` ('weapon' | 'passive'), or -1 when the atlas has no picture for it (duos, evolutions, items).
export const iconCell = (kind, id) => INDEX.get(`${kind}:${id}`) ?? -1;

// Background offsets in percent, so one rule fits the 16 and the 32 px box.
export const iconCellStyle = (cell) => ({
	backgroundSize: `${ICON_ORDER.length * 100}% 100%`,
	backgroundPosition: `${+(cell / (ICON_ORDER.length - 1) * 100).toFixed(4)}% 0`,
});
