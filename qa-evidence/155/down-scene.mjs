// #155 local stand (not for prod): an asymmetric Horde round with the director build of run TTNC5X
// (Костяной арбалет 3, Чумной жезл 3, Криолит 1, Грозовой тотем 1; Кровавый идол, Медный проводник, Песочные часы).
// 2 s after the start one «Стая» is ordered and then held 250 px from the hero, the hero has 40 HP and does not move or shoot back;
// a second hero without a client stands far away; only the director's weapons hurt (ordinary contacts are off), so the hero falls to them within seconds.
// APP=<app dir> PORT=... HORDE_RUNS_DIR=... node down-scene.mjs
const APP = process.env.APP.replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const start = Room.prototype.start, step = Room.prototype.step, hurt = Room.prototype.hurtPlayer;
Room.prototype.start = function startScene() {
	// A second hero without a client keeps the round going after the filmed hero falls; it stands far away.
	if (this.isHorde && this.size === 2) this.addPlayer(900, 'Артём', 'ranger');
	const ok = start.call(this);
	const far = this.heroes.get(900);
	if (far) { far.x += 2600; far.y += 2600; }
	if (ok && this.isHorde) { this.scene155 = { at: this.time + 2, done: false }; }
	return ok;
};
Room.prototype.step = function stepScene(dt) {
	const s = this.scene155;
	if (s && this.state === 'play' && !s.done && this.time >= s.at) {
		s.done = true;
		const h = [...this.heroes.values()].find((x) => x.st === 0 && x.pid !== 900);
		this.horde.build = { packs: { swarm: 2, brutes: 1, wisps: 2 }, weapons: { arbalest: 3, venom: 3, frost: 1, storm: 1 },
			artifacts: { idol: 1, conductor: 1, hourglass: 1 } };
		this.horde.resource = this.horde.resourceCap;
		this.horde.handle({ t: 'horde', roundId: this.horde.roundId, seq: this.horde.lastSeq + 1, action: 'spawn', pack: 'swarm', x: h.x - 1000, y: h.y });
		if (!this.horde.pending.length) console.error('scene155: order rejected');
		h.hp = 40;
		s.hero = h;
	}
	if (s?.hero) {
		// The pack stands in a fixed arc 250 px to the hero's left: in weapon range, out of contact.
		this.enemies.filter((e) => e.hordeSource === 'manual' && !e.dead).forEach((e, i) => {
			const a = Math.PI + (i - 6) * 0.07;
			e.x = s.hero.x + Math.cos(a) * 250; e.y = s.hero.y + Math.sin(a) * 250; e.vx = 0; e.vy = 0;
		});
		s.hero.weapons = new Map();
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function onlyDirector(h, dmg, from, at) {
	if (this.scene155 && !String(from).startsWith('horde:')) return;
	return hurt.call(this, h, dmg, from, at);
};
await import(APP + 'server/server.js');
