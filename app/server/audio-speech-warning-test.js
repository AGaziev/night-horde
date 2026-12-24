// #618: real speech/FX routing, with Web Audio automation recorded at the nodes it reaches.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Speech } from '../public/js/speech.js';

const file = new URL('../public/js/audio.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Sound } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

function param() {
	return {
		value: 1, ramps: [], targets: [],
		cancelScheduledValues() { this.ramps = []; this.targets = []; },
		setValueAtTime() {}, setTargetAtTime(value, t) { this.targets.push({ value, t }); },
		linearRampToValueAtTime(value, t) { this.ramps.push({ value, t }); },
	};
}
const node = () => ({
	connect(to) { this.to = to; return to; }, disconnect() {}, gain: param(), pan: param(), start() {}, stop() {},
});
const game = { local: { x: 0, y: 0 } };
function scene() {
	let speech, warning, assignedPcm;
	const sources = [];
	const ctx = {
		currentTime: 0, state: 'running', createGain: node, createStereoPanner: node,
		createBufferSource: () => (speech = {
			...node(),
			start(time) { this.at = time; sources.push(this); },
			stop() { this.stopped = true; },
			// #649: Firefox can capture the samples as soon as the source gets its buffer.
			set buffer(value) { this.audio = value; assignedPcm = value.samples.slice(); },
			get buffer() { return this.audio; },
		}),
		createBuffer: (_, n, rate) => ({
			duration: n / rate, samples: new Float32Array(n),
			copyToChannel(pcm, channel) { assert.equal(channel, 0); this.samples.set(pcm); },
		}),
	};
	const sound = Object.assign(Object.create(Sound.prototype), {
		ctx, settings: { sfx: .8 }, voiceEnds: [], rate: new Map(), stats: { sfx: 0, limited: 0, dropped: 0 },
		master: node(), sfxBus: node(), tone(out, t, type, hz, to, duration, level, attack, hold = 0) {
			warning = out;
			warning.note = { type, hz, duration, level, hold };
		},
		hiss() {},
	});
	const play = (delay = 0) => sound.playSpeech(new Float32Array(44100), { vol: 1, pan: 0 }, () => {}, delay);
	const warn = (d = 0) => { warning = null; sound.playFx(['warn', d, 0], game); return warning; };
	function speechRamps() {
		const ramps = [];
		for (let n = speech; n && n !== sound.master; n = n.to) ramps.push(...n.gain.ramps);
		return ramps;
	}
	return {
		sound, play, warn, speechRamps, sources, finish: () => speech.onended(),
		get assignedPcm() { return assignedPcm; },
	};
}

const voice = scene();
const pcm = new Float32Array([0, .25, -.5, .125]);
voice.sound.playSpeech(pcm, { vol: 1, pan: 0 }, () => {});
assert.deepEqual(voice.assignedPcm, pcm, 'source receives the complete speech buffer at assignment');

const plain = scene().warn();
const base = plain.gain.value;
assert.deepEqual(plain.note, { type: 'square', hz: 1400, duration: .03, level: .15, hold: 0 });
const { sound, play, warn, speechRamps } = scene();
const clip = play();
sound.ctx.currentTime = .35;
const cue = warn();
assert.equal(cue.note.hz, plain.note.hz);
assert.ok(cue.note.level > plain.note.level, 'emphasize the tone over the hiss');
assert.ok(cue.note.hold >= .03 && cue.note.duration > cue.note.hold && cue.note.duration <= .12,
	'keep a distinct pitch through an initial consonant');
clip.update({ vol: .25, pan: .3 });
const speech = speechRamps(), fx = cue.gain.ramps;
assert.ok(speech.some(r => r.value < .6), 'nearby warn makes speech briefly quieter');
assert.ok(fx.some(r => r.value > base * 2), 'only this cue stands out');
assert.equal(speech.at(-1).value, 1, 'speech returns to its current spatial level');
assert.equal(fx.at(-1).value, base);
for (const ramps of [speech, fx]) {
	assert.ok(ramps[0].t > .35 && ramps.at(-1).t > ramps[0].t && ramps.at(-1).t < .65);
}
const second = warn();
assert.deepEqual(second.note, plain.note);
assert.equal(second.gain.value, base, 'second simultaneous warn is still audible');
assert.deepEqual(second.gain.ramps, [], 'do not stack boosts');
assert.equal(warn(), null, 'third warn is rate-limited');
assert.deepEqual(speechRamps(), speech);
assert.deepEqual(sound.master.gain.ramps, []);
assert.deepEqual(sound.sfxBus.gain.ramps, []);

for (const mode of ['mute', 'effects off', 'out of range', 'too quiet', 'stopped', 'finished', 'scheduled']) {
	const s = scene();
	const handle = s.play(mode === 'scheduled' ? .1 : 0);
	if (mode === 'mute') s.sound.settings.muted = true;
	if (mode === 'effects off') s.sound.settings.sfx = 0;
	if (mode === 'stopped') handle.stop();
	if (mode === 'finished') s.finish();
	const v = s.warn(mode === 'out of range' ? 1050 : mode === 'too quiet' ? 700 : 0);
	if (['stopped', 'finished', 'scheduled'].includes(mode)) {
		assert.equal(v.gain.value, base, mode);
		assert.deepEqual(v.gain.ramps, [], mode);
		assert.deepEqual(v.note, plain.note, mode);
	} else assert.equal(v, null, mode);
	assert.deepEqual(s.speechRamps(), [], mode);
}
console.log('#618 warning under speech: local gain envelopes and existing limits OK');

// #715: only speech carries farther. Combat sounds keep their range.
for (const [d, vol] of [[380, 1], [381, (1 - 1 / 670) ** 2], [715, .25], [1049, (1 - 669 / 670) ** 2], [1050, 0], [2000, 0]]) {
	assert.equal(scene().sound.spatial(game, d, 0).vol, vol, 'effect at ' + d);
}

// #715: louder far voices step back under the cues a player must not miss.
const quiet = { ...game, me: 1, playerPos: (_, out) => Object.assign(out, { x: 200, y: 0 }) };
function hushed(ev, { speak = true, at = 1 } = {}) {
	const s = scene();
	Object.assign(s.sound, { tmp: {}, thump() {}, bell() {}, send() {} });
	if (speak) s.play();
	s.sound.ctx.currentTime = .5;
	if (Array.isArray(ev[0])) for (const one of ev) s.sound.playFx(one, quiet);
	else s.sound.playFx(ev, quiet);
	if (!speak) {
		s.sound.ctx.currentTime = at;
		s.play();
	}
	return s;
}
const cues = [['down', 2], ['lcue', 'bow', 0, 0], ['ltrapped', 2, 8, 200, 0], ['boss'], ['finw'], ['peakw'], ['evt', 0]];
for (const ev of cues) {
	const { hush } = hushed(ev).sound.speech;
	assert.equal(hush.targets[0].value, .5, ev[0] + ' hushes speech');
	assert.ok(hush.targets[0].t <= .52, ev[0] + ' at once');
	assert.equal(hush.targets.at(-1).value, 1, ev[0] + ' lets speech return');
	assert.ok(hush.targets.at(-1).t >= .9 && hush.targets.at(-1).t <= 2, ev[0] + ' is short');
}
for (const ev of [['hit', 0, 0], ['die', 0, 0, 10], ['lcue', 'bow', 1050, 0]]) {
	assert.deepEqual(hushed(ev).sound.speech.hush.targets, [], ev + ' leaves speech alone');
}
// Weapons borrow these sounds: the spearmaiden's palisade and the herald's bell must not hush anyone.
assert.deepEqual(hushed(['ltrapped', 1]).sound.speech.hush.targets, [], 'own palisade leaves speech alone');
const bell = hushed([]);
assert.ok(bell.sound.at('down', quiet, 0, 0, .5, 0, 1.5), 'the bell sounds');
assert.deepEqual(bell.sound.speech.hush.targets, [], 'the bell leaves speech alone');
const late = hushed(['down', 2], { speak: false });
assert.equal(late.sound.speech.hush.value, .5, 'a line that starts under a cue starts quieter');
assert.deepEqual(late.sound.speech.hush.targets.map(e => e.value), [1]);
const after = hushed(['down', 2], { speak: false, at: 3 });
assert.equal(after.sound.speech.hush.value, 1, 'a later line is not hushed');
assert.deepEqual(after.sound.speech.hush.targets, []);
// A short cue does not cut the hush of a longer one.
const both = hushed([['down', 2], ['ltrapped', 2, 8, 200, 0]]).sound.speech.hush.targets;
assert.equal(both.at(-1).t, hushed(['down', 2]).sound.speech.hush.targets.at(-1).t);
// The warning keeps its own envelope on a separate node.
const mixed = hushed([['down', 2], ['warn', 0, 0]]);
assert.notEqual(mixed.sound.speech.hush, mixed.sound.speech.duck);
assert.ok(mixed.speechRamps().some(r => r.value < .6), 'the warning still ducks speech');
assert.equal(mixed.sound.speech.hush.targets[0].value, .5);
console.log('#715 speech range apart from effects, hush under important cues OK');

// Streaming must schedule across frames and clauses without waiting for onended.
const stream = scene(), { sources } = stream;
const done = [];
const chat = new Speech(stream.sound, { me: 1 }, () => 'lobby', () => {}, m => { if (m.done) done.push(m.done); });
chat.enable(true);
chat.connect('key');
chat.join('TEST');
const deliver = data => chat.packet({ epoch: chat.epoch, ...data });
deliver({ state: 'ready' });
const part = (id, end = false, last = false) => deliver({
	id, stream: true, end, last, audio: Buffer.alloc(44100, 1).toString('base64'),
});
for (const id of [1, 2]) {
	chat.receive({ id, pid: id, hero: 'knight' });
	deliver({ id, queued: true });
}
part(1);
assert.equal(sources[0].at, .25);
stream.sound.ctx.currentTime = .6;
part(1, true);
part(1, true, true);
part(2);
part(2, true, true);
assert.deepEqual(sources.map(s => s.at), [.25, .75, 1.25]);
assert.ok(sources.every(s => s.to === sources[0].to), 'shared spatial path');
sources[0].onended();
stream.sound.ctx.currentTime = 1;
assert.ok(stream.warn().gain.ramps.length, 'warning still ducks the following frame');
sources[1].onended();
assert.deepEqual(done, []);
stream.sound.ctx.currentTime = 1.75;
sources[2].onended();
assert.deepEqual(done, [1]);
assert.deepEqual(sources.slice(3).map(s => s.at), [1.75, 2.25]);
chat.enable(false);
assert.ok(sources.slice(3).every(s => s.stopped && !s.onended), 'stop playing and scheduled audio');
assert.equal(stream.sound.speech, null);
console.log('#653 contiguous speech, shared warning path, FIFO and cancellation OK');
