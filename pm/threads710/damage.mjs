// node damage.mjs <app dir>: one seeded fight per hero and deck, prints the health of every enemy as a hash.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const app = process.argv[2];
const src = p => pathToFileURL(app + '/' + p).href;
const { Room } = await import(src('server/game.js'));
const { HEROES, TICK_HZ } = await import(src('public/shared/content.js'));
const { gearOf, generator } = await import(src('public/shared/arsenal.js'));
const decks = { cord: ['cord'], cords: ['cord', 'cord', 'cord', 'cordWeight', 'cordWeight', 'spindle'], two: ['flag', 'two'], all: ['cord', 'cord', 'flag', 'two', 'blast'] };
for (const hero in HEROES) for (const deck in decks) {
	Math.random = generator(710);
	const room = new Room('ROPE', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Hero', hero);
	room.start();
	const h = room.heroes.get(1);
	h.smithy.items = decks[deck].slice();
	h.smithy.stage = decks[deck].length;
	h.arsenal = gearOf(decks[deck]);
	room.recalcMods(h);
	h.maxHp = h.hp = 1e6;
	room.spawn = () => {};
	room.enemies.length = 0;
	for (let i = 0; i < 40; i++) room.spawnEnemy(['ghoul', 'skel', 'brute'][i % 3], [h], 40, [h.x + Math.cos(i) * (60 + i * 7), h.y + Math.sin(i) * (60 + i * 7)]);
	const trace = [];
	let wires = 0;
	for (let i = 0; i < 20 * TICK_HZ; i++) {
		const t = i / TICK_HZ;
		if (t % 4 > 1) { h.x += Math.cos(t * 1.3) * 5; h.y += Math.sin(t * 1.3) * 5; }
		h.hp = h.maxHp;
		room.tick(1 / TICK_HZ);
		wires += room.fx.filter(f => f[0] === 'wire' || f[0] === 'thread').length;
		if (i % 15 === 0) trace.push(room.enemies.map(e => [e.id, Math.round(e.hp * 1000)]), Math.round(h.dmg * 1000));
	}
	console.log(hero, deck, createHash('sha256').update(JSON.stringify(trace)).digest('hex').slice(0, 16), Math.round(h.dmg), 'cord', h.arsenalStats?.cord ?? 0, 'two', h.arsenalStats?.two ?? 0);
}
