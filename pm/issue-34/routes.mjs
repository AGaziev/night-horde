import assert from 'node:assert/strict';
import { Room } from '../../app/server/game.js';
import { TICK_HZ } from '../../app/public/shared/content.js';
import { MAP_IDS, mirePoolAt, mapSpeedAt } from '../../app/public/shared/maps.js';

const dt = 1 / TICK_HZ;
const pool = mirePoolAt(0,0);
assert.deepEqual([pool.x,pool.y], [362,410]);
function scene(map, x, y) {
	const room = new Room('PATH', () => {});
	room.setMap(map);
	room.addPlayer(1, 'P', 'witch');
	room.start();
	room.spawn = () => {}; // one pursuer or empty ground
	const h = room.heroes.get(1);
	h.weapons.clear();
	Object.assign(h, { x, y, iframes:0 });
	return { room, h };
}
function route(map, y, detour, span = 150) {
	const { room, h } = scene(map,362-span,y);
	const points = detour ? [[362,334],[362+span,y]] : [[362+span,y]];
	let wet = 0;
	for (const [x,y] of points) {
		while (Math.hypot(x-h.x, y-h.y) > 1e-6) {
			assert(room.time < 5);
			const m = mapSpeedAt(map,h.x,h.y);
			if (m < 1) wet++;
			const f = Math.min(1, dt*h.speed*h.mods.speedMul*m / Math.hypot(x-h.x,y-h.y));
			room.handle(1,{ t:'pos', x:h.x+(x-h.x)*f, y:h.y+(y-h.y)*f, epoch:h.moveEpoch });
			room.tick(dt);
		}
	}
	return { ticks:room.tickNo, wet };
}
function chase(map, x) {
	const { room, h } = scene(map,x,410);
	const ghoul = room.spawnEnemy('ghoul',[h],1,[212,410]);
	ghoul.speed = 60;
	const hp = h.hp;
	while (room.time < 15 && h.hp === hp) room.tick(dt);
	assert(h.hp < hp);
	return { ticks:room.tickNo, damage:hp-h.hp };
}
const results = {};
for (const map of MAP_IDS) {
	const edge = route(map,380,false), around = route(map,380,true);
	const center = route(map,410,false,120), long = route(map,410,true,120);
	assert.equal(around.wet,0);
	assert.equal(edge.ticks < around.ticks, map === 'field');
	assert(center.ticks < long.ticks);
	results[map] = { edge, around, center, long, dryTarget:chase(map,512), middleTarget:chase(map,362) };
}
for (const key of ['dryTarget','middleTarget']) assert(results.mire[key].ticks > results.field[key].ticks);
console.log(JSON.stringify({ hz:TICK_HZ, ...results }));
