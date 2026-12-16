// The server supplies the hero at send time. Do not infer it from the current lobby.
export const profiles = {
	knight: ['M2', 1], witch: ['F1', 1.12], ranger: ['M3', 1.01], herald: ['M1', 1.02],
	smith: ['M5', .94], stormcaller: ['F4', 1.14], alchemist: ['M4', 1.13], spearmaiden: ['F5', 1],
};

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

// One active source, one synthesized chunk ahead. Never send a backlog to the worker.
export class Speech {
	constructor(sound, game, screen, status = () => {}) {
		this.sound = sound;
		this.game = game;
		this.screen = screen;
		this.status = status;
		this.queue = [];
	}

	start(worker) {
		this.stop();
		this.worker = worker;
		worker.onerror = () => { if (worker === this.worker) this.fail(); };
		worker.onmessage = ({ data }) => {
			if (worker !== this.worker) return;
			if (data.error) return this.fail(data.error);
			if (data.ready) {
				this.ready = true;
				this.status('Голоса готовы');
			} else if (data.progress != null) {
				this.status('Загрузка ' + data.progress + '% · снять флажок для отмены');
			} else {
				if (this.job === this.queue[0]) this.job.pcm = data.pcm;
				this.job = null;
				this.update();
			}
		};
	}

	fail(reason = 'ошибка синтеза') {
		this.stop();
		this.status('Локальные голоса недоступны · ' + reason, true);
	}

	stop() {
		this.clear();
		this.worker?.terminate();
		this.worker = this.job = null;
		this.ready = false;
	}

	clear() {
		this.queue.length = 0;
		this.active?.stop();
		this.active = null;
	}

	position(pid) {
		const g = this.game;
		if (this.screen() === 'lobby' || pid === g.me) return { vol: 1, pan: 0 };
		if (g.view && !g.view.b?.pMap.has(g.me)) return null;
		if (g.isDirector?.() || !Number.isFinite(g.local?.x) || !Number.isFinite(g.local?.y)) return null;
		const pt = g.playerPos(pid, {});
		if (!Number.isFinite(pt?.x) || !Number.isFinite(pt?.y)) return null;
		const pos = this.sound.spatial(g, pt.x, pt.y);
		return pos.vol > 0 ? pos : null;
	}

	receive({ pid, hero, text }) {
		this.update();
		const screen = this.screen();
		if (!this.ready || !this.sound.ready() || (screen !== 'game' && screen !== 'lobby')) return;
		if (this.queue.length >= 8 || !Object.hasOwn(profiles, hero) || !this.position(pid)) return;
		this.queue.push({ screen, pid, hero, received: performance.now(), parts: splitSpeech(text) });
		this.update();
	}

	update() {
		if (!this.queue.length) return;
		if (!this.sound.ready() || this.queue[0].screen !== this.screen()) return this.clear();
		// Once outside the radius a line is gone, including while waiting for an earlier speaker.
		for (let i = this.queue.length - 1; i >= 0; i--) {
			if (this.position(this.queue[i].pid)) continue;
			this.queue.splice(i, 1);
			if (!i) {
				this.active?.stop();
				this.active = null;
			}
		}
		const line = this.queue[0];
		if (!line) return;
		const pos = this.position(line.pid);
		if (this.active) this.active.update(pos);
		else if (line.pcm) {
			const elapsed = (performance.now() - line.received) / 1000;
			const delay = leadTime(line.pcm.length / 44100, line.parts.length, elapsed);
			this.active = this.sound.playSpeech(line.pcm, pos, () => {
				if (this.queue[0] !== line) return;
				this.active = null;
				if (!line.parts.length && !line.pcm && this.job !== line) this.queue.shift();
				this.update();
			}, delay);
			line.pcm = null;
		}
		if (!this.job && !line.pcm && line.parts.length) {
			this.job = line;
			this.worker.postMessage({ hero: line.hero, text: line.parts.shift() });
		}
	}
}
