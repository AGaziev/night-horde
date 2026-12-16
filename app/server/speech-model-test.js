import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadFile, normalize, finish } from '../public/js/speech-model.js';

assert.equal(normalize('Подождите, я тоже положу свёрток'), '<ru>Подождите, я тоже положу све\u0308рток.</ru>');
assert.equal(normalize('Что?!'), '<ru>Что?!</ru>');
const signal = new Float32Array(44100);
for (let i = 11025; i < 22050; i++) signal[i] = Math.sin(i);
const clip = finish(signal, 'M2');
assert.ok(clip.length < 22050 && clip.length > 11025);
assert.ok(clip.findIndex(x => Math.abs(x) > .01) < 1400);
assert.ok(clip.every(x => Number.isFinite(x) && Math.abs(x) < .88));
const good = new Uint8Array([5, 6, 7]), bad = new Uint8Array([5, 4, 7]);
const sha = createHash('sha256').update(good).digest('hex');
let data, requests = 0, bytes = good;
const cache = {
	async match() { return data && new Response(data); },
	async put(key, r) { data = new Uint8Array(await r.arrayBuffer()); },
};
const load = () => loadFile(cache, 'https://example.org/model', 3, sha, () => {}, async () => {
	requests++;
	return new Response(bytes);
});
assert.deepEqual(new Uint8Array(await load()), good);
await load();
assert.equal(requests, 1, 'warm cache needs no network');
data = bad;
assert.deepEqual(new Uint8Array(await load()), good);
assert.equal(requests, 2, 'verify cached bytes before use');
data = null;
bytes = bad;
await assert.rejects(load);
assert.equal(data, null);
bytes = good.slice(1);
await assert.rejects(load);
console.log('Speech model: Russian, trim, integrity, cache OK');
