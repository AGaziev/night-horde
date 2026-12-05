// Issue #147 test server: CTRL=<file> PORT=<port> HORDE_RUNS_DIR=<dir> node pm/duo-fusion/smoke.mjs
// Heroes are not hurt. run.mjs writes [cmd, heroName] into CTRL: `arm` gives Искра 3 + Петарда 4 + Клинок 3 (a duo pair
// at 3+4), `offer` opens the level-up with the Ракетница card once the parts have fought for a while,
// `upg` gives Засека II after a 4+5 fusion and opens an offer with its level-up card.
import fs from 'node:fs';
import { Room } from '../../app/server/game.js';
const CTRL = process.env.CTRL;
const step = Room.prototype.step;
Room.prototype.step = function (dt) {
	step.call(this, dt);
	for (const h of this.heroes.values()) if (h.st === 0) h.hp = h.maxHp;
	let cmds = [];
	try { cmds = JSON.parse(fs.readFileSync(CTRL, 'utf8')); fs.writeFileSync(CTRL, '[]'); } catch {}
	for (const [op, name] of cmds) for (const h of this.heroes.values()) if (h.name === name) {
		if (op === 'arm') {
			h.weapons = new Map([['bolt', { lvl: 3, t: 0.3 }], ['bomb', { lvl: 4, t: 0.3 }], ['whip', { lvl: 3, t: 0.3 }]]);
			h.duoDefer = {}; this.recalcMods(h);
		}
		if (op === 'offer') { this.updateCombos(h); h.offer = this.makeChoices(h); this.sendOffer(h); }
		// #147 review: Засека II from a 4+5 fusion (lineage ×1.33) and an offer with its level-up card.
		if (op === 'upg') {
			h.weapons = new Map([['abatis', { lvl: 2, t: 0.3, parts: [{ id: 'whip', lvl: 4, t: 0.3 }, { id: 'traps', lvl: 5, t: 0.3 }] }]]);
			this.recalcMods(h);
			let offer = [];
			for (let k = 0; k < 200 && !offer.some((c) => c.kind === 'weapon' && c.id === 'abatis'); k++) offer = this.makeChoices(h);
			h.offer = offer; this.sendOffer(h);
		}
	}
};
await import('../../app/server/server.js');
