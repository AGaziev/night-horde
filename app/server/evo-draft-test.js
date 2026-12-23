import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { HEROES, xpForNext } from '../public/shared/content.js';
import { allowed, cardInfo, common, gearOf, options, specs } from '../public/shared/arsenal.js';
import { EVOLUTION, FOLLOWUP, RETIRED, SPECIAL_LIMIT, evolutionCards, iconStrip, retiredCards } from '../public/shared/evolutions.js';

const isEvolution = id => Object.hasOwn(evolutionCards, id);
const owned = hero => Object.keys(evolutionCards).filter(id => evolutionCards[id][7] === hero);

test('#685 Every evolution has a separate owner-only follow-up, with no free stats or leaked recipe', () => {
	assert.equal(Object.keys(evolutionCards).length, 48);
	for (const hero in HEROES) {
		const forms = owned(hero);
		assert.equal(forms.length, 6, 'three moves, each with its own development');
		for (const id of forms) {
			const [, group, title, , , , needs, , frame] = common[id];
			assert.equal(allowed({}, id, hero), group === EVOLUTION);
			assert(!allowed({ [id]: 1 }, id, hero));
			assert.deepEqual(specs(hero, { [id]: 1 }), specs(hero, {}));
			if (group === FOLLOWUP) {
				assert.equal(needs.length, 1);
				assert.equal(common[needs[0]][1], EVOLUTION);
				assert.equal(common[needs[0]][8] + 1, frame);
				assert.equal(iconStrip[frame], id);
				assert(allowed({ [needs[0]]: 1 }, id, hero));
			}
			for (const h in HEROES) if (hero !== h) assert(!allowed(gearOf(needs ?? []), id, h));
			for (const key of Object.keys(common).filter(k => !isEvolution(k))) {
				const c = cardInfo(hero, {}, key);
				assert(![c.body, c.note].some(s => s.includes('«' + title + '»')), key);
			}
		}
	}
	assert(!allowed({}, 'noSuchCard', 'ranger'));
});

test('#687 A card retired after v97 or v98 keeps its name in an old run and is never dealt again', () => {
	const v97 = ['focus', 'pierce', 'sabbath', 'cackle', 'quicksilver', 'gild', 'fuel', 'firewall', 'ranks', 'hook',
		'orb', 'arc', 'outpost', 'rebound', 'whirl', 'tremor', 'chime', 'reprise', 'stormcallerBow', 'stormcallerSparrows'];
	for (const id of v97) assert(common[id], id);
	for (const id of Object.keys(retiredCards)) {
		const hero = common[id][7];
		assert.equal(common[id][1], RETIRED);
		assert(!evolutionCards[id]);
		assert(iconStrip[common[id][8]].startsWith('old_'));
		assert(!allowed({}, id, hero));
		const c = cardInfo(hero, { [id]: 1 }, id);
		assert(c.title && c.body && c.note);
	}
});

test('#694 The page scales the icon strip to the number of pictures in it', () => {
	const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
	const strip = fs.readFileSync(new URL('../public/sprites/evo_cards.png', import.meta.url));
	assert.equal(strip.readUInt32BE(16), iconStrip.length * 32);
	assert.equal(Number(css.match(/evo_cards\.png'\) no-repeat 0 0 \/ (\d+)px/)[1]), iconStrip.length * 16);
});

test('#687 Two modes, eight independent queues, six special hands and always an ordinary alternative', () => {
	for (const mode of ['lunch', 'night']) {
		const r = new Room('EVOS', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
		r.setMode(mode);
		Object.keys(HEROES).forEach((hero, i) => r.addPlayer(i + 1, hero, hero, null, String(i + 1)));
		assert(r.start());
		const heroes = [...r.heroes.values()];
		for (const h of heroes) {
			h.forgeSeed = 17;
			for (let k = 0; k < 58; k++) r.addXp(h, xpForNext(h.level, heroes.length));
			assert.equal(h.smithy.stage, 0);
		}
		for (let k = 0; k < 58; k++) {
			for (const h of heroes) {
				const { id, options: cards } = h.smithyChoice;
				assert.equal(h.smithy.stage, k);
				assert.equal(new Set(cards).size, 3);
				assert.equal(h.weapons.size, 1);
				const special = cards.filter(isEvolution);
				assert(special.length <= 2);
				assert(cards.some(id => !isEvolution(id)));
				if (![8, 13, 18, 23, 33, 48].includes(k + 1)) assert.equal(special.length, 0);
				if (k === 7) assert.equal(special.length, 2);
				for (const key of special) {
					assert(owned(h.hero).includes(key));
					for (const need of common[key][6] ?? []) {
						assert(h.arsenal[need]);
						assert(k - h.smithy.items.indexOf(need) >= 4);
					}
				}
				const i = k === 2 ? 0 : special.length ? cards.indexOf(special[0]) : 0;
				r.handle(h.pid, { t: 'smithy', id, i });
				r.handle(h.pid, { t: 'smithy', id, i });
				assert.equal(h.smithy.items.length, k + 1);
			}
		}
		for (const h of heroes) {
			assert.equal(h.smithyChoice, null);
			const special = h.smithy.items.filter(isEvolution);
			assert.equal(special.length, SPECIAL_LIMIT);
			assert(special.every(id => owned(h.hero).includes(id)));
		}
	}
});

test('#685 Either flask line can start. Skips, T, missing signatures and low HP keep three real choices', () => {
	const starts = new Set();
	for (const third of ['teeth', 'special', 'stop']) {
		const ids = ['spring', 'ice', third, 'edge', 'heart', 'edge', 'dash'];
		const initial = options('alchemist', ids, 51);
		assert.equal(initial.filter(isEvolution).length, 2);
		for (const id of initial.filter(isEvolution)) starts.add(id);
		const reroll = options('alchemist', ids, 51, 1);
		assert.ok(reroll.every(id => !initial.includes(id)));
		const aid = options('alchemist', ids, 51, 0, 'bandage');
		assert(aid.includes('bandage') && !aid.some(isEvolution));
		assert.deepEqual(gearOf(ids).quicksilver, undefined);
		assert.deepEqual(gearOf(ids).fuel, undefined);
		const later = options('alchemist', ids.concat(Array(5).fill('edge')), 51);
		assert(later.some(isEvolution));
	}
	assert(starts.has('fuel') && starts.has('quicksilver'));
});

test('#685 T replaces the actual hand even when an emergency bandage displaced an evolution', () => {
	for (const mode of ['lunch', 'night']) {
		const r = new Room('AID', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
		r.setMode(mode);
		r.addPlayer(1, 'Следопыт', 'ranger');
		assert(r.start());
		const h = r.heroes.get(1);
		h.forgeSeed = 1;
		const pick = i => r.handle(1, { t: 'smithy', id: h.smithyChoice.id, i });
		const ids = ['flag', 'pin', 'teeth', 'comb', 'burr', 'pin', 'silk', 'buckle', 'two', 'dash', 'pin',
			'burr', 'flag', 'silk', 'burr', 'burr', 'silk', 'ratchet', 'silk', 'flag', 'width', 'grip'];
		for (const id of ids) {
			r.addXp(h, xpForNext(h.level, 1));
			const cards = h.smithyChoice.options;
			const i = cards.includes(id) ? cards.indexOf(id) : cards.findIndex(key => !isEvolution(key));
			assert(i >= 0);
			pick(i);
		}
		h.hp = .42 * h.maxHp;
		r.addXp(h, xpForNext(h.level, 1));
		assert(h.smithyChoice.options.includes('bandage'));
		for (let i = 1; i <= 3; i++) {
			const shown = h.smithyChoice.options;
			pick(-1);
			assert(!h.smithyChoice.options.some(id => shown.includes(id)));
			assert.equal(h.rerolls, 3 - i);
			assert.equal(h.smithy.stage, ids.length);
			assert(!h.smithyChoice.options.some(isEvolution));
		}
		pick(0);
		r.addXp(h, xpForNext(h.level, 1));
		assert(h.smithyChoice.options.some(isEvolution), 'a bandage postponed the opportunity by one hand');
	}
});
