// Room text chat (#13): kept only in the room's memory, never in the run log or storage.
import { CHAT, CHAT_CID, sanitizeChatText } from '../public/shared/chat.js';

export class Chat {
	constructor(now = Date.now) {
		this.now = now;
		this.log = [];
		this.nextId = 1;
		this.rates = new Map(); // pid -> {tokens, at}
		this.seen = new Map(); // pid -> Map(cid -> message), insertion-ordered
	}

	// Author pid and name come from the room, never from the message.
	// #139: wear — the author's title and sign from «Лавка Свечника» at the moment of writing (catalog ids, sanitized by the room).
	accept(pid, name, value, cid, wear = null, hero = null) {
		if (typeof cid !== 'string' || !CHAT_CID.test(cid)) return { error: 'Ошибка отправки', cid: null };
		const known = this.seen.get(pid)?.get(cid);
		if (known) return { message: known, duplicate: true };
		const text = sanitizeChatText(value);
		if (!text) return { error: 'Пустое сообщение', cid };
		const now = this.now();
		const rate = this.rates.get(pid) ?? { tokens: CHAT.burst, at: now };
		rate.tokens = Math.min(CHAT.burst, rate.tokens + (now - rate.at) / CHAT.refillMs);
		rate.at = now;
		this.rates.set(pid, rate);
		if (rate.tokens < 1) return { error: 'Слишком часто', cid };
		rate.tokens -= 1;
		const message = { id: this.nextId++, pid, name, text, at: now, cid };
		if (hero) message.hero = hero;
		if (wear?.sign) message.sign = wear.sign;
		if (wear?.title) message.title = wear.title;
		for (const slot of ['sign', 'title']) {
			if (message[slot] && wear.facets?.[slot]) (message.facets ??= {})[slot] = wear.facets[slot];
		}
		this.log.push(message);
		if (this.log.length > CHAT.history) this.log.splice(0, this.log.length - CHAT.history);
		let seen = this.seen.get(pid);
		if (!seen) this.seen.set(pid, seen = new Map());
		seen.set(cid, message);
		if (seen.size > CHAT.dedupe) seen.delete(seen.keys().next().value);
		return { message };
	}

	// #138: a line from the game itself (pid 0, no rate limit): opened hats on the results.
	system(value, circle = false) {
		// Only the server-generated line with up to eight named rewards can exceed the user limit.
		const text = sanitizeChatText(value, circle ? 800 : CHAT.textMax);
		if (!text) return null;
		const message = { id: this.nextId++, pid: 0, name: 'Ночь', text, at: this.now(), cid: null, sys: true };
		this.log.push(message);
		if (this.log.length > CHAT.history) this.log.splice(0, this.log.length - CHAT.history);
		return message;
	}

	snapshot() {
		return this.log.slice();
	}
}
