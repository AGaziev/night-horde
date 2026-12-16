import fs from 'node:fs';
import net from 'node:net';
import assert from 'node:assert/strict';
const {PORT,HORDE_RUNS_DIR,VIBE_APP_KEY,CASE}=process.env;
assert(+PORT>1024 && HORDE_RUNS_DIR && VIBE_APP_KEY==='');
const {n,dir,mode,out}=JSON.parse(CASE);
const {Room}=await import(process.cwd()+'/app/server/game.js');
const {PLAYER_RADIUS}=await import(process.cwd()+'/app/public/shared/content.js');
const log=v=>fs.appendFileSync(out+'/server.jsonl',JSON.stringify(v)+'\n');
const listen=net.Server.prototype.listen;
net.Server.prototype.listen=function(p,cb){assert.equal(+p,+PORT);return listen.call(this,+p,'127.0.0.1',cb)};
const {start,startMsg,step}=Room.prototype;
Room.prototype.start=function(){
 this.setMode(mode);
 for(let i=1;i<n;i++) assert.equal(this.addPlayer(9000+i,'Друг '+i,'knight'),null);
 return start.call(this);
};
Room.prototype.startMsg=function(){
 if(!this.fin){
  this.time=this.finPlan.lord-(dir==='keys'?4.5:2.2);
  this.bossIdx=this.bossAt.length-1;
  this.events.next=Infinity;this.nextEliteT=this.nextInvasionT=Infinity;
  const team=[...this.heroes.values()];
  if(dir.startsWith('play')){
    this.time=this.finPlan.pre-0.1;
    log({PORT,n,dir,mode,length:this.runLength,plan:this.finPlan,start:this.time,roster:team.map(h=>[h.hero,h.x,h.y])});
    return startMsg.call(this);
  }
  this.startFinale(team);
  const f=this.fin, r=f.r1-PLAYER_RADIUS;
  let [x,y]={S:[0,r],N:[0,-r],E:[r,0],W:[-r,0],near:[0,270],side:[270,0],C:[0,0],keys:[0,0],mirror:[0,-r],split:[0,r],middle:[0,350]}[dir];
  team.forEach((h,i)=>{
    h.x=f.cx+x+(x?0:i*24);h.y=f.cy+y+(x?i*24:0);
    if(['mirror','split'].includes(dir) && i){h.x=f.cx;h.y=f.cy+(i-1)*30}
  });
  this.finaleWall();
  log({PORT,n,dir,mode,length:this.runLength,plan:this.finPlan,ring:[f.cx,f.cy,f.r1],start:this.time,roster:team.map(h=>[h.hero,h.x,h.y])});
 }
 return startMsg.call(this)
};
Room.prototype.step=function(dt){
 step.call(this,dt);
 const f=this.fin, b=f?.lord;if(!b||this.done195)return;
 const h=this.heroes.get(this.host);
 const elapsed=this.time-f.fightAt;
 log({time:this.time,elapsed,hero:[h.x,h.y,h.hp],boss:[b.x,b.y,b.bs],hits:f.hits.map(v=>[v.kind,v.t,v.from])});
 if(elapsed>3.9)this.done195=true;
};
await import(process.cwd()+'/app/server/server.js');
