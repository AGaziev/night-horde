import assert from 'node:assert/strict';
import test from 'node:test';
import { HEROES } from '../public/shared/content.js';
import { Room } from './game.js';

const mixed = [
	['pin-doll','duo-chain','lamp'], ['pin-doll','cursed-crown'],
	['coffin-nail','catcher-glove','lamp'], ['duo-chain','strange-hide'],
	['duo-chain','catcher-glove'], ['pin-doll','lamp'], ['cursed-crown'], ['coffin-nail'],
];

// Средние байты JSON для c250a2f в этой сцене. Зерно и границы зафиксированы в ревью #893.
for (const [scene, population, baselines, limit] of [
	['смешанная восьмёрка', 230, [[887,1965.7625],[893,1936.1625],[897,1956.4583]], 1.25],
	['восемь Кукол', 290, [[887,2128.7708],[893,2149.3917],[897,2126.05]], 1.40],
]) for (const [initial,baseline] of baselines) test('Бюджет снимка — ' + scene + ', зерно ' + initial, t => {
	let seed = initial;
	t.mock.method(Math, 'random', () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 2**32));
	let bytes = 0, packets = 0, measuring = false;
	const room = new Room('PEAK', (_pid, msg, json) => {
		if (measuring && msg.t === 's') { bytes += Buffer.byteLength(json); packets++; }
	}, {smithy:true, forgeItems:true, forgeLevels:true});
	room.setMode('night');
	Object.keys(HEROES).forEach((id,i) => room.addPlayer(i+1,id,id));
	assert.ok(room.start());
	room.bossIdx = room.bossAt.length;
	room.time = 300 / room.tscale;
	const party = [...room.heroes.values()];
	const boss = room.spawnBoss('gunner', party, 1);
	Object.assign(boss, {x:30,y:22,hp:4e5,maxHp:4e5});
	for (const [i,h] of party.entries()) {
		const angle = i * 2*Math.PI / party.length;
		Object.assign(h, {x:Math.cos(angle)*120, y:Math.sin(angle)*120, iframes:120});
		h.bossItems.ids.push(...(population === 230 ? mixed[i] : ['pin-doll']));
	}
	for (let tick = 0; tick < 900; tick++) {
		if (tick % 30 === 0) while (room.enemies.length < population) {
			const a = Math.random()*2*Math.PI, d = 70 + Math.random()*260;
			room.spawnEnemy(room.enemies.length % 10 ? 'ghoul' : 'spitter', party, 1, [Math.cos(a)*d,Math.sin(a)*d]);
		}
		if (tick % 84 === 0) for (const h of party)
			room.handle(h.pid,{t:'dash',run:room.runLog.id,request:tick+1,expiresAt:Date.now()+1000,x:-h.x||1,y:-h.y});
		measuring = tick >= 180;
		room.step(1/30);
	}
	assert.equal(packets, 240 * 8);
	assert.ok(party.some(h => h.dmgBy['pin-doll'] > 0));
	assert.ok(bytes / packets <= baseline * limit, `${bytes / packets} Б, предел ${baseline * limit} Б`);
});
