// #708, K6. What eight sandboxes cost a server that already carries two full runs. Takes about a minute.
//   node pm/sandbox-bench.mjs [seconds of the fight = 40] [sandboxes = 8]
// Two hubs with the same runs live in one process and tick in turn, so a busy machine slows both alike.
// One of them also has a lobby where every player is on a meadow of his own. Reported: CPU of one hub tick.
import { Hub } from '../app/server/game.js';
import { PROTO, clientProto } from '../app/server/snapshot-codec.js';
import { HEROES, TICK_HZ } from '../app/public/shared/content.js';
import { evolutionPairs } from '../app/public/shared/evolutions.js';

const [seconds = 40, count = 8] = process.argv.slice(2).map(Number);
const dt = 1 / TICK_HZ, heroes = Object.keys(HEROES), ROOMS = 2, SQUAD = 8, FROM = 420;
const all = Object.fromEntries(heroes.map(id => [id, true]));

function world(sandboxes) {
	const hub = new Hub((pid, msg, json) => json ?? JSON.stringify(msg), { smithy: true, forgeItems: true, forgeLevels: true });
	let pid = 0;
	const squad = (size, mode) => {
		let room = null;
		for (let i = 0; i < size; i++) {
			hub.addPlayer(++pid, 'P' + pid, null);
			clientProto.set(pid, PROTO);
			const hero = heroes[i % heroes.length];
			if (!room) { hub.handle(pid, { t: 'create', mode, hero, unlocked: all }); room = hub.players.get(pid).room; }
			else hub.handle(pid, { t: 'join', code: room.code, hero });
			room.members.get(pid).hero = hero;
		}
		return room;
	};
	const runs = Array.from({ length: ROOMS }, () => {
		const room = squad(SQUAD, 'lunch');
		hub.handle(room.host, { t: 'start' });
		if (room.state !== 'play') room.start();
		room.time = FROM;
		return room;
	});
	const lobby = squad(count, 'lunch');
	if (sandboxes) for (const m of lobby.members.values()) {
		const pairs = evolutionPairs(m.hero);
		hub.handle(m.pid, { t: 'sandbox', op: 'open', evo: pairs[m.pid % pairs.length][0], grow: true });
	}
	// The meadows alone: the difference of two fights is noisier than their own cost.
	const own = [], tick = lobby.tick;
	lobby.tick = function (...args) { const t = performance.now(); tick.apply(this, args); own.push(performance.now() - t); };
	return { hub, runs, lobby, ms: [], own };
}

// The heroes walk in circles through the crowd and never fall; offers do not stop the fight.
function play(w, i) {
	for (const room of [...w.runs, ...w.lobby.sandboxes.values()]) {
		for (const h of room.heroes.values()) {
			h.hp = h.maxHp;
			if (h.offer) { h.offer = null; h.queue = 0; room.updateFrozen(); }
			const a = i / 45 + h.pid, sp = i % 150 < 110 ? h.speed * h.mods.speedMul * dt : 0;
			h.benchSeq = (h.benchSeq ?? 0) + 1;
			w.hub.handle(h.pid, { t: 'pos', seq: h.benchSeq, epoch: h.moveEpoch, x: h.x + Math.cos(a) * sp, y: h.y + Math.sin(a) * sp, fx: Math.cos(a), fy: Math.sin(a) });
		}
	}
}

const worlds = [world(false), world(true)];
const playing = worlds[1].lobby.sandboxes.size;
const warm = 5 * TICK_HZ, total = warm + seconds * TICK_HZ;
let foes = [0, 0];
for (let i = 0; i < total; i++) {
	for (const k of i % 2 ? [1, 0] : [0, 1]) {
		const w = worlds[k];
		play(w, i);
		const t = performance.now();
		w.hub.tick(dt);
		if (i >= warm) w.ms.push(performance.now() - t);
		foes[k] += w.runs.reduce((n, r) => n + r.enemies.length, 0) / total;
	}
}
const at = (list, q) => list.toSorted((a, b) => a - b)[Math.floor((list.length - 1) * q)];
const report = ms => Object.fromEntries([['mean', ms.reduce((a, b) => a + b, 0) / ms.length], ['p50', at(ms, .5)], ['p95', at(ms, .95)], ['p99', at(ms, .99)]].map(([k, v]) => [k, +v.toFixed(3)]));
const [without, with_] = worlds.map(w => report(w.ms)), own = report(worlds[1].own.slice(warm));
console.log(JSON.stringify({ node: process.version, runs: ROOMS, players: ROOMS * SQUAD, playing: worlds.map(w => w.runs.filter(r => r.state === 'play').length), enemies: foes.map(Math.round),
	sandboxes: playing, seconds, budgetMs: +(1000 / TICK_HZ).toFixed(1), without, with: with_,
	allSandboxes: own, shareOfBudget: +(own.mean / (1000 / TICK_HZ) * 100).toFixed(1) + '%' }, null, 2));
