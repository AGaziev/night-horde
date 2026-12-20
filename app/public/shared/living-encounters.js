import { ENEMIES } from './content.js';

// A familiar body supplies the sprite, fallback and hit radius. One living-only
// state bit distinguishes its new occupant, including on a reconnect keyframe.
export const WANDERER = 1 << 21;
export const WANDERERS = {
	cinder: { body: 'brute', name: 'Углежог', color: '#ff8238', hp: 100, dmg: 12, speed: 59, xp: 10, cd: 5.8 },
	spinner: { body: 'skel', name: 'Прядильщик', color: '#6be7ff', hp: 58, dmg: 8, speed: 76, xp: 7, cd: 3.8 },
	hatcher: { body: 'ghoul', name: 'Крылатый пастух', color: '#d8a4ff', hp: 76, dmg: 9, speed: 66, xp: 8, cd: 7.5 },
};
for (const [id, def] of Object.entries(WANDERERS)) Object.assign(def, { id, special: true, r: ENEMIES[def.body].r });
export const BY_BODY = Object.fromEntries(Object.values(WANDERERS).map(def => [def.body, def]));
