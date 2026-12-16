import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { Probe } from './probe.mjs';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const edits = JSON.parse(read('changes.json'));
const plan = JSON.parse(read('manifest.json'));
const files = new Map();
for (const [file, changes] of Object.entries(edits)) {
	const url = pathToFileURL(process.cwd() + '/' + file);
	let source = readFileSync(url, 'utf8');
	for (const [before, after] of changes) {
		const pieces = source.split(before);
		assert.equal(pieces.length, 2, before);
		source = pieces.join(after);
	}
	assert.equal(createHash('sha256').update(source).digest('hex'), plan.adapted[file]);
	files.set(url.href, source);
}
registerHooks({
	load(url, context, next) {
		if (!files.has(url)) return next(url, context);
		return { shortCircuit: true, source: files.get(url), format: 'module' };
	},
});
const { runStore } = await import(process.env.APP + '/server/runlog.js');
const { NOVELTY } = await import(process.env.APP + '/server/game.js');
const { TICK_HZ, WEAPONS } = await import(process.env.APP + '/public/shared/content.js');
assert.equal(TICK_HZ, 30);
assert.equal(NOVELTY.swap, 0.5);
assert.equal(process.version, plan.node);
assert.equal(runStore.dir, null);
globalThis.probe18 = new Probe(runStore, WEAPONS, process.env.ARM, process.env.SET);
