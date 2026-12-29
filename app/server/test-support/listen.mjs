// server.js заменяет PORT=0 на 3000. В дочернем процессе порт выбирает ОС.
import { Server } from 'node:http';

const listen = Server.prototype.listen;
Server.prototype.listen = function (_port, callback) {
	Server.prototype.listen = listen;
	this.once('listening', () => process.send({ t: 'test-server-ready', port: this.address().port }));
	return listen.call(this, 0, '127.0.0.1', callback);
};
