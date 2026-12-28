// #708, K6. What eight sandboxes cost a server that already carries two full runs. Takes about a minute.
//   node pm/sandbox-bench.mjs [seconds of the fight = 40] [sandboxes = 8]
// Two hubs with the same runs live in one process and tick in turn, so a busy machine slows both alike.
// One of them also has a lobby where every player is on a meadow of his own. Reported: CPU of one hub tick.
//   node pm/sandbox-bench.mjs live [seconds of one stretch = 12] [sandboxes = 8]
// The loop of server.js on the wall clock and real WebSocket clients in another process. The meadows open and close
// in eight stretches, off-on-on-off twice. Reported: simulation time lost, snapshots of the two runs late or missing.
import { fork } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createFixedStep } from '../app/server/fixed-step.js';
import { Hub } from '../app/server/game.js';
import { PROTO, clientProto } from '../app/server/snapshot-codec.js';
import { HEROES, SNAPSHOT_HZ, TICK_HZ } from '../app/public/shared/content.js';
import { evolutionPairs } from '../app/public/shared/evolutions.js';

const clock = () => performance.timeOrigin + performance.now();
if (process.argv[2] === 'clients') await clients(...process.argv.slice(3).map(Number));
const live = process.argv[2] === 'live';
const [seconds = live ? 12 : 40, count = 8] = process.argv.slice(live ? 3 : 2).map(Number);
const dt = 1 / TICK_HZ, heroes = Object.keys(HEROES), ROOMS = 2, SQUAD = 8, FROM = 420;
const all = Object.fromEntries(heroes.map(id => [id, true]));

function world(sandboxes, send = (pid, msg, json) => json ?? JSON.stringify(msg)) {
	const hub = new Hub(send, { smithy: true, forgeItems: true, forgeLevels: true });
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

// The other process: one socket per player, it only notes when each snapshot came.
async function clients(port, n) {
	const came = Array.from({ length: n }, () => []);
	const sockets = came.map((list, i) => {
		const ws = new WebSocket(`ws://127.0.0.1:${port}/${i + 1}`);
		ws.onmessage = ({ data }) => { if (data.startsWith('{"t":"s"')) list.push(clock()); };
		return ws;
	});
	process.on('message', () => process.send(came, () => process.exit()));
	await Promise.all(sockets.map(ws => new Promise(done => { ws.onopen = done; })));
	process.send('ready');
	await new Promise(() => {});
}

async function playLive() {
	const { WebSocketServer } = createRequire(new URL('../app/server/server.js', import.meta.url))('ws');
	const conns = new Map(), sent = new Map(), wss = new WebSocketServer({ port: 0, host: '127.0.0.1', perMessageDeflate: false });
	wss.on('connection', (ws, req) => { req.socket.setNoDelay(true); conns.set(+req.url.slice(1), ws); });
	await new Promise(done => wss.on('listening', done));
	let skipped = 0;
	const w = world(false, (pid, msg, json) => {
		const ws = conns.get(pid), snapshot = msg.t === 's';
		if (!ws) return;
		if (snapshot && ws.bufferedAmount > 1 << 20) return void skipped++;
		if (snapshot) (sent.get(pid) ?? sent.set(pid, []).get(pid)).push(clock());
		ws.send(json ?? JSON.stringify(msg));
	});
	const total = ROOMS * SQUAD + count, child = fork(fileURLToPath(import.meta.url), ['clients', wss.address().port, total]);
	await new Promise(done => child.once('message', done));
	// All the stretches fit in before the finale, which clears the field.
	for (const room of w.runs) room.time = 390;
	const toggle = on => {
		for (const m of w.lobby.members.values()) {
			const pairs = evolutionPairs(m.hero);
			w.hub.handle(m.pid, on ? { t: 'sandbox', op: 'open', evo: pairs[m.pid % pairs.length][0], grow: true } : { t: 'sandbox', op: 'leave' });
		}
	};
	const load = [os.loadavg()[0]], stretches = [];
	const ticker = createFixedStep({ hz: TICK_HZ, start: performance.now() });
	let i = 0, ticks = [], cpu = [], fewest = Infinity;
	// The time of this thread on a processor: what the step costs whoever else keeps the machine busy.
	const spent = () => { const { user, system } = process.threadCpuUsage(); return (user + system) / 1000; };
	const timer = setInterval(() => {
		const steps = ticker.advance(performance.now());
		for (let k = 0; k < steps; k++) {
			const c = spent();
			play(w, i++);
			const t = performance.now();
			w.hub.tick(ticker.dt);
			ticks.push(performance.now() - t);
			cpu.push(spent() - c);
			fewest = Math.min(fewest, w.runs.reduce((n, r) => n + r.enemies.length, 0));
		}
	}, 1000 / TICK_HZ);
	const wait = sec => new Promise(done => setTimeout(done, sec * 1000));
	await wait(5);
	for (const on of [0, 1, 1, 0, 0, 1, 1, 0]) {
		toggle(on);
		ticks = [];
		cpu = [];
		fewest = Infinity;
		const from = clock(), { dropped } = ticker, time = w.runs.map(r => r.time);
		await wait(seconds);
		const to = clock(), wall = (to - from) / 1000;
		stretches.push({ on, from, to, wall, ticks, cpu, dropped: ticker.dropped - dropped, behind: Math.max(...w.runs.map((r, k) => wall - (r.time - time[k]))),
			playing: w.runs.filter(r => r.state === 'play').length, sandboxes: w.lobby.sandboxes.size, enemies: fewest });
	}
	clearInterval(timer);
	load.push(os.loadavg()[0]);
	await wait(1);
	const came = await new Promise(done => { child.once('message', done); child.send('stop'); });
	wss.close();
	const nominal = 1000 / SNAPSHOT_HZ, fixed = v => +v.toFixed(2);
	const side = on => {
		const mine = stretches.filter(x => x.on === on), gaps = [], delays = [];
		let got = 0;
		for (let pid = 1; pid <= ROOMS * SQUAD; pid++) for (const { from, to } of mine) {
			const list = came[pid - 1];
			list.forEach((t, k) => {
				if (t < from || t >= to) return;
				got++;
				delays.push(t - sent.get(pid)[k]);
				if (k && list[k - 1] >= from) gaps.push(t - list[k - 1]);
			});
		}
		const wall = mine.reduce((n, x) => n + x.wall, 0), ms = mine.flatMap(x => x.ticks), cpu = mine.flatMap(x => x.cpu), late = k => gaps.filter(g => g > nominal * k).length;
		return { wallSeconds: fixed(wall), droppedSeconds: fixed(mine.reduce((n, x) => n + x.dropped, 0)), mostBehindSeconds: fixed(Math.max(...mine.map(x => x.behind))),
			ticks: ms.length, ticksDue: Math.round(wall * TICK_HZ), ticksOverBudget: ms.filter(t => t > 1000 / TICK_HZ).length, tickMs: report(ms),
			cpuMs: { ...report(cpu), max: fixed(Math.max(...cpu)) }, cpuOverBudget: cpu.filter(t => t > 1000 / TICK_HZ).length,
			snapshots: got, snapshotsDue: Math.round(wall * SNAPSHOT_HZ * ROOMS * SQUAD), gapMs: { ...report(gaps), max: fixed(Math.max(...gaps)) },
			gapsOver1_5: late(1.5), gapsOver2: late(2), deliveryMs: { ...report(delays), max: fixed(Math.max(...delays)) },
			sandboxes: mine.map(x => x.sandboxes), playing: mine.map(x => x.playing), fewestEnemies: mine.map(x => x.enemies) };
	};
	const lost = came.slice(0, ROOMS * SQUAD).reduce((n, list, k) => n + sent.get(k + 1).length - list.length, 0);
	console.log(JSON.stringify({ node: process.version, cpus: os.cpus().length, loadavg: load.map(fixed), runs: ROOMS, players: ROOMS * SQUAD, stretchSeconds: seconds,
		budgetMs: fixed(1000 / TICK_HZ), snapshotEveryMs: fixed(nominal), snapshotsNotDelivered: lost, snapshotsSkippedByServer: skipped, without: side(0), with: side(1) }, null, 2));
	process.exit();
}

const at = (list, q) => list.toSorted((a, b) => a - b)[Math.floor((list.length - 1) * q)];
const report = ms => Object.fromEntries([['mean', ms.reduce((a, b) => a + b, 0) / ms.length], ['p50', at(ms, .5)], ['p95', at(ms, .95)], ['p99', at(ms, .99)]].map(([k, v]) => [k, +v.toFixed(3)]));
if (live) await playLive();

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
const [without, with_] = worlds.map(w => report(w.ms)), own = report(worlds[1].own.slice(warm));
console.log(JSON.stringify({ node: process.version, runs: ROOMS, players: ROOMS * SQUAD, playing: worlds.map(w => w.runs.filter(r => r.state === 'play').length), enemies: foes.map(Math.round),
	sandboxes: playing, seconds, budgetMs: +(1000 / TICK_HZ).toFixed(1), without, with: with_,
	allSandboxes: own, shareOfBudget: +(own.mean / (1000 / TICK_HZ) * 100).toFixed(1) + '%' }, null, 2));
