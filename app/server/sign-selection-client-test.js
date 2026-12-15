import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(new URL('../public/js/hats.js', import.meta.url), 'utf8')
	.replace('/shared/hats.js', new URL('../public/shared/hats.js', import.meta.url).href);
const { renderHatCard } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

class Element extends EventTarget {
	children = [];
	dataset = {};
	style = { setProperty() {} };
	setAttribute() {}
	append(...nodes) { this.children.push(...nodes); }
	appendChild(node) { this.append(node); }
	click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
}

for (const order of [['halo', 'hood', 'halo'], ['hood', 'halo', 'hood'], ['halo']]) {
	test('results keep only the worn sign disabled: ' + order.join(' → '), (t) => {
		const previous = globalThis.document;
		globalThis.document = { createElement: () => new Element() };
		t.after(() => { globalThis.document = previous; });

		const box = new Element();
		const mine = order.length === 1 ? ['halo'] : ['halo', 'hood'];
		const picks = [];
		renderHatCard(box, { mine, current: 'crown', onWear: (id) => picks.push(id) });
		const buttons = new Map(box.children.map((card) => {
			const [pic, text] = card.children;
			return [pic.dataset.sign, text.children.find((node) => node.type === 'button')];
		}));
		function check(current) {
			for (const id of mine) {
				const button = buttons.get(id);
				assert.equal(button.disabled, id === current, id + ' disabled');
				assert.equal(button.textContent, id === current ? 'Надет' : 'Надеть');
			}
		}
		check('crown');
		for (const id of order) {
			buttons.get(id).click();
			check(id);
		}
		assert.deepEqual(picks, order);
	});
}
