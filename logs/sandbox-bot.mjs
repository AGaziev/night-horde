// #708: a bot repeats the move of every pair on the meadow. H=hero,hero node sandbox-bot.mjs <checkout>
const app=new URL('app/', 'file://'+process.argv[2].replace(/[/]?$/, '/')).href;
const { Hub } = await import(app+'server/game.js');
const { PROTO, clientProto } = await import(app+'server/snapshot-codec.js');
const { HEROES } = await import(app+'public/shared/content.js');
const { evolutionPairs } = await import(app+'public/shared/evolutions.js');
const { evolutionBriefs } = await import(app+'public/shared/card-brief.js');
const dt=1/30;
for (const hero of process.env.H.split(',')) for (const [evo,next] of evolutionPairs(hero)) for (const grow of [false,true]) {
  const got=[]; let run=null, kinds={};
  const hub=new Hub((pid,m)=>{ kinds[m.t]=(kinds[m.t]??0)+1; if(m.t==='start') run=m.mobilityRun; if(m.t==='sandbox') got.push([m.done, t]); },{smithy:true,forgeItems:true,forgeLevels:true});
  let t=0;
  hub.addPlayer(1,'A',null); clientProto.set(1,PROTO);
  hub.handle(1,{t:'create',mode:'lunch',hero});
  const room=hub.players.get(1).room;
  hub.handle(1,{t:'sandbox',op:'open',evo,grow});
  const box=room.sandboxes.get(1); const h=box.heroes.get(1);
  let seq=0,req=0,a=0,minhp=1, kills=0,maxE=0,firstNear=null;
  if(process.env.EVO&&!process.env.EVO.split(',').includes(evo)) continue; const T=80;
  const style=evolutionBriefs[evo][0];
  for(let i=0;i<T*30;i++){ t=i*dt;
    // cycle: 0-1.6 run straight, then style
    const c=t%6; let move=true;
    const foes=box.enemies.filter(e=>!e.dead); maxE=Math.max(maxE,foes.length);
    const n=foes.sort((p,q)=>Math.hypot(p.x-h.x,p.y-h.y)-Math.hypot(q.x-h.x,q.y-h.y))[0];
    const d=n?Math.hypot(n.x-h.x,n.y-h.y):1e9; if(d<150&&firstNear===null) firstNear=t;
    const br=h.arsenalState?.witchBroom; if(br&&br.st!==2&&br.x!==undefined&&style==='run'&&evo==='witchBroom') a=Math.atan2(br.y-h.y,br.x-h.x); else if(style==='run'){ if(n) { if(c<3) a=Math.atan2(n.y-h.y,n.x-h.x); } }
    const gt=Object.values(h.arsenalState??{}).find(v=>v?.gate)?.gate; if(gt&&evo==='stormcallerTroika') a=Math.atan2(gt.y-h.y,gt.x-h.x); if(evo==='heraldTail') move=c<3; else if(style==='stop'){ move = c<1.2; if(n&&c<dt) a=Math.atan2(h.y-n.y,h.x-n.x); }
    if(style==='turn'){ if(n&&c<1.2) a=Math.atan2(n.y-h.y,n.x-h.x); else if(c<4) a+=dt*3.2; }
    if(style==='dash'){ move = c>1.5; if(n&&d<190) a=Math.atan2(h.y-n.y,h.x-n.x); if(d<190 && box.time>=(h.dashReadyAt??0)) hub.handle(1,{t:'dash',run,request:++req,expiresAt:Date.now()+1000,x:Math.cos(a),y:Math.sin(a)}); }
    const sp=h.speed*h.mods.speedMul*dt*(h.mount?1.8:1);
    if(!h.dash){ const x=h.x+(move?Math.cos(a)*sp:0),y=h.y+(move?Math.sin(a)*sp:0);
      hub.handle(1,{t:'pos',seq:++seq,epoch:h.moveEpoch,x,y,fx:Math.cos(a),fy:Math.sin(a)}); }
    hub.tick(dt); minhp=Math.min(minhp,h.hp/h.maxHp);
  }
  const by={}; for(const [id,at] of got) (by[id]??=[]).push(at.toFixed(0));
  console.log(hero.padEnd(12),(grow?next:evo).padEnd(20),style.padEnd(5),'near',firstNear?.toFixed(1),'kills',box.kills,'maxE',maxE,'minhp',minhp.toFixed(2),Object.entries(by).map(([k,v])=>k+'×'+v.length+'@'+v[0]).join(' ')||'— НЕТ', 'lvl',h.level, box.gems.length);
}
