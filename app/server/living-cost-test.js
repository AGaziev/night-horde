import assert from 'node:assert/strict';
import { CARDS, arsenal } from '../public/shared/living.js';
import { geometry } from '../public/shared/living-geometry.js';
import { cardText } from '../public/shared/living-text.js';

const forms=Object.values(CARDS).filter(c=>c.group==='form' || c.id==='counter');
for (const hero in arsenal) {
	const bare=geometry(hero);
	for (const c of forms) {
		const pair={[c.id]:2}, once=geometry(hero,{[c.id]:1}), twice=geometry(hero,pair);
		assert(once.damage<bare.damage && twice.damage<once.damage,hero+' '+c.id);
		assert.equal(twice.rate,bare.rate);
		const first=cardText(c,hero,{},1), forge=cardText(c,hero,{},2);
		assert.match(first.cost,/Урон.*→/);
		assert.notEqual(first.cost,forge.cost);
		assert.match(cardText(c,hero,pair,2).cost,/Урон/);
		assert(!/NaN|undefined|→/.test(cardText(c,hero,pair,2).cost));
	}
	const fork=geometry(hero,{fork:1});
	assert.equal(fork.count,3);
	assert(Math.abs(fork.damage/bare.damage-1/1.8)<1e-8);
	const a=geometry(hero,{fork:2,back:1,power:3});
	const b=geometry(hero,{power:3,back:1,fork:2});
	assert.deepEqual(a,b);
	assert(a.damage>bare.damage*.45 && a.damage<bare.damage*.6);
	assert.equal(a.returns,15);
	assert(geometry(hero,{fork:1,heat:2,poison:3}).damage===fork.damage);
	assert(geometry(hero,{crescent:2}).damage<geometry(hero,{crescent:1}).damage*.8);
}
console.log('PASS actual damage trade-offs, stacks, forge, order and all eight weapons');

// Check real contacts, including damage over time. One isolated target at
// long range catches the centre knife only, so no overlap falloff applies.
import { Room } from './game.js';
import { livingTick } from './living-combat.js';
function sample(build,x,r,boss) {
	const room=new Room('COST',()=>{});
	room.setRuleset('living');
	room.addPlayer(1,'Hero','ranger');
	room.start();
	const h=room.heroes.get(1);
	h.build=build;
	h.liveAim={x:1,y:0};
	room.recalcMods(h);
	const e=room.spawnEnemy('ghoul',[h],1,[h.x+x,h.y]);
	e.hp=e.maxHp=1e7; e.r=r; e.boss=boss;
	room.rebuildGrid();
	const hits={};
	const hurt=room.hurtEnemy.bind(room);
	room.hurtEnemy=(enemy,damage,owner,src)=>{
		hits[src.cause]=(hits[src.cause]||0)+damage;
		return hurt(enemy,damage,owner,src);
	};
	for(let i=0;i<165;i++){
		room.time+=1/30;
		livingTick(room,h,1/30);
		h.liveAim=null;
	}
	return hits;
}
const rng=Math.random;
try {
	Math.random=()=>.75;
	const plain=sample({poison:1},300,10,false);
	const split=sample({poison:1,fork:1},300,10,false);
	for(const key of ['knife','poison']) assert(Math.abs(split[key]/plain[key]-1/1.8)<1e-6,key);
	const base=sample({},95,35,true);
	const wide=sample({fork:1},95,35,true);
	// The native burst is already three hits. Nine weaker hits leave
	// direct boss damage about even while triggering more on-hit effects.
	const factor=n=>Array.from({length:n},(_,i)=>2/(2+i)).reduce((a,b)=>a+b,0);
	assert(Math.abs(wide.knife/base.knife-factor(9)/factor(3)/1.8)<1e-6);
} finally { Math.random=rng; }
console.log('PASS missed side knives, boss overlap and inherited poison damage');
