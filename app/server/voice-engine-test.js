import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fork } from 'node:child_process';
import { once } from 'node:events';

const engine = new URL('./voice-engine.js', import.meta.url);
assert.ok(await readFile(engine).catch(() => null), 'server voice engine required');
const { ensureFile } = await import(engine);
const dir = await mkdtemp(join(tmpdir(), 'nh-voice-'));
try {
	const path = join(dir, 'model');
	const good = Buffer.from([5, 6, 7]);
	const sha = createHash('sha256').update(good).digest('hex');
	let requests = 0;
	const load = bytes => ensureFile(path, good.length, sha, async () => {
		requests++;
		return new Response(bytes);
	});
	await load(good);
	await load(null);
	assert.equal(requests, 1);
	await writeFile(path, 'bad');
	await assert.rejects(load('BAD'));
	await assert.rejects(load('short'));
	await load(good);
	assert.deepEqual(await readFile(path), good);
	assert.equal(requests, 4);
} finally { await rm(dir, { recursive: true }); }

if (process.env.HORDE_VOICE_DIR) {
	const child = fork(new URL('./voice-child.js', import.meta.url), [process.env.HORDE_VOICE_DIR], { serialization: 'advanced', env: {} });
	try {
		const next = () => Promise.race([once(child, 'message'), once(child, 'exit').then(() => assert.fail('engine exited'))]);
		assert.equal((await next())[0].ready, true);
		child.send({ hero: 'knight', text: 'У моста.' });
		const [{ pcm }] = await next();
		assert.ok(pcm instanceof Int16Array && pcm.length > 4410 && pcm.some(x => x > 1000));
	} finally { child.kill(); }
}
console.log('Verified local model files and optional CPU process OK');
