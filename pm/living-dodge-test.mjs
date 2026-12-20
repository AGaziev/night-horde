import assert from 'node:assert/strict';
import { Room } from '../app/server/game.js';
import { DASH, PLAYER_RADIUS } from '../app/public/shared/content.js';
import { tryLivingDash } from './living-dodge.mjs';

function setup(living = true) {
	const r = new Room('MOVE',()=>{});
	if (living) r.setRuleset('living');
	else r.setMode('night');
	r.addPlayer(1,'Hero','ranger');
	r.start();
	const h = r.heroes.get(1);
	const act = () => tryLivingDash(r,h,[1,0],true);
	return {r,h,act};
}
{
	const {r,h,act} = setup();
	assert.equal(act(),null);
	r.addBlast(25,0,85,12,0,null,9,.35);
	assert.equal(act(),'blast');
	assert.equal(h.dashAcceptedRequest,1);
	assert.equal(h.moveEpoch,1);
	assert.equal(h.dashReadyAt,2);
	assert.equal(act(),null);
	for(let i=0;i<6;i++) r.tick(1/30);
	assert(Math.abs(Math.hypot(h.x,h.y)-DASH.distance)<.01);
	r.addBlast(h.x,h.y,90,12,0,null,9,.3);
	assert.equal(act(),null);
	assert.equal(h.dashRequest,1);
}
{
	const {r,h,act} = setup();
	r.spawnEnemy('ghoul',[h],1,[46,0]);
	assert.equal(act(),'crowd');
	assert(h.dash.x<.01 || Math.abs(h.dash.y)*46 > PLAYER_RADIUS+r.enemies[0].r);
}
{
	const {r,h,act} = setup();
	r.hostile.push({id:1,x:80,y:0,vx:-235,vy:0,life:1});
	assert.equal(act(),'shot');
	assert(Math.abs(h.dash.y)>.6);
}
{
	const {r,h,act} = setup();
	r.startFinale([h]);
	h.x=r.fin.r-PLAYER_RADIUS-2;
	r.fin.hits.push({test:p=>Math.abs(p.y)<60,t:.45});
	assert.equal(act(),'lord');
	assert(h.dash.x<0 && Math.abs(h.dash.y)>.6);
}
{
	const {r,act} = setup();
	r.addBlast(0,0,310,30,0,null,9,.3);
	assert.equal(act(),null);
}
for (const state of ['classic','down','trap','offline','pause']) {
	const {r,h,act} = setup(state!=='classic');
	if(state==='down') h.st=1;
	if(state==='trap') h.trap={};
	if(state==='offline') h.offline=true;
	if(state==='pause') r.paused=true;
	r.addBlast(25,0,85,12,0,null,9,.35);
	assert.equal(act(),null);
	assert(!h.dash);
}
{
	const {r,h,act}=setup();
	// A hero entering the full island would extinguish it for everyone.
	for (const pid of [2,3]) r.heroes.set(pid,{pid,x:180,y:0,st:0});
	r.startFinale([...r.heroes.values()]);
	r.fin.tele=[{at:0,life:.45,ev:['light',180,0,75,.45,2]},{at:0,life:.45,ev:['light',0,180,75,.45,2]}];
	r.fin.hits.push({test:p=>Math.hypot(p.x-180,p.y)>75 && Math.hypot(p.x,p.y-180)>75,t:.45,kind:'midnight'});
	assert.equal(act(),'lord');
	assert(h.dash.y>.99,'prefer a free island over a full one straight ahead');
}
console.log('PASS real dash, clock, crowd, missile, blast, Lord, no safe exit and control restrictions');
