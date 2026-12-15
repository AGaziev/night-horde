// Verify the complete #507 smart cohort. A finish during the prelude is not a Lord fight.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const text = path => readFileSync(path, 'utf8');
const read = path => JSON.parse(text(path));
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const rotation = 'knight witch ranger herald smith stormcaller alchemist spearmaiden'.split(' ');

export function terminal(result, mode, k, version) {
	assert.equal(result.N, 1);
	assert.equal(result.pick, 'smart');
	assert.equal(result.completion.length, 1);
	assert.equal(result.logs.length, 1);
	const [c] = result.completion, [l] = result.logs;
	assert.ok(c.terminal === true && c.state === 'over' && c.finishCalls === 1 && c.k === k);
	assert.ok(c.logId === l.id && c.win === l.win && l.win === (l.grade > 0));
	assert.ok(l.v === version && l.mode === mode && l.runLength === (mode === 'night' ? 900 : 600));
	assert.ok(c.time <= l.runLength + 1 / 30 + 1e-6);
	assert.equal(l.team.length, 1);
	assert.equal(l.team[0].hero, rotation[k % 8]);
	assert.ok(l.map === 'field' && !l.daily && l.ruleset === 'pve');
	return l;
}

// Raw timestamps are rounded to tenths: a pick stamped 540.0 can be made
// after steering starts. Require simultaneous timestamps to have a fresh control.
const time = x => Array.isArray(x) ? x[0] : x.at;
export function ambiguous(log) {
	const h = log.team[0], at = log.finale?.at;
	return [h.picks, h.reforges, h.relicSwaps, h.bans].some(rows => rows?.some(x => time(x) === at));
}
export function prefix(l) {
	const f = l.finale, h = l.team[0], at = f?.at ?? l.time;
	const before = rows => (rows ?? []).filter(x => time(x) < at);
	const minutes = Math.ceil(at / 60) - 1;
	return {
		hero: h.hero, mode: l.mode, pre: f?.pre, at: f?.at, ring: f?.ring, hp: f?.lordHp, absorbed: f?.absorbed,
		picks: before(h.picks), reforges: before(h.reforges), swaps: before(h.relicSwaps), bans: before(h.bans),
		health: h.hpByMin.slice(0, minutes), damage: h.dpsByMin.slice(0, minutes),
		bosses: l.bosses.filter(b => b.type !== 'boss'),
	};
}

export function outcome(l) {
	const f = l.finale, fight = f?.at != null;
	const sum = obj => Object.values(obj).reduce((a, b) => a + b, 0);
	assert.ok([0, 1, 2].includes(l.grade));
	assert.equal(l.grade === 2, f?.killedAt != null);
	return {
		grade: l.grade, end: l.time, fight: fight ? f.at : null, killSec: l.grade === 2 ? f.sec : null,
		hpLost: fight ? sum(f.taken) : null, falls: fight ? sum(f.downs) : null,
	};
}

function fresh(dir, mode, k) {
	assert.equal(text(dir + '/status').trim(), '0');
	const log = terminal(read(dir + '/result.json'), mode, k, 'v61');
	const entry = JSON.parse(text(dir + '/entry.json').trim() || 'null');
	assert.equal(Boolean(entry), log.finale?.at != null);
	if (entry) {
		assert.equal(entry.hero, log.team[0].hero);
		assert.equal(+entry.time.toFixed(1), log.finale.at);
	}
	return { log, entry };
}

function audit(dir, archive) {
	const csv = text(new URL('../attempts.csv', import.meta.url)).trim().split('\n').slice(1);
	const source = new Map(csv.map(row => [Number(row.split(',')[3]), row]));
	for (const mode of ['night', 'lunch']) for (let k = 0; k < 60; k++) {
		const seed = (mode === 'night' ? 154000 : 159000) + k;
		const cell = '1-smart-' + mode;
		const path = dir + '/standard/' + seed;
		const dance = fresh(dir + '/dance/' + seed, mode, k);
		const direct = existsSync(path + '/status') ? fresh(path, mode, k) : null;
		if (direct) assert.deepEqual(direct.entry, dance.entry, 'spawn state ' + seed);
		if (k < 8) assert.ok(direct, 'missing control ' + seed);
		let base = direct?.log;
		if (archive) {
			const raw = read(archive + '/' + cell + '/' + k + '.json');
			assert.ok(raw.exit === 0 && raw.seed === seed && raw.k0 === k);
			base = terminal(raw.result, mode, k, 'v59');
			if (direct) {
				assert.deepEqual(prefix(base), prefix(direct.log));
				assert.deepEqual(outcome(base), outcome(direct.log));
			}
		}
		assert.ok(base, 'pass the #507 archive or run all controls');
		if (ambiguous(base) || ambiguous(dance.log)) assert.ok(direct, 'rounded time requires entry ' + seed);
		const h = base.team[0];
		assert.equal(source.get(seed), ['v59-b7f507f', cell, k, seed, k, h.hero, true, +base.win, base.time, base.grade, h.downs.length].join(','));
		assert.deepEqual(prefix(base), prefix(dance.log), 'prefix ' + seed);
		if (base.finale?.at == null) assert.deepEqual(outcome(base), outcome(dance.log));
		console.log(JSON.stringify({
			mode, seed, k, hero: h.hero, pre: base.finale?.pre ?? null, prefix: hash(prefix(base)),
			entry: dance.entry ? hash(dance.entry) : null, direct: !!direct,
			standard: outcome(base), dance: outcome(dance.log),
		}));
	}
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) audit(...process.argv.slice(2));
