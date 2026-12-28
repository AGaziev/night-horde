// #533: drive the real event handler, banner queue and deferred toasts with one clock.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { FINALE } from '../public/shared/content.js';
import { midnightBanner, peakWarnBanner } from '../public/shared/banner-queue.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { UI } = await import('../public/js/ui.js');
hooks.deregister();
const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const bind = new Function('game', 'state', 'ui', 'FINALE', 'midnightBanner',
	main.slice(main.indexOf('game.onEvent ='), main.indexOf('\nfunction pick(')));

function scene(t, short) {
	t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
	t.mock.method(performance, 'now', () => Date.now());
	const banner = { style: {}, hidden: true }, children = [], added = [];
	const toasts = { children, appendChild(n) { children.push(n); added.push(n.textContent); } };
	globalThis.document = {
		getElementById: id => ({ banner, toasts })[id],
		createElement: () => ({ remove() { const i = children.indexOf(this); if (i >= 0) children.splice(i, 1); } }),
	};
	globalThis.matchMedia = () => ({ matches: short });
	const ui = Object.create(UI.prototype);
	const game = new Game({ send() {} });
	game.running = true;
	bind(game, { me: 1 }, ui, FINALE, midnightBanner);
	return { game, ui, added, banner, children, tick: ms => t.mock.timers.tick(ms) };
}

for (const n of [2, 3]) {
	const hint = n === 2 ? /Встаньте в золотой круг/ : /В островке света/;
	test('short phone: a busy queue never replays the Midnight hint, islands ' + n, t => {
		const { game, ui, added, banner, children, tick } = scene(t, true);
		game.effect(['mid', 2.4, n]);
		assert.match(banner.textContent, /Полночь/);
		assert.match(banner.textContent, n === 2 ? /Бегите к свету/ : /по двое/);
		assert.equal(children.length, 0, 'leave the light islands visible until the strike');
		tick(2300);
		ui.toast('Награда', 'info');
		const before = added.length;
		tick(100);
		game.effect(['lopen', 0, 0, 2.4, 260]);
		game.effect(['ldawn', 1, 1]);
		tick(400);
		assert.doesNotMatch(children.map(n => n.textContent).join(), hint);
		game.effect(['lmark', 1, 140, 3]);
		assert.match(banner.textContent, /На вас метка/);
		ui.toast('Ещё одно', 'info');
		tick(2700);
		tick(4000);
		assert.doesNotMatch(added.slice(before).join(), hint);
		for (const text of [/Награда/, /Сердце Владыки/, /Рассветная метка/, /Ещё одно/]) assert.match(added.join(), text);
	});

	test('tall screen: both instructions expire at the strike, islands ' + n, t => {
		const { game, banner, children, tick } = scene(t, false);
		game.effect(['mid', 2.4, n]);
		tick(2399);
		assert.equal(banner.hidden, false);
		assert.match(children[0].textContent, hint);
		tick(1);
		assert.equal(children.length, 0);
		assert.equal(banner.hidden, true);
	});
}

test('reconnect replaces the old windup and releases the next banner after 600 ms', t => {
	const { game, ui, banner, children, tick } = scene(t, false);
	game.effect(['mid', 2.4, 2]);
	tick(1200);
	game.onTele({ tm: 12, fx: [['mid', 0.6, 2]] });
	ui.banner('Следующее');
	tick(599);
	assert.match(banner.textContent, /Полночь/);
	assert.equal(children.length, 1);
	tick(1);
	assert.equal(children.length, 0);
	assert.equal(banner.textContent, 'Следующее');
	tick(600);
	assert.equal(banner.hidden, false);
});

test('a previous toast cannot cover the target island during Midnight on a short phone', t => {
	const { game, ui, tick } = scene(t, true);
	const toasts = document.getElementById('toasts');
	ui.toast('Луч рассвета: павших нет', 'info');
	game.effect(['mid', 2.4, 3]);
	assert.equal(toasts.hidden, true);
	tick(2400);
	assert.equal(toasts.hidden, false);
});

test('a late snapshot does not replay a windup that has already ended', t => {
	const { game, banner, added } = scene(t, false);
	game.latest = () => ({ tm: 572.5 });
	game.fxTm = 570.1;
	game.effect(['mid', 2.4, 2]);
	assert.equal(banner.hidden, true);
	assert.deepEqual(added, []);
});

test('320×568: the queued Mark moves an existing toast off the text as soon as it shows', t => {
	const { game, ui, banner, tick } = scene(t, true);
	const toasts = document.getElementById('toasts');
	const style = new Map();
	const box = (top, bottom) => ({
		closest: () => null, getClientRects: () => [1],
		getBoundingClientRect: () => ({ left: 8, right: 312, top, bottom, width: 304, height: bottom - top }),
	});
	Object.assign(banner, box(144, 162.4));
	Object.assign(toasts, { dataset: {}, querySelectorAll: () => toasts.children });
	const boss = { ...box(0, 140), style: {} };
	Object.assign(document, {
		getElementById: id => ({ banner, toasts, 'hud-boss': boss })[id],
		querySelectorAll: () => [], createRange: () => ({ selectNodeContents() {} }),
		documentElement: { style: { setProperty: (k, v) => style.set(k, parseFloat(v)) } },
	});
	globalThis.innerWidth = 320;
	globalThis.innerHeight = 568;
	globalThis.matchMedia = query => ({ matches: !query.includes('min-width: 1000px') });
	ui.hud = { hidden: false };
	ui.placeBanner = () => {};
	ui.toast('Рассветная метка ×1', 'info');
	ui.banner('Предупреждение', '', { prio: 2 });
	game.effect(['lmark', 1, 140, 3]);
	const top = () => style.get('--hud-toasts-top');
	assert.equal(top(), 144);
	tick(1000);
	assert.match(banner.textContent, /На вас метка/);
	assert.ok(top() >= 162.4 + 8, 'even the entering toast is below the Mark');
});

function desktopShelf(ui, banner, hudBottom = 0, bannerBottom = 312) {
	let top;
	document.documentElement = { style: { setProperty: (_, value) => { top = parseFloat(value); } } };
	const hud = { closest: () => null, getClientRects: () => [1], getBoundingClientRect: () => ({ bottom: hudBottom }) };
	document.querySelector = selector => selector === '.hud-top' ? hud : null;
	globalThis.matchMedia = query => ({ matches: query.includes('min-width: 1000px') });
	ui.railObserver = {};
	Object.assign(banner, {
		closest: () => banner.hidden, getClientRects: () => [1], getBoundingClientRect: () => ({ bottom: bannerBottom }),
	});
	ui.placeRail();
	assert.equal(top, hudBottom);
	return () => top;
}

test('desktop: the right shelf clears the zooming Mark and returns after it', t => {
	const { game, ui, banner, tick } = scene(t, false);
	const top = desktopShelf(ui, banner);
	game.effect(['ldawn', 1, 1]);
	game.effect(['lopen', 0, 0, 2.4, 260]);
	game.effect(['lmark', 1, 140, 3]);
	assert.ok(top() >= 312, 'keep both notices below the banner');
	tick(2700);
	ui.placeRail();
	assert.equal(top(), 0);
});

test('desktop #585: the dawn notice clears the countdown even after the horn expires', t => {
	const { ui, banner, children, tick } = scene(t, false);
	const top = desktopShelf(ui, banner);
	ui.toast('Боевой рог', 'info');
	tick(1000);
	ui.placeRail(); // a fresh HUD measurement must be invalidated when the warning appears
	ui.banner(...peakWarnBanner('Предрассветный натиск', 4, performance.now()));
	ui.toast('До рассвета', 'info');
	assert.equal(banner.textContent, 'Предрассветный натиск через 4 с');
	assert.match(banner.className, /\bbanner-countdown\b/);
	assert.equal(children.length, 2);
	assert.ok(top() >= 312, 'keep both notices below the countdown immediately');
	tick(2300);
	ui.placeRail();
	assert.deepEqual(children.map(n => n.textContent), ['До рассвета']);
	assert.ok(top() >= 312, 'keep the remaining notice below the countdown');
});

for (const [event, title] of [['inv', 'Орда смыкается кольцом!'], ['finph', 'Владыка звереет! Фаза 2']]) {
	test('#733: подсказки под надписью «' + title + '» с первого кадра', t => {
		const { game, ui, banner, children, tick } = scene(t, false);
		const top = desktopShelf(ui, banner, 222, 283);
		ui.toast('Кристаллы ускоряют ковку', 'info');
		game.onEvent(event, 2);
		assert.equal(banner.textContent, title);
		assert.equal(children.length, event === 'finph' ? 2 : 1);
		assert.ok(!document.getElementById('toasts').hidden);
		assert.ok(top() >= banner.getBoundingClientRect().bottom, `низ надписи 283, верх полки ${top()}`);
		tick(2700);
		ui.placeRail();
		assert.equal(top(), 222, 'после надписи полка возвращается под HUD');
	});
}

test('solo: resuming after a long pause restores only the remaining windup', t => {
	const { game, ui, banner, children, tick } = scene(t, false);
	let tm = 570;
	game.latest = () => ({ tm });
	game.fxTm = tm;
	game.effect(['mid', 2.4, 2]);
	tick(1000);
	tm = 571;
	game.frozen = true;
	ui.syncMidnight(game);
	tick(5000);
	game.frozen = false;
	ui.syncMidnight(game);
	assert.equal(banner.hidden, false);
	assert.match(children[0].textContent, /Встаньте/);
	tick(1300);
	assert.equal(banner.hidden, false);
	tm = 572.4;
	ui.syncMidnight(game);
	assert.equal(banner.hidden, true);
	assert.equal(children.length, 0);
});

test('a fall and its detail during Midnight still reach the player afterwards', t => {
	const { game, ui, banner, added, tick } = scene(t, true);
	game.effect(['mid', 2.4, 2]);
	tick(1000);
	ui.banner('Вы пали! Добил: Владыка', '', { key: 'down' });
	ui.toast('Причина падения', 'info');
	tick(1400);
	assert.match(banner.textContent, /Добил/);
	tick(300);
	tick(2400);
	assert.deepEqual(added, ['Причина падения']);
	assert.equal(document.getElementById('toasts').hidden, false);
});

// #570: effects arrive on the render clock, while the bonus and the local
// hero's ability to attack come from the newest snapshot.
function duel(t) {
	const { game, ui, children, added, tick } = scene(t, false);
	game.me = 1;
	function snap(tm, left, radius, { down = false, phase = 2, fx = [] } = {}) {
		const p = [[1, 0, 0, down ? 0 : 100, 100, 1, 0, 10, +down], [2, 10, 0, 100, 100, 1, 0, 10, 0]];
		game.onSnapshot({ tm, p, fin: [2, 30, 0, 0, 440, 440, phase, left, radius], fx });
	}
	function frame() {
		game.view.tm = game.latest().tm;
		game.applyEffects();
		if (ui.lordHint) ui.syncLordHint(game);
		return children.map(n => n.textContent).join();
	}
	return { game, ui, snap, frame, added, tick };
}

const heart = [['lopen', 0, 0, 2.4, 260, 1.2]];
const crash = [['lcrash', 0, 0, 2.2], ['lopen', 0, 0, 2.2, 0, 2.2]];

test('desktop #570: the first heart hint ends with the bonus, before the slap', t => {
	const { ui, snap, frame, tick } = duel(t);
	ui.toast('Награда', 'info');
	snap(10, 1.2, 260, { fx: heart });
	assert.match(frame(), /Сердце Владыки открыто — бейте из золотого круга/);
	snap(11.1, 0.1, 260);
	assert.match(frame(), /Сердце/);
	tick(101);
	assert.equal(frame(), 'Награда', 'the bonus can expire between snapshots');
	snap(12, 0, 0);
	snap(20, 1.2, 260, { fx: heart });
	assert.equal(frame(), 'Награда', 'no repeat on the next opening');
});

test('desktop #570: a fall removes the visible hint even while watching a living ally', t => {
	const { game, snap, frame } = duel(t);
	snap(10, 1.2, 260, { fx: heart });
	assert.match(frame(), /Сердце/);
	snap(10.3, 0.9, 260, { down: true });
	assert.equal(frame(), '');
	game.spectateStep(1);
	assert.equal(game.spectate, 2);
	snap(11.2, 0, 0, { down: true });
	assert.equal(frame(), '');
});

for (const same of [true, false]) {
	test('desktop #570: first usable heart after revival, same window = ' + same, t => {
		const { game, snap, frame, added } = duel(t);
		snap(10, 1.2, 260, { down: true, fx: heart });
		assert.equal(frame(), '');
		game.spectateStep(1);
		assert.equal(frame(), '');
		if (same) snap(10.4, 0.8, 260);
		else {
			snap(11.2, 0, 0, { down: true });
			assert.equal(frame(), '');
			snap(12, 0, 0);
			assert.equal(frame(), '');
			snap(20, 1.2, 260, { fx: heart });
		}
		assert.match(frame(), /Сердце/);
		assert.equal(added.length, 1);
	});
}

test('desktop #570: an overdue effect never announces a closed heart', t => {
	const { snap, frame, added } = duel(t);
	snap(10, 1.2, 260, { fx: heart });
	snap(11.3, 0, 0);
	frame();
	assert.deepEqual(added, []);
	snap(20, 1.2, 260, { fx: heart });
	assert.match(frame(), /Сердце/);
});

test('desktop #570: consecutive crashes stop at expiry and phase immunity, not the last waltz', t => {
	const { snap, frame, added } = duel(t);
	snap(10, 2.2, 0, { fx: crash });
	assert.match(frame(), /оглушён/);
	snap(12.2, 0, 0);
	assert.equal(frame(), '');
	snap(20, 2.2, 0, { fx: crash });
	assert.match(frame(), /оглушён/);
	snap(20.3, 0, 0, { phase: 3 });
	assert.equal(frame(), '');
	snap(30, 2.5, 0, { phase: 3, fx: [['lopen', 0, 0, 2.5, 0, 2.5]] });
	assert.equal(frame(), '');
	assert.equal(added.length, 2);
});
