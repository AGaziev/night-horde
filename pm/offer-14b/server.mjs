// Local #14b scenes. Only seed inventories and issue offers, leave the combat clock and input path intact.
import fs from 'node:fs';
import { Room } from '../../app/server/game.js';

const { CTRL, PORT, HORDE_RUNS_DIR } = process.env;
if (!CTRL || !PORT || !HORDE_RUNS_DIR || process.env.VIBE_APP_KEY) throw Error('Use an isolated local server');
const sets = {
	rockets: ['bolt', 'bomb', 'whip'], reverse: ['bomb', 'whip', 'bolt'],
	forge: ['frost', 'sickle', 'whip'], spectral: ['knives', 'prism'], gravitybell: ['knives'],
};
const step = Room.prototype.step;
Room.prototype.step = function (dt) {
	step.call(this, dt);
	if (!fs.existsSync(CTRL)) return;
	const [name, scene] = JSON.parse(fs.readFileSync(CTRL, 'utf8'));
	const h = [...this.heroes.values()].find(hero => hero.name === name);
	if (!h) return;
	fs.unlinkSync(CTRL);
	if (scene === 'refresh') {
		h.offer = structuredClone(h.offer); // sendOffer advances the epoch for a replacement array
		this.sendOffer(h);
		return;
	}
	h.weapons = new Map(sets[scene].map(id => [id, { lvl: 3, t: 0.3 }]));
	h.forgeUsed = false;
	h.forgeDefer = 0;
	h.duoDefer = {};
	h.relics.clear();
	if (scene === 'spectral' || scene === 'gravitybell') this.takeRelic(h, 'tuning');
	if (scene === 'gravitybell') this.takeRelic(h, 'anchor');
	this.sendRelics(h);
	this.recalcMods(h);
	this.updateCombos(h);
	h.queue = 0;
	h.offer = this.makeChoices(h);
	this.sendOffer(h);
};
await import('../../app/server/server.js');
