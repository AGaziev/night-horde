// Issue #14 test server: CTRL=<file> PORT=<port> HORDE_RUNS_DIR=<dir> node pm/upgrade-cards/smoke.mjs
// Heroes are not hurt; run.mjs writes [cmd, heroName] into CTRL to open a duo or forge offer for that hero.
import fs from 'node:fs';
import { Room } from '../../app/server/game.js';
const CTRL = process.env.CTRL;
const SETS = { duo: ['bolt', 'bomb', 'whip'], forge: ['frost', 'sickle', 'whip'] };
const step = Room.prototype.step;
Room.prototype.step = function (dt) {
	step.call(this, dt);
	for (const h of this.heroes.values()) if (h.st === 0) h.hp = h.maxHp;
	let cmds = [];
	try { cmds = JSON.parse(fs.readFileSync(CTRL, 'utf8')); fs.writeFileSync(CTRL, '[]'); } catch {}
	for (const [op, name] of cmds) for (const h of this.heroes.values()) if (h.name === name && SETS[op]) {
		h.weapons = new Map(SETS[op].map((id) => [id, { lvl: 3, t: 0.3 }]));
		h.forgeUsed = false; h.forgeDefer = 0; h.duoDefer = {};
		this.recalcMods(h); this.updateCombos(h);
		h.offer = this.makeChoices(h); this.sendOffer(h);
	}
};
await import('../../app/server/server.js');
