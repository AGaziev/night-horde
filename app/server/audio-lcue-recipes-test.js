// #261: every windup of «Полночный вальс» has its own sound — «Веер» and «Вихрь» used to share one hiss, so the ear
// could not tell them apart. Runs the actual audio.js playFx with the synth primitives recorded: each voiced «lcue»
// kind leaves a different signature. node server/audio-lcue-recipes-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';

const file = new URL('../public/js/audio.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Sound } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const s = Object.create(Sound.prototype);
let calls = [];
for (const k of ['tone', 'hiss', 'bell', 'thump']) s[k] = (dest, ...a) => calls.push([k, ...a]);
s.at = () => ({ out: {}, t: 0 });
s.send = () => {};
s.music = { accent() {} };
const KINDS = ['ebb', 'flood', 'bow', 'slap', 'fan', 'whirl', 'pincer', 'steps', 'midnight']; // #262 added «Отмашка»
const sig = {};
for (const k of KINDS) {
	calls = [];
	s.playFx(['lcue', k, 0, 0], {});
	assert.ok(calls.length > 0, `${k}: voiced`);
	sig[k] = JSON.stringify(calls);
}
for (const [i, a] of KINDS.entries()) for (const b of KINDS.slice(i + 1)) assert.notEqual(sig[a], sig[b], `${a} and ${b} sound alike`);
console.log('#261 windup sounds: every voiced lcue kind, «Веер» and «Вихрь» included, has its own recipe: OK');
