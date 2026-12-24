// #400: exercise the production snapshot, report, delayed down effect and HUD together.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { HORDE_RULESET } from '../public/shared/horde-content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, P } = await import('../public/js/game.js');
const { UI } = await import('../public/js/ui.js');
hooks.deregister();
const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const handlers = ['s', 'down-report'].map(t => main.slice(main.indexOf(`net.on('${t}',`)).split('\n});')[0] + '\n});');
const down = main.match(/\t\tcase 'down':[\s\S]*?\n\t\t\tbreak;/)[0];
const cause = 'Яд Чумного жезла';
const report = { pid: 2, cause, sources: [[cause, 10]] };

function fixture() {
	const game = new Game({ send() {} });
	game.me = 2;
	game.running = true;
	game.ruleset = HORDE_RULESET;
	const banners = [], toasts = [], additions = [];
	const node = () => ({
		children: [], style: {}, contains: () => false, querySelector: () => null, remove() {}, setAttribute() {}, appendChild() {}, querySelectorAll: () => [],
		classList: { toggle() {}, add() {}, remove() {} },
	});
	const status = {
		set textContent(data) { this.firstChild = { data }; },
		appendChild(n) { additions.push(n.textContent); return n; },
	};
	globalThis.document = {
		getElementById: id => id === 'hud-down-text' ? status : node(),
		createElement: node,
	};
	const ui = Object.assign(Object.create(UI.prototype), {
		cache: {}, banner: text => banners.push(text), toast: text => toasts.push(text),
	});
	const events = {};
	const net = { on: (type, fn) => { events[type] = fn; } };
	new Function('net', 'ui', 'game', 'P', 'HORDE_RULESET', 'sound', 'teamMarks', handlers.join('\n'))(
		net, ui, game, P, HORDE_RULESET, { snapshot() {} }, { announce() {} });
	const effect = new Function('state', 'ui', 'game', 'arg', 'HORDE_RULESET', '$', `switch ('down') { ${down} }`);
	let tm = 0;
	const snap = st => events.s({ tm: ++tm, p: [Object.assign([2], { [P.st]: st })], fx: [] });
	const frame = reviving => { game.beingRevived = reviving; ui.updateHud(game); };
	snap(0);
	return { game, ui, banners, toasts, additions, status, snap, frame, gap: () => events.s({ tm: ++tm, gap: true, fx: [] }),
		send: msg => events['down-report'](msg), fall: () => effect({ me: 2 }, ui, game, 2, HORDE_RULESET, node) };
}

function startRun(f, roundId = 'round') {
	const start = main.match(/game\.begin\(msg\);[\s\S]*?(?=chatBubbles\.reset\(\);)/)[0];
	new Function('game', 'ui', 'msg', 'live', start)(f.game, f.ui,
		{ ruleset: HORDE_RULESET, players: [], roundId }, { begin(m) { assert.equal(m.ruleset, HORDE_RULESET); } });
}

const restored = { pid: 2, cause, restored: true, roundId: 'round' };

test('a restored cause is visible once per start, without an effect or another sources toast', () => {
	const f = fixture();
	for (let n = 1; n <= 2; n++) {
		startRun(f);
		f.send(restored); f.send(restored); f.gap();
		assert.equal(f.banners.length, n - 1);
		f.snap(1); f.frame(false); f.frame(false);
		assert.equal(f.banners.at(-1), 'Вы пали! Добил: ' + cause);
		f.send(restored); f.snap(1); f.fall(); f.frame(true);
		assert.equal(f.banners.length, n);
		assert.equal(f.additions.length, n);
		assert.deepEqual(f.toasts, []);
	}
});

test('restoration expires on the first standing snapshot and cannot leak into a later fall', () => {
	const f = fixture();
	startRun(f);
	f.send(restored);
	f.snap(0);
	f.send(restored);
	f.snap(1); f.frame(false); f.frame(false); f.fall();
	assert.deepEqual(f.banners, ['Вы пали!']);
	assert.deepEqual(f.additions, []);
	f.snap(0);
	f.send({ ...report, cause: 'Грозовой тотем' });
	f.snap(1); f.fall();
	assert.equal(f.banners.at(-1), 'Вы пали! Добил: Грозовой тотем');
});

test('a fresh combat report supersedes a pending restoration before the first snapshot', () => {
	const f = fixture();
	startRun(f);
	f.send(restored);
	f.send({ pid: 2, cause: 'Грозовой тотем' });
	f.send(restored);
	f.snap(1); f.fall(); f.frame(false); f.frame(false);
	assert.deepEqual(f.banners, ['Вы пали! Добил: Грозовой тотем']);
	assert.deepEqual(f.additions, [' Добил: Грозовой тотем']);
});

test('restoration belongs to this hero and round only', () => {
	const f = fixture();
	startRun(f);
	f.send(restored);
	startRun(f, 'next');
	f.send(restored);
	f.send({ ...restored, pid: 3, roundId: 'next' });
	f.snap(1); f.frame(false); f.frame(false); f.fall();
	assert.deepEqual(f.banners, ['Вы пали!']);
	assert.deepEqual(f.additions, []);
});

for (const timing of ['early', 'between snapshot and effect', 'late during lift']) {
	test('one reason per fall — ' + timing, () => {
		const f = fixture();
		if (timing === 'early') f.send(report);
		f.snap(1);
		if (timing === 'between snapshot and effect') f.send(report);
		f.fall();
		f.frame(false);
		assert.deepEqual(f.additions, [], 'expose the status before inserting the cause');
		f.frame(false);
		f.frame(true);
		if (timing === 'late during lift') f.send(report);
		f.send(report);
		f.snap(1); f.fall();
		f.frame(true);
		assert.equal(f.status.firstChild.data, 'Вас поднимают…');
		f.frame(false);
		assert.match(f.status.firstChild.data, /ждите/);
		assert.deepEqual(f.additions, [' Добил: ' + cause]);
		assert.equal(f.banners.length, 1);
		assert.equal(f.toasts.length, 1);
		f.snap(0);
		assert.equal(f.ui.hordeDown, null);
		f.send(report);
		f.snap(1); f.fall(); f.frame(false); f.frame(false);
		assert.equal(f.additions.length, 2, 'same cause, new fall');
	});
}

test('no cause for another player, expired or empty reports', () => {
	const f = fixture();
	f.send(report);
	f.game.downReport.at -= 6000;
	f.snap(1); f.fall(); f.frame(false);
	f.send({ ...report, pid: 3 }); f.send({ pid: 2, cause: ' ' }); f.frame(false);
	assert.deepEqual(f.additions, []);
	assert.deepEqual(f.banners, ['Вы пали!']);
	assert.deepEqual(f.toasts, []);
});

test('a buffered effect cannot use the next report after recovery', () => {
	const f = fixture();
	f.snap(1); f.snap(0);
	f.send(report);
	f.game.fxTm = 2;
	f.fall();
	assert.deepEqual(f.banners, []);
	f.snap(1);
	f.fall();
	assert.deepEqual(f.banners, []);
	f.game.fxTm = f.game.latest().tm;
	f.fall();
	assert.deepEqual(f.banners, ['Вы пали! Добил: ' + cause]);
});

test('out of play and PvE ignore private reports', () => {
	const f = fixture();
	f.game.running = false;
	f.send(report);
	f.game.running = true;
	f.game.ruleset = 'pve';
	f.send(report);
	f.snap(1); f.fall(); f.frame(false); f.frame(false);
	assert.deepEqual(f.additions, []);
	assert.deepEqual(f.banners, ['Вы пали!']);
});

test('a new run clears the status and cancels a deferred toast even without an intervening frame', () => {
	const f = fixture();
	f.send(report);
	f.snap(1); f.fall(); f.frame(false); f.frame(false);
	const old = f.ui.hordeDown;
	startRun(f);
	assert.equal(f.ui.hordeDown, null);
	assert.equal(f.status.firstChild.data, '');
	f.snap(1); f.fall(); f.frame(false); f.frame(false);
	assert.equal(f.additions.length, 1);
	assert.equal(f.banners.at(-1), 'Вы пали!');
	const shown = [];
	globalThis.document.getElementById = () => ({ appendChild: n => shown.push(n), children: [] });
	globalThis.document.createElement = () => ({ setAttribute(k, v) { this[k] = v; }, remove() {} });
	const timeout = globalThis.setTimeout;
	try {
		globalThis.setTimeout = () => {};
		f.ui.placeToasts = () => {};
		const toast = UI.prototype.toast.bind(f.ui);
		toast('old', { down: old });
		toast('now', { down: f.ui.hordeDown });
		toast('other', 'info');
		assert.deepEqual(shown.map(n => [n.textContent, n['aria-live']]), [['now', 'off'], ['other', undefined]]);
	} finally { globalThis.setTimeout = timeout; }
});
