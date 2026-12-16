import { Server } from 'node:http';

// Test-process only: route every platform call to the isolated HTTP fixture, never the real API.
const platform = process.env.HORDE_TEST_PLATFORM_URL;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(platform ?? '')) throw new Error('Local platform fixture required');
const originalFetch = globalThis.fetch;
globalThis.fetch = (url, options) => originalFetch(String(url).startsWith('https://vibecode.bitrix24.tech/v1/')
	? String(url).replace('https://vibecode.bitrix24.tech', platform) : url, options);

// server.js treats PORT=0 as the default port. Override only its HTTP bind in this child.
const listen = Server.prototype.listen;
Server.prototype.listen = function (_port, callback) {
	Server.prototype.listen = listen;
	this.once('listening', () => process.send({ t: 'test-server-ready', port: this.address().port }));
	return listen.call(this, 0, '127.0.0.1', callback);
};

// IPC clock control belongs only to this test preload; production never imports it.
const realNow = Date.now;
let clockOffset = 0, frozenNow = null;
process.on('message', (message) => {
	if (message?.t === 'freeze-test-clock' && Number.isSafeInteger(message.now)) frozenNow = message.now;
	else if (message?.t === 'advance-test-clock' && Number.isSafeInteger(message.ms) && message.ms >= 0) {
		if (frozenNow === null) clockOffset += message.ms; else frozenNow += message.ms;
	} else return;
	Date.now = () => frozenNow ?? realNow() + clockOffset;
	process.send?.({ t: 'test-clock-advanced' });
});
