import assert from 'node:assert/strict';
import { Room } from './game.js';
import { CARDS } from '../public/shared/living.js';
import { updateCaravan, claimCaravan } from './caravans.js';
import { guardKilled } from './outposts.js';

for (const n of [1,2,8]) {
	const sent=[];
	const r = new Room('GOLD',(pid,m)=>sent.push([pid,m]));
	r.setRuleset('living');
	for (let i=1;i<=n;i++) r.addPlayer(i,'P'+i,'knight');
	r.start();
	const team=[...r.heroes.values()];
	r.time=210;
	updateCaravan(r,team,1/30);
	const cargo=r.caravan.cargo;
	assert.equal(CARDS[cargo]?.rar,3);
	for(const e of r.enemies) r.killEnemy(e,team[0]);
	assert(claimCaravan(r));
	assert(!claimCaravan(r));
	for (const h of team) {
		assert.equal(h.build[cargo],1);
		assert.equal(h.gold.length,1);
		assert(!h.offer);
	}
	r.time=400;
	r.updateOutposts(team);
	assert.equal(r.outposts.target,n+1);
	for(const h of team) {
		assert.notEqual(h.trophies[0],cargo);
		assert.equal(h.trophies[1],cargo);
		if(h.pid%2) r.handle(h.pid,{t:'trophy',i:1});
		r.resync(h.pid);
		assert.equal(sent.findLast(([pid,m])=>pid===h.pid && m.t==='living')[1].mark,h.pid%2);
	}
	for (const p of r.outposts.posts) {
		assert(team.every(h=>h.gold.length===1));
		team[0].x=p.x;
		team[0].y=p.y;
		for(let i=0;i<32 && p.killed<p.total;i++) {
			r.updateOutposts(team);
			for(const e of r.enemies.filter(e=>e.outpost===p&&!e.dead)) {
				r.killEnemy(e,team[0]);
				guardKilled(r,e);
			}
		}
		assert.equal(p.killed,p.total);
	}
	assert.equal(r.outposts.status,'won');
	for (const h of team) {
		r.handle(h.pid,{t:'trophy',i:1-h.pid%2});
		assert.equal(h.gold.length,2);
		assert.equal(h.gold[1].id,h.trophies[h.pid%2]);
		assert.equal(h.gold[1].source,'outposts');
		assert.equal(h.weapons.size,1);
		assert(h.victoryBanner);
	}
}
const r=new Room('GONE',()=>{});
r.setRuleset('living');
r.addPlayer(1,'P','witch');
r.start();
const team=[...r.heroes.values()];
for (r.time of [211,330]) updateCaravan(r,team,1/30);
assert.equal(r.caravan.status,'expired');
assert.deepEqual(team[0].build,{});
console.log('Living events: personal marks, single awards, expiry and incomplete network OK');

import { EVENT_INDEX } from '../public/shared/content.js';
r.time = 350;
r.events.begin(EVENT_INDEX.cursed,team);
r.events.openCursed(r.events.cur,team[0],team);
r.time += 19.9;
r.lateJoin=true;
assert.equal(r.beginLateJoin(2,'New','ranger'),null);
r.time += .1;
r.events.step([...r.heroes.values()]);
assert.equal(team[0].livingDeal.source,'curse');
assert.equal(r.heroes.get(2).offer,null);
r.livingAward(team[0],'bloodshield','boss');
r.events.starShard();
assert(team[0].guard>0);
r.handle(1,{t:'ban',i:0,offerEpoch:team[0].offerEpoch});
r.handle(1,{t:'skip',offerEpoch:team[0].offerEpoch});
r.finish(false);
assert.deepEqual(r.lastLog.team[0].rarity.took,[0,0,0,0]);
