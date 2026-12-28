// Только для дочернего процесса теста. Часы и сеть остаются настоящими.
// Даём тесту выбрать порядок двух обработчиков: «Я готов» и смены вкладки.
import { IncomingMessage } from 'node:http';
import WebSocket from 'ws';

let deliver;
let armed = true;
function hold(callback) {
	if (deliver) throw new Error('Предыдущая команда ещё ожидает доставки');
	deliver = callback;
	process.send('ready-held');
}
process.on('message', message => {
	if (message === 'arm-ready') {
		armed = true;
		process.send('ready-armed');
		return;
	}
	if (message !== 'deliver-ready') return;
	const callback = deliver;
	deliver = null;
	callback();
	process.send('ready-delivered');
});

function hasReady(body) {
	return [JSON.parse(body)].flat().some(message => message?.t === 'ready');
}

const wsOn = WebSocket.prototype.on;
WebSocket.prototype.on = function (event, callback) {
	if (event !== 'message') return wsOn.call(this, event, callback);
	return wsOn.call(this, event, (data, binary) => {
		if (armed && !binary && hasReady(data)) {
			armed = false;
			hold(() => callback.call(this, data, binary));
		} else callback.call(this, data, binary);
	});
};

const httpOn = IncomingMessage.prototype.on;
IncomingMessage.prototype.on = function (event, callback) {
	if (event !== 'end' || !armed || !this.url?.startsWith('/api/send?')) return httpOn.call(this, event, callback);
	const chunks = [];
	httpOn.call(this, 'data', chunk => chunks.push(chunk));
	return httpOn.call(this, event, () => {
		if (armed && hasReady(Buffer.concat(chunks))) {
			armed = false;
			hold(() => callback.call(this));
		} else callback.call(this);
	});
};
