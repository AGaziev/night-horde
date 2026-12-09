// v45 counters: Подкова (luck) and Клевер (clover → fortune) measured on the real Room, many draws per setup.
// node pm/playtest/luck45.mjs [N]   → JSON to stdout
import { Room } from '../../app/server/game.js';
import { ENEMY_TYPES } from '../../app/public/shared/content.js';
const N = +process.argv[2] || 4000;
const M = +process.argv[3] || 40000; // kills: gold gems are rare (2%)
const plain = (c) => c.kind === 'weapon' || c.kind === 'passive';
function setup(passives = []) {
	const r = new Room('PT45', () => {});
	r.addPlayer(1, 'Тест', 'knight'); r.start();
	const h = r.heroes.get(1);
	h.weapons = new Map([['whip', { lvl: 2, t: 0.3 }], ['bolt', { lvl: 1, t: 0.3 }]]);
	h.passives = new Map(passives); r.recalcMods(h);
	h.hp = h.maxHp;
	return { r, h };
}
const out = {};
// Level-up screen: share of offers with a rare+ card, «Кузня удачи», mean rarity of plain cards.
for (const [label, ps] of [['нет', []], ['Подкова 5', [['luck', 5]]], ['Клевер 1', [['clover', 1]]], ['Клевер 4', [['clover', 4]]], ['Клевер 5', [['clover', 5]]]]) {
	let rare = 0, forge = 0, sum = 0, cnt = 0, minRar = 0;
	const { r, h } = setup(ps);
	for (let i = 0; i < N; i++) {
		h.hp = h.maxHp; h.swapPending = false;
		const o = r.makeChoices(h);
		const p = o.filter(plain);
		if (p.some((c) => c.rar >= 1)) rare++;
		if (o.some((c) => c.id === 'forge')) forge++;
		for (const c of p) if (c.rar != null) { sum += c.rar; cnt++; }
		if (p.length && !p.some((c) => c.rar >= 1)) minRar++;
	}
	out['offer:' + label] = { luck: +h.mods.luck.toFixed(2), fortune: +h.mods.fortune.toFixed(2), offers: N, withRare: +(rare / N).toFixed(3), noRare: minRar, forge: +(forge / N).toFixed(3), meanRar: +(sum / cnt).toFixed(3) };
}
// Elite chest offer: chance of an item card (RELIC_ELITE_CHANCE × (1 + luck)).
for (const [label, ps] of [['нет', []], ['Подкова 5', [['luck', 5]]], ['Клевер 5', [['clover', 5]]]]) {
	let relic = 0;
	const { r, h } = setup(ps);
	for (let i = 0; i < N; i++) { h.relics = new Map(); h.eliteQueue = 1; h.swapPending = false; r.makeChoices(h); if (h.offerRelics?.length) relic++; }
	out['eliteItem:' + label] = { offers: N, item: +(relic / N).toFixed(3) };
}
// Kills on the field: elite → chest or gold gem; plain kill → gold gem.
for (const [label, ps] of [['нет', []], ['Подкова 5', [['luck', 5]]], ['Клевер 5', [['clover', 5]]]]) {
	const { r, h } = setup(ps);
	let chest = 0, gold = 0, kills = 0, eliteKills = 0, plainGold = 0;
	const di = r.dropItem.bind(r), dg = r.dropGem.bind(r);
	r.dropItem = (type, x, y) => { if (type === 'chest') chest++; return di(type, x, y); };
	r.dropGem = (x, y, xp, g = false) => { if (g) gold++; return dg(x, y, xp, g); };
	for (let i = 0; i < M; i++) {
		const e = r.spawnEnemy(ENEMY_TYPES[0], 0, 1, [h.x + 300, h.y]);
		if (!e) continue;
		const elite = i % 2 === 0;
		if (elite) { e.elite = 'tough'; eliteKills++; }
		kills++;
		const g0 = gold;
		r.killEnemy(e, h);
		if (!elite && gold > g0) plainGold++;
		if (r.enemies.length > 200) r.enemies.length = 0;
		if (r.gems.length > 200) r.gems.length = 0;
		if (r.items?.length > 200) r.items.length = 0;
	}
	out['field:' + label] = { kills, eliteKills, chestPerElite: +(chest / eliteKills).toFixed(3), goldPerPlainKill: +(plainGold / (kills - eliteKills)).toFixed(4) };
}
console.log(JSON.stringify(out, null, 1));
