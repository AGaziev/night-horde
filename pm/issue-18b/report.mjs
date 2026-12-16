// Read a complete archive only. No imports from the game, no new attempts.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { profile, wilson } from './intervals.mjs';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const sha = data => createHash('sha256').update(data).digest('hex');
const manifest = read('manifest.json');
const { pairs, args } = JSON.parse(manifest);
assert.equal(pairs.length, 60);
const source = 'e5c3831ccea6d845b92953a55c2f5d6605d2790a';
const sum = a => a.reduce((x, y) => x + y, 0);
const total = (a, key) => sum(a.map(row => row[key]));
const count = a => Object.fromEntries([...new Set(a)].sort().map(k => [k, a.filter(v => v === k).length]));
const sec = t => Math.round(t * 30) / 30;
const median = a => {
	const v = a.filter(t => t != null).sort((a, b) => a - b);
	const m = Math.floor(v.length / 2);
	return v.length ? (v[m] + v[Math.floor((v.length - 1) / 2)]) / 2 : null;
};

function loadPair({ seed, order }) {
	const dir = 'local/' + seed + '/';
	const pair = JSON.parse(read(dir + 'pair.json'));
	assert.deepEqual([pair.status, pair.seed, pair.order, pair.manifest], ['OK', seed, order, sha(manifest)]);
	assert.equal(pair.attempts.map(a => a.arm).join(''), order);
	const result = {};
	for (const attempt of pair.attempts) {
		const { arm, status, code, sha256 } = attempt;
		const prefix = dir + arm;
		assert.deepEqual(JSON.parse(read(prefix + '.start.json')), {
			head: source, manifest: sha(manifest), seed, arm, args: ['--random-seed=' + seed, ...args],
		});
		assert.deepEqual(JSON.parse(read(prefix + '.status.json')), attempt);
		assert.deepEqual([attempt.seed, status, code, read(prefix + '.stderr')], [seed, 'OK', 0, '']);
		const raw = read(prefix + '.json');
		assert.equal(sha(raw), sha256);
		result[arm] = summarize(JSON.parse(raw), seed, arm, order, sha256);
	}
	return result;
}

function summarize({ logs, completion, trace, tick }, seed, arm, order, sha256) {
	const [log] = logs, [c] = completion;
	assert.deepEqual([logs.length, completion.length, c.terminal, c.state, c.logId, c.win, c.iterations],
		[1, 1, true, 'over', log.id, log.win, trace.ticks]);
	assert.ok(c.finishCalls >= 1 && log.id);
	assert.deepEqual([log.v, log.map, log.mode, log.runLength, ...log.team.map(p => p.hero)],
		['v63', 'field', 'lunch', 600, 'knight', 'ranger']);
	assert.equal(trace.midpoint != null, sec(c.time) >= 300);
	assert.equal(!!trace.lateTicks, !!tick);
	if (arm === 'A') assert.equal(trace.swaps.length, 0);

	const key = (pid, epoch) => pid + '/' + epoch;
	const seen = new Map();
	for (const offer of trace.offers) {
		if (!offer.choices?.length) continue;
		const k = key(offer.pid, offer.offerEpoch);
		if (seen.has(k)) assert.deepEqual(offer.choices, seen.get(k).choices);
		else seen.set(k, offer);
	}
	// The message's t is "lvl". Join to the action time on the same offer epoch.
	// drainOffers runs every tick. A superseded or terminal offer may lack a pick.
	const times = new Map();
	const picks = trace.actions.filter(a => a.act === 'pick');
	for (const { pid, epoch, card, t, act } of trace.actions) {
		const k = key(pid, epoch);
		assert.ok(seen.get(k)?.choices.some(x => x.kind === card.kind && x.id === card.id));
		times.set(k, sec(t));
		if (act === 'pick') assert.ok(trace.inventory.some(x => x.pid === pid && x.epoch === epoch && x.source === 'pick'));
	}
	const guard = x => x.pid === 1;
	const cards = [...seen.values()].filter(guard).flatMap(x => x.choices);
	const chosen = picks.filter(guard);
	const shownAt = (id, kind = 'weapon') => {
		const offer = [...seen.values()].find(x => guard(x) && x.choices.some(c => c.kind === kind && c.id === id));
		return offer && times.get(key(offer.pid, offer.offerEpoch));
	};
	const states = trace.inventory.filter(guard);
	const first = test => {
		const s = states.find(s => test(s.weapons));
		return s ? sec(s.t) : null;
	};
	const both = first(w => (w.bomb && w.frost) || w.icebomb);
	const created = first(w => w.icebomb);
	const held = trace.finish.find(guard).weapons;
	assert.deepEqual(states.at(-1).weapons, held);
	assert.equal(created !== null, log.team[0].duos.some(([, id]) => id === 'icebomb'));
	const parts = {};
	for (const id of ['bomb', 'frost']) {
		const matches = card => card.kind === 'weapon' && card.id === id;
		parts[id + 'FirstOffer'] = shownAt(id);
		parts[id + 'Shown'] = cards.filter(c => matches(c) && c.from === 0).length;
		const replaced = trace.swaps.filter(x => guard(x) && x.from === id);
		parts[id + 'Swapped'] = replaced.length;
		parts[id + 'EarlySwaps'] = replaced.filter(x => sec(x.t) <= 300).length;
		parts[id + 'Picked'] = chosen.filter(a => matches(a.card) && !a.owned).length;
		parts[id + 'At'] = first(w => w[id]);
		parts[id + 'Upgrades'] = chosen.filter(a => matches(a.card) && a.owned).length;
		assert.equal(parts[id + 'Picked'] > 0, parts[id + 'At'] !== null);
	}
	const relics = picks.filter(a => a.card.kind === 'relic' && a.bossChest);
	const downs = log.team.flatMap(p => p.downs.map(([t, from]) => [p.pid, t, from].join('/')));
	const midpoint = trace.midpoint?.map(h => Object.keys(h.weapons).length);
	return {
		seed, order, arm, terminal: +c.terminal, state: c.state, finishCalls: c.finishCalls, time: log.time, win: +log.win, grade: log.grade,
		offers: seen.size, noAction: seen.size - times.size, picks: picks.length, swaps: trace.swaps.length, ...parts,
		bothAt: both, by300: +(both !== null && both <= 300),
		level3At: first(w => w.bomb >= 3 && w.frost >= 3),
		iceFirstOffer: shownAt('icebomb', 'duo'), iceShown: cards.filter(c => c.kind === 'duo' && c.id === 'icebomb').length,
		createdAt: created, created: +(created !== null), retained: +!!held.icebomb,
		finale: +(log.finale?.at != null), bossDamage: total(log.bosses, 'dmg'),
		downs: downs.join('|'), lifts: sum(log.team.map(p => p.ups.length)),
		rescues: sum(log.team.map(p => p.ach.revives)),
		weapons1: midpoint?.[0], weapons2: midpoint?.[1],
		teamDuo: +log.team.some(p => p.duos.length), controlTicks: trace.ordinaryControlTicks,
		bossItems: relics.map(a => a.pid + '/' + a.card.id).join('|'),
		ticks: trace.ticks, cpuUs: trace.cpuUs, lateTicks: trace.lateTicks,
		lateCpuUs: trace.lateCpuUs, lateAvgMs: tick?.avg, sha256,
	};
}

// The compact table can be checked without the local archive or any replay.
function fromTable() {
	const [header, ...lines] = read('attempts.csv').trimEnd().split('\n');
	const columns = header.split(',');
	assert.equal(lines.length, 2 * pairs.length);
	const text = ['arm', 'order', 'state', 'downs', 'bossItems', 'sha256'];
	return pairs.map(({seed, order}, i) => {
		const pair = {};
		for (const [j, arm] of ['A', 'B'].entries()) {
			const values = lines[2 * i + j].split(',');
			assert.equal(values.length, columns.length);
			const row = {};
			columns.forEach((key, k) => {
				const v = values[k];
				row[key] = text.includes(key) ? v : v === '' ? null : Number(v);
				assert.ok(!Number.isNaN(row[key]), key);
			});
			assert.deepEqual([row.seed, row.order, row.arm, row.terminal, row.state], [seed, order, arm, 1, 'over']);
			assert.ok(row.finishCalls >= 1);
			pair[arm] = row;
		}
		return pair;
	});
}

const table = process.argv[2] === '--table';
if (!table) assert.deepEqual(readdirSync(new URL('local/', import.meta.url)).sort(), pairs.map(p => String(p.seed)));
const runs = table ? fromTable() : pairs.map(loadPair);
const rows = runs.flatMap(({ A, B }) => [A, B]);
if (process.argv[2] === '--csv') {
	console.log(Object.keys(rows[0]).join(','));
	for (const row of rows) {
		assert.ok(Object.values(row).every(v => !/[,\r\n"]/.test(String(v))));
		console.log(Object.values(row).join(','));
	}
	process.exit(0);
}

const lost = runs.filter(({ A, B }) => A.by300 && !B.by300).map(pair => pair.B);
const early = t => t != null && t <= 300;
console.log('Lost by 300 s', {
	count: lost.length, laterCreated: total(lost, 'created'),
	replacedPart: lost.filter(x => x.bombEarlySwaps || x.frostEarlySwaps).length,
	replacedMissingPart: lost.filter(x => (x.bombEarlySwaps && !early(x.bombAt)) || (x.frostEarlySwaps && !early(x.frostAt))).length,
});
for (const key of ['by300', 'created', 'win']) {
	const cells = [0, 0, 0, 0];
	for (const { A, B } of runs) cells[2 * A[key] + B[key]]++;
	const a = cells[2] + cells[3], b = cells[1] + cells[3], n = runs.length;
	console.log(key, { cells, a, b, wilsonA: wilson(a, n), wilsonB: wilson(b, n),
		diff: (b - a) / n, interval: profile(cells),
		...(key !== 'win' && { scaled: (b - 0.75 * a) / n, scaledInterval: profile(cells, 0.75) }) });
}
for (const arm of ['A', 'B']) {
	const data = runs.map(pair => pair[arm]);
	const sums = keys => Object.fromEntries(keys.map(k => [k, total(data, k)]));
	const reached = data.filter(x => x.weapons1 != null);
	const downs = data.flatMap(x => x.downs.split('|').filter(Boolean).map(s => s.split('/')));
	const items = data.flatMap(x => x.bossItems.split('|').filter(Boolean));
	const time = key => median(data.map(x => x[key]));
	const n = f => data.filter(f).length;
	const late = total(data, 'lateTicks');
	console.log(arm, {
		...sums(['finishCalls', 'offers', 'noAction', 'picks', 'swaps', 'bombShown', 'bombSwapped', 'bombEarlySwaps', 'bombPicked',
			'bombUpgrades', 'frostShown', 'frostSwapped', 'frostEarlySwaps', 'frostPicked', 'frostUpgrades', 'iceShown',
			'retained', 'finale', 'bossDamage', 'lifts', 'rescues', 'teamDuo', 'controlTicks', 'ticks', 'lateTicks']),
		bombEarly: n(x => early(x.bombAt)), frostEarly: n(x => early(x.frostAt)), createdEarly: n(x => early(x.createdAt)),
		bombSeen: n(x => x.bombShown), frostSeen: n(x => x.frostShown),
		hadBoth: n(x => x.bothAt != null), level3: n(x => x.level3At != null), iceSeen: n(x => x.iceShown),
		medianBy300: median(data.filter(x => x.by300).map(x => x.bothAt)), medianCreated: time('createdAt'),
		grade: count(data.map(x => x.grade)), downs: downs.length, cause: count(downs.map(x => x[2])),
		minute: count(downs.map(x => Math.min(10, Math.floor(Number(x[1]) / 60) + 1))),
		at300: reached.length, weapons: ['weapons1', 'weapons2'].map(k => total(reached, k) / reached.length),
		controlTeams: n(x => x.controlTicks), recipients: count(items.map(s => s.split('/')[0])),
		recipientTeams: count(data.map(x => [1, 2].filter(pid => x.bossItems.includes(pid + '/')).join('+') || 'none')),
		cpuUsPerTick: total(data, 'cpuUs') / total(data, 'ticks'),
		lateCpuUsPerTick: late ? total(data, 'lateCpuUs') / late : null, noLate: n(x => !x.lateTicks),
		lateWallMsPerTick: late ? sum(data.map(x => (x.lateAvgMs ?? 0) * x.lateTicks)) / late : null,
	});
}
