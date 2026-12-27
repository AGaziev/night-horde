// Loaded by pm/evo687/steps.mjs: the fight of server-scene.mjs on a clock that is moved by hand, one tick per message.
import path from 'node:path';
import { createRequire } from 'node:module';
const realNow = performance.now.bind(performance), realDate = Date.now, every = globalThis.setInterval;
let frozen = null, base = 0, loop = null, sent = 0, got = 0;
performance.now = () => frozen ?? realNow();
Date.now = () => (frozen === null ? realDate() : Math.round(base + frozen));
globalThis.setInterval = (fn, ms, ...rest) => {
	if (loop || Math.abs(ms - 1000 / 30) > .01) return every(fn, ms, ...rest);
	loop = fn;
	return every(() => { if (frozen === null) fn(); }, ms);
};
const { WebSocket } = createRequire(path.join(process.cwd(), 'package.json'))('ws');
const send = WebSocket.prototype.send, emit = WebSocket.prototype.emit;
WebSocket.prototype.send = function (...a) { sent++; return send.apply(this, a); };
WebSocket.prototype.emit = function (type, ...a) { const r = emit.call(this, type, ...a); if (type === 'message') got++; return r; };
await import('./server-scene.mjs');
process.on('message', m => {
	if (m.freeze) { frozen = realNow(); base = realDate() - frozen; }
	if (m.tick) { frozen += m.tick; loop(); }
	process.send({ id: m.id, sent, got });
});
