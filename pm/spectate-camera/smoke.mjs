// Issue #39 test server: CTRL=<file> PORT=<port> HORDE_RUNS_DIR=<dir> node pm/spectate-camera/smoke.mjs
// Test server: heroes are not hurt; downs/revives by name are driven by a control file written by run.mjs.
import fs from 'node:fs';
import { Room } from '../../app/server/game.js';
const CTRL = process.env.CTRL;
const step = Room.prototype.step;
Room.prototype.step = function (dt) {
	step.call(this, dt);
	for (const h of this.heroes.values()) if (h.st === 0) h.hp = h.maxHp;
	let cmds = [];
	try { cmds = JSON.parse(fs.readFileSync(CTRL, 'utf8')); fs.writeFileSync(CTRL, '[]'); } catch {}
	for (const [op, name, x, y] of cmds) for (const h of this.heroes.values()) if (h.name === name) {
		if (op === 'down' && h.st === 0) this.downHero(h, 'offline');
		if (op === 'up' && h.st === 1) { h.st = 0; h.hp = h.maxHp; }
		if (op === 'move') { h.x = x; h.y = y; }
	}
};
await import('../../app/server/server.js');
