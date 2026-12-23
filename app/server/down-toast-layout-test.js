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
const { P } = await import('../public/js/game.js');
hooks.deregister();
const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const bind = new Function('game', 'state', 'ui', 'net', 'HORDE_RULESET', '$',
	main.match(/net\.on\('down-report'[\s\S]*?\n\}\);/)[0] + '\n' +
	main.match(/const helpSuffix = .*?;/)[0] + '\n' +
	main.slice(main.indexOf('game.onEvent ='), main.indexOf('\nfunction pick(')));
const report = hordeDownText({ cause: 'Разряд Медного проводника' });
const call = 'Даша на земле — помогите встать!';

function scene(t) {
	t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
	t.mock.method(performance, 'now', () => Date.now());
	const children = [];
	const element = (top, bottom) => ({
		style: {}, getClientRects: () => [1], closest: () => null,
		getBoundingClientRect: () => ({ top, bottom, left: 0, right: 568, width: 568, height: bottom - top }),
	});
	const banner = element(0, 18);
	const toasts = { ...element(64, 91), getClientRects: () => children.length ? [1] : [], children, appendChild(n) { children.push(n); } };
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
		running: true, ruleset: HORDE_RULESET, isDirector: () => false, meta: () => ({ name: 'Даша' }),
		myRow: () => ({ [P.st]: 1 }), latest: () => ({ tm: 5 }), takeDownReport: () => null,
		onDownReport() { this.takeDownReport = () => report; return true; },
	};
	const net = { on(type, fn) { this[type] = fn; } };
	bind(game, { me: 1 }, ui, net, HORDE_RULESET, get);
	return {
		ui, banner, notices: () => children.map(n => n.textContent), tick: ms => t.mock.timers.tick(ms),
		fall() { ui.syncHordeDown(game); game.onEvent('down', 1); },
		send: () => net['down-report'](report), ally: () => game.onEvent('down', 2),
		lift: pid => game.onEvent('up', pid),
	};
}

test('existing help remains visible above the full fall banner until the ally rises', t => {
	const f = scene(t);
	f.ally(); f.tick(600); f.send(); f.fall();
	assert.equal(f.banner.textContent, report.banner);
	assert.deepEqual(f.notices(), [call]);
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
	assert.ok(f.notices().includes(call));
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
