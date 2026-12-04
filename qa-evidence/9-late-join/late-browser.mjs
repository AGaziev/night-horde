// #9 browser check: host starts, latecomers join by invitation link mid-run, draft on the catch-up screen, appear on field.
import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import{spawn}from'node:child_process';import{once}from'node:events';import{setTimeout as wait}from'node:timers/promises';
const pw=await import(process.env.PLAYWRIGHT_MODULE||'playwright'),chromium=pw.chromium??pw.default.chromium;
const root=process.env.ROOT,out=process.env.OUT,port=+process.env.PORT;fs.mkdirSync(out,{recursive:true});
const runs=fs.mkdtempSync(path.join(os.tmpdir(),'late-join-')),url='http://127.0.0.1:'+port;
const wrapper=`const{Room}=await import(${JSON.stringify(root+'/app/server/game.js')});const rooms=new Map(),start=Room.prototype.start;Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;return v;};process.on('message',m=>{const r=rooms.get(m.code);let reply={};if(r){if(m.cmd==='setup'){r.time=m.time;for(const h of r.heroes.values())h.level=m.level;}if(m.cmd==='time')r.time=m.time;reply={time:r.time,heroes:[...r.heroes.keys()],drafts:[...r.lateDrafts.keys()]};}process.send({request:m.request,...reply});});await import(${JSON.stringify(root+'/app/server/server.js')});`;
fs.writeFileSync(path.join(out,'wrapper.mjs'),wrapper);
const log=fs.openSync(path.join(out,'server.log'),'w'),child=spawn(process.execPath,[path.join(out,'wrapper.mjs')],{cwd:root+'/app',env:{...process.env,PORT:String(port),VIBE_APP_KEY:'',HORDE_RUNS_DIR:runs},stdio:['ignore',log,log,'ipc']}),exit=once(child,'exit');
let req=0;const ipc=(cmd,code,extra={})=>{const id=++req;return new Promise(r=>{const f=m=>{if(m.request===id){child.off('message',f);r(m)}};child.on('message',f);child.send({cmd,code,request:id,...extra});});};
const report={};let browser;
const toasts=p=>p.locator('#toasts .toast').allTextContents();
try{
	for(let i=0;i<100;i++){if(await fetch(url+'/health').then(r=>r.ok,()=>false))break;await wait(50);}
	browser=await chromium.launch({headless:true,args:['--mute-audio']});
	const host=await (await browser.newContext({viewport:{width:1280,height:800}})).newPage();
	await host.goto(url);await host.locator('#menu-create').click();await host.locator('#lobby-start').click();
	await host.waitForFunction(()=>__nh.game.running&&__nh.game.latest());
	const code=await host.evaluate(()=>__nh.state.lobby.code);
	await ipc('setup',code,{time:300,level:10});
	await host.waitForFunction(()=>__nh.game.latest().tm>=300);
	const tm0=await host.evaluate(()=>__nh.game.latest().tm);

	// Desktop latecomer by invitation link.
	const late=await (await browser.newContext({viewport:{width:1280,height:800}})).newPage();
	await late.goto(url+'/?room='+code);
	await late.locator('#screen-late').waitFor({state:'visible'});await late.locator('#levelup').waitFor({state:'visible'});
	report.desktopInfo=await late.locator('#late-info').textContent();report.desktopTitle=await late.locator('#late-title').textContent();
	report.desktopPlayers=await late.locator('#late-players li').allTextContents();
	assert.match(report.desktopInfo,/Уровень 8 · осталось выбрать: 7/);
	await wait(1200);report.desktopClock=await late.locator('#late-clock').textContent();
	await late.screenshot({path:path.join(out,'late-desktop.png')});
	report.hostToasts=await toasts(host);
	assert.ok(report.hostToasts.some(t=>t.includes('догоняет отряд')),'host sees the latecomer');
	report.focus=await late.evaluate(()=>document.activeElement?.className);

	// Reload in the middle of the draft: one card first.
	await late.keyboard.press('Enter');
	await late.waitForFunction(()=>/осталось выбрать: 6/.test(document.querySelector('#late-info').textContent));
	await late.reload();
	await late.locator('#screen-late').waitFor({state:'visible'});await late.locator('#levelup').waitFor({state:'visible'});
	report.afterReload=await late.locator('#late-info').textContent();
	assert.match(report.afterReload,/осталось выбрать: 6/);

	// Mobile latecomer by code from the menu, in parallel.
	const phone=await (await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})).newPage();
	await phone.goto(url+'/?room='+code);
	await phone.locator('#screen-late').waitFor({state:'visible'});await phone.locator('#levelup').waitFor({state:'visible'});
	await phone.screenshot({path:path.join(out,'late-phone.png')});
	report.phoneInfo=await phone.locator('#late-info').textContent();
	report.phoneLayout=await phone.evaluate(()=>{const t=document.querySelector('#late-title').getBoundingClientRect(),l=document.querySelector('#levelup').getBoundingClientRect(),b=document.querySelector('#late-leave').getBoundingClientRect();return{titleTop:t.top,titleBottom:t.bottom,levelupTop:l.top,leaveBottom:b.bottom,scrollW:document.documentElement.scrollWidth,innerW:innerWidth};});

	// The host's run goes on while the latecomers draft.
	const tm1=await host.evaluate(()=>__nh.game.latest().tm);report.hostClock=[tm0,tm1];
	assert.ok(tm1>tm0+1,'the shared clock goes on');

	// Desktop latecomer takes the rest by keyboard (focus on the first card, Enter).
	for(let i=0;i<20&&await late.locator('#screen-late').isVisible();i++){await late.locator('#levelup-cards button').first().waitFor({state:'visible'}).catch(()=>{});await late.locator('#levelup-cards button').first().focus().catch(()=>{});await late.keyboard.press('Enter');await wait(150);}
	await late.waitForFunction(()=>__nh.game.running&&__nh.game.latest()?.pMap?.has(__nh.state.me));
	report.arrived=await late.evaluate(()=>({screen:document.querySelector('#screen-late').hidden,level:__nh.game.latest().pMap.size}));
	await wait(400);await late.screenshot({path:path.join(out,'late-arrived.png')});
	await host.waitForFunction(()=>__nh.game.latest().pMap.size===2);
	report.hostToastsAfter=await toasts(host);
	await host.screenshot({path:path.join(out,'host-after.png')});

	// Phone latecomer leaves from the draft; the room keeps two heroes.
	await phone.locator('#late-leave').click();await phone.locator('#screen-menu').waitFor({state:'visible'});
	const st=await ipc('time',code,{time:300});report.afterLeave=st;
	assert.deepEqual(st.drafts,[]);assert.equal(st.heroes.length,2);
	// It cannot come back into the same run.
	await phone.evaluate(c=>{document.querySelector('#menu-code').value=c;},code).catch(()=>{});
	await phone.goto(url+'/?room='+code);await wait(1500);
	report.phoneRejoin=await toasts(phone);
	assert.ok(report.phoneRejoin.some(t=>t.includes('вернуться нельзя')));

	// A draft begun at 9:50 that is still open at 10:00 is closed: no arrival, back to the menu with the reason.
	await ipc('time',code,{time:590});
	const slow=await (await browser.newContext({viewport:{width:1280,height:800}})).newPage();
	await slow.goto(url+'/?room='+code);
	await slow.locator('#screen-late').waitFor({state:'visible'});
	report.deadline=await slow.locator('#late-clock').textContent();
	assert.match(report.deadline,/выйти на поле можно до 10:00/);
	await slow.screenshot({path:path.join(out,'late-deadline.png')});
	await ipc('time',code,{time:600});
	await slow.locator('#screen-menu').waitFor({state:'visible'});
	await wait(300);await slow.screenshot({path:path.join(out,'late-closed.png')});
	report.closed=await toasts(slow);
	assert.ok(report.closed.some(t=>t.includes('Время на подготовку вышло')));
	report.closedRoom=await ipc('time',code,{time:600});
	assert.deepEqual(report.closedRoom.drafts,[]);assert.equal(report.closedRoom.heroes.length,2);

	// After 10:00 a new player gets a clear refusal.
	await ipc('time',code,{time:620});
	const lateNight=await (await browser.newContext({viewport:{width:1280,height:800}})).newPage();
	await lateNight.goto(url+'/?room='+code);await wait(1500);
	report.after10=await toasts(lateNight);
	assert.ok(report.after10.some(t=>t.includes('почти закончился')));
	await lateNight.screenshot({path:path.join(out,'after-10.png')});
	fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
	console.log('PASS',JSON.stringify(report,null,1));
}finally{await browser?.close();child.kill();await exit;fs.closeSync(log);fs.rmSync(runs,{recursive:true,force:true});}
