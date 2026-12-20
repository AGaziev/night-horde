import assert from 'node:assert/strict';
import { Room } from './game.js';
import { MAX_GEMS, ITEM_TYPES } from '../public/shared/content.js';
function setup(living) {
	const r = new Room('GROUND',()=>{});
	if (living) r.setRuleset('living');
	for (let i=1;i<=2;i++) r.addPlayer(i,'Player'+i,'knight');
	r.start();
	const alive=[...r.heroes.values()];
	alive[0].x=0; alive[0].y=0;
	alive[1].x=-200; alive[1].y=0;
	return {r,alive};
}
{
	const {r,alive}=setup(true);
	const [p,ally]=alive;
	r.dropGem(46,0,1);
	r.dropGem(405,0,1);
	r.dropGem(3000,0,1,true);
	r.gems[1].pull=p;
	r.time=30;
	r.sweepFarGems(alive);
	for(let i=0;i<100;i++) r.updateGems(1/30,alive);
	assert.deepEqual(r.gems.map(g=>g.x),[46,405,3000]);
	assert.ok(r.gems.every(g=>!g.cool));
	assert.equal(p.xp,0);
	assert.notEqual(ITEM_TYPES[r.dropItem('magnet',0,0).type],'magnet');
	p.build.magnet=2;
	r.recalcMods(p);
	r.updateGems(1/30,alive);
	assert.equal(r.gems.length,2);
	assert.ok(p.xp>0 && ally.xp===p.xp);
	p.x=405;
	r.updateGems(1/30,alive);
	assert.equal(r.gems.length,1);
	assert.equal(r.xpCool,0);
}
{
	const {r,alive}=setup(true);
	for(let i=0;i<MAX_GEMS+50;i++) r.dropGem(400+i*4,50,1);
	r.dropGem(0,0,1);
	r.updateGems(1/30,alive);
	assert.ok(r.gems.length<=MAX_GEMS);
	assert.equal(r.gems.reduce((n,g)=>n+g.xp,0),MAX_GEMS+50);
	assert.ok(r.gems.every(g=>g.x>=400),'old experience cannot move to the player when the cap is reached');
}
{
	const {r,alive}=setup(false);
	r.dropGem(46,0,1);
	r.dropGem(405,0,1);
	r.time=30;
	r.updateGems(1/30,alive);
	assert.ok(r.gems[0].x<46 && r.gems[1].cool);
	assert.equal(ITEM_TYPES[r.dropItem('magnet',0,0).type],'magnet');
}
console.log('PASS stationary living gems, pickup radius, shared XP, bounded storage and classic magnet');
