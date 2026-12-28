import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { UI } = await import('../public/js/ui.js');
const { Game } = await import('../public/js/game.js');
const { Net } = await import('../public/js/net.js');
const { setupResultsStay } = await import('../public/js/results-stay.js');
hooks.deregister();

function scene(t) {
	t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
	t.mock.method(performance, 'now', () => Date.now());
	const banner = { style: {}, hidden: true };
	globalThis.document = { getElementById: id => id === 'banner' ? banner : {} };
	t.after(() => { delete globalThis.document; });
	const ui = Object.assign(Object.create(UI.prototype), {
		screen: 'game', screens: {}, hud: {}, closeHudTip() {}, resetCaravan() {}, hideOffer() {},
	});
	ui.banner('Полночь!', '', { prio: 3 });
	ui.banner('Предрассветный натиск!', '', { prio: 2 });
	ui.banner('Владыка в ярости!');
	return { ui, banner, tick: ms => t.mock.timers.tick(ms) };
}

for (const screen of ['menu', 'over', 'lobby', 'late']) {
	test('Старые баннеры после перехода на экран ' + screen, t => {
		const { ui, banner, tick } = scene(t);
		const queueTimer = ui.bannerQueue.timer;
		const hideTimer = ui.bannerTimer;
		const cancel = t.mock.method(globalThis, 'clearTimeout');
		ui.show(screen);
		const hiddenOnExit = banner.hidden;
		const queuedOnExit = ui.bannerQueue.queue.length;
		ui.show('game');
		const visible = [];
		for (let i = 0; i < 2; i++) {
			tick(1000);
			if (!banner.hidden) visible.push(banner.textContent);
		}
		assert.deepEqual(visible, [], 'Баннеры на новом экране через 1 и 2 секунды');
		assert.ok(hiddenOnExit, 'Текущий баннер скрыт при выходе');
		assert.equal(queuedOnExit, 0, 'Очередь очищена при выходе');
		for (const id of [queueTimer, hideTimer]) {
			assert.ok(cancel.mock.calls.some(call => call.arguments[0] === id), 'Таймер прошлого боя отменён');
		}
	});
}

test('В следующем бою первый баннер виден сразу, второй ждёт своей очереди', t => {
	const { ui, banner, tick } = scene(t);
	ui.show('menu');
	ui.show('game');
	assert.equal(ui.banner('Явился босс!'), true);
	assert.equal(ui.banner('Сундук!'), false);
	tick(999);
	assert.equal(banner.hidden, false);
	assert.equal(banner.textContent, 'Явился босс!');
	tick(1);
	assert.equal(banner.hidden, false);
	assert.equal(banner.textContent, 'Сундук!');
});

function dawnScene(t) {
	const { ui, banner, tick } = scene(t);
	const noop = () => {};
	const nodes = new Map();
	const $ = id => {
		if (id === 'banner') return banner;
		if (!nodes.has(id)) nodes.set(id, { hidden: true, addEventListener: noop });
		return nodes.get(id);
	};
	document.getElementById = $;
	ui.hud.classList = { toggle: noop };
	ui.smithy = { start: noop };
	ui.showPause = noop;

	const net = Object.assign(Object.create(Net.prototype), { handlers: new Map(), resetSnapshots: noop });
	const game = new Game(net);
	game.me = 1;
	const start = { t: 'start', mobilityRun: 'night-1', mode: 'night', len: 900,
		players: Array.from({ length: 8 }, (_, i) => ({ pid: i + 1, hero: 'knight' })) };
	game.begin(start);
	game.dawnSeen = true;
	setupResultsStay({ net, me: () => game.me, enter: () => ui.show('lobby') });

	// Обработчики клиента получают тот же пакет, что и вкладка гостя во время рассвета.
	const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
	const startHandler = main.match(/^const DAWN_HOLD_MS[\s\S]*?^\}\);/m)[0];
	const overHandler = main.match(/^net\.on\('over',[\s\S]*?^\}\);/m)[0];
	const goGame = main.match(/^function goGame\(\) \{[\s\S]*?^\}/m)[0];
	const verbBars = new Map([[game.me, { frac: 1 }]]);
	const env = { net, game, ui, $, renderer: { verbBars }, state: { me: game.me }, showOver: () => ui.show('over'),
		sandbox: { begin(msg) { this.active = !!msg.sandbox; } },
		syncCampPages: noop, lobbyInvites: { update: noop }, runHistory: { close: noop }, heroStories: { close: noop },
		input: { setEnabled: noop }, sound: { setMode: noop }, camp: { clearChat: noop }, live: { begin: noop },
		chatBubbles: { reset: noop }, hordeUI: { begin: noop, stop: noop }, speech: { reset: noop },
		shop: { setSmithy: noop }, HORDE_RULESET: 'horde', MAPS: {}, HERO_VERBS: {}, modeOf: () => ({ name: 'Полная ночь' }), fmtTime: () => '15:00' };
	new Function(...Object.keys(env), [goGame, startHandler, overHandler].join('\n'))(...Object.values(env));
	return { ui, banner, tick, start, verbBars, receive: (...messages) => net.receive(JSON.stringify(messages)) };
}

test('Гость начинает новый забег до итогов рассвета с пустой очередью', t => {
	const { ui, banner, tick, start, verbBars, receive } = dawnScene(t);
	receive({ t: 'over', win: true }, { t: 'lobby', code: 'ROOM', host: 2 });
	assert.equal(ui.screen, 'game');
	assert.equal(banner.textContent, 'Полночь!');
	receive({ ...start, mobilityRun: 'night-2' });
	assert.equal(banner.hidden, true);
	assert.equal(verbBars.size, 0);
	for (let i = 0; i < 2; i++) {
		tick(1000);
		assert.equal(banner.hidden, true);
	}
	assert.equal(ui.banner('Явился босс!'), true);
	assert.equal(ui.banner('Сундук!'), false);
	tick(1000);
	assert.equal(banner.textContent, 'Сундук!');
	tick(200);
	assert.equal(ui.screen, 'game');
});

test('Повторный старт того же забега при переподключении сохраняет очередь', t => {
	const { banner, tick, start, verbBars, receive } = dawnScene(t);
	receive(start);
	assert.equal(verbBars.size, 1);
	assert.equal(banner.hidden, false);
	assert.equal(banner.textContent, 'Полночь!');
	tick(1000);
	assert.equal(banner.hidden, false);
	assert.equal(banner.textContent, 'Предрассветный натиск!');
});

test('Старт поляны убирает старые баннеры, повторный старт сохраняет очередь поляны', t => {
	const { ui, banner, tick, start, receive } = dawnScene(t);
	const meadow = { ...start, mobilityRun: 'meadow-1', players: [start.players[0]],
		sandbox: { evo: 'outpost', grow: false, done: [] } };
	receive(meadow);
	assert.equal(banner.hidden, true);
	assert.equal(ui.bannerQueue.queue.length, 0);
	assert.equal(ui.banner('Первый баннер поляны'), true);
	assert.equal(ui.banner('Второй баннер поляны'), false);
	receive(meadow);
	tick(999);
	assert.equal(banner.hidden, false);
	assert.equal(banner.textContent, 'Первый баннер поляны');
	tick(1);
	assert.equal(banner.hidden, false);
	assert.equal(banner.textContent, 'Второй баннер поляны');
});
