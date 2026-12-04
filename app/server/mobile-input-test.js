import assert from 'node:assert/strict';

// Issue #16: mobile input on a fake DOM. The touch joystick starts only for touch on an enabled field, ends on
// pointerup / pointercancel / lostpointercapture and when the page goes to the background; a field tap that the
// game consumes (the open chat) does not steer the hero; a second finger can tap a button (an upgrade card) while
// the first one holds the joystick, and a native click after it never counts twice.
class Target {
	constructor() { this.listeners = {}; }
	addEventListener(type, fn, capture) { (this.listeners[type] ??= []).push({ fn, capture: !!capture }); }
	fire(type, ev = {}) {
		const e = { defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...ev };
		const list = this.listeners[type] ?? [];
		for (const { fn } of [...list.filter(l => l.capture), ...list.filter(l => !l.capture)]) { if (e.stopped) break; fn(e); }
		return e;
	}
}
const saved = {};
for (const k of ['addEventListener', 'document']) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
const win = new Target();
const doc = Object.assign(new Target(), { hidden: false });
Object.defineProperty(globalThis, 'addEventListener', { configurable: true, writable: true, value: win.addEventListener.bind(win) });
Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
try {
	const { Input, secondFingerTaps } = await import('../public/js/input.js');
	const surface = Object.assign(new Target(), { captured: [], setPointerCapture(id) { this.captured.push(id); } });
	const joyEl = { hidden: true, style: {}, firstElementChild: { style: {} } };
	const input = new Input(surface, joyEl);
	const touch = (type, id, x, y, extra = {}) => surface.fire(type, { pointerType: 'touch', pointerId: id, clientX: x, clientY: y, ...extra });

	// Disabled (menu, lobby, pause): a touch never starts the joystick.
	touch('pointerdown', 1, 200, 400);
	assert.equal(input.joy.active, false, 'disabled input ignores touch');
	input.setEnabled(true);
	// A mouse never starts the joystick.
	surface.fire('pointerdown', { pointerType: 'mouse', pointerId: 9, clientX: 200, clientY: 400 });
	assert.equal(input.joy.active, false, 'mouse does not start the joystick');

	// Touch on the field: joystick follows the finger, the vector points right.
	const down = touch('pointerdown', 1, 200, 400);
	assert.equal(down.defaultPrevented, true, 'the field owns the touch');
	assert.equal(input.joy.active, true);
	assert.equal(joyEl.hidden, false);
	touch('pointermove', 1, 250, 400);
	assert.deepEqual({ ...input.vector() }, { x: 1, y: 0 });
	// A second finger does not take the joystick over.
	touch('pointerdown', 2, 100, 100);
	assert.equal(input.joy.id, 1, 'second finger leaves the joystick alone');
	touch('pointerup', 1, 250, 400);
	assert.equal(input.joy.active, false);
	assert.equal(joyEl.hidden, true);

	// pointercancel (system gesture) and lostpointercapture end the joystick.
	for (const ending of ['pointercancel', 'lostpointercapture']) {
		touch('pointerdown', 3, 200, 400); touch('pointermove', 3, 200, 350);
		assert.equal(input.joy.active, true);
		touch(ending, 3, 200, 350);
		assert.equal(input.joy.active, false, `${ending} ends the joystick`);
		assert.deepEqual({ ...input.vector() }, { x: 0, y: 0 });
	}

	// App switch / locked phone with the finger down: back in the game the hero does not keep walking.
	touch('pointerdown', 4, 200, 400); touch('pointermove', 4, 200, 450);
	doc.hidden = true; doc.fire('visibilitychange'); doc.hidden = false;
	assert.equal(input.joy.active, false, 'background drops the joystick');
	assert.deepEqual({ ...input.vector() }, { x: 0, y: 0 });

	// A consumed field tap (main.js closes the open chat) does not steer the hero.
	let consumed = 0;
	input.onSurfaceDown = () => { consumed++; return true; };
	const tap = touch('pointerdown', 5, 200, 400);
	assert.equal(consumed, 1);
	assert.equal(tap.defaultPrevented, true, 'the tap does not reach the browser');
	assert.equal(input.joy.active, false, 'a consumed tap starts no joystick');
	input.onSurfaceDown = () => false;
	touch('pointerdown', 6, 200, 400);
	assert.equal(input.joy.active, true, 'an unconsumed tap starts the joystick');
	touch('pointerup', 6, 200, 400);

	// Second finger on an upgrade card: one click per tap, none for a drag, primary touches and mice left to the browser.
	const root = Object.assign(new Target(), { contains: (n) => n === card || n === off });
	let clicks = 0;
	const card = { disabled: false, click() { clicks++; root.fire('click', { isTrusted: false, target: inner }); } };
	const off = { disabled: true, click() { clicks++; } };
	const inner = { closest: (sel) => sel === 'button' ? card : null };
	const offInner = { closest: (sel) => sel === 'button' ? off : null };
	root.addEventListener('click', () => picks++);
	let picks = 0;
	secondFingerTaps(root);
	const ptr = (type, id, x, y, target, extra = {}) => root.fire(type, { pointerType: 'touch', isPrimary: false, pointerId: id, clientX: x, clientY: y, target, ...extra });
	ptr('pointerdown', 7, 100, 600, inner); ptr('pointerup', 7, 104, 603, inner);
	assert.equal(clicks, 1, 'second-finger tap clicks the card');
	assert.equal(picks, 1, 'the card handler runs once');
	// The browser's own click right after it is swallowed.
	const native = root.fire('click', { isTrusted: true, target: inner });
	assert.equal(native.stopped, true, 'a native click after the tap is swallowed');
	assert.equal(picks, 1);
	// A drag over the card scrolls the panel and picks nothing.
	ptr('pointerdown', 8, 100, 600, inner); ptr('pointerup', 8, 100, 660, inner);
	assert.equal(clicks, 1, 'a drag is not a tap');
	// Disabled buttons, cancelled pointers, primary touches and mice are not clicked.
	ptr('pointerdown', 9, 100, 600, offInner); ptr('pointerup', 9, 100, 600, offInner);
	ptr('pointerdown', 10, 100, 600, inner); ptr('pointercancel', 10, 100, 600, inner); ptr('pointerup', 10, 100, 600, inner);
	ptr('pointerdown', 11, 100, 600, inner, { isPrimary: true }); ptr('pointerup', 11, 100, 600, inner, { isPrimary: true });
	ptr('pointerdown', 12, 100, 600, inner, { pointerType: 'mouse' }); ptr('pointerup', 12, 100, 600, inner, { pointerType: 'mouse' });
	assert.equal(clicks, 1, 'only a second-finger tap on an enabled button clicks');
	console.log('Mobile input: touch joystick, cancel/capture/background reset, consumed field tap, second-finger card tap: OK');
} finally {
	for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
}
