import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const runtime = new URL('../../../pm/test-runtime.mjs', import.meta.url);
const listen = new URL('./listen.mjs', import.meta.url);
const server = fileURLToPath(new URL('../server.js', import.meta.url));

export function startTestServer(env, preloads = []) {
	const args = [runtime, listen, ...preloads].flatMap(file => ['--import', String(file)]);
	const child = spawn(process.execPath, [...args, server], { env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
	let log = '';
	child.stdout.setEncoding('utf8').on('data', chunk => { log += chunk; });
	child.stderr.setEncoding('utf8').on('data', chunk => { log += chunk; });
	const closed = new Promise(resolve => child.once('close', resolve));
	const { promise, resolve, reject } = Promise.withResolvers();
	const fail = reason => reject(new Error(`Тестовый сервер: ${reason}\n${log}`));
	const onClose = (code, signal) => fail(`завершился до готовности (${signal ?? 'код ' + code})`);
	const onError = error => fail(error.message);
	const onMessage = message => {
		if (message?.t !== 'test-server-ready') return;
		if (Number.isInteger(message.port) && message.port > 0 && message.port <= 65535) resolve(message);
		else fail('неверный порт ' + message.port);
	};
	const timer = setTimeout(() => fail('нет события listening за 10 секунд'), 10_000);
	child.once('close', onClose); // После закрытия stdout и stderr в ошибку попадут последние строки.
	child.once('error', onError);
	child.on('message', onMessage);
	const ready = promise.finally(() => {
		clearTimeout(timer);
		child.off('close', onClose);
		child.off('error', onError);
		child.off('message', onMessage);
	});
	return { child, closed, ready, output: () => log };
}
