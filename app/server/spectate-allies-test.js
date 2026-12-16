import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { UI } = await import('../public/js/ui.js');
hooks.deregister();

function node() {
	return {
		children: [], style: {}, attrs: {},
		set textContent(value) { this.children = []; this.text = value; },
		get textContent() { return this.text; },
		appendChild(child) { this.children.push(child); return child; },
		setAttribute(name, value) { this.attrs[name] = String(value); },
		classList: { toggle() {}, add() {}, remove() {} },
		contains: () => false, querySelector: () => null, querySelectorAll: () => [],
	};
}

function fixture(t) {
	const list = node(), previous = globalThis.document;
	globalThis.document = { getElementById: id => id === 'hud-allies' ? list : node(), createElement: node };
	t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document; });
	const ui = Object.assign(Object.create(UI.prototype), { cache: {} });
	const game = new Game({ send() {} });
	game.me = 1;
	const room = new Room('WATCH', (pid, msg) => {
		if (pid === 1 && msg.t === 's') game.onSnapshot(msg);
	});
	const names = ['Илья', 'Саша', 'Саша', 'Александра Широкова'];
	names.forEach((name, i) => room.addPlayer(i + 1, name, 'knight'));
	room.start();
	game.begin(room.startMsg());
	game.running = true;
	const me = room.heroes.get(1);
	const down = pid => room.downHero(room.heroes.get(pid), 'offline');
	const push = () => { room.time += 0.1; room.snapshot(); };
	down(1);
	push();

	function check(pid) {
		ui.updateHud(game);
		assert.equal(game.spectate, pid);
		const rows = list.children;
		assert.equal(rows.length, 3);
		for (const [i, row] of rows.entries()) {
			const ally = i + 2, watched = ally === pid;
			assert.equal(row.attrs['aria-current'], watched ? 'true' : undefined, 'ally ' + ally);
			const name = row.children.find(child => child.className === 'nm');
			const fallen = room.heroes.get(ally).st === 1;
			assert.equal(name.textContent, (fallen ? '✝ ' : '') + names[i + 1]);
			if (watched) {
				assert.equal(row.attrs['aria-label'], names[i + 1] + ', камера на союзнике');
				assert.equal(name.attrs['aria-hidden'], 'true');
			} else {
				assert.equal(row.attrs['aria-label'], undefined);
				assert.equal(name.attrs['aria-hidden'], undefined);
			}
		}
	}
	return { game, me, down, push, check };
}

test('#130: the HUD follows switches between identical allies and return to body on one snapshot', t => {
	const { game, check } = fixture(t);
	check(null);
	game.spectateStep(1); check(2);
	game.spectateStep(1); check(3);
	game.spectateStep(-1); check(2);
	game.returnToBody(); check(null);
});

test('#130: a lost target, interrupted lift, revival and another fall leave no stale marker', t => {
	const { game, me, down, push, check } = fixture(t);
	game.spectateStep(1); check(2);
	down(2); push(); check(3);
	me.rev = 8; push(); check(null);
	me.rev = 3; push(); check(3);
	me.rev = 9; push(); check(null);
	down(3); me.rev = 1; push(); check(null);
	game.spectateStep(1); check(4);
	me.rev = 8; push(); check(null);
	Object.assign(me, { st: 0, hp: me.maxHp, rev: 0 }); push(); check(null);
	down(1); push(); check(null);
	game.spectateStep(1); check(4);
	down(4); push(); check(null);
});
