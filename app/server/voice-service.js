import { fork } from 'node:child_process';
import { revision } from '../public/js/speech-manifest.js';
import { VoiceQueue } from './voice-queue.js';

export function startVoices(hub, sessions) {
	const configured = process.env.HORDE_VOICE_DIR;
	const download = !configured && process.env.NODE_ENV === 'production';
	const dir = download ? '/opt/data/supertonic/' + revision : configured;
	let child, timeout, retry, stopped = false;
	const voices = new VoiceQueue(pid => sessions.get(pid)?.conn, job => {
		timeout = setTimeout(() => child.kill('SIGKILL'), 15000);
		child.send(job, err => { if (err) child.kill(); });
	});
	hub.onChat = (room, message) => voices.accept(room, message);
	const status = state => voices.status(state, sessions.values());

	function launch() {
		// Native failures must not take down the game. Never inherit portal credentials or log input.
		child = fork(new URL('./voice-child.js', import.meta.url), [dir, download ? 'download' : 'local'], {
			serialization: 'advanced', execArgv: [], env: { OMP_NUM_THREADS: '1' }, stdio: 'ignore',
		});
		timeout = setTimeout(() => child.kill('SIGKILL'), download ? 3600000 : 60000);
		child.on('message', data => {
			clearTimeout(timeout);
			if (data.ready) status('ready');
			else voices.result(data.pcm).catch(() => child.kill());
		});
		child.on('error', () => child.kill());
		child.once('close', () => {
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
