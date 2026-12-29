// Transport layer: WebSocket first, SSE + POST fallback, reconnect with the same sid.
import { PROTO, LIVING_PROTOCOL, SnapshotDecoder } from './snapshot-codec.js';

const SID_KEY = 'nh.sid';
const WS_OPEN_TIMEOUT = 3000;
const POST_TIMEOUT = 3000;
const KEY_REQUEST_MS = 300;
const RELOAD_KEY = 'nh.protoReload';
const RELOAD_GUARD_MS = 60_000;
// #145: a half-open connection fires no close event. With a ping unanswered this long the client reconnects itself.
const STALL_MS = 10_000;
// При heartbeat раз в 2 с здесь помещаются все RTT до серверного предела в 60 с.
const MAX_PENDING_PINGS = 31;

function readSid() {
	try { return sessionStorage.getItem(SID_KEY); } catch { return null; }
}
function writeSid(sid) {
	try {
		if (sid) sessionStorage.setItem(SID_KEY, sid);
		else sessionStorage.removeItem(SID_KEY);
	} catch { /* storage unavailable */ }
}

function connectionQuery({ sid, tab }, stream) {
	const query = `sid=${encodeURIComponent(sid)}&tab=${tab}`;
	return stream === undefined ? query : `${query}&stream=${stream}`;
}

async function postMessages(net, attempt, batch, signal) {
	const res = await fetch(`/api/send?${connectionQuery(net, attempt)}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(batch.length === 1 ? batch[0] : batch),
		signal,
	});
	if (!res.ok) throw new Error('HTTP ' + res.status);
	await res.text();
}

export class Net {
	constructor() {
		this.sid = readSid();
		this.tab = 0;
		this.name = '';
		this.invites = false;
		this.portal = true;
		this.transport = null; // 'WS' | 'SSE'
		this.forceSse = new URLSearchParams(location.search).get('transport') === 'sse';
		this.connected = false;
		this.ping = null;
		this.sentPings = new Map();
		this.pendingRtt = null;
		this.serverClock = null;
		this.handlers = new Map();
		this.ws = null;
		this.es = null;
		this.outbox = [];
		this.posting = null;
		this.failedAttempts = 0;
		this.reconnectTimer = 0;
		this.attempt = 0;
		this.snapDec = new SnapshotDecoder();
		this.keyAskedAt = -Infinity;
		this.unansweredSince = null; // when the oldest ping still waiting for any reply was sent
		// #328: pings sent while the previous one still had no pong; reported to the server's run log with the RTT.
		this.awaitingPong = false;
		this.missedPings = 0;
		setInterval(() => this.heartbeat(), 2000);
	}

	on(type, fn) {
		if (!this.handlers.has(type)) this.handlers.set(type, []);
		this.handlers.get(type).push(fn);
	}

	emit(type, msg) {
		const list = this.handlers.get(type);
		if (list) for (const fn of list) fn(msg);
	}

	async start() {
		await this.newSession();
		this.connect();
	}

	async newSession() {
		for (;;) {
			try {
				const q = this.sid ? '?sid=' + encodeURIComponent(this.sid) : '';
				const res = await fetch('/api/session' + q, { cache: 'no-store' });
				if (!res.ok) throw new Error('HTTP ' + res.status);
				const data = await res.json();
				this.sid = data.sid;
				this.tab = data.tab ?? 0;
				this.name = data.name || '';
				this.invites = data.invites === true;
				this.portal = data.portal !== false;
				writeSid(this.sid);
				return;
			} catch {
				this.emit('status', { connected: false });
				await new Promise((r) => setTimeout(r, 1500));
			}
		}
	}

	connect() {
		this.cancelPosts();
		clearTimeout(this.reconnectTimer);
		const id = ++this.attempt;
		if (this.forceSse) this.connectSse(id);
		else this.connectWs(id);
	}

	transportQuery(stream) {
		return `${connectionQuery(this, stream)}&v=${PROTO}&living=${LIVING_PROTOCOL}&kit=1&gp=1`;
	}

	connectWs(id) {
		const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
		let ws;
		try {
			ws = new WebSocket(`${proto}//${location.host}/ws?${this.transportQuery()}`);
		} catch {
			this.fallbackToSse(id);
			return;
		}
		this.ws = ws;
		let opened = false;
		let gotMessage = false;
		const timer = setTimeout(() => {
			if (!opened) {
				ws.onclose = null;
				try { ws.close(); } catch { /* ignore */ }
				this.fallbackToSse(id);
			}
		}, WS_OPEN_TIMEOUT);

		ws.onopen = () => { opened = true; };
		ws.onmessage = (ev) => {
			if (id !== this.attempt) return;
			if (!gotMessage) {
				gotMessage = true;
				this.onConnected('WS');
			}
			this.receive(ev.data);
		};
		ws.onclose = (ev) => {
			clearTimeout(timer);
			if (id !== this.attempt) return;
			this.ws = null;
			if (ev.code === 4000) return this.onReplaced();
			if (ev.code === 4001) {
				this.resetSession();
				return;
			}
			if (!gotMessage && this.transport !== 'WS') {
				this.fallbackToSse(id);
				return;
			}
			this.onDisconnected(gotMessage);
		};
		ws.onerror = () => { /* onclose follows */ };
	}

	fallbackToSse(id) {
		if (id !== this.attempt) return;
		this.forceSse = true;
		this.ws = null;
		this.connectSse(++this.attempt);
	}

	connectSse(id) {
		const es = new EventSource(`/api/events?${this.transportQuery(id)}`);
		this.es = es;
		let gotMessage = false;
		es.onmessage = (ev) => {
			if (id !== this.attempt) return;
			if (!gotMessage) {
				gotMessage = true;
				this.onConnected('SSE');
			}
			this.receive(ev.data);
		};
		es.addEventListener('replaced', () => {
			if (id === this.attempt) this.onReplaced();
		});
		es.onerror = () => {
			if (id !== this.attempt) return;
			es.close();
			this.es = null;
			this.onDisconnected(gotMessage);
		};
	}

	// Any message proves the connection alive (see receive). A ping with no reply for STALL_MS means a dead
	// connection the browser has not noticed: drop it and reconnect with the same sid, the server resyncs the run.
	heartbeat() {
		if (!this.connected) return;
		const now = performance.now();
		if (this.unansweredSince !== null && now - this.unansweredSince > STALL_MS) {
			this.dropStalled();
			return;
		}
		if (this.pausedKeySq > this.snapDec.sq) this.askForKey();
		this.unansweredSince ??= now;
		if (this.awaitingPong) this.missedPings = Math.min(100, this.missedPings + 1);
		this.awaitingPong = true;
		const c = performance.timeOrigin + now;
		if (this.sentPings.size >= MAX_PENDING_PINGS) this.sentPings.delete(this.sentPings.keys().next().value);
		this.sentPings.set(c, now);
		this.send({ t: 'ping', c, late: this.missedPings, rttAt: null, ...this.pendingRtt });
		this.pendingRtt = null;
	}

	dropStalled() {
		const ws = this.ws, es = this.es;
		this.ws = null;
		this.es = null;
		this.attempt++; // late events of the dead connection are ignored
		try { ws?.close(); } catch { /* ignore */ }
		es?.close();
		this.onDisconnected(true);
	}

	onConnected(transport) {
		this.sentPings.clear();
		this.unansweredSince = null;
		this.pendingRtt = null;
		this.serverClock = null;
		this.awaitingPong = false;
		this.missedPings = 0;
		this.resetSnapshots();
		this.transport = transport;
		this.connected = true;
		this.failedAttempts = 0;
		this.emit('status', { connected: true, transport });
	}

	onReplaced() {
		clearTimeout(this.reconnectTimer);
		this.attempt++;
		this.es?.close();
		this.es = null;
		this.connected = false;
		this.cancelPosts();
		this.emit('status', { connected: false, transport: this.transport, replaced: true });
	}

	onDisconnected(hadMessages) {
		this.connected = false;
		this.cancelPosts();
		this.emit('status', { connected: false, transport: this.transport });
		if (!hadMessages) this.failedAttempts++;
		// Several silent failures in a row usually mean the server forgot our sid.
		if (this.failedAttempts >= 3) {
			this.resetSession();
			return;
		}
		const delay = Math.min(4000, 500 + this.failedAttempts * 700);
		this.reconnectTimer = setTimeout(() => this.connect(), delay);
	}

	async resetSession() {
		this.connected = false;
		this.cancelPosts();
		this.emit('status', { connected: false, transport: this.transport });
		this.failedAttempts = 0;
		this.sid = null;
		writeSid(null);
		await this.newSession();
		this.connect();
	}

	// #724: the server kept this player's place in a run under the sid of a closed tab: go on with that sid.
	resume(sid, tab) {
		const { ws, es } = this;
		this.ws = this.es = null;
		this.connected = false;
		this.sid = sid;
		this.tab = tab ?? 0;
		writeSid(sid);
		this.connect(); // a new attempt: late events of the old connection are ignored
		try { ws?.close(); } catch { /* ignore */ }
		es?.close();
	}

	receive(raw) {
		this.unansweredSince = null;
		let msg;
		try { msg = JSON.parse(raw); } catch { return; }
		if (!msg || typeof msg !== 'object') return;
		if (Array.isArray(msg)) {
			for (const m of msg) this.dispatch(m);
		} else {
			this.dispatch(msg);
		}
	}

	dispatch(msg) {
		if (!msg || !msg.t) return;
		if (msg.t === 's') {
			this.onSnapshot(msg);
			return;
		}
		if (msg.t === 'resume') return this.resume(msg.sid, msg.tab);
		if (msg.t === 'start') this.resetSnapshots();
		if (msg.t === 'pause') {
			this.pausedKeySq = msg.on ? msg.keySq ?? -1 : -1;
			if (this.pausedKeySq > this.snapDec.sq) this.askForKey();
		}
		if (msg.t === 'welcome') {
			if (Number.isFinite(msg.at)) this.serverClock = { at: msg.at, received: performance.now() };
			this.incompatible = msg.v !== PROTO;
			if (this.incompatible && this.reloadForUpdate()) return;
		}
		if (msg.t === 'pong') {
			const sent = this.sentPings.get(msg.c);
			if (!this.sentPings.delete(msg.c)) return;
			const received = performance.now();
			this.ping = Math.round(received - sent);
			// Отправка серверного сообщения предшествует его получению. Обе оценки
			// датируют замер с запасом на доставку welcome или pong до клиента.
			let at = Number.isFinite(msg.at) ? msg.at : null;
			if (this.serverClock) {
				const elapsed = received - this.serverClock.received;
				if (elapsed <= STALL_MS) at = Math.max(at ?? 0, this.serverClock.at + elapsed);
			}
			this.pendingRtt = { rtt: this.ping, rttAt: at === null ? null : Math.floor(at) };
			if (Number.isFinite(msg.at)) this.serverClock = { at: msg.at, received };
			this.awaitingPong = false;
			this.missedPings = 0;
			this.emit('ping', this.ping);
			return;
		}
		this.emit(msg.t, msg);
	}

	// Snapshots are deltas against the previous one; after a gap only the events go on until a key arrives.
	resetSnapshots() {
		this.snapDec.reset();
		this.highSq = -1;
		this.pausedKeySq = -1;
		this.keyAskedAt = -Infinity;
	}

	askForKey() {
		const now = performance.now();
		if (now - this.keyAskedAt > KEY_REQUEST_MS) {
			this.keyAskedAt = now;
			this.send({ t: 'kf' });
		}
	}

	onSnapshot(msg) {
		// A late key must not restore a superseded window. A key for a missing base
		// may share the number of the last rejected delta.
		if (typeof msg.sq === 'number') {
			if (msg.sq <= this.snapDec.sq || msg.sq < this.highSq || (msg.sq === this.highSq && msg.K !== 1)) return;
			this.highSq = msg.sq;
		}
		let snap = null;
		try { snap = this.snapDec.decode(msg); } catch { this.snapDec.reset(); }
		if (snap) {
			this.emit('s', snap);
			return;
		}
		this.askForKey();
		let fx = [];
		try { fx = this.snapDec.events(msg); } catch { /* unreadable: skip */ }
		this.emit('s', { t: 's', gap: true, tm: msg.tm, gd: msg.gd, fx });
	}

	// The server speaks another protocol: this page is outdated. Reload once a minute at most.
	reloadForUpdate() {
		let last = 0;
		try { last = +sessionStorage.getItem(RELOAD_KEY) || 0; } catch { /* storage unavailable */ }
		if (Date.now() - last < RELOAD_GUARD_MS) return false;
		try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* storage unavailable */ }
		location.reload();
		return true;
	}

	send(msg) {
		if (this.incompatible && ['circle','wear','bundleAck','open','buyCase','swap'].includes(msg.t)) {
			this.emit('err', { shop: 'version', msg: 'Обновите страницу для доступа к Лавке' });
			return;
		}
		if (!this.connected) return;
		if (this.transport === 'WS' && this.ws && this.ws.readyState === 1) {
			this.ws.send(JSON.stringify(msg));
		} else if (this.transport === 'SSE') {
			// Запрос удержания пришёл с сервера: исходный рывок уже доставлен.
			// Подтверждение относится к одному рывку и не ждёт ответа на его POST.
			if (msg.t === 'dash-hold') {
				postMessages(this, this.attempt, [msg], AbortSignal.timeout(POST_TIMEOUT)).catch(() => {});
				return;
			}
			this.outbox.push(msg);
			if (!this.posting) queueMicrotask(() => this.flush());
		}
	}

	cancelQueued(msg) {
		const i = this.outbox.indexOf(msg);
		if (i >= 0) this.outbox.splice(i, 1);
	}

	// A timed-out dash must not remain behind an in-flight SSE position POST.
	cancelDash(run, request) {
		this.outbox = this.outbox.filter(m => m.t !== 'dash' || m.run !== run || m.request !== request);
	}

	cancelPosts() {
		const unsent = this.outbox.splice(0);
		this.posting?.controller.abort();
		this.posting = null;
		if (unsent.length) this.emit('send-error', { messages: unsent, unsent: true });
	}

	cancelHordeCommands() {
		this.outbox = this.outbox.filter((msg) => msg.t !== 'horde');
		if (this.posting?.batch.some((msg) => msg.t === 'horde')) {
			this.posting.controller.abort();
			this.posting = null;
			if (this.connected && this.outbox.length) queueMicrotask(() => this.flush());
		}
	}

	// Only HordeUI retries its immutable, sequenced commands. Other actions are never replayed here.
	// Chained POSTs keep their order, but a stalled response cannot hold the queue forever.
	// Keep menu/offer commands, but never replay unsent movement rejected by a pause.
	discardPositions() {
		this.outbox = this.outbox.filter((msg) => msg.t !== 'pos');
	}
	async flush() {
		if (!this.connected || this.posting || !this.outbox.length) return;
		const request = { controller: new AbortController(), batch: this.outbox.splice(0), attempt: this.attempt };
		this.posting = request;
		const timeout = setTimeout(() => request.controller.abort(), POST_TIMEOUT);
		try {
			await postMessages(this, request.attempt, request.batch, request.controller.signal);
		} catch {
			if (this.posting === request && request.attempt === this.attempt) this.emit('send-error', { messages: request.batch });
		} finally {
			clearTimeout(timeout);
			if (this.posting === request) {
				this.posting = null;
				if (this.connected && this.outbox.length) this.flush();
			}
		}
	}
}
