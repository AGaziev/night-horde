// #121: one pixel atlas for the inventory and recipe icons instead of font symbols.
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
	// #351: 43 duos, 13 weapon evolutions, roles, affinities and embers. Awakened items keep their cells.
	'duo:minefield', 'duo:singularity', 'duo:riposte', 'duo:abatis', 'duo:molotov', 'duo:pitch',
	'duo:thundermarks', 'duo:nighthunter', 'duo:icefortress', 'duo:firestep', 'duo:thunderslash', 'duo:orb',
	'duo:orrery', 'duo:windmill', 'duo:tripwire', 'duo:fanback', 'duo:icebomb', 'duo:aurora',
	'duo:censer', 'duo:icedisc', 'duo:stormlight', 'duo:volley', 'duo:phalanx', 'duo:firewheel',
	'duo:guide', 'duo:sunspear', 'duo:glow', 'duo:dome', 'duo:rod', 'duo:firescythe',
	'duo:frostsnare', 'duo:harpoon', 'duo:rockets', 'duo:stingers', 'duo:whirlwind', 'duo:spectral',
	'duo:gravitybell', 'duo:sunprism', 'duo:arclaser', 'duo:resonantshield', 'duo:crystalchoir', 'duo:blacksnare',
	'duo:inferno', 'evo:swarm', 'evo:crescent', 'evo:bladestorm', 'evo:millstones', 'evo:tocsin',
	'evo:tempest', 'evo:moonblade', 'evo:fireworks', 'evo:blizzard', 'evo:pitfall', 'evo:firepath',
	'evo:banner', 'evo:quagmire', 'role:ring', 'role:shot', 'role:trace', 'affinity:vise',
	'affinity:crossfire', 'affinity:soak', 'affinity:recoil', 'affinity:drag', 'affinity:aim', 'ember:ember_dmg',
	'ember:ember_cd', 'ember:ember_hp',
];
const INDEX = new Map(ICON_ORDER.map((key, i) => [key, i]));

// Cell of `kind:id`, or -1 when the atlas has no picture for it.
export const iconCell = (kind, id) => INDEX.get(`${kind}:${id}`) ?? -1;

// Background offsets in percent, so one rule fits the 16 and the 32 px box.
export const iconCellStyle = (cell) => ({
	backgroundSize: `${ICON_ORDER.length * 100}% 100%`,
	backgroundPosition: `${+(cell / (ICON_ORDER.length - 1) * 100).toFixed(4)}% 0`,
});
