import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import { setTimeout as pause } from 'node:timers/promises';
import WebSocket from 'ws';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { PROTO } from './snapshot-codec.js';

const hook = registerHooks({resolve(id,context,next) {
	return next(id.startsWith('/shared/') ? new URL('../public'+id,import.meta.url).href : id,context);
}});
const { Game } = await import('../public/js/game.js');
const { Net } = await import('../public/js/net.js');
hook.deregister();
const path = name => fileURLToPath(new URL(name,import.meta.url));

async function until(read) {
	for (let i=0; i<200; i++) {
		const value = await read();
		if (value) return value;
		await pause(5);
	}
	assert.fail('Истекло время ожидания сетевого события');
}
async function server(t) {
	const dir = mkdtempSync(join(tmpdir(),'horde-boss-items-'));
	const child = fork(path('./server.js'),[],{
		execArgv:['--import',path('../../pm/test-runtime.mjs'),'--import',path('./test-support/boss-items-network.mjs')],
		env:{...process.env,VIBE_APP_KEY:'',HORDE_RUNS_DIR:dir,HORDE_SMITHY:'1',HORDE_FORGE_ITEMS:'1',HORDE_FORGE_LEVELS:'1'},
		stdio:['ignore','ignore','inherit','ipc'],
	});
	const closed = once(child,'exit'), connections = [];
	t.after(async () => {
		try { for (const close of connections) await close(); }
		finally { child.kill(); await closed; rmSync(dir,{recursive:true,force:true}); }
	});
	const {port} = await Promise.race([once(child,'message').then(([m])=>m),closed.then(()=>assert.fail('Сервер завершился'))]);
	return {
		origin:'http://127.0.0.1:'+port, connections,
		async inspect(command = {}) {
			const reply = once(child,'message');
			child.send(command);
			return (await reply)[0];
		},
	};
}

async function connect(srv, kind, delay, session, attempt=1) {
	const {origin} = srv;
	const nativeFetch = globalThis.fetch;
	const {sid,tab} = session ?? await (await nativeFetch(origin+'/api/session')).json();
	const net = Object.assign(Object.create(Net.prototype),{
		sid,tab,attempt,transport:kind,connected:true,outbox:[],handlers:new Map(),snapDec:new SnapshotDecoder(),
	});
	const game = new Game(net);
	const received = [];
	function accept(raw) {
		for (const m of [JSON.parse(raw)].flat()) {
			received.push(m);
			if (kind==='WS' && m.t==='dash' && delay) {
				if (delay !== Infinity) setTimeout(()=>net.dispatch(m),delay);
			} else net.dispatch(m);
		}
	}
	net.on('welcome', m=>{game.me=m.pid;});
	net.on('start', m=>game.begin(m));
	net.on('s', s=>game.onSnapshot(s));
	net.on('dash', m=>game.acceptDash(m));
	net.on('dash-hold', m=>game.confirmDashHold(m));
	const query = new URLSearchParams({sid,tab,stream:attempt,v:PROTO});
	let close;
	if (kind==='WS') {
		net.ws = new WebSocket(origin.replace('http:','ws:')+'/ws?'+query);
		net.ws.on('message',data=>accept(data.toString()));
		const closed = once(net.ws,'close');
		close = async () => { net.ws.terminate(); await closed; };
		await once(net.ws,'open');
	} else {
		globalThis.fetch = async (url,opts) => {
			const response = await nativeFetch(new URL(url,origin),opts);
			if (JSON.parse(opts.body).t === 'dash' && delay) {
				// Команда уже доставлена. Только её HTTP-ответ задержан или утрачен.
				if (delay === Infinity) await new Promise((_,reject) => {
					if (opts.signal.aborted) reject(opts.signal.reason);
					else opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true});
				});
				else await pause(delay);
			}
			return response;
		};
		const abort = new AbortController();
		const response = await nativeFetch(origin+'/api/events?'+query,{signal:abort.signal});
		const reading = (async () => {
			let data = '';
			try {
				for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
					data += chunk;
					const events = data.split('\n\n');
					data = events.pop();
					for (const event of events) if (event.startsWith('data: ')) accept(event.slice(6));
				}
			} catch (error) { if (!abort.signal.aborted) throw error; }
		})();
		close = async () => { globalThis.fetch = nativeFetch; abort.abort(); await reading; };
	}
	let open = true;
	const disconnect = async () => {
		if (!open) return;
		open = net.connected = false;
		net.cancelPosts();
		await close();
	};
	srv.connections.push(disconnect);
	await until(()=>received.find(m=>m.t==='welcome'));
	if (!session) {
		net.send({t:'create',hero:'knight'});
		await until(()=>received.find(m=>m.t==='lobby'));
		net.send({t:'start'});
	} else {
		await until(()=>received.find(m=>m.t==='start'));
		await srv.inspect();
	}
	await until(()=>game.latest()?.bossItems?.[game.me]);
	return {game,net,received,sid,tab,disconnect};
}

for (const kind of ['WS','SSE']) {
	for (const delay of [0,100,430,Infinity]) for (const held of [false,true]) {
		test(kind+' — '+(held?'удержание':'отпускание через 25 мс')+', ответ '+delay, async t => {
			const srv = await server(t);
			const {game} = await connect(srv,kind,delay);
			assert.ok(game.requestDash({dashSource:'key',vector:()=>({x:1,y:0})}));
			const release = held ? null : pause(25).then(()=>game.releaseDash());
			await until(async ()=>(await srv.inspect()).request===1);
			assert.equal((await srv.inspect({ticks:1})).x,40,'первый такт обычного рывка');
			await release;
			await pause(145);
			await srv.inspect({ticks:4});
			if (held) await until(async ()=>(await srv.inspect()).ready.rope);
			else if (Number.isFinite(delay)) await pause(delay);
			const end = await srv.inspect({ticks:20});
			assert.equal(end.x,held ? 570 : 180);
			assert.equal(!!end.ready.rope,held);
			game.releaseDash();
		});
	}
	test(kind+' — Свеча в первом ключе после обрыва и управление прежним духом',async t=>{
		const srv = await server(t);
		const first = await connect(srv,kind,0);
		const {spirit} = await srv.inspect({fall:true});
		const steer = c=>c.net.send({t:'spirit',run:c.game.mobilityRun,start:spirit.start,x:1,y:0});
		steer(first);
		await until(async ()=>(await srv.inspect()).spirit.dx===1);
		const before = await srv.inspect({ticks:5});
		await first.disconnect();
		await until(async ()=>(await srv.inspect()).offline);
		await srv.inspect({ticks:4});
		const next = await connect(srv,kind,0,first,2);
		const key = next.received.find(m=>m.t==='s' && m.K===1);
		assert.deepEqual(key.bossItems[next.game.me].spirit,{x:before.spirit.x,y:before.spirit.y,start:spirit.start});
		assert.equal(key.bossItems[next.game.me].ready.candle,before.ready.candle);
		steer(next);
		await until(async ()=>(await srv.inspect()).spirit.dx===1);
		assert.ok((await srv.inspect({ticks:1})).spirit.x > before.spirit.x);
	});
}
