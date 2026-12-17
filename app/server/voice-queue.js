import { setImmediate } from 'node:timers/promises';
import { profiles, splitSpeech } from '../public/js/speech.js';

function send(conn, data) {
	return conn.send(JSON.stringify({ t: 'voice', epoch: conn.voice.epoch, ...data }), !!data.audio);
}

// One in-flight part across all rooms. Keep IDs until playback ends, never retain PCM for replay.
export class VoiceQueue {
	constructor(connection, synthesize) {
		this.connection = connection;
		this.synthesize = synthesize;
		this.queue = [];
		this.state = 'down';
	}

	status(state, sessions = []) {
		this.state = state;
		this.queue.length = 0;
		for (const { conn } of sessions) {
			if (!conn?.voice) continue;
			conn.voice.pending.clear();
			send(conn, { state });
		}
	}

	subscribe(conn, room, { epoch, code, screen }, pid) {
		conn.voice = null;
		const member = room?.members.get(pid);
		if (!member || room.code !== code || !Number.isSafeInteger(epoch)) return;
		if (room.state !== (screen === 'game' ? 'play' : screen === 'lobby' ? 'lobby' : null)) return;
		conn.voice = { epoch, member, state: room.state, pending: new Set() };
		send(conn, { state: this.state });
	}

	accept(room, { id, hero, text }) {
		if (this.state !== 'ready' || !Object.hasOwn(profiles, hero)) return;
		const audience = [];
		for (const [pid, member] of room.members) {
			const conn = this.connection(pid);
			const voice = conn?.voice;
			if (!voice || voice.member !== member || voice.state !== room.state) continue;
			if (voice.pending.size >= 8 || this.queue.length >= 16) {
				send(conn, { busy: true });
				continue;
			}
			voice.pending.add(id);
			send(conn, { id, queued: true });
			audience.push({ pid, voice });
		}
		if (!audience.length) return;
		this.queue.push({ room, id, hero, parts: splitSpeech(text), audience });
		if (this.queue.length === 1) this.next();
	}

	listeners({ room, id, audience }) {
		const recipients = [];
		for (const { pid, voice } of audience) {
			const conn = this.connection(pid);
			if (conn?.voice === voice && voice.state === room.state && voice.member === room.members.get(pid)
				&& voice.pending.has(id)) recipients.push(conn);
		}
		return recipients;
	}

	next() {
		while (this.queue.length) {
			const job = this.queue[0];
			if (job.parts.length && this.listeners(job).length) {
				this.synthesize({ hero: job.hero, text: job.parts.shift() });
				return;
			}
			this.queue.shift();
		}
	}

	async result(pcm) {
		const job = this.queue[0];
		if (!job) return;
		// Yield between frames so one long utterance cannot monopolize snapshot delivery.
		const bytes = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
		const frame = 48 * 1024;
		for (let offset = 0; offset < bytes.length; offset += frame) {
			if (offset) await setImmediate();
			if (this.queue[0] !== job) return;
			const audio = bytes.toString('base64', offset, offset + frame);
			const end = offset + frame >= bytes.length;
			for (const conn of this.listeners(job)) {
				if (send(conn, { id: job.id, audio, end, last: end && !job.parts.length }) === false) {
					conn.voice.pending.delete(job.id);
					send(conn, { id: job.id, busy: true });
				}
			}
		}
		this.next();
	}
}
