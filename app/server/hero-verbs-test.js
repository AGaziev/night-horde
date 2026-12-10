// #232: every hero has a verb — the mechanics behind «Рубеж», «Отзвук», «Гон», «Таранный рывок», «Сеть», «Колокол»,
// «Горн» and «Полевая лаборатория», charged only by the hero's own weapons.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { HEROES, HERO_VERBS, HERO_PERKS, WEAPONS, EVOS, DUOS, RARITIES, TICK_HZ, ITEM_ATTACKS } from '../public/shared/content.js';
import { isNative, isNativeCard, coverMul, doublePos, castCdMul, verbDash, verbRow, verbReport, reforgeCard, onVerbHit,
	onHeroHurt, colourLabs, VERB_SRC } from './hero-verbs.js';

const dt = 1 / TICK_HZ;

function room(...heroes) {
	const r = new Room('VERB', () => {});
	heroes.forEach((hero, i) => r.addPlayer(i + 1, 'P' + (i + 1), hero));
	r.start();
	r.enemies.length = 0;
	r.time = 100;
	r.spawn = () => {};
	r.nextEliteT = r.nextInvasionT = Infinity;
	r.peaks = [];
	const hs = heroes.map((_, i) => r.heroes.get(i + 1));
	for (const h of hs) { h.x = h.y = 0; h.weapons.clear(); h.iframes = 0; h.movedT = r.time; }
	return { r, h: hs[0], hs };
}

function foe(r, x, y, hp = 1e6) {
	const e = r.spawnEnemy('ghoul', [...r.heroes.values()], 1);
	Object.assign(e, { x, y, hp, maxHp: hp, speed: 0, dmg: 0 });
	r.rebuildGrid();
	return e;
}

const tick = (r, n = 1) => { for (let i = 0; i < n; i++) r.tick(dt); };

test('every hero has a verb with a name, a line and an own family of real weapons', () => {
	assert.deepEqual(Object.keys(HERO_VERBS).sort(), Object.keys(HEROES).sort());
	for (const [id, v] of Object.entries(HERO_VERBS)) {
		assert.ok(v.name && v.line && v.desc, id);
		assert.ok(v.family.includes(HEROES[id].weapon), `${id}: the start weapon is own`);
		// #386: three real weapons; Оберег, Фонарь and Камертон are items and live in `items`.
		assert.equal(new Set(v.family).size, 3, `${id}: three own weapons`);
		for (const w of v.family) assert.ok(WEAPONS[w], `${id}: ${w} is a weapon`);
		for (const w of v.items ?? []) assert.ok(ITEM_ATTACKS[w] && !v.family.includes(w), `${id}: ${w} is an item, not a family weapon`);
		assert.equal(HERO_PERKS[id].name, v.name, 'the old perk name follows the verb');
	}
});

test('own weapons: family, items, duos with an own part, evolutions; items are not weapon cards', () => {
	assert.ok(isNative('knight', 'whip'));
	assert.ok(!isNative('knight', 'bolt'));
	const evo = Object.keys(EVOS).find((id) => EVOS[id].from === 'whip');
	if (evo) assert.ok(isNative('knight', evo), 'an evolution of Клинок is own');
	// #386: every shock duo or evolution holds Гроза, so it stays own for Заклинательница without a tag rule.
	for (const id of [...Object.keys(DUOS), ...Object.keys(EVOS)]) {
		if ((DUOS[id] ?? EVOS[id]).tags?.includes('shock')) assert.ok(isNative('stormcaller', id), `${id} is own for Заклинательница`);
	}
	assert.ok(isNative('herald', 'tuning') && !isNativeCard('herald', 'tuning'), 'Камертон charges the bell but is not a weapon card');
	for (const [hero, item] of [['knight', 'ward'], ['witch', 'lantern'], ['herald', 'ward'], ['herald', 'lantern']]) {
		assert.ok(isNative(hero, item) && !isNativeCard(hero, item), `${hero}: ${item} charges the verb but is not a weapon card`);
	}
	const witchFam = HERO_VERBS.witch.family;
	const lanternDuo = Object.keys(DUOS).find((id) => DUOS[id].parts.includes('lantern') && !DUOS[id].parts.some((p) => witchFam.includes(p)));
	if (lanternDuo) assert.ok(isNative('witch', lanternDuo), 'a duo with Фонарь stays own for Ведьма');
});

// #386 (playtest v54): Звонарь and Заклинательница never saw a new «★ родное» card, Ведьма 8 of 400. Every hero meets
// new own weapon cards about as often as the others: 60–120 per 400 first offers — not rarer, not dominating (team_gamedesign
// on #386: Заклинательница ~114 next to an untouched Следопыт ~108). Counted on 1200 seeded offers; one 400 swings by ±20.
const mulberry = (a) => () => {
	a = (a + 0x6d2b79f5) | 0;
	let t = Math.imul(a ^ (a >>> 15), 1 | a);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
test('every hero meets new own weapon cards on the first offers', () => {
	const random = Math.random, N = 1200;
	try {
		for (const hero of Object.keys(HEROES)) {
			Math.random = mulberry(386);
			let fresh = 0;
			for (let i = 0; i < N; i++) {
				const r = new Room('N' + i, () => {});
				r.addPlayer(1, 'P', hero); r.start(); r.spawn = () => {};
				const h = r.heroes.get(1); r.time = 60;
				for (const c of r.makeChoices(h)) {
					if (c.kind !== 'weapon') continue;
					assert.equal(!!c.native, isNativeCard(hero, c.id), `${hero}: the badge follows the family (${c.id})`);
					if (c.native && c.id !== h.startWeapon) fresh++;
				}
			}
			const per400 = Math.round(fresh * 400 / N);
			assert.ok(per400 >= 60 && per400 <= 120, `${hero}: ${per400} new own weapon cards per 400 offers`);
		}
	} finally { Math.random = random; }
});

test('Страж «Рубеж»: standing makes a stance, allies in the ring take −20%, the stance outlives a short step', () => {
	const { r, hs: [k, ally] } = room('knight', 'witch');
	ally.x = 100; ally.movedT = r.time;
	k.movedT = r.time - 1;
	tick(r);
	assert.ok(k.verb.stance, 'stance after standing still');
	assert.equal(coverMul(r, ally), 1 - HERO_VERBS.knight.allyDr);
	ally.x = 500;
	assert.equal(coverMul(r, ally), 1, 'outside the ring');
	k.movedT = r.time + 10; // moving again
	tick(r, Math.floor(HERO_VERBS.knight.stanceHold * TICK_HZ) - 2);
	assert.ok(k.verb.stance, 'the stance holds for a short step');
	tick(r, 6);
	assert.ok(!k.verb.stance, 'the stance ends after the hold');
});

test('Страж: the shield charges faster in the stance and pushes enemies once a second', () => {
	const { r, h } = room('knight');
	h.movedT = r.time - 1;
	h.verb.shield = 0;
	tick(r, Math.ceil(HERO_VERBS.knight.shieldStance * TICK_HZ) + 2);
	assert.ok(h.verb.shield >= 1, 'charged in the stance');
	const e = foe(r, 60, 0);
	tick(r);
	assert.ok(e.x > 60, `pushed out: ${e.x}`);
});

test('Ведьма «Отзвук»: the double stands where she was 1.5 s ago and its damage is credited to the verb', () => {
	const { r, h } = room('witch');
	for (let i = 0; i < 2 * TICK_HZ; i++) { h.x = i * 2; h.movedT = r.time; r.tick(dt); }
	const d = doublePos(r, h);
	assert.ok(Math.abs(d.x - (2 * TICK_HZ - 1.5 * TICK_HZ) * 2) <= 4, `double at ${d.x}, hero at ${h.x}`);
	h.weapons.set('bolt', { lvl: 3, t: 0 });
	foe(r, h.x + 80, 0); foe(r, d.x - 60, 0);
	tick(r, 3 * TICK_HZ);
	assert.ok((h.dmgBy.verb_witch ?? 0) > 0, 'the double hit someone');
	assert.ok(h.dmgBy.verb_witch < h.dmgBy.bolt, 'and weaker than the witch herself');
});

test('Следопыт «Гон»: running fills the chase, a full chase speeds own weapons only', () => {
	const { r, h } = room('ranger');
	for (let i = 0; i < 5 * TICK_HZ; i++) { h.movedT = r.time; r.tick(dt); }
	assert.equal(h.verb.gauge, HERO_VERBS.ranger.full);
	assert.equal(castCdMul(r, h, 'knives'), HERO_VERBS.ranger.cdMul);
	assert.equal(castCdMul(r, h, 'bolt'), 1);
	h.movedT = r.time - 5;
	tick(r, TICK_HZ);
	assert.ok(h.verb.gauge < HERO_VERBS.ranger.full, 'standing drains it');
});

test('Копейщица «Таранный рывок»: the dash pierces the line, each next foe hurts more, hits refund the dash', () => {
	const { r, h } = room('spearmaiden');
	const a = foe(r, 60, 0), b = foe(r, 140, 0), off = foe(r, 60, 120);
	h.dash = { x: 1, y: 0 };
	h.dashCooldown = 8; h.dashReadyAt = r.time + 8;
	const ready = h.dashReadyAt;
	verbDash(r, h);
	const da = a.maxHp - a.hp, db = b.maxHp - b.hp;
	assert.ok(da > 0 && db > da, `ram grows: ${da} → ${db}`);
	assert.equal(off.hp, off.maxHp, 'off the line');
	assert.ok(h.dashReadyAt < ready && h.dashReadyAt >= r.time + HERO_VERBS.spearmaiden.floor - 1e-9, 'refund, not below the floor');
	assert.ok(Math.abs((ready - h.dashReadyAt) - (8 - h.dashCooldown)) < 1e-9, 'cooldown moves with readyAt');
});

test('Заклинательница «Сеть»: own hits charge foes, charges arc between each other, the dash closes the net', () => {
	const { r, h } = room('stormcaller');
	const a = foe(r, 100, 0), b = foe(r, 180, 0);
	const src = { weapon: 'lightning', tags: ['shock'] };
	onVerbHit(r, h, a, 1, src); onVerbHit(r, h, b, 1, src);
	assert.deepEqual(verbRow(r, h), [2, 0]);
	h.verb.arcAt = 0;
	tick(r);
	assert.ok(a.hp < a.maxHp && b.hp < b.maxHp, 'arc between two charged foes');
	const before = a.hp;
	h.dash = { x: 1, y: 0 };
	verbDash(r, h);
	assert.ok(a.hp < before, 'the dash closes the net');
	assert.equal(verbRow(r, h)[0], 0, 'the net is spent');
});

test('Звонарь «Колокол»: own hits fill the bell, the dash tolls — heals and speeds allies', () => {
	const { r, hs: [b, ally] } = room('herald', 'witch');
	ally.x = 100; ally.hp = ally.maxHp - 40;
	for (let i = 0; i < HERO_VERBS.herald.max; i++) onVerbHit(r, b, foe(r, 900 + i * 40, 900), 1, { weapon: 'aura' });
	assert.equal(b.verb.bell, HERO_VERBS.herald.max);
	b.dash = { x: 1, y: 0 };
	verbDash(r, b);
	assert.equal(b.verb.bell, 0);
	assert.ok(ally.hp > ally.maxHp - 40, 'healed');
	assert.ok(ally.verbHasteT > r.time && castCdMul(r, ally, 'bolt') === HERO_VERBS.herald.haste, 'hasted');
	onVerbHit(r, b, foe(r, 900, 0), 1, { weapon: 'bolt' });
	assert.equal(b.verb.bell, 0, 'a foreign weapon does not ring the bell');
});

test('Кузнец «Горн»: hits taken heat the forge, a full forge strikes an anvil and reforges the next own card', () => {
	const { r, h } = room('smith');
	const e = foe(r, 60, 0);
	for (let i = 0; i < Math.ceil(HERO_VERBS.smith.full / HERO_VERBS.smith.perHit); i++) onHeroHurt(r, h);
	assert.ok(e.hp < e.maxHp, 'anvil damage');
	assert.equal(h.verb.reforge, 1);
	const card = { kind: 'weapon', id: 'bomb' };
	assert.equal(reforgeCard(h, card, 0, RARITIES.length - 1), 1);
	assert.equal(h.verb.reforge, 0, 'spent');
	assert.equal(reforgeCard(h, { kind: 'weapon', id: 'bomb' }, 0, RARITIES.length - 1), 0, 'once per anvil');
});

test('Алхимик «Полевая лаборатория»: own puddles become labs, any ally element colours them', () => {
	const { r, h } = room('alchemist');
	const z = { id: r.nextId++, owner: h, x: 0, y: 0, r: 60, life: 2, dmg: 5, tick: 0.5, t: 0, slow: 0, src: { weapon: 'flask' } };
	r.puddles.push(z);
	tick(r);
	assert.ok(z.lab && z.life > 2, 'a lab lives longer');
	assert.equal(z.slow, HERO_VERBS.alchemist.slow, 'a lab slows');
	const e = foe(r, 10, 0);
	colourLabs(r, e, { weapon: 'fireball', tags: ['fire'] });
	assert.equal(z.elem, 'fire');
	assert.equal(z.slow, HERO_VERBS.alchemist.slow, 'fire does not take the slow away');
	assert.ok(z.burn > 0);
	h.dash = { x: 1, y: 0 };
	const n = r.puddles.length;
	verbDash(r, h);
	assert.ok(r.puddles.length > n && r.puddles.at(-1).src === VERB_SRC.alchemist, 'the dash spills lab puddles');
});

test('#395: Алхимик — огненный след и облака Кадила не лаборатория и не гаснут лимитом в 8 луж', () => {
	const { r, hs } = room('alchemist', 'knight');
	for (const [i, h] of hs.entries()) {
		h.y = i * 400;
		h.weapons.set('trail', { lvl: 5, t: 0 });
		h.weapons.set('censer', { lvl: 3, t: 0 });
	}
	for (let i = 0; i < 20 * TICK_HZ; i++) {
		for (const h of hs) { h.x += 60 * dt; h.movedT = r.time; h.hp = h.maxHp; }
		tick(r);
	}
	const own = (h, f) => r.puddles.filter((z) => z.owner === h && z.life > 0 && f(z));
	const tiles = hs.map((h) => own(h, (z) => z.trail));
	const clouds = hs.map((h) => own(h, (z) => z.src?.weapon === 'censer'));
	assert.ok(tiles[1].length > 10 && clouds[1].length >= 5, `knight field ${tiles[1].length}/${clouds[1].length}`);
	assert.equal(tiles[0].length, tiles[1].length, 'the trail is as long as the knight\'s');
	assert.equal(clouds[0].length, clouds[1].length, 'as many Кадило clouds as the knight');
	assert.ok([...tiles[0], ...clouds[0]].every((z) => !z.lab), 'field patches are not labs');
	assert.ok(clouds[0].every((z) => z.slow === HERO_VERBS.alchemist.slow), 'Кадило clouds of the alchemist slow by 35%, as in v53');
	assert.ok(clouds[1].every((z) => !(z.slow > 0)), 'the knight\'s do not');
	assert.ok(tiles[0].every((z) => !(z.slow > 0)), 'trail tiles do not slow, as in v53');
	const [alc] = hs;
	for (let i = 0; i < 12; i++) {
		r.puddles.push({ id: r.nextId++, owner: alc, x: i * 50, y: 900, r: 40, life: 5, dmg: 1, tick: 0.5, t: 0, slow: 0,
			src: { weapon: 'flask' } });
	}
	tick(r);
	assert.equal(own(alc, (z) => z.lab).length, HERO_VERBS.alchemist.cap, 'lasting puddles still keep the cap');
});

test('offers: own weapon cards carry the badge and the first own weapon comes at least «Редкая»', () => {
	let seen = 0;
	for (let i = 0; i < 60; i++) {
		const { r, h } = room('knight');
		h.weapons.set('whip', { lvl: 1, t: 0 });
		h.startWeapon = 'whip';
		for (const c of r.makeChoices(h)) {
			if (c.kind !== 'weapon') continue;
			assert.equal(!!c.native, isNativeCard('knight', c.id), c.id);
			if (c.native && !h.weapons.has(c.id)) { seen++; assert.ok(c.rar >= 1, `${c.id} rar ${c.rar}`); }
		}
	}
	assert.ok(seen > 0, 'own new weapons are offered');
});

test('snapshot row [15] and the results line carry the verb', () => {
	const { r, h } = room('ranger');
	h.verb.gauge = 40;
	assert.deepEqual(r.snapshot().p[0][15], [40, 0]);
	const rep = verbReport(r, h);
	assert.ok(rep.line.startsWith(HERO_VERBS.ranger.name + ': '), rep.line);
});

// CEO review: every own weapon of Ведьма is echoed at the verb's share, including casts that compute damage from h.mods
// (Путеводная звезда, Сияние, Грозовой свет, Маяк); a foreign weapon is not echoed.
test('Отзвук: the double repeats every own weapon at 20% and no foreign one', () => {
	const share = HERO_VERBS.witch.damage;
	for (const id of ['bolt', 'prism', 'lantern', 'guide', 'glow', 'stormlight', 'beacon', 'whip']) {
		const { r, h } = room('witch');
		for (let i = 0; i < 2 * TICK_HZ; i++) { h.x = i * 2; h.movedT = r.time; r.tick(dt); }
		const w = DUOS[id] ? { lvl: 3, t: 0, parts: DUOS[id].parts.map((p) => ({ id: p, lvl: 3, t: 0 })) } : { lvl: EVOS[id] ? 1 : 3, t: 0 };
		h.weapons.set(id, w);
		const d = doublePos(r, h);
		for (let k = 0; k < 6; k++) { foe(r, h.x + 40 + k * 25, k * 12 - 30); foe(r, d.x + 40 + k * 25, k * 12 - 30); }
		const hits = { own: [], echo: [] };
		const hurt = r.hurtEnemy.bind(r);
		r.hurtEnemy = (e, dmg, by, src) => { if (by === h && src?.weapon) (src.echo ? hits.echo : hits.own).push(dmg); return hurt(e, dmg, by, src); };
		for (let i = 0; i < 4 * TICK_HZ; i++) { h.movedT = r.time; r.tick(dt); }
		if (id === 'whip') { assert.equal(hits.echo.length, 0, 'a foreign weapon is not echoed'); continue; }
		assert.ok(hits.own.length && hits.echo.length, `${id}: both hit (${hits.own.length}/${hits.echo.length})`);
		// Each echo hit matches some own hit of the same kind at the verb's share (marks and crits aside: rounded set).
		const own = new Set(hits.own.map((d) => Math.round(d * share * 100)));
		const bad = hits.echo.filter((d) => !own.has(Math.round(d * 100)));
		assert.ok(bad.length < hits.echo.length / 2, `${id}: echo ${[...new Set(bad)].slice(0, 4)} vs own ${[...new Set(hits.own)].slice(0, 4)}`);
	}
});

// #403 CEO review: the deferred parts of a bomb duo (Коктейль's fire pool, Ледяная граната's shards) keep the cast's
// damage multiplier and source, so the double's share stays 20% and its damage is credited to the verb.
test('Отзвук: Коктейль pool and Ледяная граната shards of the double stay at 20% and count as the verb', () => {
	const share = HERO_VERBS.witch.damage;
	for (const id of ['molotov', 'icebomb']) {
		const { r, h } = room('witch');
		for (let i = 0; i < 2 * TICK_HZ; i++) { h.x = i * 2; h.movedT = r.time; r.tick(dt); }
		h.weapons.set(id, { lvl: 3, t: 0, parts: DUOS[id].parts.map((p) => ({ id: p, lvl: 3, t: 0 })) });
		const d = doublePos(r, h);
		for (const x of [h.x + 60, d.x + 60]) for (let k = 0; k < 4; k++) foe(r, x + (k % 2) * 10, (k >> 1) * 10);
		const hits = { own: [], echo: [] };
		const hurt = r.hurtEnemy.bind(r);
		r.hurtEnemy = (e, dmg, by, src) => {
			if (by === h && src?.weapon) (src.echo ? hits.echo : hits.own).push([src.weapon, dmg]);
			return hurt(e, dmg, by, src);
		};
		const pools = [];
		const push = r.puddles.push.bind(r.puddles);
		r.puddles.push = (...z) => { pools.push(...z); return push(...z); };
		for (let i = 0; i < 2 * TICK_HZ; i++) { h.movedT = r.time; r.tick(dt); }
		const own = new Set(hits.own.map(([w, v]) => w + Math.round(v * share * 100)));
		const bad = hits.echo.filter(([w, v]) => !own.has(w + Math.round(v * 100)));
		assert.ok(hits.echo.length >= 2, `${id}: the double hit (${hits.echo.length})`);
		assert.deepEqual(bad, [], `${id}: every echo hit is 20% of an own hit; own ${JSON.stringify(hits.own.slice(0, 6))}`);
		if (id === 'molotov') {
			const mine = pools.filter((z) => z.owner === h);
			const echo = mine.filter((z) => z.src.echo), orig = mine.filter((z) => !z.src.echo);
			assert.ok(echo.length && orig.length, `both throw a pool (${orig.length}/${echo.length})`);
			assert.ok(Math.abs(echo[0].dmg - orig[0].dmg * share) < 1e-9, `pool ${echo[0].dmg} vs ${orig[0].dmg}`);
			assert.ok(Math.abs(echo[0].burn - orig[0].burn * share) < 1e-9, `burn ${echo[0].burn} vs ${orig[0].burn}`);
			assert.equal(orig[0].dmg, DUOS.molotov.levels[2].poolDmg * h.mods.dmgMul, 'the witch\'s own pool is unchanged');
		}
	}
});
