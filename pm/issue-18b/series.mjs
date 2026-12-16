// Plan/check never launches the simulator. --next runs exactly one fresh pair.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { history } from './policy.mjs';
import { adaptedSource } from './adapter.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
process.chdir(root);
const folder = 'pm/issue-18b';
const command = process.argv[2];
assert.ok(['--plan', '--check', '--next'].includes(command));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sha = data => createHash('sha256').update(data).digest('hex');
const app = '3a8c75fbbf22aef7654600f0d222343533634e9d';
assert.equal(git('rev-parse', 'HEAD:app'), app);
assert.equal(git('status', '--porcelain', '--untracked-files=all', '--', 'app'), '');
assert.equal(process.version, 'v24.18.0');

const files = ['pm/run-sim.mjs', 'pm/sim-runner.mjs',
	...['series', 'adapter', 'policy', 'observe'].map(name => folder + '/' + name + '.mjs')];
const source = adaptedSource();
execFileSync(process.execPath, ['--input-type=module', '--check'], { input: source });
const plan = {
	version: 'c1e8063760c07c23b18ef0b1acfbfae1c0b14961', app, node: process.version,
	hashes: Object.fromEntries(files.map(path => [path, sha(readFileSync(path))])),
	adaptedSHA256: sha(source),
	env: { APP: 'app', MAP: 'field', MODE: 'lunch', SIM_UID: '1', K0: '0', TICKS: '1', VIBE_APP_KEY: '' },
	args: ['--import', './' + folder + '/adapter.mjs', 'pm/run-sim.mjs', '2', '1', 'human', '600', 'knight,ranger'],
	history,
	pairs: Array.from({ length: 60 }, (_, i) => ({ seed: 180000 + i, order: i % 2 ? 'BA' : 'AB' })),
};
const manifest = JSON.stringify(plan, null, 2) + '\n';
if (command === '--plan') {
	process.stdout.write(manifest);
	process.exit(0);
}
assert.equal(readFileSync(folder + '/manifest.json', 'utf8'), manifest);
console.log('Manifest SHA256', sha(manifest), 'pairs', plan.pairs.length);
if (command === '--check') {
	// Synthetic early defeat before any choices. No Room or simulator required.
	const logs = [{ id: 'TEST01', win: false }];
	const c = { terminal: true, state: 'over', finishCalls: 1, logId: logs[0].id, runLength: 600, iterations: 60, time: 2 };
	const trace = { finish: [{ pid: 1 }, { pid: 2 }], ticks: 60, midpoint: null, offers: [], actions: [] };
	const sample = { logs, completion: [c], trace };
	validateAttempt(sample);
	for (const field of ['offers', 'actions']) {
		for (const invalid of [undefined, null, 'broken', { length: 1 }]) {
			assert.throws(() => validateAttempt({ ...sample, trace: { ...trace, [field]: invalid } }), assert.AssertionError);
		}
	}
	assert.throws(() => validateAttempt({ ...sample, logs: [] }), assert.AssertionError);
	assert.throws(() => validateAttempt({ ...sample, completion: [{ ...c, terminal: false }] }), assert.AssertionError);
	console.log('Empty terminal trace accepted, corrupt traces and incomplete runs rejected');
	process.exit(0);
}

function validateAttempt({ logs, completion, trace }) {
	assert.equal(logs.length, 1);
	assert.equal(completion.length, 1);
	const c = completion[0];
	assert.ok(c.terminal === true && c.state === 'over' && c.finishCalls >= 1);
	assert.ok(logs[0]?.id && c.logId === logs[0].id);
	assert.equal(c.runLength, 600);
	assert.equal(trace.finish.length, 2);
	assert.equal(trace.ticks, c.iterations);
	assert.ok(Array.isArray(trace.offers), 'Missing or invalid offers');
	assert.ok(Array.isArray(trace.actions), 'Missing or invalid actions');
	assert.equal(!!trace.midpoint, Math.round(c.time * 30) >= 9000);
}

const dir = folder + '/local';
mkdirSync(dir, { recursive: true, mode: 0o700 });
const save = (path, data) => writeFileSync(path, data, { flag: 'wx', mode: 0o600 });
const head = git('rev-parse', 'HEAD');
const id = sha(manifest);
for (const { seed, order } of plan.pairs) {
	const path = dir + '/' + seed;
	if (existsSync(path)) {
		// Incomplete pairs and errors require inspection. Never overwrite or silently replace a seed.
		const done = JSON.parse(readFileSync(path + '/pair.json', 'utf8'));
		assert.equal(done.manifest, id);
		assert.equal(done.status, 'OK');
		continue;
	}
	mkdirSync(path);
	const attempts = [];
	for (const arm of order) {
		const prefix = path + '/' + arm;
		const args = ['--random-seed=' + seed, ...plan.args];
		const env = { ...plan.env, APP: root + plan.env.APP, ARM: arm };
		save(prefix + '.start.json', JSON.stringify({ head, manifest: id, seed, arm, args }));
		const start = performance.now();
		const result = spawnSync(process.execPath, args, { env, encoding: 'utf8', maxBuffer: 32 * 1024 ** 2 });
		const wallMs = performance.now() - start;
		save(prefix + '.json', result.stdout ?? '');
		save(prefix + '.stderr', result.stderr ?? '');
		const status = { seed, arm, wallMs, code: result.status, signal: result.signal, status: 'INCOMPLETE' };
		try {
			if (result.error) throw result.error;
			assert.equal(result.status, 0);
			const { logs, completion, trace, resources } = JSON.parse(result.stdout);
			validateAttempt({ logs, completion, trace });
			Object.assign(status, { status: 'OK', cpuUs: resources.userCPUTime + resources.systemCPUTime,
				maxRSSKiB: resources.maxRSS, sha256: sha(result.stdout) });
		} catch (error) {
			status.error = error.message;
		}
		save(prefix + '.status.json', JSON.stringify(status));
		attempts.push(status);
	}
	const status = attempts.every(a => a.status === 'OK') ? 'OK' : 'INCOMPLETE';
	save(path + '/pair.json', JSON.stringify({ manifest: id, seed, order, attempts, status }));
	console.log(attempts);
	if (status !== 'OK') process.exitCode = 1;
	break;
}
