import assert from 'node:assert/strict';
import { test } from 'node:test';
import { terminal, prefix, outcome, ambiguous } from './audit.mjs';
import { transitions, paired, exactTime } from './stats.mjs';

const log = {
	id: 'SIM', v: 'v61', mode: 'lunch', runLength: 600, time: 600, win: true, grade: 1, map: 'field', ruleset: 'pve',
	team: [{ hero: 'knight', picks: [[510, 48, 'pick', 'orbit'], [540, 49, 'pick', 'heal'], [550, 50, 'pick', 'forge']],
		hpByMin: [], dpsByMin: [] }],
	bosses: [], finale: { pre: 530, at: 540, taken: { shot: 8, dark: 14 }, downs: {}, killedAt: null },
};

test('a valid attempt needs one finish, correct K0 and terminal clock', () => {
	const c = { terminal: true, state: 'over', finishCalls: 1, k: 0, logId: 'SIM', time: 600, win: true };
	const check = delta => terminal({ N: 1, pick: 'smart', logs: [log], completion: [{ ...c, ...delta }] }, 'lunch', 0, 'v61');
	assert.equal(check({}), log);
	for (const delta of [{ finishCalls: 0 }, { finishCalls: 2 }, { time: 601 }, { k: 1 }, { state: 'play' }, { terminal: false }]) {
		assert.throws(() => check(delta));
	}
});

test('compare strict prefix only, require direct controls for rounded times', () => {
	const b = structuredClone(log);
	b.team[0].picks[2][3] = 'aura';
	assert.deepEqual(prefix(log), prefix(b));
	assert.ok(ambiguous(b));
	b.team[0].picks[1][0] = 540.1;
	assert.ok(!ambiguous(b));
	assert.deepEqual(prefix(log), prefix(b));
	b.team[0].picks[0][3] = 'aura';
	assert.notDeepEqual(prefix(log), prefix(b));
});

test('prelude loss is not a fight, a simultaneous fall is still a kill', () => {
	const early = outcome({ grade: 0, time: 535, finale: { pre: 530, at: null } });
	assert.equal(early.hpLost, null);
	assert.equal(early.falls, null);
	assert.equal(outcome(log).hpLost, 22);
	const kill = outcome({ ...log, grade: 2, finale: { ...log.finale, downs: { B1: 1 }, killedAt: 588, sec: 48 } });
	assert.equal(kill.killSec, 48);
	assert.equal(kill.falls, 1);
	const rows = [{ standard: early, dance: outcome(log) }, { standard: outcome(log), dance: kill }];
	assert.deepEqual(transitions(rows), [[0, 1, 0], [0, 0, 1], [0, 0, 0]]);
	assert.equal(paired(rows, x => +(x.grade === 1), 100)[0], '0,0');
	assert.throws(() => paired(rows, x => x.hpLost));
});

test('exact time comparison uses discordant pairs, including conversions to kills', () => {
	const gain = { standard: { grade: 0 }, dance: { grade: 1 } };
	const loss = { standard: { grade: 1 }, dance: { grade: 2 } };
	assert.equal(exactTime([gain, gain, gain, loss]), .625);
	assert.equal(exactTime([gain, gain, gain, gain, loss, loss]), .6875);
	assert.equal(exactTime([{ standard: { grade: 1 }, dance: { grade: 1 } }]), 1);
});
