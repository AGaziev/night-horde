// Headless trial of a weapon move in natural waves of a real Room. Same seeds for every variant.
//   node pm/evo687/trial.mjs <hero> [move id] [policy file]
// Variants for the same number of cards: "обычные" (ordinary deck), "карта, не думаю" (the move replaces one ordinary card,
// the bot just kites), "карта, играю" (policy of the auditor on top), and the same with the development.
// policy file: export const policies = { <moveId>: ({room,h,s,row,extra,near,home,walk}) => ({x,y,dash?}) | null };
//   x,y — wanted direction (0,0 stands still), null falls back to the kiting bot. walk() is the kiting direction.
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const app = process.env.APP ?? fileURLToPath(new URL('../../app', import.meta.url));
const imp = p => import(pathToFileURL(path.join(app, p)).href);
const { Room } = await imp('server/game.js');
const { TICK_HZ } = await imp('public/shared/content.js');
const { gearOf, allowed, common } = await imp('public/shared/arsenal.js');
const { evolutionCards } = await imp('public/shared/evolutions.js');
const { requestDash } = await imp('server/mobility.js');
const { arsenalRow } = await imp('server/arsenal-combat.js');
const { mounted } = await imp('server/evo-puppet.js');
const { rideHeading } = await imp('public/shared/evo-mount.js');
const rng = s => () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296);
const [hero, wanted, file] = process.argv.slice(2);
const policies = file ? (await import(pathToFileURL(path.resolve(file)).href)).policies : {};
const seeds = Number(process.env.SEEDS ?? 10), seconds = Number(process.env.SECONDS ?? 60);
const times = (process.env.AT ?? '75,165,300').split(',').map(Number);
const cardsAt = t => (t < 100 ? 8 : t < 200 ? 18 : 33); // personal choices of a median run at this moment
const hard = Number(process.env.HARD ?? 1); // health of every ordinary spawn, >1 when kills are capped by the wave size
const dt = 1 / TICK_HZ;

function deck(n, seed, extra) {
	const random = rng(seed), out = [], b = {};
	const plain = Object.keys(common).filter(id => Array.isArray(common[id]) && common[id][1] < 5);
	while (out.length < n - extra.length) {
		const open = plain.filter(id => allowed(b, id, hero));
		if (!open.length) break;
		const id = open[Math.floor(random() * open.length)];
		b[id] = (b[id] || 0) + 1;
		out.push(id);
	}
	return [...out, ...extra];
}
function run(at, seed, extra, policy) {
	const original = Math.random;
	Math.random = rng(seed * 7919 + at);
	try {
		const room = new Room('TRIAL', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
		room.setMode('lunch');
		room.addPlayer(1, 'Бот', hero);
		if (!room.start()) throw Error('не стартует');
		const h = room.heroes.get(1), items = deck(cardsAt(at), seed, extra);
		h.smithy.items = items; if (h.smithy.picks) h.smithy.picks = items.slice(); h.smithy.stage = items.length; h.arsenal = gearOf(items);
		room.recalcMods(h);
		h.hp = h.maxHp;
		room.time = at;
		let crowd = 0, ticks = 0, xp = 0, taken = 0, downs = 0, dashes = 0, req = 0;
		for (const k of ['addXp']) room[k] = (...a) => { xp += a.find(v => Number.isFinite(v)) || 0; };
		if (hard !== 1) { const born = room.spawnEnemy; room.spawnEnemy = function (...a) { const e = born.apply(this, a); if (e && !e.boss) e.hp = e.maxHp = e.maxHp * hard; return e; }; }
		room.bossAt = [];
		const t0 = room.time;
		let old = h.hp;
		for (let i = 0; i < seconds * TICK_HZ; i++) {
			if (h.st !== 0) { downs++; h.st = 0; h.hp = h.maxHp; h.iframes = 2; h.arsenalState = undefined; room.state = 'play'; old = h.hp; }
			const near = room.grid.query(h.x, h.y, 420, []).filter(e => !e.dead);
			ticks++;
			for (const e of near) if (Math.hypot(e.x - h.x, e.y - h.y) < 200) crowd++;
			const walk = () => {
				let x = 0, y = 0, close = 0;
				for (const e of near) {
					const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 1;
					if (d > 230) continue;
					const k = (1 - d / 230) ** 2; x += dx / d * k; y += dy / d * k;
					if (d < 60) close++;
				}
				let g = null, bd = 260;
				for (const q of room.gems) { const d = Math.hypot(q.x - h.x, q.y - h.y); if (d < bd) { bd = d; g = q; } }
				if (g) { x += (g.x - h.x) / bd * .55; y += (g.y - h.y) / bd * .55; }
				const l = Math.hypot(x, y);
				if (l < .05) { const a = i * dt * .7; return { x: Math.cos(a), y: Math.sin(a), dash: false }; }
				const s = .45; // people circle a crowd instead of running straight away
				return { x: (x - y * s) / l, y: (y + x * s) / l, dash: close >= 3 };
			};
			let want = null;
			if (policy) { const row = arsenalRow(h, room) || []; want = policy({ room, h, s: h.arsenalState, row: row[8] || null, extra: row[9] || null, near, walk }); }
			want ??= walk();
			if (want.dash && room.time >= (h.dashReadyAt ?? 0) && !h.dash) {
				requestDash(room, 1, { run: room.runLog?.id, request: ++req, expiresAt: Date.now() + 1000, x: want.x, y: want.y });
				if (h.dash) dashes++;
			}
			if (!h.dash) {
				// Astride she goes at the speed of the ride and turns no faster than it lets, as in the browser.
				const ride = mounted(h, room.time);
				if (ride?.glide) want = rideHeading({ x: h.fx || 1, y: h.fy || 0 }, want, ride.turn, dt);
				const l = Math.hypot(want.x, want.y), v = h.speed * h.mods.speedMul * (ride?.speed ?? 1) * dt;
				room.onPos(1, { x: h.x + (l > .01 ? want.x / l * v : 0), y: h.y + (l > .01 ? want.y / l * v : 0), fx: want.x, fy: want.y, epoch: h.moveEpoch ?? 0 });
			}
			room.tick(dt);
			if (h.hp < old) taken += old - h.hp;
			old = h.hp;
			room.fx.length = 0;
			if (room.state !== 'play' && h.st === 0) break;
		}
		return { crowd: crowd / Math.max(1, ticks), kills: h.kills, dmg: h.dmg, xp, taken, downs, dashes, sec: room.time - t0, stats: { ...h.arsenalStats } };
	} finally { Math.random = original; }
}
const pairs = Object.values(evolutionCards).length && Object.entries(evolutionCards).filter(([id, d]) => d[7] === hero && !d[6] && (!wanted || id === wanted));
for (const [id] of pairs) {
	const next = Object.keys(evolutionCards).find(k => evolutionCards[k][6]?.[0] === id);
	console.log(`\n### ${hero} · ${id}${next ? ' → ' + next : ''}  (${seeds} боёв по ${seconds} с, среднее за минуту)`);
	for (const at of times) {
		const variants = [['обычные карты', [], null], ['карта, не думаю', [id], null]];
		if (policies[id]) variants.push(['карта, играю', [id], policies[id]]);
		if (next) { variants.push(['+развитие, не думаю', [id, next], null]); if (policies[id]) variants.push(['+развитие, играю', [id, next], policies[id]]); }
		console.log(`с ${at}-й секунды, ${cardsAt(at)} карт`);
		for (const [name, extra, policy] of variants) {
			const rows = Array.from({ length: seeds }, (_, i) => run(at, i + 1, extra, policy));
			const m = f => rows.reduce((a, r) => a + f(r) * 60 / r.sec, 0) / rows.length;
			const uses = extra.map(k => k + ' ×' + m(r => r.stats?.[k] || 0).toFixed(1)).join(', ');
			console.log(`  ${name.padEnd(22)} убито ${m(r => r.kills).toFixed(0).padStart(4)}  урон ${m(r => r.dmg).toFixed(0).padStart(6)}  кристаллы ${m(r => r.xp).toFixed(0).padStart(4)}  потеряно HP ${m(r => r.taken).toFixed(0).padStart(4)}  падений ${m(r => r.downs).toFixed(1)}  рядом врагов ${(rows.reduce((a, r) => a + r.crowd, 0) / rows.length).toFixed(1)}  ${uses}`);
		}
	}
}
process.exit(0);
