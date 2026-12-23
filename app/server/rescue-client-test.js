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

// No gesture on a recovery key after a missed success, no lingering gold after a missed break.
for (const missing of ['break', 'success', 'opening', 'middle']) {
	r.start();
	net.dispatch({ t: 'start' });
	const [hand, target] = r.heroes.values();
	r.time = r.finPlan.lord + 1;
	r.finaleLord([hand, target], r.bossAt.length - 1);
	r.downHero(target, 'test');
	hand.y = target.y;
	hand.x = target.x + 59;
	r.lordOpen(r.fin.lord, 'heart');
	sounds.length = 0;
	const lost = missing === 'opening' ? 1 : missing === 'middle' ? 6 : missing === 'break' ? 8 : 18;
	for (let i = 1; i < lost; i++) { send(); effects(); }
	if (missing === 'break') hand.x -= 200;
	send(true);
	net.keyAskedAt = -Infinity;
	send();
	assert.equal(game.rescueState(), null);
	r.handle(1, { t: 'kf' });
	const recovered = send();
	assert.equal(JSON.parse(recovered).K, 1);
	net.receive(recovered);
	effects();
	if (missing === 'middle' || missing === 'opening') assert.equal(game.rescueState().kind, 2);
	else assert.equal(game.rescueState(), null);
	assert.equal(sounds.filter(x => x === 'rhold').length, missing === 'opening' ? 0 : 1);
	assert.equal(sounds.includes('up'), false);
	assert.equal(hand.revives, missing === 'success' ? 1 : 0);
}

// A normal banner lasts 2700 ms. Both a fast ordinary revival and a rescue can finish first.
const { BannerQueue, midnightBanner } = await import('../public/shared/banner-queue.js');
const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const cases = main.slice(main.indexOf("case 'down':"), main.indexOf("case 'relic':", main.indexOf("case 'down':")));
const notify = new Function('kind', 'arg', 'state', 'ui', 'game', '$', main.match(/const fallText = .*?;/)[0] + 'switch(kind){' + cases + '}');
for (const up of [['up', 2], ['up', 2, 'rescue', 1, 54]]) {
	for (const priority of [false, true]) {
		let now = 0, visible = null;
		const q = new BannerQueue({ show: text => visible = text, hide: () => visible = null, now: () => now,
			later: () => 1, cancel() {} });
		const toasts = [];
		const ui = { banner: (...args) => q.push(...args), dropBanner: key => q.drop(key), toast: text => toasts.push(text) };
		game.onEvent = (kind, arg) => notify(kind, arg, { me: 2 }, ui, game, () => ({ children: [] }));
		if (priority) ui.banner(...midnightBanner(2.4, now));
		game.effect(['down', 2]);
		assert.equal(visible, priority ? 'Полночь! Бегите к свету' : 'Вы пали!');
		now = up.length === 2 ? 1500 : 1800;
		game.effect(['up', 1]);
		assert.ok(visible);
		game.effect(up);
		assert.deepEqual(toasts, ['Вас подняли!']);
		assert.equal(visible, priority ? 'Полночь! Бегите к свету' : null);
		assert.equal(q.queue.length, 0);
	}
}
{
	const pending = ['Отмашка', 'Мия на земле — помогите встать!', 'Ян на земле — помогите встать!'];
	const children = pending.map((textContent, i) => ({ textContent, fallen: [undefined, 2, 3][i], remove: () => pending.splice(pending.indexOf(textContent), 1) }));
	const ally = { isDirector: () => false, meta: () => ({ name: 'Мия' }) };
	notify('up', 2, { me: 1 }, {}, ally, () => ({ children }));
	assert.deepEqual(pending, ['Отмашка', 'Ян на земле — помогите встать!']);
}
