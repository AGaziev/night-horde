// Только дочерний процесс теста: два героя и ручной ход часов боя.
import { Server } from 'node:http';
import { Room } from '../game.js';

const listen = Server.prototype.listen;
Server.prototype.listen = function (_port, callback) {
	Server.prototype.listen = listen;
	this.once('listening', () => process.send({port:this.address().port}));
	return listen.call(this, 0, '127.0.0.1', callback);
};
const start = Room.prototype.start, step = Room.prototype.step;
let room, hero;
Room.prototype.start = function () {
	this.addPlayer(1000000,'2','witch');
	const result = start.call(this);
	room = this;
	const [owner, ally] = [...room.heroes.values()];
	hero = owner;
	hero.x = hero.y = ally.y = 0;
	ally.x = 570;
	hero.bossItems.ids.push('rope','candle');
	room.spawn = room.step = () => {};
	room.snapshot();
	return result;
};
process.on('message', ({ticks = 0, fall, equipment}) => {
	if (equipment) {
		const ally=room.heroes.get(1000000);
		ally.x=250;
		ally.bossItems.ids=['cursed-crown'];
		const kit=hero.bossItems;
		kit.ids=['lamp','strange-hide','pin-doll','coffin-nail','catcher-glove','duo-chain'];
		kit.flames=3; kit.hide={kind:'blink',start:room.time,end:room.time+25};
		const boss=room.spawnBoss('ram',[hero,ally],0);
		Object.assign(boss,{x:165,y:0});
		room.hurtEnemy(boss,1,hero,room.srcOf(hero.startWeapon));
		for (let i=0;i<8;i++) {
			const e=room.spawnEnemy('brute',[hero],1,[240+i*4,56]);
			e.hp=e.maxHp=1000;
		}
		room.hostile.push({id:room.nextId++,x:35,y:0,vx:0,vy:0,r:3,life:2,dmg:1,from:'spitter'});
	}
	if (fall) room.hurtPlayer(hero,1e6);
	for (let i=0; i<ticks; i++) step.call(room,1/30);
	room.snapshot();
	process.send({x:hero.x, ready:hero.bossItems.ready, spirit:hero.bossItems.spirit,
		request:hero.dashAcceptedRequest, offline:hero.offline, time:room.time});
});
