import assert from 'node:assert/strict';
import { normalize, finish } from './speech-model.js';

assert.equal(normalize('Подождите, я тоже положу свёрток'), '<ru>Подождите, я тоже положу све\u0308рток.</ru>');
assert.equal(normalize('Что?!'), '<ru>Что?!</ru>');
const signal = new Float32Array(44100);
for (let i = 11025; i < 22050; i++) signal[i] = Math.sin(i);
const clip = finish(signal, 'M2');
assert.ok(clip.length < 22050 && clip.length > 11025);
assert.ok(clip.findIndex(x => Math.abs(x) > .01) < 1400);
assert.ok(clip.every(x => Number.isFinite(x) && Math.abs(x) < .88));
console.log('Speech model: Russian, trim and level OK');
