// v20 checks: weapon overclocks, banishing a card, embers as the fallback, the boss chest flag, run log fields.
// node server/v20-test.js
import assert from 'node:assert/strict';
import { Room } from './game.js';
import {
	TICK_HZ, WEAPON_IDS, WEAPONS, OVERCLOCKS, weaponLevel, overclockId, MAX_LEVEL, BANS_START, REROLLS_START, EVO_BY_WEAPON, EVOS,
	GAME_VERSION, CHEST_FLOOR, DUO_DEFER_OFFERS,
} from '../public/shared/content.js';
import { PROTO } from './snapshot-codec.js';
import { summarize } from './runlog.js';

const dt = 1 / TICK_HZ;
let sent = [];
function room(heroes = ['knight'], mode = 'night') {
	sent = [];
	const r = new Room('V20', (pid, msg) => sent.push([pid, msg]));
	r.setMode(mode);
	heroes.forEach((hero, i) => r.addPlayer(i + 1, 'P' + (i + 1), hero));
	r.start();
	r.enemies.length = 0;
	r.time = 400;
	r.events.next = Infinity;
	return r;
}
const lastOffer = (pid = 1) => sent.filter(([p, m]) => p === pid && m.t === 'lvl').at(-1)[1];
const kinds = (cards) => cards.map((c) => c.kind);
// Control the independent forge substitution only within a particular offer assertion.
function withRandom(value, fn) {
	const random = Math.random;
	Math.random = () => value;
	try { return fn(); } finally { Math.random = random; }
}
// A hero with full slots: `weapons` at level 5, six maxed artifacts that open no evolution of these weapons.
function setBuild(r, h, weapons, passives = ['crit', 'might', 'haste', 'regen', 'magnet', 'echo'], lvl = MAX_LEVEL) {
	h.weapons = new Map(weapons.map((id) => [id, { lvl, t: 0 }]));
	// #231: Серп + Капканы became «Ночной ловчий»; an imprint keeps Капканы out of duos, so the build stays pair-free.
	if (h.weapons.has('sickle') && h.weapons.has('traps')) h.weapons.get('traps').imprint = 'none';
	// #151 wave 2: Фонарь and Оберег became items; Бомба takes the last slot with an imprint (no duo with Колба/Капканы, no evolution).
	if (h.weapons.has('bomb') && weapons.length === 6) h.weapons.get('bomb').imprint = 'none';
	h.passives = new Map(passives.map((id) => [id, MAX_LEVEL]));
	r.recalcMods(h);
	r.updateCombos(h);
	h.offer = null;
	h.duoDefer = {};
}
// v24: six weapons with no duo pair (Капканы and Бомба carry an imprint, see setBuild); orbit is the weapon under test, bomb the last slot.
const NO_PAIRS = ['orbit', 'flask', 'sickle', 'traps', 'prism', 'bomb']; // no duo pairs, no evolutions with the artifacts above

assert.equal(GAME_VERSION, 'v100');
assert.equal(PROTO, 59); // #730 the gallop
