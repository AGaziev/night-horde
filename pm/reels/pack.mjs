// #709. Puts the filmed reels into the game.
//   node pm/reels/pack.mjs [dir of film.mjs]
// Copies <scene>.mp4 to app/public/reels and writes app/public/shared/reels.js: what the lobby says under a reel and when.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenes } from './scenes.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), pub = path.join(here, '../../app/public');
const from = process.argv[2] ?? path.join(here, '../../../horde-709/reels'), to = path.join(pub, 'reels');
fs.rmSync(to, { recursive: true, force: true });
fs.mkdirSync(to, { recursive: true });
let total = 0;
const rows = Object.keys(scenes).map(id => {
	const { cards, steps } = scenes[id], { cues, errors } = JSON.parse(fs.readFileSync(path.join(from, id, 'reel.json'), 'utf8'));
	if (errors.length || cues.length !== steps.length || cues.includes(null)) throw Error('Ролик ' + id + ' снят с ошибкой или без шага');
	const first = cards.at(-2);
	fs.copyFileSync(path.join(from, id + '.mp4'), path.join(to, first + '.mp4'));
	total += fs.statSync(path.join(to, first + '.mp4')).size;
	const list = steps.map(([, words, move], i) => `[${[cues[i], `'${words}'`, ...(move ? [`'${move}'`] : [])].join(', ')}]`);
	return `\t${first}: [${list.join(', ')}],\n`;
});
fs.writeFileSync(path.join(pub, 'shared/reels.js'), `// Written by pm/reels/pack.mjs, change the scenes instead.
// The reels of the lobby by the first evolution of a pair: [second, words, movement of the player].
export const REELS = {\n${rows.join('')}};\n`);
console.log(rows.length, 'роликов,', (total / 1e6).toFixed(1), 'МБ');
