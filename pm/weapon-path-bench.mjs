// Сборки отряда human на поле. В каждой строке сначала зерно 872, затем 874.
// Обычные карты сохраняют порядок записи. Развитие в полёте даёт один ранг.
import assert from 'node:assert/strict';
import { initPaths } from '../app/server/path-draft.js';
import { Room } from '../app/server/game.js';
import { tickArsenal } from '../app/server/arsenal-combat.js';
import { heroVerbTick } from '../app/server/hero-verbs.js';
import { dealt, gearOf } from '../app/public/shared/arsenal.js';
import { evolutionCards } from '../app/public/shared/evolutions.js';
import { PATH_LEVELS, alchemistCardPaths, knightCardPaths, rangerCardPaths, takeStep, weaponPaths } from '../app/public/shared/weapon-paths.js';
import { enemyHpScale } from '../app/public/shared/content.js';

export const builds = {
	stormcaller: [
		{ ordinary: "spring pin teeth burr stormcallerHold spring ash burr pawl spring flint stormcallerSnap ash pin ratchet spur reach boots stormcallerPet dash dash hold shutter spur pawl spring width stormcallerFarewell boots flint reach grip boots shoulder ice rime",
			trial: "thunderclap:1 forkedStorm:1 stormcallerHold forkedStorm:2 thunderclap:2 stormcallerSnap chainStorm:1 chainStorm:2 stormcallerPet thunderclap:3 stormcallerPet:1 stormcallerFarewell stormcallerHold:1 stormcallerPet:2" },
		{ ordinary: "flag blast special hold stormcallerHold shutter spur blast stake flag stormcallerSnap cup silk ratchet spur ratchet reach boots dash stormcallerPet stake silk hammer buckle cord cordWeight blast stormcallerFarewell boots edge hold teeth ash ice grip flint",
			trial: "forkedStorm:1 forkedStorm:2 stormcallerHold stormcallerHold:1 thunderclap:1 stormcallerSnap forkedStorm:3 chainStorm:1 stormcallerPet stormcallerPet:1 chainStorm:2 stormcallerFarewell thunderclap:2 stormcallerPet:2" },
	],
	smith: [
		{ ordinary: "spring blast teeth double whirl stake stop pawl blast edge shoulder smithTwin width blast spring boots dash flint smithBlow stake width ratchet sap shutter hold reach ash smithCrack hold scythe ratchet grip pawl ash spool spur",
			trial: "longChain:1 longChain:2 whirl longChain:3 heavyHammer:1 smithTwin heavyHammer:2 hammerYoke:1 smithBlow smithBlow:1 whirl:1 smithCrack whirl:2 whirl:3" },
		{ ordinary: "flag ice two sink whirl cup hold buckle silk ice smithTwin heart rime silk shutter sink boots flint edge smithBlow hold fires reach ash dash edge spur smithCrack fly grip boots edge special width grip spring",
			trial: "hammerYoke:1 heavyHammer:1 whirl longChain:1 hammerYoke:2 smithTwin hammerYoke:3 whirl:1 smithBlow smithBlow:1 longChain:2 smithCrack whirl:2 heavyHammer:2" },
	],
	herald: [
		{ ordinary: "spring blast stop hold heraldCall pawl boots spring grip flint width heraldPeal dash hold edge ratchet fires shutter heraldAlarm reach spur dash hold stake width width spring heraldStrikes reach scythe ash hold spool heart ratchet stake",
			trial: "bellEcho:1 bellEcho:2 heraldCall greatBell:1 heraldCall:1 heraldPeal bellEcho:3 heraldCall:2 heraldAlarm greatBell:2 heraldCall:3 heraldStrikes heraldAlarm:1 heraldAlarm:2" },
		{ ordinary: "spring blast stop stake heraldCall heart dash spring grip blast heraldPeal width pawl hold edge ratchet mail reach spur heraldAlarm boots blast hold stake width ratchet ash heraldStrikes shutter edge dash hold ash spring flint pawl",
			trial: "bellEcho:1 bellEcho:2 heraldCall greatBell:1 greatBell:2 heraldPeal heraldCall:1 belfry:1 heraldAlarm belfry:2 belfry:3 heraldStrikes heraldCall:2 heraldAlarm:1" },
	],
	// Контрольные руки обычной Кузни. Зёрна 872 и 874 задают раздачу и индекс выбора.
	knight: [
		{ ordinary: "spring ice stop sink ratchet knightOle grip reach outpost edge flint knightSpringboard ice hammer spring knightHares pawl scythe dash special teeth pawl width cord blast ash dash hold cordWeight width rime grip ash edge spring cord",
			trial: "cleave:1 cleave:2 cleave:3 longBlade:1 longBlade:2" },
		{ ordinary: "spring ice teeth knightSpringboard ice knightAcrobats sink pawl knightOle scythe ratchet stop rime shutter boots knightHares spring spool ratchet width pawl ratchet ash dash ice sink cord width cord reach spur boots flint ash edge cord",
			trial: "longBlade:1 cleave:1 longBlade:2 longBlade:3 cleave:2" },
	],
	ranger: [
		{ ordinary: "spring ice stop sink ratchet rangerHeads grip reach focus edge flint rangerSheaf ice hammer spring rangerWhoseHead pawl scythe dash special teeth pawl width cord blast ash dash hold cordWeight width rime grip ash edge spring cord",
			trial: "ricochet:1 ricochet:2 ricochet:3" },
		{ ordinary: "spring ice teeth rangerSheaf ice rangerTow sink pawl rangerHeads scythe ratchet stop rime shutter boots rangerWhoseHead spring spool ratchet width pawl ratchet ash dash ice sink cord width cord reach spur boots flint ash edge cord",
			trial: "ricochet:1 ricochet:2 ricochet:3" },
	],
	alchemist: [
		{ ordinary: "spring ice stop sink ratchet fuel grip reach quicksilver edge flint alchemistGlass ice hammer spring alchemistSalamander pawl scythe dash special teeth pawl width cord blast ash dash hold cordWeight width rime grip ash edge spring cord",
			trial: "splashes:1 splashes:2 splashes:3 boiling:1 boiling:2" },
		{ ordinary: "spring ice teeth alchemistGlass ice alchemistShatter sink pawl fuel scythe ratchet stop rime shutter boots alchemistSalamander spring spool ratchet width pawl ratchet ash dash ice sink cord width cord reach spur boots flint ash edge cord",
			trial: "boiling:1 splashes:1 boiling:2 boiling:3 splashes:2" },
	],
};

export const checkpoints = [
	{ level: 7, time: 120, chests: [0, 1] }, { level: 14, time: 240, chests: [0, 1] },
	{ level: 21, time: 360, chests: [0, 2] }, { level: 28, time: 465, chests: [2, 2] },
	{ level: 32, time: 540, chests: [3, 4] },
];
const dt = 1 / 30;
const seconds = 24;

export function benchPaths(hero) {
	const partial = {knight: knightCardPaths, alchemist: alchemistCardPaths, ranger: rangerCardPaths}[hero];
	return weaponPaths[hero].filter(p => !p.move && (!partial || partial.includes(p.id)));
}

function equip(h, record, path, point) {
	const ordinary = record.ordinary.split(' ');
	const evolutions = ordinary.filter(id => evolutionCards[id]).slice(0, Math.min(4, point + 1));
	const gear = [];
	if (path === null) {
		let levels = h.level - 1;
		for (const id of ordinary) {
			if (evolutionCards[id]) {
				if (evolutions.includes(id)) gear.push(id);
			} else if (levels-- > 0) gear.push(...dealt(gearOf(gear), id));
		}
	} else {
		gear.push(...evolutions);
		const steps = record.trial.split(' ').filter(id => id.includes(':'));
		const weapons = benchPaths(h.hero).map(p => p.id);
		const summit = steps.find(id => weapons.includes(id.split(':')[0]) && id.endsWith(':3')).split(':')[0];
		const shift = weapons.indexOf(path) - weapons.indexOf(summit);
		for (const key of steps.slice(0, PATH_LEVELS.filter(n => n <= h.level).length)) {
			const [id, rank] = key.split(':');
			const i = weapons.indexOf(id);
			const rotated = i < 0 ? id : weapons[(i + shift + weapons.length) % weapons.length];
			assert.ok(takeStep(h.hero, h.smithy.paths, gearOf(gear), rotated + ':' + rank));
		}
	}
	h.smithy.items = gear;
	h.arsenal = gearOf(gear);
}

function scene(hero, sample, path, point, kind) {
	const room = new Room('BENCH', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	const party = ['stormcaller', 'smith', ['knight','alchemist','ranger'].includes(hero) ? hero : 'herald'];
	for (const [index, id] of party.entries()) room.addPlayer(index + 1, id, id);
	if (path !== null) room.handle(1, { t: 'weapon-paths', enabled: true });
	assert.ok(room.start());
	const h = [...room.heroes.values()].find(h => h.hero === hero);
	if (['knight','alchemist','ranger'].includes(hero) && path !== null) initPaths(room, h);
	for (const ally of room.heroes.values()) if (ally !== h) ally.offline = true;
	const { level, time, chests } = checkpoints[point];
	Object.assign(h, { x: 84, y: 0, level, smithyPower: .12 * chests[sample] });
	room.time = time;
	equip(h, builds[hero][sample], path, point);
	room.recalcMods(h);
	h.hp = h.maxHp;
	if (kind === 'life') {
		const { maxHp, mods: { armor, regen } } = h;
		for (let hit = 1; hit <= 240; hit++) {
			room.time++;
			h.hp = Math.min(h.maxHp, h.hp + regen);
			room.hurtPlayer(h, 18, 'ghoul');
			if (h.st === 1) return { maxHp, armor, regen, life: hit };
		}
		throw Error('Поток ударов не повалил героя');
	}

	let target, index = 0;
	if (kind === 'boss') {
		target = room.spawnEnemy(point === 4 ? 'boss' : 'ram', [h], 1, [0, 0]);
		Object.assign(target, { hp: 1e8, maxHp: 1e8, finLord: point === 4, by: new Map() });
	}
	// Рядовые с настоящим здоровьем волны. Павшего сразу заменяет новый.
	function fill() {
		while (room.enemies.length < 18) {
			const a = index++ * 2.4, r = 40 + index % 6 * 25;
			const type = ['ghoul', 'bat', 'brute'][index % 3];
			room.spawnEnemy(type, [h], enemyHpScale(time * room.tscale, 3), [r * Math.cos(a), r * Math.sin(a)]);
		}
	}
	let angle = 0;
	for (let i = 0; i < seconds * 30; i++) {
		room.time += dt;
		room.tickNo++;
		if (i % 180 < 135) angle += 1.6 * dt;
		h.x = 84 * Math.cos(angle);
		h.y = 84 * Math.sin(angle);
		if (kind === 'pack') fill();
		room.moveEnemies(dt, kind === 'pack' ? [h] : []);
		room.rebuildGrid();
		room.updateWeapon(h, h.startWeapon, h.weapons.get(h.startWeapon), dt);
		heroVerbTick(room, h, dt);
		room.updateProjectiles(dt);
		room.updateBlasts();
		room.updateTimers();
		tickArsenal(room, dt);
		room.updateTraps(dt);
		room.updatePuddles(dt);
		room.compactEnemies();
		room.fx.length = 0;
	}
	return kind === 'pack' ? h.kills / seconds : (target.maxHp - target.hp) / seconds;
}

export function measure(hero, sample, path, point, kind) {
	// Каждый вариант получает заново ту же последовательность боевых бросков.
	const original = Math.random;
	let seed = 86713;
	try {
		Math.random = () => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			return seed / 2 ** 32;
		};
		return scene(hero, sample, path, point, kind);
	} finally { Math.random = original; }
}
