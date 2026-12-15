// One solo attempt per process. Observe the last tick before run-sim can call dance().
import { Room } from '../../../app/server/game.js';

const tick = Room.prototype.tick;
Room.prototype.tick = function (dt) {
	const before = this.fin?.lord;
	const value = tick.call(this, dt);
	const lord = this.fin?.lord;
	if (!before && lord) {
		const h = this.heroes.get(1);
		console.error(JSON.stringify({
			time: this.time, hero: h.hero, x: h.x, y: h.y, hp: h.hp, maxHp: h.maxHp,
			level: h.level, xp: h.xp, ward: h.ward, iframes: h.iframes,
			weapons: [...h.weapons].map(([id, w]) => [id, w.lvl, w.t]),
			passives: [...h.passives], relics: [...h.relics], mods: h.mods,
			lord: [lord.x, lord.y, lord.hp, lord.maxHp, lord.immuneT],
		}));
	}
	return value;
};
