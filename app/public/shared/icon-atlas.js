// #121: one pixel atlas for the weapon, artifact and item icons instead of font symbols.
// sprites/icons.png is a horizontal strip of 32×32 cells in this order (sprites/icons.json lists the same order).
// Drawn at whole multiples only: 16 or 32 CSS px.
export const ICON_ATLAS_FILE = '/sprites/icons.png';
export const ICON_ORDER = [
	'weapon:bolt', 'weapon:whip', 'weapon:knives', 'weapon:orbit', 'weapon:aura', 'weapon:lightning', 'weapon:flask', 'weapon:sickle',
	'weapon:bomb', 'weapon:frost', 'weapon:traps', 'item:lantern', 'weapon:trail', 'weapon:spear', 'item:ward', 'weapon:prism',
	'passive:might', 'passive:haste', 'passive:vigor', 'passive:swift', 'passive:magnet', 'passive:area', 'passive:regen', 'passive:crit',
	'passive:echo', 'passive:hourglass', 'passive:mail', 'passive:ember', 'passive:frostcore', 'passive:luck', 'passive:clover', 'passive:lens',
	'passive:coil', 'passive:counterweight', 'passive:ashseal', 'passive:bond',
	// #151 wave 2: Фонарь and Оберег became items (their cells kept); new items and the awakened ones.
	'item:salt', 'item:camp', 'item:bastion', 'item:beacon',
	'item:tuning', 'item:anchor', 'item:smoke', 'item:horn', 'item:cloak', 'item:totem',
];
const INDEX = new Map(ICON_ORDER.map((key, i) => [key, i]));

// Cell of `kind:id` ('weapon' | 'passive' | 'item'), or -1 when the atlas has no picture for it (duos, evolutions).
export const iconCell = (kind, id) => INDEX.get(`${kind}:${id}`) ?? -1;

// Background offsets in percent, so one rule fits the 16 and the 32 px box.
export const iconCellStyle = (cell) => ({
	backgroundSize: `${ICON_ORDER.length * 100}% 100%`,
	backgroundPosition: `${+(cell / (ICON_ORDER.length - 1) * 100).toFixed(4)}% 0`,
});
