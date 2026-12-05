// #262: «Отмашка» has its own windup sound — before it only the common «warn» click played, the same as any strike.
// Runs the actual audio.js playFx with the synth primitives recorded. node server/audio-lcue-slap-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';

const file = new URL('../public/js/audio.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Sound } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const s = Object.create(Sound.prototype);
let calls = [];
for (const k of ['tone', 'hiss', 'bell', 'thump']) s[k] = (dest, ...a) => calls.push([k, ...a]);
s.at = s.voice = s.atPlayer = () => ({ out: {}, t: 0 });
s.send = () => {};
s.music = { accent() {} };
const play = (ev) => { calls = []; s.playFx(ev, {}); return JSON.stringify(calls); };
const slap = play(['lcue', 'slap', 0, 0]);
assert.ok(JSON.parse(slap).length > 0, '«Отмашка» is voiced');
assert.notEqual(slap, play(['warn', 0, 0, 170, 0.6]), 'not the common warning');
for (const k of ['ebb', 'flood', 'bow', 'fan', 'whirl', 'pincer', 'steps', 'midnight']) assert.notEqual(slap, play(['lcue', k, 0, 0]), `not like ${k}`);
console.log('#262 «Отмашка»: its own windup sound, unlike the common warning and the other strikes: OK');
