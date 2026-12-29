// Загрузка привязана к тем же публичным сообщениям, что и экран игры.
// В частности, камере наблюдателя нужны оружие и эффекты всего отряда.
import { ENEMY_TYPES, HEROES, ITEM_TYPES, RELIC_IDS, bossTimes } from '/shared/content.js';
import { P } from './game.js';

const STEEL_MOVES = new Set(['riposte', 'abatis', 'firestep']);
const LEAD = 10; // игровых секунд до появления
export function followSpriteGroups(net, atlas) {
	const warm = (kind, id) => {
		if (typeof id !== 'string') return;
		atlas.warm(kind + ':' + id);
		// Эти сочетания тоже наносят обычный стальной взмах.
		if (kind === 'move' && STEEL_MOVES.has(id)) atlas.warm('move:whip');
	};
	const smiths = new Set();
	const hero = player => {
		if (!HEROES[player.hero] || player.role === 'director') return;
		if (player.hero === 'smith') smiths.add(player.pid);
		warm('hero', player.hero);
		warm('move', HEROES[player.hero].weapon);
	};
	let bossAt, finaleAt, caravanAt;
	net.on('lobby', msg => msg.players?.forEach(hero));
	net.on('start', msg => {
		smiths.clear();
		msg.players?.forEach(hero);
		const times = bossTimes(msg.len);
		const horde = !!msg.bossSchedule;
		bossAt = horde ? Infinity : times[0];
		finaleAt = horde ? msg.bossSchedule.at : times.at(-1);
		caravanAt = horde ? Infinity : msg.len * .35;
	});
	net.on('late-joined', hero);
	net.on('lvl', msg => {
		for (const card of msg.choices ?? []) warm(card.kind === 'relic' ? 'item' : 'move', card.id);
	});
	net.on('smithy', msg => {
		for (const id of msg.items ?? []) warm('move', id);
		for (const id of msg.choice?.options ?? []) warm('move', id);
	});
	const bossLoot = () => { warm('event', 'boss'); warm('item', 'boss-loot'); };
	net.on('boss-hand', msg => { if (msg.hand) bossLoot(); });
	net.on('rel', msg => msg.ids?.forEach(id => warm('item', id)));
	net.on('s', msg => {
		if (msg.bossItems) bossLoot();
		if (msg.boss) warm('event', ENEMY_TYPES[msg.boss[2]] === 'boss' ? 'finale' : 'boss');
		if (msg.tm >= bossAt - LEAD) warm('event', 'boss');
		if (msg.tm >= finaleAt - LEAD) warm('event', 'finale');
		if (msg.cv || msg.tm >= caravanAt - LEAD) warm('event', 'caravan');
		for (const row of msg.p ?? []) {
			if (Array.isArray(row[P.w])) for (const weapon of row[P.w]) warm('move', weapon?.[0]);
			// Чужая рука Кузни приватна. Наковальня в публичном снимке появляется до горячего удара.
			if (row[P.arsenal]?.[9]?.[2] && smiths.has(row[P.pid])) warm('move', 'smithHeat');
		}
		for (let i = 1; i < (msg.it?.length ?? 0); i += 4) warm('item', RELIC_IDS[msg.it[i] - ITEM_TYPES.length]);
		for (const fx of msg.fx ?? []) {
			const kind = fx?.[0];
			if (kind === 'relic') warm('item', fx[2]);
			if (kind === 'smoke' || kind === 'salt' || kind === 'horn') warm('item', kind);
		}
		for (const [kind] of msg.relicField?.rows ?? []) warm('item', kind);
	});
}
