// Run the first three attempts in each human cell with the outpost route.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const out = process.argv[2], control = process.argv[3] === 'control';
const preload = control ? './pm/issue-15/route.mjs?control' : './pm/issue-15/route.mjs';
assert.ok(out, 'node pm/issue-15/expedition.mjs <empty directory>');
fs.mkdirSync(out, { recursive: true });
for (const mode of ['night', 'lunch']) for (let n = 1; n <= 4; n++) for (let k = 0; k < 3; k++) {
	const seed = 150000 + (n - 1 + (mode === 'lunch' ? 5 : 0)) * 1000 + k;
	const file = out + '/' + seed + '.json';
	if (fs.existsSync(file)) continue;
	const { status, stdout, stderr } = spawnSync(process.execPath, [
		'--random-seed=' + seed, '--import', preload, 'pm/run-sim.mjs', String(n), '1', 'human',
	], { encoding: 'utf8', env: { ...process.env, K0: String(k), MODE: mode } });
	if (status !== 0) {
		fs.writeFileSync(file, JSON.stringify({ seed, k, n, mode, status, stderr }));
		throw new Error(stderr);
	}
	const { logs: [l], completion: [c] } = JSON.parse(stdout);
	const row = { control, seed, k, n, mode, status, terminal: c.terminal, state: c.state, finish: c.finishCalls,
		heroes: l.team.map(p => p.hero).join('+'), time: l.time, win: +l.win, grade: l.grade,
		downs: l.team.reduce((s, p) => s + p.downs.length, 0),
		damage: l.team.reduce((s, p) => s + Object.entries(p.taken).reduce((a, [key, hp]) =>
			a + (key.startsWith('outpost') ? hp : 0), 0), 0), ...JSON.parse(stderr) };
	fs.writeFileSync(file, JSON.stringify(row) + '\n');
	console.log(seed, row.won, row.guards);
	assert.ok(c.terminal && c.state === 'over' && c.finishCalls === 1 && l.v === 'v59');
	assert.equal(row.won === null ? 0 : n, row.banner);
}
