import {spawn} from 'node:child_process';
import fs from 'node:fs'; import net from 'node:net'; import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const {chromium}=await import(process.env.PW||'playwright');
const D=import.meta.dirname,E=D+'/'+process.argv[2];fs.mkdirSync(E,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--window-size=1280,800','--disable-background-networking']});
const ports=new Set();
async function freePort(){
 const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));if(ports.has(p))return freePort();ports.add(p);return p;
}
async function check(c,id){
 const out=E+'/'+id, port=await freePort(), origin='http://127.0.0.1:'+port;
 fs.mkdirSync(out,{recursive:true});
 const runs=fs.mkdtempSync(out+'/runs-');
 const child=spawn(process.execPath,["--random-seed=195",D+'/scene.mjs'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,PORT:''+port,VIBE_APP_KEY:'',HORDE_RUNS_DIR:runs,CASE:JSON.stringify({...c,out})},stdio:['ignore','ignore','pipe']});
 child.stderr.on('data',d=>fs.appendFileSync(out+'/err.log',d));
 let context; const errors=[];
 try{
 for(let k=0;k<100;k++){if(await fetch(origin+'/health').then(r=>r.ok,()=>false))break;await wait(50)}
 const {w,h,n,dir}=c;
 context=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,serviceWorkers:'block'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await context.route('**/_gw/icon*',r=>r.fulfill({status:204}));
 const p=await context.newPage();p.setDefaultTimeout(18000);
 p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('http')[0].slice(0,100))});
 await p.goto(origin);await p.waitForFunction(()=>window.__nh?.net.connected);
 await p.locator('#menu-create').click();await p.locator('#lobby-start').click();
 await p.evaluate(fs.readFileSync(D+'/observe.js','utf8'));
 if(c.lite)await p.evaluate(()=>__nh.game.visual.effects='lite');
 await p.waitForFunction(()=>__nh.game.running&&__nh.game.latest());
 if(dir==='keys')await p.keyboard.down('ArrowDown');
 const snap=name=>p.screenshot({path:out+'/'+name+'.png',scale:'css'});
 await p.waitForFunction(()=>__nh.game.warns.some(v=>v.r===120&&v.t>.12));
 await snap('spawn');
 if(dir==='keys'){
  await p.keyboard.up('ArrowDown');await p.setViewportSize({width:1280,height:800});
  await p.mouse.move(580,450);await p.mouse.down();await p.mouse.move(710,450);
  await p.evaluate(()=>document.querySelector('canvas').dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerType:'mouse'})));
  await p.mouse.up();
 }
 await p.waitForFunction(()=>__nh.game.warns.some(v=>v.r===210&&v.t>.16));
 await snap('ebb');
 if(dir==='keys'){
  await p.setViewportSize({width:1280,height:720});
  await p.keyboard.down('ArrowRight');await p.keyboard.press('Space');await wait(190);
  await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
  assert.deepEqual(await p.evaluate(()=>({...__nh.input.vector()})),{x:0,y:0});
 }
 await p.waitForFunction(()=>!__nh.game.warns.some(v=>v.r===210));await snap('gold');await wait(1100);
 const rows=await p.evaluate(()=>frames195);fs.writeFileSync(out+'/frames.json',JSON.stringify(rows));assert.deepEqual(errors,[]);
 console.log(id,rows.length,rows.find(r=>r.r===210).circle)
 }finally{child.kill('SIGKILL');await context?.close()}
}
const cases=[['near',1,720],['side',1,720,true],['split',8,800],['mirror',8,720,true],['keys',1,720],['C',8,800,true],['N',1,720],['S',1,720],['W',4,720],['E',4,720]];
if(process.argv[2]==='old')cases.splice(4);
try{while(cases.length)await Promise.all(cases.splice(0,2).map(([dir,n,h,lite])=>check({w:1280,n,h,dir,lite,mode:n>1?'lunch':'night'},dir)))}finally{await browser.close()}
