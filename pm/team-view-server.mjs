// Loaded by pm/team-view-browser.mjs into a real local server: a run of five where the four allies walk along a script.
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const app = process.cwd(), src = (p) => pathToFileURL(path.join(app, p)).href;
const { Room } = await import(src('server/game.js'));
const { gearOf, generator } = await import(src('public/shared/arsenal.js'));
const { sendSmithy } = await import(src('server/smithy.js'));
const { scenes, CAST } = await import(new URL('./team-view-scenes.mjs', import.meta.url).href);
const { squadBots, squadDeck } = await import(new URL('./team-view-bots.mjs', import.meta.url).href);
const scene = scenes[process.env.SCENE];
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (port, cb) {
	return listen.call(this, 0, '127.0.0.1', () => { process.send({ ready: this.address().port }); cb?.(); });
};
const { start, tick } = Room.prototype;
let active = null, t0 = 0;
const allies = (room) => [2, 3, 4, 5].map((pid) => room.heroes.get(pid)).filter(Boolean);
Room.prototype.start = function (...args) {
	Math.random = generator(scene.seed ?? 4303);
	(scene.cast ?? CAST).slice(1).forEach(([name, hero], i) => this.addPlayer(i + 2, name, hero));
	const ok = start.apply(this, args);
	if (!ok) return ok;
	active = this;
	this.enemies.length = 0;
	if (!scene.fight) this.spawn = () => {};
	this.events.next = this.nextEliteT = this.nextInvasionT = Infinity;
	this.peaks = [];
	if (!scene.lord) this.bossAt = [];
	const me = this.heroes.get(1);
	for (const h of this.heroes.values()) {
		let cards = scene.cards?.[h.pid - 1] ?? [];
		if (scene.fight) cards = squadDeck(h.hero, h.pid, cards);
		h.smithy.items = cards.slice();
		h.smithy.stage = cards.length;
		h.arsenal = gearOf(cards);
		this.recalcMods(h);
		h.maxHp = h.hp = 900;
		for (let i = 0; i < (scene.hand ?? 0); i++) this.addXp(h, 60);
		sendSmithy(this, h);
	}
	this.time = scene.at ?? 200;
	if (scene.lord) { this.time = this.finPlan.pre - 1; this.bossIdx = this.bossAt.length - 1; }
	t0 = this.time;
	const at = scene.allies?.(0) ?? [];
	allies(this).forEach((h, i) => { if (at[i]) { h.x = me.x + at[i][0]; h.y = me.y + at[i][1]; } });
	scene.setup?.({ room: this, me, spawn: (x, y, type = 'ghoul', hp = 1) => this.spawnEnemy(type, [me], hp, [me.x + x, me.y + y]) });
	this.rebuildGrid();
	this.snapshot();
	return ok;
};
Room.prototype.tick = function (dt) {
	const live = active === this && this.state === 'play';
	const me = live && this.heroes.get(1), t = this.time - t0;
	if (live && scene.fight) squadBots(this, scene, t, dt);
	if (live && scene.allies) {
		const at = scene.allies(t);
		allies(this).forEach((h, i) => {
			if (!at[i]) return;
			const x = me.x + at[i][0], y = me.y + at[i][1], dx = x - h.x, dy = y - h.y;
			if (Math.hypot(dx, dy) > 0.5) { h.fx = Math.sign(dx) || 1; h.fy = 0; }
			h.x = x; h.y = y; h.lastPosT = this.time;
			if (at[i][2] === 'down' && h.st === 0) this.downHero(h, 'other');
		});
	}
	const out = tick.call(this, dt);
	if (live) {
		if (this.fin && scene.lord) {
			this.fin.r = this.fin.r1 = 2400;
			const L = this.fin.lord;
			if (L && !L.dead) { L.x = me.x + scene.lord[0]; L.y = me.y + scene.lord[1]; }
		}
		scene.step?.({ room: this, me, t, allies: allies(this) });
	}
	return out;
};
const hurt = Room.prototype.hurtPlayer;
Room.prototype.hurtPlayer = function (...args) { if (scene.mortal) return hurt.apply(this, args); };
