// #693. One level is one card that gives two things, evolutions follow the earned level and pass the queue.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEROES, STAR_SHARD, forgeXpForNext, xpForNext } from '../public/shared/content.js';
import { allowed, bagOf, common, dealt, gearOf, generator, ownedInfo, specs } from '../public/shared/arsenal.js';
import { EVOLUTION, EVOLUTION_HANDS, FOLLOWUP, evolutionCards } from '../public/shared/evolutions.js';
import { smithyBuild } from '../public/shared/smithy.js';
import { Room } from './game.js';

const isEvolution = id => Object.hasOwn(evolutionCards, id);
const isLine = id => common[id][1] === 5 && id !== 'bandage';

// The only cards that may give one thing by the rules of #693: the first one, a new evolution, the last of several
// ranks and a link with one rank whose base is full.
const single = (b, id) => {
	const [max, group, , , , , needs] = common[id];
	if (max === 1 && group === 3) return b[needs[0]] === common[needs[0]][0];
	return !Object.keys(b).length || group === EVOLUTION || (max > 1 && b[id] === max - 1);
};

function party(heroes = ['knight'], { flags = { smithy: true, forgeItems: true, forgeLevels: true }, seed = 7 } = {}) {
	const r = new Room('PACE', () => {}, flags);
	r.setMode('night');
	heroes.forEach((hero, i) => r.addPlayer(i + 1, hero, hero, null, String(i + 1)));
	assert.ok(r.start());
	const h = r.heroes.get(1);
	h.forgeSeed = seed;
	const level = (n = 1) => { while (n--) r.addXp(h, r.xpNeed(h)); };
	const pick = i => r.handle(1, { t: 'smithy', id: h.smithyChoice.id, i });
	const evolves = () => h.smithyChoice.options.some(isEvolution);
	const plain = () => pick(h.smithyChoice.options.findIndex(id => !isEvolution(id) && common[id][1] !== 5));
	return { r, h, level, pick, plain, evolves };
}

test('#693 a level costs two old ones from the second on, so sixty decisions become thirty', () => {
	for (const players of [1, 2, 4, 8]) {
		let old = xpForNext(1, players), now = forgeXpForNext(1, players);
		assert.equal(now, old, 'the first card comes as early as before');
		for (let n = 2; n <= 32; n++) {
			old += xpForNext(2 * n - 2, players) + xpForNext(2 * n - 1, players);
			now += forgeXpForNext(n, players);
			assert.ok(Math.abs(now - old) <= n + 1, players + ' players, level ' + n + ': ' + now + ' / ' + old);
		}
	}
});

test('#693 a card brings a property the hero does not have, then two ranks of its own', () => {
	assert.deepEqual(dealt({}, 'edge'), ['edge'], 'the first card comes alone');
	const b = { cord: 1 };
	const take = id => { const gain = dealt(b, id); for (const k of gain) b[k] = (b[k] || 0) + 1; return gain; };
	assert.deepEqual(take('cord'), ['cord', 'spindle']);
	assert.deepEqual(take('cord'), ['cord', 'cordWeight']);
	assert.deepEqual(dealt(b, 'cord'), [], 'a full card is never offered');
	assert.deepEqual(take('edge'), ['edge', 'ash']);
	assert.deepEqual(take('edge'), ['edge', 'edge']);
	assert.deepEqual(take('width'), ['width', 'width'], 'another card with the same pal');
	assert.deepEqual(take('ash'), ['ash', 'fires']);
	assert.deepEqual(take('flint'), ['flint', 'flint'], 'a find without links');
	assert.deepEqual(take('reach'), ['reach', 'reach']);
	assert.deepEqual(dealt({ cord: 1, spindle: 1, cordWeight: 1, flag: 2, two: 1, buckle: 1, silk: 1 }, 'flag'), ['flag'], 'one rank left');
	assert.deepEqual(dealt(b, 'bandage'), ['bandage', 'bandage']);
	// A link with one rank brings a rank of its base, also the last one. A full base gives nothing more.
	for (const [id, base] of [['spindle', 'cord'], ['stop', 'spring'], ['double', 'spring'], ['two', 'flag'], ['buckle', 'flag'], ['fires', 'ash'], ['spool', 'scythe']]) {
		const max = common[base][0];
		for (let n = 1; n < max; n++) assert.deepEqual(dealt({ [base]: n }, id), [id, base], id + ' at ' + n);
		assert.deepEqual(dealt({ [base]: max }, id), [id], id + ' with a full base');
	}
});

test('#693 no card of any hero passes a limit or closes another card on its own', () => {
	for (const hero of Object.keys(HEROES)) for (let seed = 1; seed <= 12; seed++) {
		const random = generator(seed * 7919), b = {};
		for (let n = 0; n < 45; n++) {
			const open = Object.keys(common).filter(id => common[id][1] <= FOLLOWUP && allowed(b, id, hero));
			const id = open[Math.floor(random() * open.length)], gain = dealt(b, id);
			assert.equal(gain[0], id);
			assert.ok(gain.length === 2 || single(b, id), id);
			for (const k of gain) {
				if (k !== id) assert.ok(allowed(b, k, hero) || common[k][6]?.includes(id), id + ' + ' + k);
				b[k] = (b[k] || 0) + 1;
				assert.ok(b[k] <= common[k][0], id + ' stays within the limit of ' + k);
			}
			if (common[id][1] === EVOLUTION) assert.deepEqual(gain, b[id] > 1 ? [id, 'edge'] : [id]);
			if (common[id][1] === FOLLOWUP && n) assert.deepEqual(gain, [id, 'edge']);
		}
		for (const family of [['cord', 'spring', 'flag'], ['pin', 'blast', 'ice'], ['hammer', 'fly']])
			assert.ok(family.filter(k => b[k]).length <= 2 - (family.length === 2), family.join());
	}
});

test('#718 every decision gives all the card promises and thirty of them a full build, whatever the hero and the draw', () => {
	for (const [i, hero] of Object.keys(HEROES).entries()) {
		const sizes = [];
		for (let seed = 40 * i + 1; seed <= 40 * i + 40; seed++) { // every hero has draws of his own
			const { h, level, pick } = party([hero], { seed: Math.imul(seed, 0x9e3779b1) >>> 0 });
			level(29);
			for (let n = 0; n < 29; n++) {
				const id = h.smithyChoice.options[n % 3], before = h.arsenal, size = h.smithy.items.length;
				pick(n % 3);
				const got = h.smithy.items.length - size;
				assert.ok(got === 2 || (got === 1 && single(before, id)), hero + ', seed ' + seed + ', ' + id + ': ' + got);
			}
			sizes.push(h.smithy.items.length);
		}
		// One build has about 46 to 56 things: evolutions and last ranks come alone. The averages over these fixed seeds are near 52.
		const mean = sizes.reduce((a, b) => a + b) / sizes.length;
		assert.ok(mean >= 51, hero + ': ' + mean);
	}
});

test('#693 the ranks follow from the taken cards alone', () => {
	const bag = gearOf(bagOf(['cord', 'edge', 'spindle', 'heart', 'edge']));
	assert.deepEqual(bag, { cord: 2, edge: 3, ash: 1, spindle: 1, heart: 2 });
	assert.deepEqual(specs('knight', bag), specs('knight', { cord: 2, edge: 3, ash: 1, spindle: 1, heart: 2 }));
});

test('#693 without a queue evolutions come exactly on their levels', () => {
	const { h, level, plain, evolves } = party();
	for (let n = 1; n <= 24; n++) {
		level();
		assert.equal(evolves(), EVOLUTION_HANDS.includes(n), 'level ' + (n + 1));
		plain();
	}
	assert.equal(h.smithyChoice, null);
});

test('#693 a queue never delays an evolution by more than the open hand', () => {
	for (const waiting of [2, 5, 8]) {
		const { h, level, plain, evolves } = party();
		level(4 - 1);
		const open = h.smithyChoice;
		plain();
		level(waiting);
		assert.notEqual(h.smithyChoice.id, open.id);
		// The fourth level is earned while the second hand is open. The open hand must not change under the fingers.
		const { id } = h.smithyChoice;
		assert.equal(evolves(), false);
		plain();
		assert.notEqual(h.smithyChoice.id, id);
		assert.equal(evolves(), true, waiting + ' in the queue');
	}
	// Two earned turns come one after another.
	const { h, level, plain, evolves } = party();
	level(6);
	plain();
	assert.equal(evolves(), true);
	plain();
	assert.equal(evolves(), true);
	plain();
	assert.equal(evolves(), false);
	assert.equal(h.evoTurns, 2);
});

test('#693 T stays inside the same turn, a reconnect does not spend it', () => {
	const { r, h, level, pick, plain, evolves } = party();
	level(4);
	plain();
	assert.equal(evolves(), true);
	const seen = new Set(h.smithyChoice.options.filter(isEvolution));
	assert.equal(seen.size, 2);
	const { id } = h.smithyChoice;
	r.setOffline(1, true);
	r.setOffline(1, false);
	r.resync(1);
	assert.equal(h.smithyChoice.id, id);
	for (let i = 0; i < 3; i++) {
		pick(-1);
		const left = h.smithyChoice.options.filter(isEvolution);
		assert.equal(left.length, 1);
		seen.add(left[0]);
	}
	assert.equal(seen.size, 3, 'T reaches the third move and keeps it');
	assert.equal(h.evoTurns, 1);
	pick(h.smithyChoice.options.findIndex(isEvolution));
	assert.ok(isEvolution(h.smithy.items.at(-1)), 'an evolution comes alone');
});

test('#693 an evolution on a fifth hand moves «Стойкость» to the next one and never drops it', () => {
	const { h, level, plain, evolves } = party();
	const line = () => h.smithyChoice.options.some(isLine);
	for (let n = 1; n <= 3; n++) { level(); plain(); }
	level(6);
	assert.ok(evolves() && !line());
	plain(); // the hand of the fourth level, the sixth is earned too and lands on the fifth hand
	assert.ok(evolves() && !line());
	plain();
	assert.ok(evolves() && !line(), 'the ninth level is earned too, its turn goes on ahead of the line');
	plain();
	assert.ok(!evolves() && line(), 'the line comes right after');
	plain();
	assert.ok(!line());
});

test('#693 a refused line skips the next show even when an evolution moved that show', () => {
	let moved = 0;
	for (let seed = 1; seed <= 40; seed++) {
		const { h, level, plain, evolves } = party(['knight'], { seed: Math.imul(seed, 0x9e3779b1) >>> 0 });
		const line = () => h.smithyChoice.options.find(isLine);
		for (let n = 1; n <= 4; n++) { level(); plain(); }
		level();
		const refused = line();
		assert.ok(refused);
		plain();
		for (let n = 6; n <= 8; n++) { level(); plain(); }
		h.hp = h.maxHp * 0.3; // the bandage takes the ninth hand, the evolution the tenth, the line the eleventh
		level();
		assert.ok(h.smithyChoice.options.includes('bandage'));
		plain();
		level();
		assert.ok(evolves() && !line());
		plain();
		level();
		if (line()) moved++;
		assert.notEqual(line(), refused, 'seed ' + seed);
	}
	assert.equal(moved, 40);
});

test('#693 a late ally gets a move of the body first, then every earned evolution', () => {
	const { r, h, level } = party();
	r.time = 25;
	level(14);
	assert.equal(r.beginLateJoin(2, 'Игрок', 'witch', null, '2'), null);
	const ally = r.heroes.get(2);
	assert.equal(ally.level, h.level - 1);
	const kinds = [];
	for (let n = 0; n < 6; n++) {
		const { id, options } = ally.smithyChoice;
		kinds.push(options.some(isEvolution) ? 'evolution' : options.some(isLine) ? 'line' : 'plain');
		r.handle(2, { t: 'smithy', id, i: Math.max(0, options.findIndex(isEvolution)) });
	}
	assert.deepEqual(kinds, ['plain', 'evolution', 'evolution', 'evolution', 'evolution', 'line']);
});

test('#693 the build describes the whole step of a card, an old run keeps the single one', () => {
	const picks = ['cord', 'mail', 'edge', 'edge'], ranks = gearOf(bagOf(picks));
	assert.deepEqual(ranks, { cord: 1, mail: 2, edge: 3, ash: 1 });
	assert.match(ownedInfo('knight', ranks, 'mail', picks).body, /6%/);
	assert.doesNotMatch(ownedInfo('knight', ranks, 'mail', picks).body, /вместо 3%/);
	assert.match(ownedInfo('knight', ranks, 'mail').body, /6% вместо 3%/);
	assert.match(ownedInfo('knight', ranks, 'mail', ['gone', ...picks]).body, /6%/, 'a card that left the catalogue');
	assert.match(ownedInfo('knight', ranks, 'edge', picks).body, /\+24%/);
	assert.match(ownedInfo('knight', gearOf(bagOf(picks.slice(0, 3))), 'edge', picks.slice(0, 3)).body, /\+12%/);
});

test('#693 the bandage of a wounded hero goes first and keeps the turn of the evolution', () => {
	const { h, level, pick, plain, evolves } = party();
	for (let n = 1; n <= 3; n++) { level(); plain(); }
	h.hp = h.maxHp * 0.3;
	level();
	assert.ok(h.smithyChoice.options.includes('bandage'));
	assert.equal(evolves(), false);
	assert.equal(h.evoTurns, 0);
	level();
	pick(h.smithyChoice.options.indexOf('bandage'));
	assert.equal(h.vitals.aid, 1);
	assert.equal(evolves(), true);
});

test('#693 shares of a level keep their experience, other rules keep their numbers', () => {
	const forge = party();
	forge.level(9);
	for (const share of [0.2, 0.25, STAR_SHARD.lvlFrac]) {
		const before = forge.h.xp;
		forge.r.addLevelShare(forge.h, share);
		const got = forge.h.xp - before;
		assert.ok(Math.abs(got - forge.r.xpNeed(forge.h) * share / 2) < 1e-9);
		assert.ok(Math.abs(got / (xpForNext(19) * share) - 1) < 0.06, 'the same experience as at the old level');
	}
	const old = party(['knight'], { flags: {} });
	assert.equal(old.r.xpNeed(old.h), xpForNext(1));
	old.h.level = 10;
	assert.equal(old.r.xpNeed(old.h), xpForNext(10));
	old.r.addLevelShare(old.h, 0.2);
	assert.ok(Math.abs(old.h.xp - xpForNext(10) * 0.2) < 1e-9);
	assert.equal(party(['knight'], { flags: { smithy: true, forgeItems: true } }).h.smithy.picks, undefined);
});

test('#693 the build carries the taken cards apart from their ranks, an old record has only ranks', () => {
	const { h, level, plain } = party();
	level(3);
	for (let i = 0; i < 3; i++) plain();
	const build = smithyBuild(h.smithy);
	assert.equal(build.picks.length, 3);
	assert.equal(build.stage, 3);
	assert.equal(build.items.length, 5);
	assert.notEqual(build.picks, h.smithy.picks);
	const { picks, ...old } = build;
	assert.equal('picks' in smithyBuild(old), false);
});
