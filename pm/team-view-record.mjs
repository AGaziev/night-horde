// Records what the server sends to the own hero of a fight with bots.
//   node pm/team-view-record.mjs <fight,fight2|…> <out dir> [seconds]
// Result: <scene>.rec.json — [[ms from the start, message], …]. Play it with pm/team-view-replay.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { CAST, scenes } = await import('./team-view-scenes.mjs');
const here = path.dirname(fileURLToPath(import.meta.url)), app = process.env.APP ?? path.join(here, '../app');
const { PROTO, LIVING_PROTOCOL } = await import(pathToFileURL(path.join(app, 'public/js/snapshot-codec.js')).href);
const [names, out, seconds = '20'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
for (const name of names.split(',')) {
	const cast = scenes[name].cast ?? CAST;
	const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'team-rec-'));
	const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'team-view-server.mjs')).href, 'server/server.js'], {
		cwd: app, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
		env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: '19692', HORDE_RUNS_DIR: dir + '/runs', SCENE: name },
	});
	const [{ ready }] = await once(child, 'message');
	const base = '127.0.0.1:' + ready, { sid } = await (await fetch(`http://${base}/api/session`)).json();
	const ws = new WebSocket(`ws://${base}/ws?sid=${encodeURIComponent(sid)}&v=${PROTO}&living=${LIVING_PROTOCOL}`);
	const rows = [];
	let t0 = 0, asked = 0;
	const send = (m) => ws.send(JSON.stringify(m));
	ws.onmessage = ({ data }) => {
		const list = [JSON.parse(data)].flat(), t = performance.now();
		if (list.some((m) => m.t === 'pong')) return;
		if (list.some((m) => m.t === 'start')) t0 = t;
		rows.push([t, data]);
		if (!asked && list.some((m) => m.t === 'welcome')) {
			asked = 1;
			send({ t: 'name', name: cast[0][0] });
			send({ t: 'create', hero: cast[0][1], mode: 'lunch', heroes: cast.map((c) => c[1]) });
		} else if (asked === 1 && list.some((m) => m.t === 'lobby')) { asked = 2; send({ t: 'start' }); }
	};
	await once(ws, 'open');
	for (let i = 0; i < 50 && !t0; i++) await sleep(100);
	if (!t0) throw new Error('the run did not start: ' + rows.map((r) => r[1].slice(0, 200)).join('\n'));
	const beat = setInterval(() => send({ t: 'ping', c: performance.now() }), 2000);
	await sleep(seconds * 1000);
	clearInterval(beat);
	child.kill('SIGKILL');
	fs.rmSync(dir, { recursive: true, force: true });
	fs.writeFileSync(path.join(out, name + '.rec.json'), JSON.stringify(rows.map(([t, d]) => [Math.round((t - t0) * 10) / 10, d])));
	console.log(name, 'сообщений', rows.length, 'байт', rows.reduce((a, r) => a + r[1].length, 0));
}
process.exit(0);
