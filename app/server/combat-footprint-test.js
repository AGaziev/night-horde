import assert from 'node:assert/strict';
import {Room} from './game.js';
const r=new Room('HIT',()=>{});r.addPlayer(1,'P','knight');r.start();r.time=10;
const h=r.heroes.get(1);h.x=h.y=0;h.perk.readyAt=Infinity;h.ward=0;h.hp=100;
r.hostile=[{id:1,x:-60,y:0,vx:3600,vy:0,life:2,dmg:10}];
r.updateHostile(1/30);assert.equal(h.hp,90,'shot crosses player within one tick');
h.hp=100;h.iframes=0;h.x=60;h.hostilePos={x:-60,y:0};
r.hostile=[{id:2,x:0,y:-60,vx:0,vy:3600,life:2,dmg:10}];
r.updateHostile(1/30);assert.equal(h.hp,90,'relative paths cross for moving player');
r.enemies=[];h.x=25;h.y=-8;r.bladeArc(h,0,140,100,10,{weapon:'whip',tags:[]});
const ev=r.fx.findLast(ev=>ev[0]==='arc');assert.deepEqual(ev.slice(5,7),[25,-8],'impact carries fixed world origin');
console.log('combat footprint: hostile relative sweep and fixed blade arc impact');
const {movingCircleImpact}=await import('../public/shared/combat-geometry.js');
assert.equal(movingCircleImpact(-60,21,60,21,0,0,0,0,21),null,'tangent preserves strict old boundary');
assert.equal(movingCircleImpact(-60,22,60,22,0,0,0,0,21),null,'near miss is not widened');
assert.ok(movingCircleImpact(-60,20,60,20,0,0,0,0,21)>0,'inside-edge crossing hits');
assert.equal(movingCircleImpact(0,0,0,0,0,0,0,0,21),0,'stationary overlap');
// The blade arc (#149): a 90° sector of reach 100 toward ±x; points on the rim and the straight edges.
for(const dir of [-1,1]) {
 const s=Math.SQRT1_2;
 for(const [x,y,hit] of [[dir*100,0,true],[dir*101,0,false],[dir*69,70,false],[dir*70,69,true],[dir*70,-69,true],[-dir*5,0,false]]) {
  r.enemies=[];h.x=h.y=0;const e=r.spawnEnemy('ghoul',[h],1);Object.assign(e,{x,y,r:0,hp:100});r.rebuildGrid();r.bladeArc(h,dir>0?0:Math.PI,90,100,10,{weapon:'whip',tags:[]});assert.equal(e.hp<100,hit,`${dir} edge ${x},${y} (${s})`);
 }
}
// Execute the actual browser state event handler with only its browser-root import adapted for Node.
const fs=await import('node:fs');
const client=fs.readFileSync(new URL('../public/js/game.js',import.meta.url),'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const {Game}=await import('data:text/javascript;base64,'+Buffer.from(client).toString('base64'));
const g=new Game({send(){}});g.effect(['arc',1,157,140,115,25,-8,0]);
assert.deepEqual([g.arcs[0].x,g.arcs[0].y,g.arcs[0].range,g.arcs[0].a,Math.round(g.arcs[0].half*360/Math.PI)],[25,-8,115,1.57,140]);
g.shotEvent(['eshot',9,0,0,600,0,1,10]);g.shotEvent(['epend',9,10.02]);assert.equal(g.hostile.get(9).end,10.02,'client never prolongs a collided hostile');
{
 const room=new Room('BORN',()=>{});room.addPlayer(1,'P','ranger');room.start();room.time=100;
 const hero=room.heroes.get(1);hero.x=hero.y=0;hero.hp=100;hero.ward=0;hero.perk.readyAt=Infinity;
 const spitter=room.spawnEnemy('spitter',[hero],1);spitter.x=-25;spitter.y=0;
 room.fireHostile(spitter,hero);const born=room.fx.findLast(e=>e[0]==='eshot');
 room.updateHostile(1/30);assert.equal(hero.hp,100,'new shot cannot travel before its advertised birth');
 assert.equal(room.hostile[0].x,-25);room.time+=1/30;room.updateHostile(1/30);
 const end=room.fx.findLast(e=>e[0]==='epend');assert.ok(end[2]>=born[7]);assert.ok(hero.hp<100);
 const client=new Game({send(){}});client.shotEvent(born);client.shotEvent(end);client.view.tm=end[2];client.advanceHostile();
 assert.equal(client.hostile.size,0);assert.equal(client.rings.length,1,'short-lived hit remains visible as impact, never a ghost projectile');
 // Isolate the short-lived projectile from the still-living shooter's body contact.
 room.enemies=[];hero.hp=100;hero.iframes=0;hero.x=0;hero.dashPath={x:100,y:0,duration:1/30,moveX:-100,moveY:0};
 room.hostile=[{id:999,x:0,y:0,vx:0,vy:0,life:.003,dmg:10}];
 room.time+=1/30;room.updateHostile(1/30);assert.equal(hero.hp,100,'hero cannot collide after the projectile has expired');
}
