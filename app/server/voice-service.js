import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { VoiceQueue } from './voice-queue.js';

const MAX_PCM = 44100 * 2 * 30;

// Never inherit portal credentials or log input. Each model lives in a separate process.
function launchWorker(dir, script) {
	return spawn(join(dir, 'fast/bin/python'), ['-I', '-u', fileURLToPath(new URL(script, import.meta.url)), dir], {
		env: { OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1' }, stdio: ['pipe', 'pipe', 'ignore'],
	});
}

// Silero can keep serving rooms during warm-up, failed conversion and restarts.
function startTimbre(dir) {
	let worker, reader, retry, stopped = false;
	async function launch() {
		const child = worker = launchWorker(dir, './timbre.py');
		const abort = () => child.kill('SIGKILL');
		const lines = createInterface({ input: child.stdout });
		const iterator = lines[Symbol.asyncIterator]();
		const read = async (ms = 5000) => {
			const timeout = setTimeout(abort, ms);
			try {
				const line = await iterator.next();
				if (!line.done && !child.killed) return line.value;
			} finally {
				clearTimeout(timeout);
			}
		};
		lines.on('error', abort);
		child.stdin.on('error', abort);
		child.on('error', abort);
		child.once('close', () => {
			reader = null;
			if (!stopped) retry = setTimeout(launch, 60000);
		});
		try {
			if (await read(60000) === 'ready') reader = read;
			else abort();
		} catch { abort(); }
	}
	launch();
	return {
		async convert(hero, pcm, emit) {
			const read = reader, child = worker;
			if (!read || child.killed) return false;
			let total = 0;
			try {
				child.stdin.write(JSON.stringify({ hero, audio: pcm.toString('base64') }) + '\n');
				while (true) {
					const { audio, last, error } = JSON.parse(await read());
					if (error) return false;
					if (typeof last !== 'boolean' || typeof audio !== 'string') break;
					const block = Buffer.from(audio, 'base64');
					total += block.length;
					if (!block.length || block.length % 2 || total > MAX_PCM) break;
					await emit(block, last);
					if (last) return true;
				}
			} catch { /* malformed output or an interrupted worker */ }
			child.kill('SIGKILL');
			return false;
		},
		stop() {
			stopped = true;
			clearTimeout(retry);
			worker.kill('SIGKILL');
		},
	};
}

export function startVoices(hub, sessions) {
	const dir = process.env.HORDE_VOICE_DIR || (process.env.NODE_ENV === 'production' && '/opt/data/silero-cis-v5');
	const timbreDir = process.env.HORDE_TIMBRE_DIR || (process.env.NODE_ENV === 'production' && '/opt/data/nh-timbre-v1');
	let child, timeout, retry, timbre, stopped = false;
	const voices = new VoiceQueue(pid => sessions.get(pid)?.conn, job => {
		timeout = setTimeout(() => child.kill('SIGKILL'), 15000);
		child.stdin.write(JSON.stringify(job) + '\n');
	});
	hub.onChat = (room, message) => voices.accept(room, message);
	const status = state => voices.status(state, sessions.values());

	function launch() {
		const worker = launchWorker(dir, './voice.py');
		child = worker;
		const abort = () => worker.kill('SIGKILL');
		timeout = setTimeout(abort, 60000);
		const lines = createInterface({ input: worker.stdout });
		lines.on('line', line => {
			if (stopped || worker.killed) return;
			clearTimeout(timeout);
			if (voices.state !== 'ready') {
				if (line !== 'ready') return abort();
				if (timbreDir && timbreDir !== 'off' && existsSync(join(timbreDir, 'fast/bin/python'))) {
					timbre = startTimbre(timbreDir);
					voices.convert = timbre.convert;
				}
				status('ready');
				return;
			}
			if (line === 'error') return voices.fail();
			const pcm = Buffer.from(line, 'base64');
			if (!pcm.length || pcm.length % 2 || pcm.length > MAX_PCM) return abort();
			voices.result(pcm).catch(abort);
		});
		lines.on('error', abort);
		worker.stdin.on('error', abort);
		worker.on('error', abort);
		worker.once('close', () => {
			clearTimeout(timeout);
			// A new Silero queue must never consume the old queue's unfinished conversion.
			timbre?.stop();
			timbre = voices.convert = null;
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
			timbre?.stop();
			child?.kill();
		},
	};
}
