// Preload of the real server: eight heroes, a thick crowd, everybody dashes at the same moment. Reports the tick.
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const src = p => pathToFileURL(path.join(process.cwd(), p)).href;
const { Room } = await import(src('server/game.js'));
const { gearOf } = await import(src('public/shared/arsenal.js'));
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (port, cb) { return listen.call(this, 0, '127.0.0.1', () => { process.send({ ready: this.address().port }); cb?.(); }); };
const heroes = ['witch', 'ranger', 'alchemist', 'smith', 'stormcaller', 'spearmaiden', 'herald'], CROWD = 300;
const { start, tick } = Room.prototype;
let active, request = 0, wall = [], cpu = [], dashes = 0, riding = 0, together = 0, from = 0;
Room.prototype.start = function (...a) {
	heroes.forEach((hero, i) => this.addPlayer(2 + i, 'P' + (2 + i), hero));
	if (!start.apply(this, a)) return false;
	active = this; from = performance.now();
	this.time = 300; this.spawn = () => {}; this.events.next = this.nextEliteT = this.nextInvasionT = Infinity; this.peaks = []; this.bossAt = []; this.enemies.length = 0;
	for (const h of this.heroes.values()) {
		h.arsenal = gearOf(['teeth', ...Array(5).fill('dash')]);
		if (h.smithy) { h.smithy.items = ['teeth', ...Array(5).fill('dash')]; h.smithy.stage = 6; }
		this.recalcMods(h); h.maxHp = h.hp = 1e6;
	}
	return true;
};
Room.prototype.tick = function (dt) {
	if (active !== this || this.state !== 'play') return tick.call(this, dt);
	const h = this.heroes.get(1), all = [...this.heroes.values()], time = this.time;
	while (this.enemies.filter(e => !e.dead).length < CROWD) {
		const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 420;
		this.spawnEnemy(['ghoul', 'skel', 'bat', 'brute'][this.nextId % 4], [h], 2, [h.x + Math.cos(a) * d, h.y + Math.sin(a) * d]);
	}
	for (const o of all) o.hp = o.maxHp;
	const beat = Math.floor(time / 6), go = this.loadBeat !== beat; this.loadBeat = beat;
	all.forEach((o, i) => {
		if (o === h) return;
		const a = i * Math.PI * 2 / 7 + time * .5, v = o.speed * o.mods.speedMul * dt, tx = h.x + Math.cos(a) * (120 + i * 14) - o.x, ty = h.y + Math.sin(a) * (90 + i * 12) - o.y, l = Math.hypot(tx, ty) || 1;
		if (!o.dash) this.handle(o.pid, { t: 'pos', epoch: o.moveEpoch ?? 0, x: o.x + tx / l * Math.min(l, v), y: o.y + ty / l * Math.min(l, v), fx: tx / l, fy: ty / l });
	});
	if (go) for (const o of all) {
		o.dashReadyAt = 0;
		this.handle(o.pid, { t: 'dash', x: o.fx || 1, y: o.fy || 0, run: this.runLog.id, request: 1e6 + ++request, expiresAt: Date.now() + 1400 });
		if (o.dash) dashes++;
	}
	const c = process.cpuUsage(), t = performance.now(), out = tick.call(this, dt), u = process.cpuUsage(c);
	if (performance.now() - from > 5000) {
		wall.push(performance.now() - t); cpu.push((u.user + u.system) / 1000);
		const n = all.filter(o => o.mount?.gallop && o.mount.until > this.time).length; riding += n; together = Math.max(together, n);
	}
	return out;
};
const sum = v => { v = v.slice().sort((a, b) => a - b); const q = p => +v[Math.min(v.length - 1, Math.floor(v.length * p))].toFixed(2); return { avg: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), p95: q(.95), p99: q(.99), max: q(1) }; };
process.on('message', () => process.send({ tick: { n: wall.length, wall: sum(wall), cpu: sum(cpu), dashes, together, ridersAvg: +(riding / wall.length).toFixed(2), enemies: active.enemies.filter(e => !e.dead).length } }));
