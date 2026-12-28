// #207: Подкова (luck) is about drops on the field, Клевер (clover → fortune) about the level-up screen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Room } from './game.js';
import { PASSIVES, EVOS, CHEST_FLOOR, CLOVER_FLOOR_LEVEL, RARE_CHANCE, passiveDesc } from '../public/shared/content.js';

const rnd = (value, f) => { const old = Math.random; Math.random = () => value; try { return f(); } finally { Math.random = old; } };
function setup(passives = []) {
	const r = new Room('LUCK', () => {});
	r.addPlayer(1, 'Lucky', 'knight'); r.start();
	const h = r.heroes.get(1);
	h.weapons = new Map([['whip', { lvl: 2, t: 0.3 }], ['bolt', { lvl: 1, t: 0.3 }]]);
	h.passives = new Map(passives); r.recalcMods(h);
	return { r, h };
}
// Эхо (`noRarity`) never rolls a rarity, so it is not a plain card here.
const plain = (c) => c.kind === 'weapon' || (c.kind === 'passive' && !PASSIVES[c.id].noRarity);

// Cards: two different icons and two different first words of the role.
assert.notEqual(PASSIVES.luck.icon, PASSIVES.clover.icon);
assert.ok(!['☘', '🍀'].includes(PASSIVES.luck.icon), 'Подкова is not drawn as a clover leaf');
assert.match(PASSIVES.luck.desc, /находк/);
assert.match(PASSIVES.clover.desc, /редкости карточек/);
assert.doesNotMatch(PASSIVES.luck.desc, /карточ/, 'Подкова no longer promises rare cards');

// Подкова 5 does not move card rarity: the same draw stays common.
{
	const { r, h } = setup([['luck', 5]]);
	assert.ok(h.mods.luck > 0.5 && h.mods.fortune === 0);
	// #232: the first own weapon of the run is floored at «Редкая» on purpose; it is not Подкова's doing.
	const cards = rnd(0.5, () => r.makeChoices(h)).filter((c) => plain(c) && !c.native);
	assert.ok(cards.length > 0 && cards.every((c) => c.rar === 0), 'Подкова: rarity untouched');
}
// Клевер moves rarity: the same draw gets rarer.
{
	const base = setup();
	const plainRar = rnd(0.9, () => base.r.makeChoices(base.h)).filter(plain).map((c) => c.rar);
	const { r, h } = setup([['clover', 3]]);
	const lucky = rnd(0.9, () => r.makeChoices(h)).filter(plain).map((c) => c.rar);
	assert.ok(h.mods.fortune > 0 && h.mods.luck === 0);
	assert.ok(lucky.some((x, i) => x > plainRar[i]), 'Клевер: rarer cards');
}
// «Кузня удачи» on the 3rd place follows Клевер, not Подкова.
{
	const roll = RARE_CHANCE * 1.05; // above the plain chance, below a chance lifted by +5% or more
	const { r, h } = setup([['luck', 5]]);
	h.hp = h.maxHp;
	const forge = (offer) => offer.some((c) => c.id === 'forge');
	assert.ok(!rnd(roll, () => forge(r.makeChoices(h))), 'Подкова does not raise the forge chance');
	const c = setup([['clover', 1]]);
	c.h.hp = c.h.maxHp;
	assert.ok(rnd(roll, () => forge(c.r.makeChoices(c.h))), 'Клевер raises the forge chance');
}
// Клевер V даёт минимум одну редкую среди карточек с редкостью даже при худшем броске.
{
	const below = setup([['clover', CLOVER_FLOOR_LEVEL - 1]]);
	const low = rnd(0, () => below.r.makeChoices(below.h)).filter(plain);
	assert.ok(low.length > 0 && low.every((c) => c.rar === 0), 'Клевер IV: no floor');
	const { r, h } = setup([['clover', CLOVER_FLOOR_LEVEL]]);
	const cards = rnd(0, () => r.makeChoices(h)).filter(plain);
	assert.ok(cards.some((c) => c.rar >= 1), 'Клевер V: at least one rare card');
}
// #236: при 40% здоровья все три места могут занять карточки без редкости.
for (const chest of [false, true]) {
	const { r, h } = setup([['clover', CLOVER_FLOOR_LEVEL]]);
	h.weapons = new Map([['sickle', { lvl: 3, t: 0 }], ['frost', { lvl: 3, t: 0 }]]);
	h.hp = h.maxHp * 0.4;
	h.offer = null;
	rnd(0.5, () => r.grantOffer(h, false, chest ? CHEST_FLOOR.boss : 0, chest));
	assert.deepEqual(h.offer.map(c => c.kind), chest ? ['imprint', 'relic', 'relic'] : ['imprint', 'imprint', 'heal']);
	assert.ok(h.offer.every(c => c.rar === undefined));
}

// И общее описание, и карточка с рассчитанной прибавкой должны называть условие гарантии.
for (const desc of [PASSIVES.clover.desc, passiveDesc('clover', 0.15)]) {
	assert.match(desc, /если .*карточки оружия или артефактов с редкостью/i);
	assert.match(desc, /с 5-го уровня/i);
	assert.match(desc, /хотя бы одна из них .*редкой или лучше/i);
}
// Клевер V keeps the stronger chest floors (boss chest: epic or better) and Маяк still evolves with Подкова.
{
	const { r, h } = setup([['clover', CLOVER_FLOOR_LEVEL]]);
	h.offer = null;
	rnd(0, () => r.grantOffer(h, false, CHEST_FLOOR.boss));
	assert.ok(h.offer.filter(plain).some((c) => c.rar >= CHEST_FLOOR.boss), 'boss chest floor wins over the Клевер floor');
	assert.equal(EVOS.beacon.requires, 'luck', 'Маяк = Фонарь + Подкова');
}
// Pixel icons from Codex (#211): both files exist, are 32² PNGs and are listed in the client manifest.
{
	const manifest = JSON.parse(fs.readFileSync(new URL('../public/sprites/manifest.json', import.meta.url), 'utf8'));
	for (const id of ['luck', 'clover']) {
		const file = PASSIVES[id].sprite;
		assert.equal(manifest[file.replace('.png', '')]?.file, file, `${id}: manifest entry`);
		const png = fs.readFileSync(new URL(`../public/sprites/${file}`, import.meta.url));
		assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [32, 32], `${id}: 32×32`);
	}
	assert.notEqual(PASSIVES.luck.sprite, PASSIVES.clover.sprite);
}
console.log('luck roles: ok');
