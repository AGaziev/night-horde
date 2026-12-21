import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';
import { HEROES } from '../public/shared/content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, P } = await import('../public/js/game.js');
hooks.deregister();

function start(ids, living = true) {
	const room = new Room('BASE', () => {});
	if (living) room.setRuleset('living');
	ids.forEach((hero, index) => room.addPlayer(index + 1, hero, hero));
	assert.ok(room.start());
	return room;
}

test('Living starts trade health for mobility across all eight weapons', () => {
	const ids = Object.keys(HEROES);
	const heroes = [ids.slice(0, 4), ids.slice(4)].flatMap(team => [...start(team).heroes.values()])
		.sort((a,b) => a.speed - b.speed);
	assert.equal(heroes.length, 8);
	assert.equal(new Set(heroes.map(h => h.speed)).size, 8);
	assert.equal(new Set(heroes.map(h => h.maxHp)).size, 8);
	assert.deepEqual(heroes.slice(0, 2).map(h => h.hero), ['smith', 'knight']);
	assert.equal(heroes.at(-1).hero, 'ranger');
	for (const [i,h] of heroes.entries()) {
		assert.equal(h.hp, h.maxHp);
		assert.equal(h.maxHp, h.baseHp);
		if (i) assert.ok(heroes[i-1].maxHp > h.maxHp);
	}
	const classic = start(ids, false);
	for (const h of classic.heroes.values()) {
		assert.equal(h.speed, HEROES[h.hero].speed);
		assert.equal(h.maxHp, HEROES[h.hero].hp);
	}
});

test('server health and browser movement agree at spawn, after upgrades and on late entry', () => {
	const input = { vector: () => ({x:1,y:0}), aim: () => null };
	const game = new Game({ send() {} });
	for (const hero of Object.keys(HEROES)) {
		const room = start([hero === 'smith' ? 'knight' : 'smith']);
		room.lateJoin = true;
		assert.equal(room.beginLateJoin(2, hero, hero), null);
		const h = room.heroes.get(2);
		const initial = start([h.hero]).heroes.get(1);
		assert.equal(h.speed, initial.speed);
		assert.equal(h.hp, initial.hp);
		for (const copies of [0,2]) {
			if (copies) {
				room.livingAward(h, 'vitality', 'level', copies);
				room.livingAward(h, 'speed', 'level', copies);
			}
			const row = room.snapshot().p.find(p => p[P.pid] === h.pid);
			assert.equal(row[P.hp], initial.hp + 15*copies);
			assert.equal(row[P.maxHp], row[P.hp]);
			game.me = h.pid;
			game.begin(room.startMsg());
			game.living = { build: h.build };
			const x = game.local.x;
			game.update(1/30, input);
			assert.ok(Math.abs((game.local.x-x)*30 - h.speed*h.mods.speedMul) < 1e-6, h.hero);
		}
	}
});
