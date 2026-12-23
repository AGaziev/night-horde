// Film strip out of play.webm, to feel the motion instead of one lucky frame.
//   node pm/evo687/strip.mjs <play.webm> <from s> <length s> [every ms=150] [crop=760x430]   -> strip-<from>.png beside the video
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const [file, from, len, every = '150', crop = '760x430'] = process.argv.slice(2);
const n = Math.min(20, Math.ceil(len * 1000 / every)), [w, h] = crop.split('x');
const out = path.join(path.dirname(file), `strip-${from}.png`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', from, '-t', len, '-i', file, '-vf',
	`fps=${1000 / every},crop=${w}:${h},scale=480:-1:flags=neighbor,tile=4x${Math.ceil(n / 4)}:padding=4`, '-frames:v', '1', out]);
console.log(out);
