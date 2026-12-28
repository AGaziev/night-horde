// #536. Один сигнал рога для трёх героев, включая двух союзников по разные стороны границы.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { RELICS, RELIC_HORN } from '../public/shared/content.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { Room } from './game.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
hooks.deregister();
const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const bindEvents = new Function('game', 'state', 'ui', 'RELICS', 'RELIC_HORN',
	main.slice(main.indexOf('game.onEvent ='), main.indexOf('\nfunction pick(')));

function notices(pid, effect) {
	const game = new Game({});
	game.me = pid;
	game.players.set(1, { name: 'Союзник' });
	const texts = [];
	bindEvents(game, { me: pid }, { toast: text => texts.push(text) }, RELICS, RELIC_HORN);
	game.effect(effect);
	return texts;
}

test('Боевой рог сообщает каждому результат применения на границе 340/341', () => {
	const observed = new Map();
	const room = new Room('HORN', (pid, msg, json) => {
		if (msg.t !== 's') return;
		const snap = new SnapshotDecoder().decode(JSON.parse(json));
		const horn = snap.fx.find(ev => ev[0] === 'horn');
		if (horn) observed.set(pid, notices(pid, horn));
	});
	for (const pid of [1, 2, 3]) room.addPlayer(pid, String(pid), 'ranger');
	room.start();
	const [owner, near, far] = room.heroes.values();
	owner.x = owner.y = near.y = far.y = 0;
	near.x = 340;
	far.x = 341;
	assert.ok(room.takeRelic(owner, 'horn'));
	room.handle(owner.pid, { t: 'use' });
	assert.equal(near.hornT, room.time + 5);
	assert.equal(far.hornT, 0);
	// Между применением и снимком союзники успевают поменяться местами.
	[near.x, far.x] = [far.x, near.x];
	room.snapshot();
	assert.deepEqual(observed.get(far.pid), ['Союзник: 📯 Боевой рог — вы не получили усиление']);
	assert.deepEqual(observed.get(near.pid), ['Союзник: 📯 Боевой рог — ваш урон +15% на 5 с']);
	assert.deepEqual(observed.get(owner.pid), ['📯 Боевой рог — ваш урон +15% на 5 с']);
});

test('Старое событие без списка получателей сообщает только о применении рога', () => {
	assert.deepEqual(notices(2, ['horn', 1, 0, 0, 340, 5]), ['Союзник: 📯 Боевой рог']);
});
