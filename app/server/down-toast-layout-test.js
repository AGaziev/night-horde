// #567: exercise the event handlers and banner queue on a 568×320 phone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { HORDE_RULESET, hordeDownText } from '../public/shared/horde-content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { UI } = await import('../public/js/ui.js');
const { Game, P } = await import('../public/js/game.js');
hooks.deregister();
const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const bind = new Function('game', 'state', 'ui', 'net', 'HORDE_RULESET', '$', 'P',
	main.match(/net\.on\('down-report'[\s\S]*?\n\}\);/)[0] + '\n' +
	main.slice(main.indexOf('const fallText ='), main.indexOf('\nfunction pick(')));
const report = hordeDownText({ cause: 'Разряд Медного проводника' });
const call = 'Даша на земле — помогите встать!', news = 'Даша на земле';

function scene(t) {
	t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
	t.mock.method(performance, 'now', () => Date.now());
	const children = [], rows = new Map([[1, { [P.pid]: 1, [P.st]: 0 }], [2, { [P.pid]: 2, [P.st]: 0 }]]);
	let added;
	globalThis.MutationObserver = class { constructor(fn) { added = fn; } observe() {} };
	const element = (top, bottom) => ({
		style: {}, getClientRects: () => [1], closest: () => null,
		getBoundingClientRect: () => ({ top, bottom, left: 0, right: 568, width: 568, height: bottom - top }),
	});
	const banner = element(0, 18);
	const toasts = { ...element(64, 91), getClientRects: () => children.length ? [1] : [], children,
		appendChild(n) { children.push(n); added([{ addedNodes: [n] }]); } };
	const get = id => ({ banner, toasts, 'hud-down': {}, 'hud-down-text': {} })[id];
	globalThis.document = {
		getElementById: get, createRange: () => ({ selectNodeContents() {} }),
		querySelectorAll: selector => selector === '.hud-center > *' ? [element(18, 64)] : [],
		createElement: () => ({ setAttribute() {}, remove() { const i = children.indexOf(this); if (i >= 0) children.splice(i, 1); } }),
	};
	globalThis.innerWidth = 568;
	globalThis.matchMedia = query => ({ matches: query.includes('max-height: 360px') || query.includes('max-height: 500px') });
	const ui = Object.assign(Object.create(UI.prototype), { hud: element(0, 320), cache: {} });
	const game = {
		running: true, ruleset: HORDE_RULESET, isDirector: () => false, canLift: Game.prototype.canLift, me: 1,
		meta: pid => ({ name: pid === 2 ? 'Даша' : 'Я' }), myRow: () => rows.get(1),
		latest: () => ({ tm: 5, p: [...rows.values()] }), takeDownReport: () => null,
		onDownReport() { this.takeDownReport = () => report; return true; },
	};
	const net = { on(type, fn) { this[type] = fn; } };
	bind(game, { me: 1 }, ui, net, HORDE_RULESET, get, P);
	return {
		ui, game, rows, banner, notices: () => children.map(n => n.textContent), tick: ms => t.mock.timers.tick(ms),
		fall() { if (rows.has(1)) rows.get(1)[P.st] = 1; ui.syncHordeDown(game); game.onEvent('down', 1); },
		send: () => net['down-report'](report), ally() { rows.get(2)[P.st] = 1; game.onEvent('down', 2); },
		lift(pid) { rows.get(pid)[P.st] = 0; game.onEvent('up', pid); },
	};
}

test('existing help remains visible above the full fall banner until the ally rises', t => {
	const f = scene(t);
	f.ally(); f.tick(600); f.send(); f.fall();
	assert.equal(f.banner.textContent, report.banner);
	assert.deepEqual(f.notices(), [news], 'the news stays, the call to help does not');
	const top = parseFloat(f.banner.style.top);
	assert.ok(top > 91 && top + 18 < 132, 'between the notification and the down panel, got ' + top);
	f.lift(2);
	assert.deepEqual(f.notices(), []);
});

test('a late cause completes the visible banner while new help waits its turn', t => {
	const f = scene(t);
	f.fall(); f.tick(600); f.ally(); f.send();
	assert.equal(f.banner.textContent, report.banner);
	assert.deepEqual(f.notices(), []);
	f.tick(2100);
	assert.ok(f.banner.hidden);
	assert.ok(f.notices().includes(news));
	assert.ok(!f.notices().includes(call));
});

// #731: the call to help is for a hero on their feet; the news of the fall is for everybody.
for (const [who, prepare, text] of [
	['a hero on their feet', () => {}, call],
	['a hero lying alone', f => f.fall(), news],
	['a hero who fell in the same snapshot, the ally first', f => { f.rows.get(1)[P.st] = 1; }, news],
	['a guest without a hero', f => f.rows.delete(1), news],
	['the director of the Horde', f => { f.rows.delete(1); f.game.isDirector = () => true; }, news],
]) {
	test('an ally falls, seen by ' + who, t => {
		const f = scene(t);
		prepare(f); f.tick(4000); f.ally();
		assert.deepEqual(f.notices(), [text]);
	});
}

test('a notice held back by a banner fits the hero when it appears', t => {
	const f = scene(t);
	f.ui.banner('Награда'); f.ally(); f.rows.get(1)[P.st] = 1;
	f.tick(3000);
	assert.deepEqual(f.notices(), [news]);
});

test('a notice held back while I lie becomes a call once I am up', t => {
	const f = scene(t);
	f.fall(); f.ally(); f.rows.get(1)[P.st] = 0;
	f.tick(3000);
	assert.deepEqual(f.notices(), [call]);
});

test('getting up turns the news on screen into a call', t => {
	const f = scene(t);
	f.fall(); f.tick(4000); f.ally();
	assert.deepEqual(f.notices(), [news]);
	f.lift(1);
	assert.ok(f.notices().includes(call));
	assert.ok(!f.notices().includes(news));
});

test('a name that reads like the news does not touch other toasts', t => {
	const f = scene(t);
	f.ui.toast('Трофей отряда достался: Вася на земле', 'info');
	f.fall(); f.lift(1);
	assert.ok(f.notices().includes('Трофей отряда достался: Вася на земле'));
});

test('an ally lifted while I lie takes the notice away', t => {
	const f = scene(t);
	f.fall(); f.tick(4000); f.ally();
	assert.deepEqual(f.notices(), [news]);
	f.lift(2);
	assert.deepEqual(f.notices(), []);
});

for (const deferred of [false, true]) {
	test('a new fall cancels the previous lift, deferred=' + deferred, t => {
		const f = scene(t);
		if (deferred) f.ui.banner('Награда');
		f.lift(1); f.tick(1600);
		if (!deferred) assert.deepEqual(f.notices(), ['Вас подняли!']);
		f.fall();
		assert.deepEqual(f.notices(), []);
		f.tick(2700);
		assert.deepEqual(f.notices(), []);
	});
}

test('a deferred lift stays cancelled when the banner ends after recovery', t => {
	const f = scene(t);
	f.ui.banner('Награда', 'banner-gold');
	f.lift(1); f.tick(1600);
	f.fall(); f.tick(1800);
	f.ui.clearHordeDown();
	f.lift(1);
	f.tick(900);
	assert.deepEqual(f.notices(), ['Вас подняли!']);
});
