// #751. What the three storm moves share.
import { round } from './smithy-native.js';
import { effectSource } from './arsenal-effects.js';

// Kinds of `forgefx`, public/js/evo-stormcaller.js draws them.
export const FX = { legs: 26, launch: 40, strike: 41, farewell: 42, home: 43, snap: 44, stuck: 45, touch: 46, thunder: 47, hold: 48 };

export const crowd = (room, p, r) => room.grid.query(p.x, p.y, r + room.maxEnemyR, []);
export const open = (room, e) => !e.dead && !(e.immuneT > room.time) && !e.outpost && !e.caravan;
export const tell = (c, kind, ...rest) => c.room.fx.push(['forgefx', c.h.pid, kind, ...rest.map(round)]);
// Ready events of the game: they bring the sound and the shake.
export const noise = (c, name, ...rest) => c.room.fx.push([name, ...rest.map(round)]);
export const hurt = (c, e, mul, id) => c.room.hurtEnemy(e, c.power * mul, c.h, effectSource(c.src, id));
