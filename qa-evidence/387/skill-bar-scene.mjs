// #387 local stand (not for prod): the browser player is Копейщица, the 7 other heroes are bots standing around her in a
// fight (harmless enemies around, every hero's own weapon). Bots drive their verbs to different fills: Ведьма and the
// bot dashes recharge, Страж stands (stance → «Твёрдость»), the rest charge from their own hits (capped below full).
// APP=<app dir> PORT=... HORDE_RUNS_DIR=... node skill-bar-scene.mjs
const APP = process.env.APP.replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const { HERO_VERBS: V } = await import(APP + 'public/shared/content.js');
const BOTS = ['knight', 'witch', 'ranger', 'herald', 'smith', 'stormcaller', 'alchemist'];
const NAMES = ['Страж', 'Ведьма', 'Следопыт', 'Звонарь', 'Кузнец', 'Буря', 'Алхимик'];
const add = Room.prototype.addPlayer, start = Room.prototype.start, step = Room.prototype.step;
Room.prototype.addPlayer = function withBots(pid, name, hero, unlocked, ...rest) {
	const r = add.call(this, pid, name, 'spearmaiden', null, ...rest);
	if (!this.botsIn) {
		this.botsIn = true;
		BOTS.forEach((b, i) => add.call(this, 900 + i, NAMES[i], b, null));
	}
	return r;
};
Room.prototype.start = function startScene() {
	start.call(this);
	this.spawn = () => {};
	this.enemies.length = 0;
	this.nextEliteT = this.nextInvasionT = Infinity;
	this.peaks = [];
	this.t0 = this.time;
};
Room.prototype.step = function stepScene(dt) {
	if (this.state === 'play') {
		const hs = [...this.heroes.values()], me = hs.find((h) => h.hero === 'spearmaiden');
		const t = this.time - this.t0;
		if (me && !this.placed) {
			this.placed = true;
			hs.filter((h) => h !== me).forEach((h, i) => {
				const a = Math.PI / 3 + (i / (BOTS.length - 1)) * (Math.PI * 4 / 3); // a left arc: her dash goes right
				h.x = me.x + Math.cos(a) * 150; h.y = me.y + Math.sin(a) * 120; h.offline = false;
			});
		}
		if (me && this.enemies.length < 40 && t > 0.5) {
			for (let i = 0; i < 6; i++) {
				const a = Math.random() * Math.PI * 2, d = 200 + Math.random() * 160;
				const e = this.spawnEnemy('ghoul', hs, 1);
				Object.assign(e, { x: me.x + Math.cos(a) * d, y: me.y + Math.sin(a) * d, hp: 4000, maxHp: 4000, speed: 12, dmg: 0 });
			}
		}
		for (const h of hs) {
			if (h === me) continue;
			h.movedT = h.hero === 'knight' ? Math.min(h.movedT, this.time - 1) : this.time; // the Guard stands, the rest move
			h.offline = false;
			const v = h.verb;
			if (h.hero === 'witch' && (h.dashReadyAt ?? 0) <= this.time) { h.dashCooldown = 12; h.dashReadyAt = this.time + 12 * 0.6; }
			if (h.hero === 'ranger') v.gauge = Math.min(v.gauge, V.ranger.full * 0.7);
			if (h.hero === 'herald') v.bell = Math.round(V.herald.max * 0.45);
			if (h.hero === 'smith') v.heat = Math.min(v.heat, V.smith.full * 0.8);
			if (h.hero === 'stormcaller' && t < 1) v.net = new Map();
			if (h.hero === 'knight') v.firm = Math.min(v.firm, V.knight.firm - 4);
		}
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
