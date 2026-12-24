// Isolated canvas regression, no game server or player account. Run from the repository root.
import assert from 'node:assert/strict';
import { previewAttack } from '../app/public/js/living-preview.js';
import { geometry } from '../app/public/shared/living-geometry.js';

import { visibleAttacks } from '../app/public/js/living-visuals.js';

{
	const effect = (owner,kind,x,start=1) => ({ev:['living',owner,kind,x,10,x+12,20,45,1000],start});
	const burst = [0,.1,.2].map(t=>effect(1,'knife',40,t));
	for (const {ev} of burst) ev[8]=260;
	assert.equal(visibleAttacks(burst,.20,1).length,3);
	const crowd = Array.from({length:250},(_,i)=>effect(2,'blast',i*40));
	const mine = effect(1,'spark',10);
	const queue = [mine,effect(1,'pool',11),effect(1,'pool',14),effect(1,'barb',12),
		effect(1,'storm',2,0),effect(1,'spark',1,2),...crowd];
	const draw=visibleAttacks(queue,1.1,1);
	assert.ok(draw.some(d=>d.ev===mine.ev));
	assert.equal(draw.filter(d=>d.ev[2]==='pool').length,1);
	assert.ok(draw.some(d=>d.ev[2]==='barb'));
	assert.ok(draw.length<=20);
	assert.ok(draw.every(d=>d.p>=0 && d.p<1));
	assert.equal(queue.length,255,'expire old visuals but retain future items');
}

{
	const ev = ['living',1,'knife',0,10,110,10,13,100,1,1000,12,1000,0,10];
	const orbit = ['living',1,'orbit',0,10,78,10,13,700,1,1000,0];
	const next = ['living',1,'knife',110,10,216,10,13,100,1,1100,9,1000];
	const queue = [ev,orbit,next].map(ev=>({ev,start:ev[10]/1000}));
	let x=18;
	const game={playerPos:()=>({x,y:10})};
	const shot = (t,kind='knife')=>visibleAttacks(queue,t,1,game).find(item=>item.ev[2]===kind);
	assert.equal(shot(1).dx,18);
	x=30;
	assert.ok(Math.abs(shot(1.05).dx-9)<1e-6,'launched blade detaches from its owner');
	assert.equal(shot(1.05,'orbit').dx,30);
	assert.ok(shot(1.099).alpha>.9,'no fade between flight packets');
	assert.equal(shot(1.1).ev,next);
	assert.equal(shot(1.1).dx,0);
	assert.equal(shot(1.2),undefined);
	const impact={ev:['living',1,'contact',110,10,110,10,18,140,1,1200],start:1.2};
	const drawing=visibleAttacks([impact],1.22,1,game);
	assert.equal(drawing[0].front,true,'hit flash remains visible over the enemy');
	const spell={ev:['living',1,'flask',0,10,200,10,45,330,1,1300,0],start:1.3};
	const lob=visibleAttacks([spell],1.3,1,game)[0];
	assert.deepEqual(lob.ev.slice(3,7),[30,10,200,10]);
	assert.equal(spell.ev[3],0,'adjusting the hand does not modify the snapshot');
}

const signatures = {knight:['arc','thrust'], witch:['spark','spark'], ranger:['knife','knife','knife'],
	herald:['beam'], smith:['hammer','aftershock'], stormcaller:['thunder'], alchemist:['flask','impact','pool'], spearmaiden:['line']};
for(const [hero,kinds] of Object.entries(signatures)) {
	const {events}=previewAttack(hero,{});
	assert.deepEqual(events.map(x=>x.ev[2]),kinds,hero);
	if(hero==='alchemist') assert.equal(events[0].life,events[1].at);
	if(hero==='ranger') assert.deepEqual(events.map(x=>x.at),[0,.1,.2]);
}
for(const hero of ['stormcaller','alchemist','smith']) {
	for (const build of [{crescent:1},{homing:1},{vise:1,crescent:1}]) {
		const {events}=previewAttack(hero,build);
		for(const kind of signatures[hero]) assert(events.some(e=>e.ev[2]===kind),hero+' '+kind);
	}
}
const strokes = { rear: 1, wings: 2, phalanx: 2, scissors: 2, windmill: 4, cascade: 3 };
for (const [hero, [kind]] of Object.entries(signatures)) {
	const base = previewAttack(hero, {}).events.filter(x => x.ev[2] === kind).length;
	const unique = new Set();
	for (const [id, count] of Object.entries(strokes)) {
		const {events, origin} = previewAttack(hero, {[id]: 1});
		const shots = events.filter(x => x.ev[2] === kind);
		assert.equal(shots.length, base + count, hero + ' ' + id + ' native strokes');
		const extra = shots.slice(base);
		for (const {ev} of extra) {
			for (const k of [3,5]) assert.ok(ev[k] >= 5 && ev[k] <= 199 && ev[k+1] >= 5 && ev[k+1] <= 49);
		}
		if (id === 'rear') assert.ok(extra[0].ev[5] < origin.x-30);
		if (id === 'scissors') assert.ok(extra.every(({ev})=>(ev[4]-origin.y)*(ev[6]-origin.y)<0));
		if (id === 'windmill' || id === 'cascade') assert.equal(new Set(extra.map(e=>e.at)).size,count);
		if (hero === 'knight') assert.equal(events.filter(x=>x.ev[2]==='thrust').length,1+count);
		unique.add(JSON.stringify(extra.map(({ev,at})=>[ev.slice(3,7),at])));
	}
	assert.equal(unique.size,6,hero + ' distinct previews');
}
{
	const {events,origin}=previewAttack('smith',{rift:1,back:1});
	assert.deepEqual(events.map(x=>x.ev[2]),['hammer','trail','aftershock','collapse']);
	const [hit,trail,echo,wave]=events;
	assert.equal(echo.at,.23);
	assert.deepEqual(wave.ev.slice(3,7),[...hit.ev.slice(5,7),origin.x,origin.y]);
	const queue=events.map(({ev,at})=>({ev,start:at}));
	const reverse=trail.ev.slice();
	reverse.splice(3,4,...wave.ev.slice(3,7));
	queue.push({ev:reverse,start:0},{ev:[...reverse.slice(0,1),2,...reverse.slice(2)],start:0});
	const frame=visibleAttacks(queue,.29,0);
	assert.equal(frame.filter(x=>x.ev[2]==='trail').length,2,'merge exact repeats only within a player');
	assert(frame.some(x=>x.ev===wave.ev),'return follows impact');
	assert(!visibleAttacks(queue,.5,0).some(x=>x.ev===wave.ev));
	assert(previewAttack('smith',{jump:1,back:1}).events.some(x=>x.ev[2]==='return'));
}
const layered = previewAttack('herald',{phalanx:1,back:1,fork:1,echo:1});
assert.equal(layered.events.filter(x=>x.ev[2]==='beam').length,8);
assert.equal(layered.events.filter(x=>x.ev[2]==='return').reduce((n,x)=>n+x.copies,0),16);
// Sequence matters: two jumps before pinning, then a single reverse traversal.
const route = previewAttack('ranger',{jump:2,thread:1,barb:1,back:1});
assert.equal(route.events.length,24);
route.events=route.events.slice(0,8);
assert.deepEqual(route.events.map(x=>x.ev[2]),['knife','line','line','thread','barb','return','return','return']);
const point = p => [p.x,p.y];
const destinations = route.events.map(x=>x.ev.slice(5,7));
const [a,b,c] = route.targets.map(point);
assert.deepEqual(destinations,[a,b,c,c,c,b,a,point(route.origin)]);
assert.equal(route.events[5].at,route.events[4].at+1.5);
const witch = previewAttack('witch',{fork:2,back:1});
const returning = witch.events.filter(x=>x.ev[2]==='return');
assert.equal(returning.reduce((n,x)=>n+x.copies,0),30);
for(const x of returning) assert.deepEqual(x.ev.slice(5,7),point(witch.origin));
for (const hero in signatures) {
	const split=previewAttack(hero,{shards:1}).events.filter(x=>x.ev[2]==='shard');
	assert.ok(split.length>=2,hero+' shows the first split in the preview');
}
const build = {time:2, rate:1, orbit:1, echo:1};
const times = geometry('ranger',build);
const delayed = previewAttack('ranger',build);
assert.equal(delayed.events.length,12);
assert.deepEqual(delayed.events.filter((_,i)=>i%6<2).map(x=>x.at),[0,.68/times.clock,times.delay,times.delay+.68/times.clock]);
const condensed = previewAttack('ranger',{fork:1,vise:1});
assert.equal(condensed.events.length,3);
assert.equal(condensed.events[0].copies,3);

const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--mute-audio'] });
try {
	const page = await browser.newPage({ viewport: { width:1280, height:720 } });
	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	await page.route('**/*', route => {
		const {pathname} = new URL(route.request().url());
		if (pathname === '/') return route.fulfill({ contentType:'text/html', body:
			'<style>.card {display:block;float:left;width:240px;height:160px} canvas {display:block}</style>' +
			'<div id="live-training"></div><div id="live-rewards"></div><div id="live-close"></div><div id="cards"></div>' });
		return route.fulfill({ path: 'app/public' + pathname });
	});
	await page.goto('http://preview.test/');
	await page.evaluate(async () => {
		const { setupLiving } = await import('/js/living-ui.js');
		const { sprites } = await import('/js/sprites.js');
		const { CARDS } = await import('/shared/living.js');
		const atlas=new Image();
		atlas.src='/sprites/living-attacks.png';
		window.loaded = () => atlas.naturalWidth===1024 && atlas.naturalHeight===64 && sprites.get('ranger') && sprites.get('skel') && sprites.get('knife');
		let next = 0;
		const pending = new Map();
		window.requestAnimationFrame = cb => { pending.set(++next,cb); return next; };
		window.cancelAnimationFrame = id => pending.delete(id);
		window.scheduled = () => pending.size;
		window.tick = ms => {
			const batch = [...pending.values()];
			pending.clear();
			batch.forEach(cb => cb(ms));
			return pending.size;
		};
		const ui = setupLiving({game:{}, state:{hero:'ranger',me:1},ui:{ setUnlocks(){} }, ach:{}});
		ui.lobby({ruleset:'living', players:[{hero:'ranger',pid:1}]});
		const forms = Object.values(CARDS).filter(c => c.group === 'form');
		for (const c of forms) document.getElementById('cards').append(ui.card({...c,level:1},0));
	});
	await page.waitForFunction(() => !!window.loaded() && window.scheduled()===19,null,{polling:25});
	// Verify real animation frames without letting position, rotation or
	// size alone pass for animation. A split must keep its owner's artwork.
	const frames=await page.evaluate(async () => {
		const { drawAttack, nativeArt }=await import('/js/living-art.js');
		const canvas=document.createElement('canvas');
		canvas.width=canvas.height=120;
		const ctx=canvas.getContext('2d');
		const result=[], shards=new Set();
		for(const hero in nativeArt) {
			const seen=new Set();
			for(let i=0;i<8;i++) {
				ctx.clearRect(0,0,120,120);
				drawAttack(ctx,hero,['living',1,'shard',60,60,60,60,16,260],i/8);
				const png=canvas.toDataURL();
				seen.add(png);
				if(!i) shards.add(png);
			}
			result.push([hero,seen.size]);
		}
		return {result,unique:shards.size};
	});
	assert.equal(frames.unique,8);
	assert.ok(frames.result.every(([,n])=>n>=6), JSON.stringify(frames));
	console.log('Animated weapon families',frames);
	// Use a single pose so changes in shape, enemies or position cannot
	// masquerade as an enchanted weapon. Exercise the real pixel strip.
	const sigils=await page.evaluate(async () => {
		const { drawAttack, nativeArt }=await import('/js/living-art.js');
		const { castArt, motifs, jewels, motifIndex }=await import('/shared/living-enchants.js');
		const atlas=new Image();
		atlas.src='/sprites/living-enchants.png';
		await atlas.decode();
		const c=document.createElement('canvas'), ctx=c.getContext('2d');
		c.width=256; c.height=208;
		const pose=(hero,kind,flags)=>{
			ctx.clearRect(0,0,c.width,c.height);
			ctx.save();
			drawAttack(ctx,hero,['living',1,kind,86,127,164,127,24,260,1,0,flags],.39);
			ctx.restore();
			return c.toDataURL();
		};
		const forms=motifs.map(id=>pose('ranger','knife',motifIndex[id]<<5));
		const gold=jewels.map(id=>pose('ranger','knife',castArt({[id]:1})));
		const weapons=Object.keys(nativeArt);
		const different=weapons.every((hero,i)=>{
			const kind=['arc','spark','knife','beam','hammer','thunder','flask','line'][i];
			const variants=[{}, {fork:1}, {heat:1}, {heat:2}, {heat:4}, {heat:6},
				{poison:1}, {static:1}, {frost:1}, {frost:1,glass:1}];
			return new Set(variants.map(b=>pose(hero,kind,castArt(b)))).size===variants.length;
		});
		return [atlas.width,atlas.height,new Set(forms).size,new Set(gold).size,different];
	});
	assert.deepEqual(sigils,[1536,64,19,9,true]);
	console.log('Unique forms, elements, mastery and gold accents across weapon families OK');
	const smith=await page.evaluate(async () => {
		const {drawAttack}=await import('/js/living-art.js');
		const img=new Image();
		img.src='/sprites/living-smith.png';
		await img.decode();
		const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
		canvas.width=360;canvas.height=360;
		const blank=canvas.toDataURL();
		return ['hammer','aftershock','trail','collapse','return'].map(kind=>{
			const seen=new Set([blank]);
			for(const t of [.22,.49,.79]) {
				ctx.clearRect(0,0,360,360);
				drawAttack(ctx,kind==='return'?'ranger':'smith',
					['living',1,kind,270,180,180,180,kind==='trail'?11:80,220,1,0,64],t);
				seen.add(canvas.toDataURL());
			}
			return seen.size;
		});
	});
	assert.deepEqual(smith,[4,4,4,4,4],'readable motion across the slam, ground and return');
	const families=await page.evaluate(async () => {
		const {drawAttack}=await import('/js/living-art.js');
		const {castArt,SECOND_SPARK}=await import('/shared/living-enchants.js');
		const img=new Image();
		img.src='/sprites/living-relics.png';
		await img.decode();
		const c=document.createElement('canvas'), ctx=c.getContext('2d');
		c.width=320;c.height=192;
		const pose=(hero,kind,flags,copies=1)=>{
			ctx.clearRect(0,0,c.width,c.height);
			ctx.save();
			drawAttack(ctx,hero,['living',1,kind,86,96,238,96,52,260,copies,0,flags],.4);
			ctx.restore();
			return c.toDataURL();
		};
		const pools=['heat','frost','static','poison'].map(id=>pose('alchemist','pool',castArt({[id]:1})));
		const single=pose('witch','spark',0);
		return [img.width,img.height,new Set(pools).size,single!==pose('witch','spark',SECOND_SPARK),
			single!==pose('witch','spark',0,3),pose('knight','thrust',0)!==pose('spearmaiden','line',0)];
	});
	assert.deepEqual(families,[1536,96,4,true,true,true]);
	// School feedback stays animated even if the hero stands still.
	const effects = await page.evaluate(async () => {
		const { drawAttack }=await import('/js/living-art.js');
		const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
		canvas.width=canvas.height=192;
		const frames = new Set([canvas.toDataURL()]);
		for (const kind of ['ember','ice','toxin','storm']) for (const p of [.12,.4,.7]) {
			ctx.clearRect(0,0,192,192);
			ctx.save();
			drawAttack(ctx,'ranger',['living',1,kind,96,96,96,96,36,260],p);
			ctx.restore();
			frames.add(canvas.toDataURL());
		}
		return frames.size;
	});
	assert.equal(effects,13);
	// A point impact alone hides the difference between crossed and
	// parallel paths. Hold the endpoint fixed and change only the origin.
	const traces = await page.evaluate(async () => {
		const { drawAttack }=await import('/js/living-art.js');
		const { previewAttack }=await import('/js/living-preview.js');
		const canvas=document.createElement('canvas');
		canvas.width=208;
		canvas.height=54;
		const ctx=canvas.getContext('2d');
		return ['smith','stormcaller'].map(hero => {
			const kind=hero==='smith'?'hammer':'thunder';
			const ev=previewAttack(hero,{scissors:1}).events.filter(x=>x.ev[2]===kind).at(-1).ev;
			const draw=y=>{
				ctx.clearRect(0,0,208,54);
				const row=ev.slice();
				row[4]=y;
				drawAttack(ctx,hero,row,.25,true);
				return canvas.toDataURL();
			};
			return draw(ev[4])!==draw(ev[6]);
		});
	});
	assert.deepEqual(traces,[true,true],'formation origins visible on ground strikes');
	const diff = await page.evaluate(() => {
		const base = document.querySelector('#live-training canvas');
		const cards = [...document.querySelectorAll('.card')];
		const changes = Object.fromEntries(cards.map(c => [c.dataset.id,0]));
		for(let ms=0;ms<1800;ms+=25) {
			tick(ms);
			const original = base.toDataURL();
			for(const c of cards) if(c.querySelector('canvas').toDataURL()!==original) changes[c.dataset.id]++;
		}
		return changes;
	});
	console.log('Frames differing from the initial attack',diff);
	assert.equal(Object.keys(diff).length,18);
	assert.deepEqual(Object.keys(diff).filter(k=>!diff[k]),[]);
	await page.evaluate(() => {
		document.getElementById('cards').hidden = true;
		document.getElementById('live-training').hidden = true;
	});
	await page.waitForFunction(() => tick(1900) === 0,null,{polling:25,timeout:1500});
	await page.evaluate(() => {document.getElementById('live-training').hidden = false;});
	await page.waitForFunction(() => tick(2000) === 1,null,{polling:25,timeout:1500});
	assert.deepEqual(errors,[]);
	console.log('Preview visibility and restart OK');
} finally { await browser.close(); }
