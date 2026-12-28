import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { Room } from './game.js';
import { HERO_VERBS, modeOf } from '../public/shared/content.js';
import { DEFAULT_MAP, MAPS } from '../public/shared/maps.js';
import { HORDE_RULESET } from '../public/shared/horde-content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { fmtTime, heroVerbLine, reforgeMessage } = await import('../public/js/ui.js');
hooks.deregister();

const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
function scene() {
	const handlers = new Map(), messages = [];
	const net = { on: (type, fn) => handlers.set(type, fn) };
	const game = new Game(net);
	game.me = 1;
	const noop = () => {};
	const ui = {
		screen: 'game', toast: text => messages.push(text), showForgeResult: () => false,
		clearLordHint: noop, clearMidnight: noop, clearHordeDown: noop, showPause: noop,
		hud: { classList: { toggle: noop } }, smithy: { start: noop },
	};
	const context = {
		game, net, ui, renderer: {}, state: { me: game.me }, input: {}, $: () => ({}),
		overTimer: 0, clearTimeout, camp: { clearChat: noop }, chatBubbles: { reset: noop },
		sound: { legendary: noop }, live: { begin: noop }, hordeUI: { begin: noop },
		sandbox: { begin(msg) { this.active = !!msg.sandbox; } }, goGame: noop, shop: { setSmithy: noop },
		HERO_VERBS, heroVerbLine, reforgeMessage, HORDE_RULESET, modeOf, DEFAULT_MAP, MAPS, fmtTime,
	};
	// Исполняем обработчики клиента. Отрисовку экрана заменяет запись показанных сообщений.
	const listeners = main.match(/^net\.on\('(?:start|reforge|signNotice)',(?:[^\n]*\);$|[\s\S]*?^\}\);$)/gm);
	assert.equal(listeners?.length, 3);
	runInNewContext(listeners.join('\n'), context);
	let connected = true;
	const room = new Room('TEST', (pid, msg) => { if (connected) handlers.get(msg.t)?.(msg); });
	room.addPlayer(game.me, '', 'knight');
	room.start();
	return {
		room, game, messages,
		disconnect() { connected = false; },
		reconnect() { connected = true; room.resync(game.me); },
	};
}

const hint = heroVerbLine('knight');

test('При входе на поляну подсказку забега не показывают', () => {
	const { room, game, messages } = scene();
	const start = room.startMsg();
	room.send(game.me, { ...start, mobilityRun: 'поляна', sandbox: { evo: 'outpost', grow: false, done: [] } });
	assert.deepEqual(messages, [hint]);
	room.send(game.me, start);
	assert.deepEqual(messages, [hint, hint]);
});

test('Быстрое восстановление забега не повторяет подсказку Стража', () => {
	const { messages, disconnect, reconnect } = scene();
	assert.deepEqual(messages, [hint]);
	disconnect();
	reconnect();
	assert.deepEqual(messages, [hint]);
});

test('Следующий забег в той же комнате снова объясняет Рубеж', () => {
	const { room, game, messages, disconnect, reconnect } = scene();
	disconnect();
	// Пока клиент был без связи, комната вернулась в лобби и начала новый забег.
	room.handle(game.me, { t: 'quit' });
	room.handle(game.me, { t: 'start' });
	reconnect();
	assert.deepEqual(messages, [hint, hint]);
});

test('При восстановлении приходят результат перековки и другое уведомление', () => {
	const { room, game, messages, disconnect, reconnect } = scene();
	disconnect();
	const hero = room.heroes.get(game.me);
	room.legendaryReforge(hero);
	reconnect();
	room.send(game.me, { t: 'signNotice', text: 'Открыт знак' });
	assert.deepEqual(messages.slice(-2), [reforgeMessage(hero.lastReforge), 'Открыт знак']);
});
