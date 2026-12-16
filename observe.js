(()=>{
 const {game:g,renderer:a,input}=__nh;window.frames195=[];
 const draw=a.draw.bind(a);
 let gold;
 const arc=a.ctx.arc.bind(a.ctx);
 a.ctx.arc=(x,y,r,...args)=>{if(r===260&&a.lordOpen>0)gold=[x,y];return arc(x,y,r,...args)};
 a.draw=(...args)=>{
 gold=null;draw(...args);
 const f=g.finale();if(!f||!g.running||!g.local||!g.view.b)return;
 const v=g.warns.find(w=>w.r===210||w.r===120||w.r===170);
 const pt=(x,y)=>[(x*a.k+a.ox)/a.dpr,(y*a.k+a.oy)/a.dpr];
 const marks=g.liveMarks().map(m=>{const s=a.toScreen(m.x,m.y,{}),t=a.toWorld(s.x,s.y,{});return [m.x,m.y,...pt(m.x,m.y),Math.hypot(s.x-pt(m.x,m.y)[0],s.y-pt(m.x,m.y)[1]),Math.hypot(t.x-m.x,t.y-m.y)]});
 const boxes={};for(const n of document.querySelectorAll('.hud-left>*,.hud-center>*,#hud-boss,#hud-allies,#hud-dash,#hud-item,#hud-marks,#hud-marks-live,.hud-mark-reply,#banner,#toasts>.toast,#snd,#joystick,.chat-toggle')){
 const b=n.getBoundingClientRect();if(!b.width||!b.height||getComputedStyle(n).visibility==='hidden')continue;
 boxes[n.id||n.classList[n.classList.length-1]+Object.keys(boxes).length]=[b.x,b.y,b.right,b.bottom].map(v=>Math.round(v*10)/10)}
 const rs=g.rescueState(),body=rs?.pid&&g.playerPos(rs.pid,{}),slot=a.rescueSlots?.get(rs?.pid);
 let hand;
 if(body&&slot){
 const t=slot.angle*Math.PI/180,rad=28*a.zoom+16.5;
 const [x,y]=pt(body.x,body.y);
 hand=[Math.round((x+slot.sign*rad*Math.cos(t))*a.dpr)/a.dpr,Math.round((y+rad*Math.sin(t))*a.dpr)/a.dpr];
 }
 frames195.push({input:{...input.vector()},announce:document.querySelector("#hud-lord-live")?.textContent,size:[innerWidth,innerHeight],life:v?.life,born:v?.born,rs,hand,body:body&&pt(body.x,body.y),hint:document.querySelector('#hud-rescue-live').textContent,gold:gold&&[...pt(...gold),260*a.zoom],clock:g.teleTm,tm:g.latest().tm,wall:performance.now(),k:window.weight195,r:v?.r,age:v?.t,open:f.open,openR:f.openR,circle:v&&[...pt(v.x,v.y),v.r*a.zoom],cam:[a.camX,a.camY,a.zoom],dpr:a.dpr,h:pt(g.local.x,g.local.y),world:[g.local.x,g.local.y],joy:input.joy.active,dash:document.querySelector('#hud-dash').disabled,marks,boxes,banner:document.querySelector('#banner:not([hidden])')?.textContent,toasts:[...document.querySelectorAll('#toasts .toast')].map(n=>n.textContent),live:document.querySelector('#hud-marks-live').textContent});
 };
})()
