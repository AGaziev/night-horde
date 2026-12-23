import assert from 'node:assert/strict';
import fs from 'node:fs';

const file = new URL('../public/js/audio.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Sound } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const { Speech, splitSpeech, speechRevision, speechEnabled, leadTime } = await import('../public/js/speech.js');
assert.equal(speechEnabled(speechRevision), true);
assert.equal(speechEnabled('3cadd1ee6394adea1bd021217a0e650ede09a323'), true);
for (const value of [undefined, null, '', true, 'unknown']) assert.equal(speechEnabled(value), false);
const long = 'Ждём на мосту, идём к башне. '.repeat(8).slice(0, 200);
for (const line of [long, 'я'.repeat(200), 'Подождите, я тоже положу свёрток']) {
	const parts = splitSpeech(line);
	if (line === 'я'.repeat(200)) assert.equal(parts.length, 1);
	else assert.ok(parts.length > 1);
	assert.equal(parts.join(''), line);
}
assert.deepEqual(splitSpeech('Подождите, я тоже положу свёрток'), ['Подождите, ', 'я тоже положу свёрток']);
const word = 'сверхдлинноесловобезединогопробелавнутри';
assert.deepEqual(splitSpeech(word + ' идём'), [word + ' ', 'идём']);
let x = 380, screen = 'lobby', muted = false, stopped = 0;
const game = { me: 1, local: { x: 0, y: 0 }, playerPos: () => x === null ? null : { x, y: 0 } };
const sound = Object.assign(Object.create(Sound.prototype), {
	ready: () => !muted,
	playSpeech(pcm, pos, end) {
		const clip = { pcm: String.fromCharCode(...Array.from(pcm, x => Math.round(x * 32768))), ...pos, end };
		played.push(clip);
		return { stop() { stopped++; }, update(p) { Object.assign(clip, p); } };
	},
});
const jobs = [], played = [];
const speech = new Speech(sound, game, () => screen, () => {}, () => {});
let id = 0;
const startSpeech = () => {
	speech.enable(true);
	speech.connect('connection');
	speech.join('room');
	speech.update();
};
const deliver = data => speech.packet({ epoch: speech.epoch, ...data });
const ready = () => deliver({ state: 'ready' });
const answer = () => {
	const job = jobs.shift();
	const bytes = Buffer.from(new Uint16Array(Array.from(job.text, ch => ch.charCodeAt(0))).buffer);
	const cut = 2;
	deliver({ id: job.id, audio: bytes.toString('base64', 0, cut) });
	deliver({ id: job.id, audio: bytes.toString('base64', cut), end: true, last: job.last });
};
const say = (text, pid = 2, hero = 'knight') => {
	speech.update();
	ready();
	speech.receive({ id: ++id, pid, hero, text });
	deliver({ id, queued: true });
	if (!speech.queue.some(line => line.id === id)) return;
	const parts = splitSpeech(text);
	parts.forEach((text, i) => jobs.push({ id, text, last: i === parts.length - 1 }));
};
say('off');
startSpeech();
speech.receive({ id: ++id, pid: 1, hero: 'knight' });
deliver({ id, queued: true });
assert.equal(speech.queue.length, 0);
ready();
say('ошибка');
jobs.shift();
deliver({ id, busy: true, failed: true });
assert.equal(speech.queue.length, 0);
say('unknown', 1, 'other');
assert.equal(jobs.length, 0);
for (const pid of [1, 1, 1, 1, 4, 3, 1, 2]) say('голос ' + pid, pid);
say('overflow');
for (const pid of [1, 1, 1, 1, 4, 3, 1, 2]) {
	const n = played.length;
	answer();
	assert.equal(played.length, n + 1);
	assert.equal(played.at(-1).pcm, 'голос ' + pid);
	assert.equal(played.at(-1).vol, 1);
	played.at(-1).end();
}
assert.equal(jobs.length, 0);
say(long);
let full = '';
while (jobs.length) {
	answer();
	full += played.at(-1).pcm;
	played.at(-1).end();
}
assert.equal(full, long);
// A second clause can take longer to synthesize than the first takes to play.
say(long);
jobs.length = 0;
const prior = played.length;
deliver({ id, stream: true, buffered: true, audio: 'QQA=', end: true });
speech.update();
assert.equal(played.length, prior);
deliver({ id, stream: true, buffered: true, audio: 'QgA=', end: true, last: true });
assert.equal(played.at(-1).pcm, 'AB');
played.at(-1).end();
screen = 'game';
// #715: a line reaches as far as the squad really spreads; the effects keep their own shorter range.
let nearer = 2;
for (x of [379, 380, 381, 1050, 1554, 1997, 2999]) {
	say('раз');
	answer();
	const { vol } = played.at(-1);
	assert.equal(vol, x <= 380 ? 1 : (1 - (x - 380) / 2620) ** 2);
	assert.ok(x <= 380 || vol < nearer, 'the farther voice is quieter');
	if (x <= 1997) assert.ok(vol > .14, 'heard at the widest spread of a squad');
	nearer = vol;
	played.at(-1).end();
}
for (x of [3000, 3001, null]) say('вне');
assert.equal(jobs.length, 0);
say('своё', 1);
answer();
assert.equal(played.at(-1).vol, 1);
played.at(-1).end();
x = 0;
say('секунда');
answer();
x = 1690;
speech.update();
assert.equal(played.at(-1).vol, .25);
x = 3000;
speech.update();
assert.equal(stopped, 1);
x = 0;
speech.update();
assert.equal(jobs.length, 0);
const before = played.length;
for (const interrupt of [() => { x = null; }, () => { game.local = null; }, () => { muted = true; }, () => { screen = 'over'; }, () => speech.clear()]) {
	x = 0; game.local = { x: 0, y: 0 }; muted = false; screen = 'game';
	say('отмена');
	interrupt();
	speech.update();
	answer();
	assert.equal(played.length, before);
}

// Free one slot while seven are still waiting. Only the next fresh line may fill it.
screen = 'lobby';
const start = played.length;
for (let i = 1; i <= 9; i++) say('номер ' + i);
answer();
played.at(-1).end();
say('номер 10');
for (let i = 0; i < 8; i++) {
	answer();
	played.at(-1).end();
}
assert.deepEqual(played.slice(start).map(c => c.pcm), [1, 2, 3, 4, 5, 6, 7, 8, 10].map(i => 'номер ' + i));

for (const interrupt of [() => { muted = true; }, () => { screen = 'game'; }, () => speech.clear(), () => speech.enable(false)]) {
	muted = false;
	screen = 'lobby';
	const count = stopped;
	say('раз');
	say('два');
	answer();
	interrupt();
	speech.update();
	assert.equal(stopped, count + 1);
	answer();
	assert.equal(jobs.length, 0);
}

startSpeech();
ready();
screen = 'game';
game.view = { b: { pMap: new Map() } };
say('старая позиция слушателя');
assert.equal(jobs.length, 0);

// The next room may reuse the same numeric chat ID. Old frames cannot fill its slot.
screen = 'lobby';
speech.join('first');
say('старое');
const oldEpoch = speech.epoch;
jobs.shift();
speech.join('second');
id--;
say('новое');
const oldCount = played.length;
deliver({ epoch: oldEpoch, id, audio: 'AQACAA==', end: true, last: true });
assert.equal(played.length, oldCount);
answer();
assert.equal(played.at(-1).pcm, 'новое');
played.at(-1).end();

// A queued server notice without a live confirmation cannot replay a history entry.
deliver({ id, queued: true });
assert.equal(speech.queue.length, 0);

// A very short introductory clause can end before the following chunk is rendered.
assert.equal(leadTime(.58, true, .74), .12);
assert.equal(leadTime(.58, true, .94), 0);
assert.equal(leadTime(1, true, .68), 0);
assert.equal(leadTime(.58, false, .62), 0);
console.log('Speech FIFO, overload, distance, cancellation OK');
