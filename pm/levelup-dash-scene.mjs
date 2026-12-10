// Issue #398 evidence (not for prod): the real server with every hero forced to HERO (Копейщица by default) and immortal,
// so a group can open level-up panels and try «Рывок». APP_DIR picks another checkout.
// PORT=4698 HORDE_RUNS_DIR=/tmp/horde-398 node pm/levelup-dash-scene.mjs
const APP = (process.env.APP_DIR ?? new URL('../app/', import.meta.url).pathname).replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const HERO = process.env.HERO ?? 'spearmaiden';

const add = Room.prototype.addPlayer;
Room.prototype.addPlayer = function forceHero(pid, name, hero, unlocked, ...rest) {
	return add.call(this, pid, name, HERO, null, ...rest);
};
const step = Room.prototype.step;
Room.prototype.step = function stepImmortal(dt) {
	for (const h of this.heroes?.values() ?? []) if (h.st === 0) h.hp = h.maxHp;
	return step.call(this, dt);
};
await import(APP + 'server/server.js');
