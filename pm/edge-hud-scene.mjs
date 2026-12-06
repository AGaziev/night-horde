// Local stand for #311 (not for prod): the real server; the finale with the fullest left HUD (6 weapons, 6 artifacts,
// 2 items, embers, the victory banner, «Слаженность», every support line). The second hero stands ALLY_DX px west of the
// host (ALLY_DY south), the Lord LORD_DX west (LORD_DY north) — both off the left edge of a phone; the finale ring is
// widened so it does not pull them in. No damage, no cards.
// PORT=3311 HORDE_RUNS_DIR=/tmp/h311 node pm/edge-hud-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const WEAPONS = ['whip', 'bolt', 'knives', 'aura', 'orbit', 'frost'], PASSIVES = ['might', 'haste', 'vigor', 'swift', 'magnet', 'area'];
const SUPPORT = { healing: 12345, blocked: 6789, control: 123, allyDamage: 4567 };
const ALLY_DX = +(process.env.ALLY_DX ?? -1400), ALLY_DY = +(process.env.ALLY_DY ?? 300);
const LORD_DX = +(process.env.LORD_DX ?? -1200), LORD_DY = +(process.env.LORD_DY ?? -200);
const start = Room.prototype.start;
Room.prototype.start = function startLateFull() {
	start.call(this);
	this.time = this.finPlan.pre - 1;
	this.bossIdx = this.bossAt.length - 1;
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = Infinity;
	for (const h of this.heroes.values()) {
		h.weapons = new Map(WEAPONS.map((id) => [id, { lvl: 3, t: 0.3, oc: 0 }]));
		h.passives = new Map(PASSIVES.map((id) => [id, 3]));
		for (const id of ['tuning', 'anchor']) h.relics.add(id);
		h.embers = { ember_dmg: 2, ember_cd: 2, ember_hp: 1 };
		h.victoryBanner = true;
		this.recalcMods(h); this.updateCombos(h); this.sendPassives(h); this.sendRelics(h); this.sendEmbers(h);
	}
};
const onPos = Room.prototype.onPos;
Room.prototype.onPos = function scriptedSecond(pid, msg) { if (pid !== 2) return onPos.call(this, pid, msg); };
const step = Room.prototype.step;
Room.prototype.step = function stepPinned(dt) {
	const [host, ally] = [this.heroes.get(1), this.heroes.get(2)];
	if (this.fin) this.fin.r = this.fin.r1 = 2400; // a wide arena: the ally and the Lord stay off a phone's screen
	if (host && ally && this.state === 'play') { ally.x = host.x + ALLY_DX; ally.y = host.y + ALLY_DY; ally.lastPosT = this.time; }
	const r = step.call(this, dt);
	const L = this.fin?.lord;
	if (host && L && !L.dead) { L.x = host.x + LORD_DX; L.y = host.y + LORD_DY; }
	this.synergy = 0.12;
	for (const h of this.heroes.values()) Object.assign(h.support, SUPPORT);
	return r;
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
