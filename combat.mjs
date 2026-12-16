import assert from 'node:assert/strict';
const {Room}=await import(process.cwd()+'/app/server/game.js');
const {TICK_HZ}=await import(process.cwd()+'/app/public/shared/content.js');
for(const mode of ['lunch','night'])for(const kind of ['near','side','exit','wall','223','224','225']){
 const room=new Room('CHECK',()=>{});room.setMode(mode);
 assert.equal(room.addPlayer(1,'Вера','knight'),null);
 room.start();room.time=room.finPlan.lord-.3;room.bossIdx=room.bossAt.length-1;room.events.next=room.nextEliteT=room.nextInvasionT=Infinity;
 const team=[...room.heroes.values()];room.startFinale(team);
 const f=room.fin,h=team[0];h.x=f.cx+(kind==='side'?270:0);h.y=f.cy+(kind==='side'?0:kind==='wall'?426:270);
 const path=[];let swing,dist,center;
 for(let tick=0;tick<6*TICK_HZ;tick++){
  if(swing && kind==='exit' && tick<=swing+12)room.onPos(h.pid,{x:h.x,y:h.y+5});
  if(swing)dist=Math.hypot(center[0]-h.x,center[1]-h.y);
  room.tick(1/TICK_HZ);
  const b=f.lord;if(!b)continue;
  path.push([room.tickNo,h.x,h.y,h.hp,b.x,b.y,b.bs]);
  if(!swing&&f.hits.length){
   assert.equal(f.hits[0].kind,'ebb');swing=tick;center=[b.x,b.y];
   if(+kind){h.x=b.x;h.y=b.y+Number(kind);h.iframes=0}
  }
  if(swing&&!f.hits.some(hit=>hit.kind==='ebb')){
   const hp=path[0][3];console.log(JSON.stringify({mode,kind,target:1,center,swing,tick,dist,hp,after:h.hp,path}));
   assert.equal(h.hp<hp,['near','side','223'].includes(kind));break;
  }
 }
 assert.ok(swing);
}
