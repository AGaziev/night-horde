import fs from 'node:fs'; import net from 'node:net'; import {spawn,execFileSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
const {chromium}=await import(process.env.PW||'playwright');
const D=import.meta.dirname, tag=process.argv[2], out=D+'/'+tag;
fs.mkdirSync(out);fs.mkdirSync(out+'/frames');
const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;await new Promise(r=>s.close(r));
const origin='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['--random-seed=195',D+'/fixture.mjs'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,PORT:''+port,VIBE_APP_KEY:'',HORDE_RUNS_DIR:out+'/unused',DEST:out},stdio:['ignore','ignore','pipe']});
child.stderr.on('data',()=>console.error('fixture error'));
let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--window-size=1280,800','--disable-background-networking']});
 console.log(browser.version(),process.version);
 async function page(name){
 const c=await browser.newContext({viewport:{width:1280,height:+process.env.H||720},deviceScaleFactor:1,serviceWorkers:'block'});
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage();p.setDefaultTimeout(12000);p.on('pageerror',e=>console.log('error',e.message.slice(0,150)));
 await p.goto(origin);await p.waitForFunction(()=>window.__nh?.net.connected);
 await p.locator('#menu-name').fill(name);await p.locator('#menu-name').blur();
 return p}
 const pages=await Promise.all([page('Вера'),page('Марк')]),[A,B]=pages;
 await A.locator('#menu-create').click();await A.waitForFunction(()=>__nh.state.lobby?.code);
 await B.locator('#menu-code').fill(await A.evaluate(()=>__nh.state.lobby.code));await B.locator('#menu-join').click();await B.waitForFunction(()=>__nh.state.lobby?.code);
 const cdp=await A.context().newCDPSession(A),stamp=[];
 await cdp.send('Emulation.setVisibleSize',{width:1280,height:+process.env.H||720});
 cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
 cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
 if(stamp.length&&metadata.timestamp-stamp.at(-1)<.037)return;
 fs.writeFileSync(out+'/frames/'+stamp.length+'.jpg',Buffer.from(data,'base64'));stamp.push(metadata.timestamp)});
 for(const p of pages){
 await p.evaluate(fs.readFileSync(D+'/observe.js','utf8'));
 }
 await A.locator('#lobby-start').click();
 await Promise.all(pages.map(p=>p.waitForFunction(()=>__nh.game.running&&__nh.game.latest()&&__nh.game.count===8)));
 await cdp.send('Page.startScreencast',{format:'jpeg',quality:82,maxWidth:1280,maxHeight:800,everyNthFrame:2});
 const snap=async(name)=>Promise.all(pages.map((p,i)=>p.screenshot({path:out+'/'+name+'-'+(i?'B':'A')+'.png',scale:'css'})));
 await A.waitForFunction(()=>__nh.game.latest().tm>538);
 await A.waitForFunction(()=>__nh.game.warns.some(v=>v.r===120&&v.t>.28));await snap('spawn');
 await A.waitForFunction(()=>__nh.game.latest().tm>=540.95);
 await A.locator('.hud-mark[data-kind=help]').click();
 await B.waitForFunction(()=>__nh.game.liveMarks().length>0);
 await A.keyboard.down('ArrowRight');
 await A.waitForFunction(()=>__nh.game.warns.some(v=>v.r===210&&v.t>=.15));
 await A.keyboard.press('Space');await wait(135);await Promise.all(pages.map(p=>p.evaluate(()=>__nh.renderer.dprCtl.lock(1.5))));await snap('ebb');
 await B.waitForFunction(()=>__nh.game.finale()?.open>0&&!__nh.game.warns.some(v=>v.r===210));await snap('gold');
 await wait(300);await snap('return');await wait(710);await snap('normal');
 await A.keyboard.up('ArrowRight');await A.keyboard.down('ArrowDown');await A.evaluate(()=>window.dispatchEvent(new Event('blur')));
 await A.waitForFunction(()=>__nh.game.latest().tm>=547);await snap('up');
 await A.waitForFunction(()=>__nh.game.latest().tm>=554,{},{timeout:13000});
 await cdp.send('Page.stopScreencast');
 for(const [i,p] of pages.entries()){
 const rows=await p.evaluate(()=>window.frames195);const name=i?'B':'A';
 fs.writeFileSync(out+'/'+name+'.json',JSON.stringify(rows));console.log(name,rows.length,rows.find(r=>r.r===210)?.boxes)}
 fs.writeFileSync(out+'/times.json',JSON.stringify(stamp));
 console.log(stamp.length,stamp.at(-1)-stamp[0])
}finally{child.kill("SIGKILL");await browser?.close()}
