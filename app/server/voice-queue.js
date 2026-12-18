import { setImmediate } from 'node:timers/promises';
import { HEROES } from '../public/shared/content.js';
import { splitSpeech } from '../public/js/speech.js';

// SSE listeners renew every 2 s. A stalled or lost POST must not grant permanent access.
const SSE_LEASE_MS = 6000;

function send(conn, data) {
	return conn.send(JSON.stringify({ t: 'voice', epoch: conn.voice.epoch, ...data }), !!data.audio);
}

// One in-flight part across all rooms. Keep IDs until playback ends, never retain PCM for replay.
export class VoiceQueue {
	constructor(connection, synthesize, now = () => performance.now()) {
		this.now = now;
		this.connection = connection;
		this.synthesize = synthesize;
		this.queue = [];
		this.state = 'down';
	}

	status(state, sessions = []) {
		this.state = state;
		this.queue.length = 0;
		for (const { conn } of sessions) {
			if (!this.current(conn)) continue;
			conn.voice.pending.clear();
			send(conn, { state });
		}
	}

	current(conn) {
		if (conn?.voice && conn.sse && this.now() >= conn.voice.until) conn.voice = null;
		return conn?.voice;
	}

	subscribe(conn, room, { epoch, code, screen, pulse = 0 }, pid) {
		if (!Number.isSafeInteger(epoch) || !Number.isSafeInteger(pulse)) return;
		const member = room?.members.get(pid);
		const valid = member && room.code === code &&
			room.state === (screen === 'game' ? 'play' : screen === 'lobby' ? 'lobby' : null);
		if (conn.sse) {
			// Keep the epoch even after revocation or expiry. Never revive it with a delayed POST.
			if (epoch < conn.voiceEpoch) return;
			if (epoch === conn.voiceEpoch) {
				const voice = this.current(conn);
				if (voice && valid && voice.member === member && voice.state === room.state) {
					if (pulse > voice.pulse) {
						voice.pulse = pulse;
						voice.until = this.now() + SSE_LEASE_MS;
					}
					send(conn, { state: this.state });
					return;
				}
				conn.send(JSON.stringify({ t: 'voice', epoch, state: valid ? 'expired' : 'off' }));
				return;
			}
			conn.voiceEpoch = epoch;
		}
		conn.voice = null;
		if (!valid) {
			if (conn.sse) conn.send(JSON.stringify({ t: 'voice', epoch, state: 'off' }));
			return;
		}
		conn.voice = { epoch, member, state: room.state, pending: new Set() };
		if (conn.sse) Object.assign(conn.voice, { pulse, until: this.now() + SSE_LEASE_MS });
		send(conn, { state: this.state });
	}

	accept(room, { id, hero, text }) {
		if (this.state !== 'ready' || !Object.hasOwn(HEROES, hero)) return;
		const audience = [];
		for (const [pid, member] of room.members) {
			const conn = this.connection(pid);
			const voice = this.current(conn);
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
		// Allow a reply while the first speaker is still talking. Above that
		// backlog keep the whole new message on the less expensive path.
		const convert = this.queue.length < 2 && this.convert;
		const parts = convert && Array.from(text).length <= 56 ? [text] : splitSpeech(text);
		this.queue.push({ room, id, hero, parts, audience, convert });
		if (this.queue.length === 1) this.next();
	}

	listeners({ room, id, audience }) {
		const recipients = [];
		for (const { pid, voice } of audience) {
			const conn = this.connection(pid);
			if (this.current(conn) === voice && voice.state === room.state && voice.member === room.members.get(pid)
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

	fail() {
		const job = this.queue.shift();
		if (!job) return;
		for (const conn of this.listeners(job)) {
			conn.voice.pending.delete(job.id);
			// v89 clients also need to release their playback slot.
			send(conn, { id: job.id, busy: true, failed: true });
		}
		this.next();
	}

	async result(pcm) {
		const job = this.queue[0];
		if (!job) return;
		if (job.convert && this.listeners(job).length) {
			const completed = await job.convert(job.hero, pcm, (block, end) => {
				job.streaming = true;
				if (job.parts.length || pcm.byteLength > 8 * 44100 * 2) job.buffered = true;
				return this.frames(job, block, end);
			});
			if (this.queue[0] !== job) return;
			if (completed) return this.next();
			// A partial phrase must never be replayed or continued in another voice.
			if (job.streaming) return this.fail();
			job.convert = null;
		}
		await this.frames(job, pcm, true);
		if (this.queue[0] === job) this.next();
	}

	async frames(job, pcm, endOfPart) {
		// Yield between frames so one long utterance cannot monopolize snapshot delivery.
		const bytes = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
		const frame = 48 * 1024;
		for (let offset = 0; offset < bytes.length; offset += frame) {
			if (offset) await setImmediate();
			if (this.queue[0] !== job) return;
			const audio = bytes.toString('base64', offset, offset + frame);
			const end = endOfPart && offset + frame >= bytes.length;
			for (const conn of this.listeners(job)) {
				if (send(conn, { id: job.id, audio, stream: job.streaming, buffered: job.buffered, end, last: end && !job.parts.length }) === false) {
					conn.voice.pending.delete(job.id);
					send(conn, { id: job.id, busy: true });
				}
			}
		}
	}
}
