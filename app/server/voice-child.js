import { prepare } from './voice-engine.js';

process.once('disconnect', () => process.exit());
const speak = await prepare(process.argv[2], process.argv[3] === 'download');
process.on('message', async ({ hero, text }) => {
	const samples = await speak(hero, text);
	const pcm = Int16Array.from(samples, x => Math.round(x * 32767));
	process.send({ pcm });
});
process.send({ ready: true });
