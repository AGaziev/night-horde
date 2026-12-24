import { HEROES } from '../shared/content.js';

// The text stays on the same game server. Keep an existing explicit opt-in from v88/v89.
export const speechRevision = 'silero-cis-base-v5';
export const speechEnabled = value => value === speechRevision || value === '3cadd1ee6394adea1bd021217a0e650ede09a323';

// #715: teammates fight up to ~2000 units apart, far beyond the range of combat sounds.
const SPEECH_MAX = 3000;

export function splitSpeech(text) {
	const parts = [];
	let rest = Array.from(text);
	while (rest.length) {
		const limit = parts.length ? 56 : 32;
		const head = rest.slice(0, limit + 1).join('');
		const pause = head.match(/^.{5,}?[,.!?;:…](?:\s+|$)/u);
		let n = pause ? Array.from(pause[0]).length : limit;
		if (!pause && rest.length > limit) {
			const space = rest.lastIndexOf(' ', limit - 1);
			const boundary = space > 0 ? space : rest.indexOf(' ', limit);
			n = boundary < 0 ? rest.length : boundary + 1;
		}
		parts.push(rest.splice(0, n).join(''));
	}
	return parts;
}

// A short first clause gives the next inference less than its ~800 ms budget.
// Borrow up to 120 ms for that overlap, leaving time for output under one second.
export function leadTime(duration, more, elapsed) {
	return more ? Math.max(0, Math.min(.12, .8 - duration, .92 - elapsed)) : 0;
}

// Only a live chat confirmation followed by its server queue notice can open a line.
export class Speech {
	constructor(sound, game, screen, status, send, now = () => performance.now()) {
		this.now = now;
		this.sound = sound;
		this.game = game;
		this.screen = screen;
		this.status = status;
		this.send = send;
		this.epoch = 0;
		this.queue = [];
	}

	enable(on) {
		this.enabled = on;
		this.reset();
	}

	connect(key, sse = false) {
		this.sse = sse;
		this.key = key;
		this.reset();
	}

	join(code) {
		this.code = code;
		this.reset();
	}

	reset() {
		this.clear();
		this.epoch++;
		this.context = null;
		this.update();
	}

	clear() {
		this.live = null;
		this.queue.length = 0;
		this.active?.stop();
		this.active = null;
	}

	request(data) {
		this.send({ t: 'voice', voiceKey: this.key, epoch: this.epoch, ...data });
	}

	position(pid) {
		const g = this.game;
		if (this.screen() === 'lobby' || pid === g.me) return { vol: 1, pan: 0 };
		if (g.view && !g.view.b?.pMap.has(g.me)) return null;
		if (g.isDirector?.() || !Number.isFinite(g.local?.x) || !Number.isFinite(g.local?.y)) return null;
		const pt = g.playerPos(pid, {});
		if (!Number.isFinite(pt?.x) || !Number.isFinite(pt?.y)) return null;
		const pos = this.sound.spatial(g, pt.x, pt.y, SPEECH_MAX);
		return pos.vol > 0 ? pos : null;
	}

	receive({ id, pid, hero }) {
		this.update();
		if (this.ready && Object.hasOwn(HEROES, hero) && this.position(pid)) {
			this.live = { id, pid, received: this.now(), chunks: [], frames: [] };
		}
	}

	packet(msg) {
		this.update();
		if (msg.epoch !== this.epoch) return;
		if (this.sse && msg.state === 'off') {
			this.syncAt = Infinity;
			return;
		}
		if (!this.context) return;
		if (this.sse && msg.state === 'expired') return this.reset();
		if (this.sse && msg.state) this.syncAt = this.now() + 2000;
		if (msg.state) {
			this.ready = msg.state === 'ready';
			if (!this.ready) this.clear();
			this.status(this.ready ? 'Голоса готовы' :
				msg.state === 'warming' ? 'Подготовка голосов…' : 'Озвучка временно недоступна');
			return;
		}
		const { id } = msg;
		if (msg.busy || msg.failed) {
			this.status(msg.failed ? 'Не удалось озвучить сообщение' : 'Озвучка перегружена · сообщение осталось в чате');
			const i = this.queue.findIndex(line => line.id === id);
			if (i >= 0) this.remove(i);
			return;
		}
		if (msg.queued) {
			if (this.live?.id === id && this.queue.length < 8) {
				this.status('Голоса готовы');
				this.queue.push(this.live);
				this.live = null;
			} else this.request({ done: id });
			return;
		}
		const line = this.queue.find(item => item.id === id);
		if (!line || !msg.audio) return;
		const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(msg.audio)
			: Uint8Array.from(atob(msg.audio), c => c.charCodeAt(0));
		line.frames.push(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2));
		// Multiple syntheses can outlast the first clause. Play them on one timeline.
		if (msg.buffered ? !msg.last : !msg.end && !msg.stream) return;
		const pcm = new Float32Array(line.frames.reduce((n, frame) => n + frame.length, 0));
		let i = 0;
		for (const frame of line.frames) for (const sample of frame) pcm[i++] = sample / 32768;
		line.frames.length = 0;
		line.chunks.push(pcm);
		line.stream = msg.stream;
		line.last = msg.last;
		this.update();
	}

	remove(i) {
		const [line] = this.queue.splice(i, 1);
		this.request({ done: line.id });
		if (!i) {
			this.active?.stop();
			this.active = null;
		}
	}

	update() {
		const screen = this.screen();
		const context = this.enabled && this.key && this.code && this.sound.ready()
			&& (screen === 'game' || screen === 'lobby') ? screen : '';
		if (context !== this.context) {
			this.clear();
			this.context = context;
			this.ready = false;
			this.epoch++;
			this.status(this.enabled && context ? 'Подготовка голосов…' : '');
			this.pulse = 0;
			this.syncAt = 0;
			if (this.key && !this.sse) this.request({ code: this.code, screen: context });
		}
		// SSE control POSTs can disappear while the downstream connection remains live.
		if (this.sse && this.key && this.now() >= this.syncAt) {
			this.syncAt = this.now() + 500;
			this.request({ code: this.code, screen: context, pulse: ++this.pulse });
		}
		for (let i = this.queue.length - 1; i >= 0; i--) {
			if (!this.position(this.queue[i].pid)) this.remove(i);
		}
		const line = this.queue[0];
		if (!line) return;
		const pos = this.position(line.pid);
		if (this.active) this.active.update(pos);
		else if (line.chunks.length) {
			const pcm = line.chunks.shift();
			const elapsed = (this.now() - line.received) / 1000;
			const delay = line.stream ? (line.started || line.last ? 0 : .25)
				: leadTime(pcm.length / 44100, !line.last, elapsed);
			line.started = true;
			this.active = this.sound.playSpeech(pcm, pos, () => {
				if (this.queue[0] !== line) return;
				this.active = null;
				if (line.last) this.remove(0);
				this.update();
			}, delay);
		}
		while (line.chunks.length) this.active.append(line.chunks.shift());
	}
}
