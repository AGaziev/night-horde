import assert from 'node:assert/strict';
import { Room } from './game.js';

function setup(living) {
	const r = new Room('AIM',()=>{});
	if (living) r.setRuleset('living');
	r.addPlayer(1,'One','ranger');
	assert.ok(r.start());
	const p = r.heroes.get(1);
	const aim = (ax,ay,opts={}) => r.handle(1,{t:'pos',x:p.x,y:p.y,ax,ay,epoch:p.moveEpoch??0,...opts});
	return {r,p,aim};
}

{
	const {r,p,aim} = setup(true);
	const position = [p.x,p.y];
	aim(1,-1);
	assert.ok(Math.abs(p.liveAim?.x - Math.SQRT1_2)<1e-8);
	assert.equal(p.liveAim.x,-p.liveAim.y);
	assert.deepEqual([p.x,p.y],position);
	aim(1,0,{epoch:77});
	assert.ok(p.liveAim.y<0);
	for (const bad of [2,.5,null,NaN,'1',Infinity,{},[1],true]) {
		aim(1,0);
		aim(bad,0);
		assert.equal(p.liveAim,null);
	}
	aim(1,0);
	aim(0,0);
	assert.equal(p.liveAim,null);
	p.trap={};
	aim(0,1,{x:p.x+20,seq:123});
	assert.deepEqual(p.liveAim,{x:0,y:1});
	assert.equal(p.posAck,123);
	assert.deepEqual([p.x,p.y],position);
	p.trap=null;
	r.time+=.7;
	r.updatePlayers(1/30,[p]);
	assert.equal(p.liveAim,null);
	aim(-1,0);
	r.paused=true;
	r.updateFrozen();
	assert.equal(p.liveAim,null);
	r.paused=false;
	r.updateFrozen();
	aim(0,1);
	r.setOffline(1,true);
	assert.equal(p.liveAim,null);
	r.setOffline(1,false);
	aim(1,1);
	r.downHero(p,'offline');
	assert.equal(p.liveAim,null);
}
{
	const {r,p,aim}=setup(true);
	aim(1,0);
	r.handle(1,{t:'dash',x:0,y:1,run:r.runLog.id,request:1,expiresAt:Date.now()+1000});
	assert.ok(p.dash);
	const position=[p.x,p.y];
	aim(0,0,{epoch:0,dashRequest:2});
	assert.equal(p.liveAim.x,1,'stale pending dash cannot change aim');
	aim(0,0,{epoch:0,dashRequest:1});
	assert.equal(p.liveAim,null,'release before dash acknowledgement');
	aim(-1,0,{x:999,y:999});
	assert.deepEqual(p.liveAim,{x:-1,y:0});
	assert.deepEqual([p.x,p.y],position);
	aim(0,0);
	assert.equal(p.liveAim,null,'release during dash');
}
{
	const {p,aim}=setup(false);
	aim(1,0);
	assert.equal(p.liveAim,undefined);
}
console.log('PASS eight-way aim, input expiry, trap, pause, disconnect, down and classic isolation');
