import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { EVOS, RELICS } from '../public/shared/content.js';
import { Room } from './game.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { UI, WEAPON_FLASH_MS } = await import('../public/js/ui.js');
hooks.deregister();

const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const bind = new Function('game', 'state', 'ui', 'EVOS', 'RELICS',
	main.slice(main.indexOf('game.onEvent ='), main.indexOf('\nfunction pick(')));

for (const [id, name, item] of [['bastion', 'Бастион', true], ['beacon', 'Маяк', true], ['tempest', 'Буревал', false]]) {
	for (const own of [true, false]) {
		test(name + (own ? ' — баннер и строка владельца' : ' — тост союзника'), t => {
			const room = new Room('HUD', () => {});
			room.addPlayer(1, 'Герой', 'knight');
			room.start();
			const hero = room.heroes.get(1);
			const { from, requires } = EVOS[id];
			if (item) assert.ok(room.takeRelic(hero, from));
			else hero.weapons.set(from, { lvl: 5, t: 0 });
			hero.passives.set(requires, 5);
			assert.equal(room.readyEvo(hero), id);
			assert.ok(room.evolve(hero, room.evoCard(hero, id)));
			assert.ok((item ? hero.relics : hero.weapons).has(id));

			const rows = ['hud-relics', 'hud-weapons'].map(id => {
				const classes = new Set();
				return { id, classes, classList: { add: c => classes.add(c), remove: c => classes.delete(c) } };
			});
			globalThis.document = { getElementById: id => rows.find(row => row.id === id) };
			t.after(() => { delete globalThis.document; });
			t.mock.timers.enable({ apis: ['setTimeout'] });
			const notices = [];
			const ui = Object.assign(Object.create(UI.prototype), {
				banner: text => notices.push(text),
				toast: (text, type) => notices.push([text, type]),
			});
			const game = new Game({ send() {} });
			game.meta = () => ({ name: 'Герой' });
			bind(game, { me: own ? hero.pid : 2 }, ui, EVOS, RELICS);
			game.effect(room.fx.at(-1));

			const flashing = () => rows.filter(row => row.classes.has('duo-flash')).map(row => row.id);
			assert.deepEqual({ notices, rows: flashing() }, {
				notices: own ? [(item ? 'Пробуждение: ' : 'Эволюция: ') + name]
					: [[`Герой: ${item ? 'пробуждение' : 'эволюция'} «${name}»`, 'info']],
				rows: own ? [item ? 'hud-relics' : 'hud-weapons'] : [],
			});
			t.mock.timers.tick(WEAPON_FLASH_MS);
			assert.deepEqual(flashing(), []);
		});
	}
}
