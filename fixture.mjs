import fs from 'node:fs';
import net from 'node:net';
import assert from 'node:assert/strict';
const {PORT,HORDE_RUNS_DIR,VIBE_APP_KEY,DEST}=process.env;
assert(+PORT>1024 && HORDE_RUNS_DIR && VIBE_APP_KEY==='');
const {Room}=await import(process.cwd()+'/app/server/game.js');
const {GAME_VERSION}=await import(process.cwd()+'/app/public/shared/content.js');
assert.equal(GAME_VERSION,'v73');
(await import(process.cwd()+'/app/server/runlog.js')).runStore.persist=()=>{};
const log=v=>fs.appendFileSync(DEST+'/room.jsonl',JSON.stringify(v)+'\n');
const listen=net.Server.prototype.listen;
net.Server.prototype.listen=function(p,cb){assert.equal(+p,+PORT);return listen.call(this,+p,'127.0.0.1',cb)};
const {start,startMsg,step,onMark}=Room.prototype;
Room.prototype.start=function(){
 this.setMode('lunch');
 for(let i=1;i<=6;i++)assert.equal(this.addPlayer(9000+i,['','Мира','Глеб','Искра','Лука','Лада','Зоря'][i],'knight'),null);
 const ok=start.call(this);
 for(const h of this.heroes.values()){this.sendPassives(h);this.sendRelics(h)}
 return ok
};
Room.prototype.startMsg=function(){
 if(!this.fin){
  this.time=this.finPlan.lord-7.8;
  this.bossIdx=this.bossAt.length-1;
  this.events.next=Infinity;this.nextEliteT=this.nextInvasionT=Infinity;
  const team=[...this.heroes.values()];assert.equal(team.length,8);
  this.startFinale(team);
  const f=this.fin;
  const positions=[[-555,230],[0,0],[-60,-80],[60,-80],[90,30],[0,105],[-100,30],[-15,-113]];
  team.forEach((h,i)=>{
    h.x=f.cx+positions[i][0];h.y=f.cy+positions[i][1];
    if(i===2)h.hp=1;
    if(i<2){
    h.weapons=new Map(['whip','bolt','knives','lightning','flask','bomb'].map(id=>[id,{lvl:2,t:0}]));
    h.passives=new Map(['might','haste','vigor','magnet','area','regen'].map(id=>[id,2]));
    h.relics=new Set(['horn','cloak']);
    }
  });
  this.finaleWall();this.spawnEnemy('ghoul',team,1,[f.cx+530,f.cy-350]);
  log({origin:[f.cx,f.cy],roster:team.map(h=>[h.name,h.x,h.y]),r:f.r1});
 }
 return startMsg.call(this)
};
Room.prototype.onMark=function(pid,msg){onMark.call(this,pid,msg);const h=this.heroes.get(pid);log({tm:this.time,mark:msg.kind,p:[h.x,h.y],xy:[h.mark?.x,h.mark?.y]})};
Room.prototype.step=function(dt){
 step.call(this,dt);
 const f=this.fin, b=f?.lord;if(!b)return;
 const h=this.heroes.get(this.host);
 const target=[...this.heroes.values()][2];log({tick:this.tickNo,rescue:this.rescueSnapshot(),target:[target.x,target.y,target.hp,target.st],tm:this.time,hero:[h.x,h.y,h.hp],boss:[b.x,b.y,b.bs],hits:f.hits.map(v=>[v.kind,v.t]),dash:!!h.dash});
};
await import(process.cwd()+'/app/server/server.js');
