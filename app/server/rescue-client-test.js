import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Room } from './game.js';
import { Net } from '../public/js/net.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const source = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const net = Object.assign(Object.create(Net.prototype), {
	snapDec: new SnapshotDecoder(), keyAskedAt: -Infinity, handlers: new Map(),
});
const game = new Game(net), requested = [], sounds = [];
game.onEvent = () => {};
game.sound = { shot() {}, fx: e => sounds.push(e[0]) };
net.send = m => requested.push(m);
net.on('s', s => game.onSnapshot(s));
net.on('start', () => game.reset());
let wire;
const r = new Room('KEY', (pid, msg, json) => { if (pid === 1 && json) wire = json; });
r.addPlayer(1, 'One', 'ranger');
r.addPlayer(2, 'Two', 'witch');
r.start();
const [a, b] = r.heroes.values();
r.time = r.finPlan.lord + 1;
r.finaleLord([a, b], r.bossAt.length - 1);
r.downHero(b, 'test');
a.x = b.x + 85;
a.y = b.y;
r.lordOpen(r.fin.lord, 'heart');
function send(drop = false) {
	for (let i = 0; i < 3; i++) {
		r.tickNo++;
		r.time += 1 / 30;
		r.updateRevive(1 / 30);
	}
	r.snapshot();
	if (!drop) net.receive(wire);
	return wire;
}
function effects() {
	game.view.tm = r.time + 0.1;
	game.applyEffects();
}
const invite = send();
assert.equal(game.rescueState().kind, 1);
a.x = b.x + 55;
send(true);
send();
assert.equal(game.rescueState(), null);
assert.equal(requested.at(-1).t, 'kf');
r.needKey.add(1);
const key = send();
assert.equal(game.rescueState().kind, 2);
assert.equal(game.latest().rs[5], 9);
net.receive(key);
effects();
assert.equal(sounds.includes('rhold'), false);
for (let i = 0; i < 15; i++) { send(); effects(); }
assert.equal(game.rescueState().kind, 3);
net.receive(wire);
net.receive(key);
net.receive(invite);
effects();
assert.deepEqual(game.latest().rs, [3]);
assert.equal(sounds.filter(x => x === 'up').length, 1);
assert.equal(a.revives, 1);
net.dispatch({ t: 'start' });
net.receive(invite);
assert.equal(game.rescueState().kind, 1);
game.onSnapshot({ tm: r.time + 1, rs: [2, 1, -3, 5, 2, 12] });
assert.equal(game.rescueState(), null);
