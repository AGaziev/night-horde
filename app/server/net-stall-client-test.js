// #145: a half-open connection (no close, no data) must not leave the client «connected» forever.
// The real net.js over a fake WebSocket/EventSource and a manual clock; the server answers every ping with pong.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { PROTO } from '../public/js/snapshot-codec.js';
const source = fs.readFileSync(new URL('../public/js/net.js', import.meta.url), 'utf8').replace("'./snapshot-codec.js'", JSON.stringify(new URL('../public/js/snapshot-codec.js', import.meta.url).href));

function env() {
	let clock = 0, timers = [], seq = 0, issuedTab = 0;
	const sockets = [], sources = [];
	const saved = { fetch: globalThis.fetch, now: performance.now, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, WebSocket: globalThis.WebSocket, EventSource: globalThis.EventSource, location: globalThis.location, sessionStorage: globalThis.sessionStorage };
	performance.now = () => clock;
	globalThis.setTimeout = (fn, ms = 0) => { const t = { fn, at: clock + ms, id: ++seq }; timers.push(t); return t; };
	globalThis.clearTimeout = (t) => { timers = timers.filter((x) => x !== t); };
	globalThis.setInterval = (fn, ms) => { const t = { fn, at: clock + ms, every: ms, id: ++seq }; timers.push(t); return t; };
	globalThis.location = { protocol: 'http:', host: 'test', search: '' };
	globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
	globalThis.fetch = async url => url.startsWith('/api/session')
		? Response.json({ sid: 'sid', tab: ++issuedTab })
		: new Response(null, { status: 204 });
	class FakeWs {
		constructor(url) {
			this.url = url; this.readyState = 0; this.sent = []; this.dead = false; this.closed = false; sockets.push(this);
			globalThis.setTimeout(() => { this.open(); this.deliver({ t: 'welcome', v: PROTO, pid: 1 }); }, 10);
		}
		open() { this.readyState = 1; this.onopen?.(); }
		send(text) {
			this.sent.push(JSON.parse(text));
			const m = JSON.parse(text);
			// A live server answers each ping after `lag` ms; a half-open socket swallows everything.
			if (m.t === 'ping' && !this.dead) globalThis.setTimeout(() => this.deliver({ t: 'pong', c: m.c }), this.lag ?? 20);
		}
		deliver(msg) { if (!this.dead && !this.closed) this.onmessage?.({ data: JSON.stringify(msg) }); }
		close() { this.closed = true; }
	}
	class FakeEs extends EventTarget {
		constructor(url) {
			super();
			this.url = url; this.closed = false; sources.push(this);
			globalThis.setTimeout(() => this.deliver({ t: 'welcome', v: PROTO, pid: 1 }), 10);
		}
		deliver(msg) { if (!this.closed) this.onmessage?.({ data: JSON.stringify(msg) }); }
		close() { this.closed = true; }
	}
	globalThis.WebSocket = FakeWs;
	globalThis.EventSource = FakeEs;
	const advance = (ms) => {
		const end = clock + ms;
		for (;;) {
			const due = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
			if (!due) break;
			clock = Math.max(clock, due.at);
			if (due.every) due.at += due.every; else timers = timers.filter((x) => x !== due);
			due.fn();
		}
		clock = end;
	};
	const restore = () => {
		performance.now = saved.now;
		Object.assign(globalThis, {
			fetch: saved.fetch, setTimeout: saved.setTimeout, clearTimeout: saved.clearTimeout, setInterval: saved.setInterval,
			WebSocket: saved.WebSocket, EventSource: saved.EventSource, location: saved.location, sessionStorage: saved.sessionStorage,
		});
	};
	// A background tab: the browser runs intervals once a minute.
	const throttle = () => { for (const t of timers) if (t.every) { t.every = 60_000; t.at = clock + 60_000; } };
	return { sockets, sources, advance, restore, throttle };
}

async function connected(e, { sse = false } = {}) {
	const { Net } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64') + '#' + Math.random());
	const net = new Net();
	const status = [];
	net.on('status', (s) => status.push(s.connected));
	net.forceSse = sse;
	await net.start();
	e.advance(20);
	assert.equal(net.connected, true);
	return { net, status };
}

test('a WebSocket that goes silent is dropped and reconnected with the same sid', async () => {
	const e = env();
	try {
		const { net, status } = await connected(e);
		e.advance(6000);
		assert.equal(e.sockets.length, 1, 'a live socket that answers pings stays');
		e.sockets[0].dead = true; // half-open: no close event, nothing arrives any more
		e.advance(30_000);
		assert.ok(e.sockets[0].closed, 'the dead socket is closed by the client');
		assert.ok(e.sockets.length >= 2, `a new socket was opened (${e.sockets.length})`);
		assert.ok(status.includes(false), 'the page is told the connection was lost');
		assert.match(e.sockets[1].url, /sid=sid/);
		assert.equal(net.connected, true, 'connected again');
		assert.equal(net.transport, 'WS', 'still over WebSocket');
		assert.equal(e.sockets.length, 2, 'one reconnect, not a loop');
		// A late event of the replaced socket changes nothing.
		e.sockets[0].onclose?.({ code: 1006 });
		assert.equal(net.connected, true);
	} finally { e.restore(); }
});

test('an EventSource that goes silent is dropped and reconnected', async () => {
	const e = env();
	try {
		const { net } = await connected(e, { sse: true });
		// SSE pings go by POST; the answer comes over the newest event stream unless it is dead.
		net.send = (m) => {
			const src = e.sources.at(-1);
			if (net.connected && m.t === 'ping' && !src.dead) setTimeout(() => src.deliver({ t: 'pong', c: m.c }), 20);
		};
		e.advance(6000);
		assert.equal(e.sources.length, 1);
		const dead = e.sources[0];
		dead.dead = true;
		dead.deliver = () => {};
		e.advance(30_000);
		assert.ok(dead.closed, 'the dead stream is closed');
		assert.equal(e.sources.length, 2, 'one new stream was opened');
		assert.equal(net.connected, true);
		assert.equal(net.transport, 'SSE');
	} finally { e.restore(); }
});

test('a slow but live connection and a throttled background tab keep their socket', async () => {
	const e = env();
	try {
		await connected(e);
		e.sockets[0].lag = 3000; // very high ping, still answering
		e.advance(60_000);
		assert.equal(e.sockets.length, 1, 'high ping is not a dead connection');
		assert.equal(e.sockets[0].closed, false);
		// A background tab runs the interval once a minute: the ping is answered right after it is sent.
		e.sockets[0].lag = 20;
		e.throttle();
		e.advance(5 * 60_000);
		assert.equal(e.sockets.length, 1, 'a throttled background tab is not a dead connection');
	} finally { e.restore(); }
});

// #328: each ping carries the last measured RTT and how many pings in a row went without a pong (for the run log).
test('pings report the measured RTT and the unanswered pings in a row', async () => {
	const e = env();
	try {
		await connected(e);
		const ws = e.sockets[0];
		e.advance(2000);
		assert.equal(ws.sent.filter((m) => m.t === 'ping')[0].rtt, undefined, 'no RTT before the first pong');
		ws.lag = 5000; // the server answers late: the next pings go out while the previous one waits
		e.advance(6000);
		const pings = ws.sent.filter((m) => m.t === 'ping');
		assert.equal(pings[1].rtt, 20, 'the RTT of the answered ping');
		assert.ok(pings.at(-1).late >= 2, `late pings counted: ${JSON.stringify(pings.map((m) => m.late))}`);
		ws.lag = 20;
		e.advance(10_000);
		const last = ws.sent.filter((m) => m.t === 'ping').at(-1);
		assert.equal(last.late, 0, 'a pong resets the count');
		assert.ok(Number.isInteger(last.rtt) && last.rtt >= 0, `integer RTT: ${last.rtt}`);
	} finally { e.restore(); }
});

for (const transport of ['WS', 'SSE']) {
	test(`#729: вытесненная вкладка прекращает попытки подключения по ${transport}`, async () => {
		const e = env();
		try {
			const sse = transport === 'SSE';
			const { net } = await connected(e, { sse });
			const statuses = [];
			net.on('status', status => statuses.push(status));
			const { net: next } = await connected(e, { sse });
			const [old, active] = sse ? e.sources : e.sockets;
			assert.equal(new URL(old.url, 'http://test').searchParams.get('tab'), '1');
			assert.equal(new URL(active.url, 'http://test').searchParams.get('tab'), '2');
			if (sse) {
				old.dispatchEvent(new Event('replaced'));
				old.onerror();
			} else {
				old.onclose({ code: 4000, reason: 'replaced' });
			}
			e.advance(1500);
			assert.equal(e.sources.length + e.sockets.length, 2, 'старая вкладка открыла третье соединение');
			assert.equal(net.connected, false);
			assert.equal(next.connected, true);
			assert.equal(statuses.at(-1)?.replaced, true);
			if (sse) assert.equal(old.closed, true, 'остановлена встроенная попытка EventSource');
		} finally { e.restore(); }
	});

	test(`#729: после обычного обрыва ${transport} вкладка возвращается с тем же sid`, async () => {
		const e = env();
		try {
			const sse = transport === 'SSE';
			const { net } = await connected(e, { sse });
			const connections = sse ? e.sources : e.sockets;
			if (sse) connections[0].onerror();
			else connections[0].onclose({ code: 1006 });
			e.advance(1500);
			assert.equal(net.connected, true);
			assert.equal(connections.length, 2);
			const first = new URL(connections[0].url, 'http://test');
			const next = new URL(connections[1].url, 'http://test');
			if (sse) {
				assert.notEqual(next.searchParams.get('stream'), first.searchParams.get('stream'));
				next.searchParams.delete('stream');
				first.searchParams.delete('stream');
			}
			assert.equal(next.href, first.href);
		} finally { e.restore(); }
	});
}

test('#729: команда готовности адресована потоку своей вкладки', async () => {
	const e = env();
	try {
		const { net } = await connected(e, { sse: true });
		const post = Promise.withResolvers();
		globalThis.fetch = async (url, options) => {
			post.resolve({ query: new URL(url, 'http://test').searchParams, body: JSON.parse(options.body) });
			return new Response(null, { status: 204 });
		};
		net.send({ t: 'ready', v: true });
		const { query, body } = await post.promise;
		const stream = new URL(e.sources[0].url, 'http://test').searchParams;
		assert.deepEqual(body, { t: 'ready', v: true });
		for (const key of ['sid', 'tab', 'stream']) {
			assert.ok(query.get(key), key);
			assert.equal(query.get(key), stream.get(key), key);
		}
	} finally { e.restore(); }
});
