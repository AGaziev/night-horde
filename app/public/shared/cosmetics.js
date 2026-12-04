// #19: cosmetic looks of a player. Pure decoration: no stats, no player colour change (colours identify allies).
// A look opens by the same achievement totals as heroes (content.js ACH_STATS), so old players get what they earned.
export const COSMETICS = {
	dawn: { name: 'Рассвет', icon: '☀', color: '#ffcc66', stat: 'wins', need: 1, text: 'Победите любым героем' },
	keeper: { name: 'Хранитель', icon: '✚', color: '#7fd8ff', stat: 'revives', need: 10, text: 'Поднимите союзников' },
	hunter: { name: 'Ловчий', icon: '✦', color: '#ff8a80', stat: 'bosses', need: 5, text: 'Одолейте боссов' },
};

export const sanitizeCosmetic = (v) => (typeof v === 'string' && Object.hasOwn(COSMETICS, v) ? v : null);

const statOf = (stats, stat) => Math.max(0, Number(stats?.[stat]) || 0);
export const cosmeticOwned = (stats, id) => !!COSMETICS[sanitizeCosmetic(id)] && statOf(stats, COSMETICS[id].stat) >= COSMETICS[id].need;
export const ownedCosmetics = (stats) => Object.keys(COSMETICS).filter((id) => cosmeticOwned(stats, id));

// «Поднимите союзников: 3/10».
export function cosmeticProgress(id, stats) {
	const c = COSMETICS[sanitizeCosmetic(id)];
	if (!c) return '';
	return `${c.text}: ${Math.floor(Math.min(c.need, statOf(stats, c.stat)))}/${c.need}`;
}
