// #18. Offline analysis of the saved bot runs from #15 and #106. See README for the two different histories.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const read = path => JSON.parse(readFileSync(path, 'utf8'));

export function seat(p, C) {
	const start = C.HEROES[p.hero].weapon;
	const picks = new Set(), build = new Set();
	// Rarity can give a new weapon several levels on its first pick.
	for (const [, , action, id, kind] of p.picks) {
		if (action !== 'pick' || kind !== 'weapon' || id === start) continue;
		if (C.DUOS[id] || C.EVOS[id]) continue; // upgrades of combined weapons also have kind=weapon
		assert.ok(C.WEAPONS[id], 'unknown pick ' + id);
		picks.add(id);
	}
	for (const w of p.build.weapons) {
		const id = w.replace(/\d+$/, '');
		const parts = C.DUOS[id]?.parts ?? [C.EVOS[id]?.from ?? id];
		for (const part of parts) {
			if (C.WEAPONS[part]) build.add(part);
			else assert.ok(C.ITEM_ATTACKS?.[part] || C.RELICS?.[part], 'unknown part ' + part);
		}
	}
	return { start, picks: [...picks], build: [...build] };
}

function add(pair, ids, recent) {
	for (const id of ids) {
		if (recent.has(id)) pair[0]++;
		pair[1]++;
	}
}

export function measure(teams, content, common) {
	const history = new Map();
	const totals = { windows: 0, picks: [0, 0], final: [0, 0], identical: [0, 0], frequency: {} };
	if (content.GAME_VERSION === 'v38') totals.legacy = [0, 0];
	for (const team of teams) for (const p of team) {
		const { start, picks, build } = seat(p, content);
		const previous = history.get(p.pid) ?? [];
		const recent = new Set(previous.flat());
		const final = build.filter(id => id !== start);
		// #106 counted even seats with zero or one predecessor. Reproduce only for the old series.
		if (totals.legacy) add(totals.legacy, final, recent);
		// Exact equality of consecutive full weapon sets, including the starting weapon if retained.
		if (previous.length) {
			const last = previous.at(-1);
			totals.identical[1]++;
			if (last.length === build.length && build.every(id => last.includes(id))) totals.identical[0]++;
		}
		for (const id of picks) totals.frequency[id] = (totals.frequency[id] ?? 0) + 1;
		if (previous.length === 2) {
			totals.windows++;
			add(totals.picks, picks.filter(id => common.has(id)), recent);
			add(totals.final, final.filter(id => common.has(id)), recent);
		}
		history.set(p.pid, [...previous.slice(-1), build]);
	}
	return totals;
}

export function validate(log, done, k, version, cell) {
	const [n, , mode] = cell.split('-');
	assert.deepEqual([done.k, done.terminal, done.state, done.finishCalls], [k, true, 'over', 1]);
	assert.deepEqual([log.v, log.mode], [version, mode]);
	assert.deepEqual(log.team.map(p => p.pid).sort((a, b) => a - b), Array.from({ length: +n }, (_, i) => i + 1));
}

function matrix(dir, version, cell, ci) {
	const [n, bot] = cell.split('-');
	return Array.from({ length: 60 }, (_, i) => {
		const { seed, k0, exit, result } = read(dir + '/' + cell + '/' + i + '.json');
		assert.deepEqual([seed, k0, exit], [150000 + ci * 1000 + i, i, 0]);
		assert.deepEqual([result.N, result.pick, result.completion.length, result.logs.length], [+n, bot, 1, 1]);
		validate(result.logs[0], result.completion[0], i, version, cell);
		return result.logs[0].team;
	});
}

async function main(tags, base, current, series) {
	const content = async tag => {
		const C = await import(pathToFileURL(resolve(tags, tag, 'app/public/shared/content.js')));
		assert.equal(C.GAME_VERSION, tag);
		return C;
	};
	const old = await content('v35'), now = await content('v59');
	const common = new Set(Object.keys(old.WEAPONS).filter(id => now.WEAPONS[id]));
	const cells = ['night', 'lunch'].flatMap(mode => ['1-human', '2-human', '3-human', '4-human', '1-smart'].map(x => x + '-' + mode));
	for (const dir of [base, current]) {
		const m = read(dir + '/manifest.json');
		assert.deepEqual([m.cells, m.runs, m.seed0, m.node], [cells, 60, 150000, 'v24.18.0']);
	}
	const output = { common: [...common], matrix: {}, series: {} };
	for (const [ci, cell] of cells.entries()) {
		const a = matrix(base, 'v35', cell, ci), b = matrix(current, 'v59', cell, ci);
		const lineup = team => team.map(p => [p.pid, p.hero]);
		assert.deepEqual(a.map(lineup), b.map(lineup));
		output.matrix[cell] = { v35: measure(a, old, common), v59: measure(b, now, common) };
	}
	if (series) {
		const C = await content('v38');
		for (const id of ['1-night', '1-lunch', '2-night']) {
			const [n, mode] = id.split('-');
			for (const variant of ['base', 'cand', 'cand-nouid']) {
				const key = variant + '-' + id;
				const { N, pick, logs, completion } = read(series + '/' + key + '.json');
				assert.deepEqual([N, pick, logs.length, completion.length], [+n, 'human', 60, 60]);
				logs.forEach((log, i) => validate(log, completion[i], i, 'v38', n + '-human-' + mode));
				output.series[key] = measure(logs.map(l => l.team), C, new Set(Object.keys(C.WEAPONS)));
			}
		}
	}
	console.log(JSON.stringify(output, null, 2));
}

if (import.meta.main) await main(...process.argv.slice(2));
