// Issue #182 test server: CTRL=<file> PORT=<port> HORDE_RUNS_DIR=<dir> node pm/revive-camera/smoke.mjs
// Like pm/spectate-camera/smoke.mjs (no damage, downs/revives by name from a control file), plus 'pin' / 'unpin':
// a pinned hero is put back on its spot before every tick, so its own client cannot pull it away and the real
// server revive (an ally standing within the revive radius) runs.
import fs from 'node:fs';
import { Room } from '../../app/server/game.js';
const CTRL = process.env.CTRL;
const pins = new Map();
const step = Room.prototype.step;
Room.prototype.step = function (dt) {
	let cmds = [];
	try { cmds = JSON.parse(fs.readFileSync(CTRL, 'utf8')); fs.writeFileSync(CTRL, '[]'); } catch {}
	for (const [op, name, x, y] of cmds) {
		if (op === 'pin') pins.set(name, [x, y]);
		if (op === 'unpin') pins.delete(name);
		for (const h of this.heroes.values()) if (h.name === name) {
			if (op === 'down' && h.st === 0) this.downHero(h, 'offline');
			if (op === 'up' && h.st === 1) { h.st = 0; h.hp = h.maxHp; }
			if (op === 'move') { h.x = x; h.y = y; }
		}
	}
	for (const h of this.heroes.values()) { const p = pins.get(h.name); if (p) [h.x, h.y] = p; }
	step.call(this, dt);
	for (const h of this.heroes.values()) if (h.st === 0) h.hp = h.maxHp;
};
await import('../../app/server/server.js');
