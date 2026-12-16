import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Input } from '../public/js/input.js';

test('#109: arrow keys select an Altar artifact without moving the hero, including after a reforge', () => {
	const handlers = {};
	const original = globalThis.addEventListener;
	let input;
	try {
		globalThis.addEventListener = (name, fn) => { handlers[name] = fn; };
		input = new Input({ addEventListener() {} }, {});
	} finally {
		if (original) globalThis.addEventListener = original;
		else delete globalThis.addEventListener;
	}
	input.setEnabled(true);
	function down(target, code, props = {}) {
		let prevented = false;
		handlers.keydown({ target, code, ...props, preventDefault() { prevented = true; } });
		return prevented;
	}
	function altar() {
		return Object.assign(new EventTarget(), {
			tagName: 'SELECT', classList: { contains: cls => cls === 'card-swap-select' },
			selectedIndex: 0, options: ['', 'might', 'crit'],
		});
	}
	const field = { tagName: 'CANVAS' };
	const still = { x: 0, y: 0 };
	const list = altar(), refreshed = altar();
	for (const target of [list, refreshed]) {
		const changes = [];
		target.addEventListener('change', () => changes.push(target.options[target.selectedIndex]));
		down(target, 'ArrowUp');
		down(target, 'ArrowDown');
		assert.deepEqual(input.vector(), still);
		down(target, 'ArrowDown', { repeat: true });
		down(target, 'ArrowDown');
		down(target, 'ArrowUp');
		assert.deepEqual(changes, ['might', 'crit', 'might']);
		for (const code of ['ArrowLeft', 'ArrowRight', 'Tab', 'Enter']) assert.equal(down(target, code), false);
		assert.equal(down(target, 'ArrowDown', { altKey: true }), false);
		assert.equal(target.selectedIndex, 1);
		assert.deepEqual(input.vector(), still);
	}
	assert.equal(down({ tagName: 'SELECT' }, 'ArrowDown'), false);
	assert.equal(down(refreshed, 'KeyW'), true);
	assert.deepEqual(input.vector(), { x: 0, y: -1 });
	handlers.keyup({ target: field, code: 'KeyW' });

	// A release can land in the list even though the press started in the game.
	assert.equal(down(field, 'ArrowRight'), true);
	assert.deepEqual(input.vector(), { x: 1, y: 0 });
	handlers.keyup({ target: refreshed, code: 'ArrowRight' });
	assert.deepEqual(input.vector(), still);
});
