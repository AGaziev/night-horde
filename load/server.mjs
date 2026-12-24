// Preload of the real server: the witch and N-1 other heroes with the same cards in a thick wave. The others are led here, the first one by the browser.
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const slow = +(process.env.SLOW ?? 1);
{ const now = performance.now.bind(performance), date = Date.now.bind(Date), d0 = date(); performance.now = () => now() / slow; Date.now = () => Math.round(d0 + (date() - d0) / slow); }
const app = process.cwd(), imp = p => import(pathToFileURL(path.join(app, p)).href);
const { Room } = await imp('server/game.js'), { gearOf, generator } = await imp('public/shared/arsenal.js'), { requestDash } = await imp('server/mobility.js');
const N = +process.env.N, cards = ['blast', 'edge', 'sabbath', ...process.env.CARDS.split(',')];
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (port, cb) { return listen.call(this, 0, '127.0.0.1', () => { process.send({ ready: this.address().port }); cb?.(); }); };
const { start, tick, snapshot } = Room.prototype;
let active, n = 0, snaps = 0, req = 0, times = [], began = 0;
Room.prototype.snapshot = function (...a) { if (active === this && began) snaps++; return snapshot.apply(this, a); };
Room.prototype.start = function (...args) {
	Math.random = generator(752);
	for (let i = 2; i <= N; i++) this.addPlayer(i, 'В' + i, 'witch');
	const ok = start.apply(this, args);
	if (!ok) return ok;
	active = this; this.time = 300; this.bossAt = []; this.events.next = this.nextEliteT = this.nextInvasionT = Infinity; this.peaks = [];
	for (const h of this.heroes.values()) { h.smithy.items = cards.slice(); h.smithy.picks = cards.slice(); h.smithy.stage = cards.length; h.arsenal = gearOf(cards); this.recalcMods(h); h.maxHp = h.hp = 1e6; const a = h.pid * 6.28 / N; h.x += Math.cos(a) * 190; h.y += Math.sin(a) * 190; }
	return ok;
};
Room.prototype.tick = function (dt) {
	if (active !== this || this.state !== 'play') return tick.call(this, dt);
	const heroes = [...this.heroes.values()];
	while (this.enemies.length < 400) { const h = heroes[this.enemies.length % N], a = Math.random() * 6.28, r = 180 + Math.random() * 250; if (!this.spawnEnemy('ghoul', [h], 3, [h.x + Math.cos(a) * r, h.y + Math.sin(a) * r])) break; }
	for (const h of heroes) {
		h.hp = h.maxHp;
		if (h.pid === 1) continue;
		h.offline = false; h.st = 0;
		const a = n * dt * 1.6 + h.pid, x = Math.cos(a), y = Math.sin(a), v = h.speed * h.mods.speedMul * dt * (h.mount?.until > this.time ? h.mount.speed : 1);
		if (this.time >= (h.dashReadyAt ?? 0) && !h.dash) requestDash(this, h.pid, { run: this.runLog?.id, request: ++req, expiresAt: Date.now() + 1000, x, y });
		if (!h.dash) this.onPos(h.pid, { x: h.x + x * v, y: h.y + y * v, fx: x, fy: y, epoch: h.moveEpoch ?? 0 });
	}
	n++;
	const c = process.cpuUsage(), out = tick.call(this, dt), u = process.cpuUsage(c);
	if (began) times.push((u.user + u.system) / 1000);
	return out;
};
process.on('message', m => {
	if (m === 'begin') { began = active.time; times = []; snaps = 0; }
	if (m === 'end') {
		times.sort((a, b) => a - b);
		const stats = {}; for (const h of active.heroes.values()) for (const [k, v] of Object.entries(h.arsenalStats ?? {})) if (/witch|toad|broom|hat/i.test(k)) stats[k] = (stats[k] ?? 0) + v;
		process.send({ result: { sec: +(active.time - began).toFixed(1), ticks: times.length, tick50: +times[times.length >> 1].toFixed(2), tick95: +times[Math.floor(times.length * .95)].toFixed(2), snaps, enemies: active.enemies.length, stats } });
	}
});
