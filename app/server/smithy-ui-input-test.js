import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Input } from '../public/js/input.js';

function keyboard() {
	const listeners = {};
	const original = globalThis.addEventListener;
	globalThis.addEventListener = (name, fn) => { listeners[name] = fn; };
	let input;
	try {
		input = new Input({ addEventListener() {} }, {});
	} finally {
		if (original) globalThis.addEventListener = original;
		else delete globalThis.addEventListener;
	}
	input.setEnabled(true);
	const events = [];
	input.onSmithy = action => events.push(action);
	input.onDigit = n => events.push('card' + n);
	input.onReroll = () => events.push('reroll');
	input.onDash = () => events.push('dash');
	const press = (code, options = {}) => listeners.keydown({ code, preventDefault() {}, ...options });
	return { input, events, press };
}

test('#662: one hand can move, dash on a focused smithy button and choose all four properties', () => {
	const { input, events, press } = keyboard();
	press('KeyW');
	const target = { tagName: 'BUTTON', classList: { contains: cls => cls === 'smithy-action' } };
	press('Space', { target });
	press('Space', { target, repeat: true });
	for (const code of ['Digit1', 'Numpad2', 'Digit3', 'Digit4', 'Numpad4', 'Digit5']) press(code);
	assert.deepEqual(events, ['dash', 0, 1, 2, 3, 3]);
	assert.equal(input.vector().y, -1);
	// Reading or the menu pauses movement in solo. The choice remains usable.
	input.setEnabled(false);
	press('KeyR');
	press('Digit3');
	assert.deepEqual(events.slice(-2), ['read', 2]);
});

test('#662: typing, held keys and shortcuts cannot select or open a smithy choice', () => {
	const { events, press } = keyboard();
	for (const code of ['Digit1', 'Numpad2', 'Digit4', 'KeyR']) {
		for (const flag of ['repeat', 'metaKey', 'ctrlKey', 'shiftKey', 'altKey', 'defaultPrevented', 'isComposing']) press(code, { [flag]: true });
		for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) press(code, { target: { tagName } });
		press(code, { target: { isContentEditable: true } });
	}
	assert.deepEqual(events, []);
});

test('#662: the original draft still has three digits and R rerolls', () => {
	const { input, events, press } = keyboard();
	input.onSmithy = null;
	for (const code of ['Digit1', 'Numpad2', 'Digit3', 'Digit4', 'KeyR']) press(code);
	assert.deepEqual(events, ['card0', 'card1', 'card2', 'reroll']);
});
