import { disableEvents } from './test-support/events.js';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Room} from './game.js';
import {activeWardGift} from './support.js';
import {EVOS,HOSTILE_R,PLAYER_RADIUS} from '../public/shared/content.js';
// #68: two Bastion donors in one tick. An early-AI star grants an endpoint reservation, then a projectile with an
// earlier contact time grants the same recipient. The earlier contact keeps the charge and the reservation is
// dropped (the contract keeps rejection, no rerouting), so the recipient must see exactly one ward flash.
const dt=1/30;
function bastion(r,h){
 h.weapons.set('ward',{lvl:5,t:0});h.passives.set(EVOS.bastion.requires,1);h.offer=[r.evoCard(h,'bastion')];r.sendOffer(h);
 r.handle(h.pid,{t:'pick',i:0,offerEpoch:h.offerEpoch});assert.ok(h.weapons.has('bastion'));r.updateWeapon(h,'bastion',h.weapons.get('bastion'),dt);
}
export function competitionScene({mode='night',star=true,shot=true,entry=107.990,second='ready'}={}) {
 const random=Math.random;let state=68,draws=0;Math.random=()=>{draws++;state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2**32;};
 try {
  const r=new Room('GIFT-RACE',()=>{});r.setMode(mode);
  for(const [pid,name] of [[1,'A'],[2,'B'],[3,'C'],[4,'D']])r.addPlayer(pid,name,'ranger');
  r.start();r.time=100;r.enemies=[];disableEvents(r);r.spawn=()=>{};
  const [a,b,c,d]=r.heroes.values();
  for(const h of [a,b,c,d]){h.hp=h.maxHp=100;h.weapons.clear();h.verb.off=true;h.iframes=0;}
  Object.assign(a,{x:0,y:0});Object.assign(b,{x:200,y:0});Object.assign(c,{x:100,y:60});Object.assign(d,{x:100,y:-60});
  bastion(r,a);bastion(r,b);
  if(second==='far')Object.assign(d,{x:100,y:-200});
  if(second==='offline')d.offline=true;
  if(second==='downed')d.st=1;
  if(second==='full'){d.weapons.set('ward',{lvl:3,t:0});r.updateWeapon(d,'ward',d.weapons.get('ward'),dt);assert.ok(d.ward>=d.wardMax&&d.wardMax>0);}
  r.time=108.018-dt;
  // The star lands in the early AI phase on A only; its gift is an endpoint reservation at the end of the tick.
  if(star)r.events.cur={i:0,id:'star',at:r.time-1,end:r.time,phase:0,x:a.x,y:a.y,r:1,a:0,b:0,log:{}};
  const radius=HOSTILE_R+PLAYER_RADIUS;
  // Right to left into B, so it never crosses A; contact strictly before the reservation's birth.
  r.hostile=shot?[{id:900,x:b.x+radius+512*(entry-r.time),y:0,vx:-512,vy:0,life:1,dmg:10,from:'gift-race'}]:[];
  r.snapshot();
  const donorWard=[a.ward,b.ward];
  r.tick(dt);
  const fx=r.fx.map(f=>[...f]),snap=r.snapshot(),flashes=h=>fx.filter(f=>f[0]==='ward'&&f[1]===h.pid).length;
  const out={mode,second,draws,donorsHit:[donorWard[0]-a.ward,donorWard[1]-b.ward],flashC:flashes(c),flashD:flashes(d),
   giftC:activeWardGift(c,r.time),giftD:activeWardGift(d,r.time),wardGift:snap.wardGift,ownC:c.ward,ownD:d.ward,a,b,c,d,r};
  return out;
 }finally{Math.random=random;}
}
const hit=(r,h,dmg=10)=>{h.iframes=0;const hp=h.hp;r.hurtPlayer(h,dmg,'probe');return hp-h.hp;};
for(const mode of ['night','lunch'])for(const second of ['ready','far','offline','downed','full'])
 test(`#68 competing Bastion grants keep one charge and one flash ${mode} D=${second}`,()=>{
  const s=competitionScene({mode,second});
  assert.deepEqual(s.donorsHit,[1,1],'both donors answered a hit in this tick');
  assert.equal(s.giftC?.owner,s.b,'the earlier projectile contact keeps the charge');
  assert.equal(s.giftC.until,107.990+8);
  assert.equal(s.flashC,1,'a rejected reservation must not flash');
  assert.equal(s.giftD,null,'current contract: the rejected reservation is not rerouted');
  assert.equal(s.flashD,0);
  assert.deepEqual(s.wardGift,[[s.c.pid,107.990+8]]);
  assert.equal(s.ownC,0);
  // One gift absorbs exactly one hit; the donor is credited once.
  const credit=s.b.support.blocked,creditA=s.a.support.blocked;
  assert.equal(hit(s.r,s.c),0);assert.equal(s.b.support.blocked-credit,10);assert.equal(s.a.support.blocked,creditA,'the rejected donor earns nothing');
  assert.ok(hit(s.r,s.c)>0,'no duplicated protection');
  if(second!=='offline'&&second!=='downed'&&second!=='full')assert.ok(hit(s.r,s.d)>0,'D has no gift');
 });
for(const mode of ['night','lunch']){
 test(`#68 single star grant flashes once ${mode}`,()=>{
  const s=competitionScene({mode,shot:false});
  assert.deepEqual(s.donorsHit,[1,0]);assert.equal(s.giftC?.owner,s.a);assert.equal(s.giftC.until,108.018+8);
  assert.equal(s.flashC,1);assert.equal(s.flashD,0);assert.equal(s.giftD,null);
  assert.equal(hit(s.r,s.c),0);assert.ok(hit(s.r,s.c)>0);
 });
 test(`#68 single projectile grant flashes once ${mode}`,()=>{
  const s=competitionScene({mode,star:false});
  assert.deepEqual(s.donorsHit,[0,1]);assert.equal(s.giftC?.owner,s.b);assert.equal(s.flashC,1);assert.equal(s.flashD,0);
  assert.equal(hit(s.r,s.c),0);assert.ok(hit(s.r,s.c)>0);
  // The gift expires on schedule.
  const t=competitionScene({mode,star:false});t.r.time=107.990+8;assert.equal(activeWardGift(t.c,t.r.time),null);assert.ok(hit(t.r,t.c)>0);
 });
}
