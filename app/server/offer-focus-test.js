import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Input } from '../public/js/input.js';

// #410: only the card button itself owns Space for a dash. «Изгнать» is
// beside it in the same wrapper, and «Заменить» can be inside a div.card.
test('Space on a focused offer control leaves native activation intact', () => {
	let keydown;
	const original = globalThis.addEventListener;
	globalThis.addEventListener = (name, fn) => { if (name === 'keydown') keydown = fn; };
	let input;
	try {
		input = new Input({ addEventListener() {} }, {});
	} finally {
		if (original) globalThis.addEventListener = original;
		else delete globalThis.addEventListener;
	}
	input.setEnabled(true);
	let dashes = 0;
	input.onDash = () => dashes++;
	input.spaceOnCards = () => true;

	function press(cls, code = 'Space', inPanel = true) {
		const target = {
			tagName: 'BUTTON',
			classList: { contains: name => name === cls },
			closest: selector => (selector === '#levelup' && inPanel) || (selector === '.card' && cls === 'card-swap-button'),
		};
		const prevented = [];
		const before = dashes;
		for (const repeat of [false, true]) {
			let blocked = false;
			keydown({ target, code, repeat, preventDefault() { blocked = true; } });
			prevented.push(blocked);
		}
		return { prevented, dashes: dashes - before };
	}

	const native = { prevented: [false, false], dashes: 0 };
	assert.deepEqual(press('card'), { prevented: [true, true], dashes: 1 });
	for (const cls of ['card-ban', 'btn', 'card-swap-button']) assert.deepEqual(press(cls), native, cls);
	assert.deepEqual(press('card', 'Enter'), native);
	assert.deepEqual(press('card', 'Space', false), native);
	input.spaceOnCards = () => false; // solo
	assert.deepEqual(press('card'), native);
	assert.deepEqual(press('card-ban'), native);
});
