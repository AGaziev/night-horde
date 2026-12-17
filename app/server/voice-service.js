import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { VoiceQueue } from './voice-queue.js';

export function startVoices(hub, sessions) {
	const dir = process.env.HORDE_VOICE_DIR || (process.env.NODE_ENV === 'production' && '/opt/data/silero-cis-v5');
	let child, timeout, retry, stopped = false;
	const voices = new VoiceQueue(pid => sessions.get(pid)?.conn, job => {
		timeout = setTimeout(() => child.kill('SIGKILL'), 15000);
		child.stdin.write(JSON.stringify(job) + '\n');
	});
	hub.onChat = (room, message) => voices.accept(room, message);
	const status = state => voices.status(state, sessions.values());

	function launch() {
		// Native failures must not take down the game. Never inherit portal credentials or log input.
		const script = fileURLToPath(new URL('./voice.py', import.meta.url));
		const worker = spawn(join(dir, 'fast/bin/python'), ['-I', '-u', script, dir], {
			env: { OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1' }, stdio: ['pipe', 'pipe', 'ignore'],
		});
		child = worker;
		const abort = () => worker.kill('SIGKILL');
		timeout = setTimeout(abort, 60000);
		const lines = createInterface({ input: worker.stdout });
		lines.on('line', line => {
			if (stopped || worker.killed) return;
			clearTimeout(timeout);
			if (voices.state !== 'ready') {
				if (line !== 'ready') return abort();
				status('ready');
				return;
			}
			if (line === 'error') return voices.fail();
			const pcm = Buffer.from(line, 'base64');
			if (!pcm.length || pcm.length % 2 || pcm.length > 44100 * 2 * 30) return abort();
			voices.result(pcm).catch(abort);
		});
		lines.on('error', abort);
		worker.stdin.on('error', abort);
		worker.on('error', abort);
		worker.once('close', () => {
			clearTimeout(timeout);
			status('down');
			if (!stopped) retry = setTimeout(launch, 10000);
		});
	}

	if (dir && dir !== 'off') {
		status('warming');
		launch();
	}
	return {
		handle(s, msg) {
			const conn = s.conn;
			if (!conn || conn.voiceKey !== msg.voiceKey) return;
			if (msg.done != null) {
				if (conn.voice?.epoch === msg.epoch) conn.voice.pending.delete(msg.done);
			} else voices.subscribe(conn, hub.players.get(s.pid)?.room, msg, s.pid);
		},
		stop() {
			stopped = true;
			clearTimeout(retry);
			child?.kill();
		},
	};
}
