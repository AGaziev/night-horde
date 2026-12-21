export const livingDashCooldown = (recovery = 0) => 2 / (1 + .12 * recovery);

// The shortest weapons need room to take a hit. Ranged heroes trade that
// health for movement. Leave a small buffer for slow lob and spear windups.
export const LIVING_STATS = {
	smith:       { hp: 180, speed: 135 },
	knight:      { hp: 160, speed: 140 },
	spearmaiden: { hp: 140, speed: 145 },
	alchemist:   { hp: 130, speed: 153 },
	herald:      { hp: 115, speed: 155 },
	stormcaller: { hp: 110, speed: 160 },
	witch:       { hp: 100, speed: 165 },
	ranger:      { hp:  95, speed: 175 },
};
