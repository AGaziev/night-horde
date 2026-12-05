// #198: no oscillator of the sound effects goes above 20 kHz — the gold gem streak (note 120) used to set a bell
// overtone of 25 199,8 Hz, and the browser warned «outside nominal range» in every run. Runs the actual audio.js
// over a recording AudioContext: the gold gem streak to its top, then every bell note. node server/audio-overtone-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';

const file = new URL('../public/js/audio.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Sound } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const freqs = [];
const param = (record) => ({ value: 0, setValueAtTime(v) { if (record) freqs.push(v); }, linearRampToValueAtTime() {}, exponentialRampToValueAtTime(v) { if (record) freqs.push(v); } });
const node = () => ({ connect: (n) => n, gain: param(false), pan: param(false) });
const ctx = { state: 'running', currentTime: 0,
	createGain: node, createStereoPanner: node,
	createOscillator: () => ({ ...node(), frequency: param(true), start() {}, stop() {} }) };
const s = Object.create(Sound.prototype);
Object.assign(s, { ctx, settings: { muted: false, music: 0.5, sfx: 0.8 }, voiceEnds: [], rate: new Map(), stats: { sfx: 0, dropped: 0, limited: 0 },
	gemStreak: 0, gemLast: 0, sfxBus: node() });
const MAX = 20000;

// The gold gem streak: gems within 0.7 s of each other climb the pentatonic up to step 14 (note 120, 8372 Hz).
for (let i = 0; i < 20; i++) {
	ctx.currentTime += 0.5; // past the voice rate window, inside the streak window
	s.gem(1, true);
}
assert.ok(s.gemStreak >= 14, `the streak reached its top: ${s.gemStreak}`);
const top = 440 * 2 ** ((120 - 69) / 12);
assert.ok(freqs.some((f) => Math.abs(f - top) < 0.01), 'the top note 120 played');
assert.ok(freqs.some((f) => Math.abs(f - top * 2) < 0.01), 'its second partial (16,7 kHz) still plays');
const over = freqs.filter((f) => f > MAX);
assert.deepEqual(over, [], `gem streak: oscillators above ${MAX} Hz: ${over.map((f) => f.toFixed(1)).join(', ')}`);

// Every bell note keeps the fundamental and stays within the limit.
for (let m = 0; m <= 127; m++) {
	freqs.length = 0;
	s.bell(node(), 0, m, 0.3, 0.5);
	assert.ok(Math.abs(freqs[0] - 440 * 2 ** ((m - 69) / 12)) < 1e-6, `note ${m}: the fundamental plays`);
	assert.ok(freqs.every((f) => f <= MAX || f === freqs[0]), `note ${m}: overtones within ${MAX} Hz (${freqs.map((f) => f.toFixed(1))})`);
}
console.log('#198 audio overtones: gold gem streak to note 120 and every bell note stay within 20 kHz: OK');
