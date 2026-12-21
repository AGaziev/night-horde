// Run against a local app/server/server.js only. PLAYWRIGHT_PATH can point to an existing installation.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const [url,dir]=process.argv.slice(2);
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH, args:['--mute-audio']});
const errors=[];
async function player(name) {
	const page=await browser.newPage({viewport:{width:1280,height:720}});
	page.on('pageerror',err=>errors.push(err.message));
	page.on('console',m=>{ if(m.text().includes('frame:') || m.text().includes('sound:')) errors.push(m.text()); });
	page.on('response',r=>{ if (r.status()>=400 && !r.url().includes('/_gw/')) errors.push(r.status()+' '+r.url()); });
	page.setDefaultTimeout(12000);
	await page.goto(url);
	await page.waitForFunction(()=>window.__nh?.net.connected);
	await page.fill('#menu-name',name);
	await page.locator('#menu-name').blur();
	return page;
}
const shot=async (p,name)=>p.screenshot({path:dir+'/'+name+'.png'});
const waitOffer=async p=>{
	await p.waitForFunction(()=>window.__nh.game.offer?.choices?.length===3,null,{timeout:85000});
	await p.locator('.live-card').first().waitFor();
	await p.waitForTimeout(300);
	assert.equal(await p.locator('.live-card').count(),3);
};
// Drive the real input handler. No XP or offer injection in a live run.
async function play(p) {
	const deadline=Date.now()+85000;
	let held=[];
	try {
		while (Date.now()<deadline) {
			const next=await p.evaluate(()=>{
				const {game}=window.__nh, snap=game.latest(), {x,y}=game.local;
				if (game.offer) return null;
				function towards(list,stride,offset,keys) {
					let near=Infinity,dx=0,dy=0;
					for(let i=offset;i<list.length;i+=stride) {
						const a=list[i]-x,b=list[i+1]-y,d=Math.hypot(a,b);
						if(d<near) { dx=a; dy=b; near=d; }
					}
					const out=[];
					if(Math.abs(dx)>near*.38) out.push(keys[dx>0?1:0]);
					if(Math.abs(dy)>near*.38) out.push(keys[dy>0?3:2]);
					return out;
				}
				return [...towards(snap.e,6,2,['ArrowLeft','ArrowRight','ArrowUp','ArrowDown']),
					...towards(snap.g,4,1,['a','d','w','s'])];
			});
			if (!next) break;
			for (const key of held) if(!next.includes(key)) await p.keyboard.up(key);
			for (const key of next) if(!held.includes(key)) await p.keyboard.down(key);
			held=next;
			await p.waitForTimeout(140);
		}
	} finally { for (const key of held) await p.keyboard.up(key); }
	assert(await p.evaluate(()=>!!window.__nh.game.offer),'reach a real offer by collecting XP');
	await waitOffer(p);
}
async function pick(p,k) {
	const id=await p.locator('.live-card').nth(k).getAttribute('data-id');
	if (!k) await p.keyboard.press('1');
	else await p.locator('.live-card').nth(k).click();
	await p.waitForFunction(id=>window.__nh.game.living?.build[id]===1,id);
	return id;
}

try {
	const a=await player('Руна'), z=await player('Пепел');
	await shot(a,'living-menu');
	await a.click('#menu-living');
	await a.locator('#lobby-start').waitFor();
	const code=await a.innerText('#lobby-code');
	assert.equal(await a.locator('#lobby-heroes .locked').count(),0);
	await a.locator('#lobby-heroes .hero-card').nth(2).click();
	await a.waitForFunction(()=>window.__nh.state.hero==='ranger');
	await a.locator('.camp-tools [data-living-book]').click();
	assert.equal(await a.locator('#live-pages .live-row').count(),70);
	assert.equal(await a.locator('#live-pages .live-school').count(),4);
	await shot(a,'living-book');
	await a.click('#live-close');
	await z.fill('#menu-code',code);
	await z.click('#menu-join');
	await z.waitForFunction(()=>window.__nh.state.lobby?.ruleset==='living');
	await z.click('#lobby-ready');
	await a.waitForFunction(()=>window.__nh.state.lobby?.players.some(p=>p.ready));
	await shot(a,'living-coop-camp');
	await a.click('#lobby-start');
	for (const p of [a,z]) await p.waitForFunction(()=>window.__nh.game.ruleset==='living' && window.__nh.game.latest()?.tm>0);
	for (const p of [a,z]) {
		assert(await p.evaluate(()=>!window.__nh.game.smithy && !window.__nh.state.lobby?.smithy));
		assert(await p.locator('#hud-smithy').isHidden());
	}
	assert.match(await a.innerText('#live-controls'),/стрелки/);
	await a.waitForTimeout(450);
	assert(!await a.evaluate(()=>window.__nh.game.livingFx.length),'idle heroes cannot shoot');
	const x=await a.evaluate(()=>window.__nh.game.local.x);
	await a.keyboard.down('ArrowUp');
	await a.keyboard.down('ArrowRight');
	await a.waitForFunction(()=>window.__nh.game.liveAim?.x>.7 && window.__nh.game.liveAim.y<-.7);
	await a.waitForFunction(()=>window.__nh.game.livingFx.some(x=>x.ev[2]==='knife'));
	assert(Math.abs(await a.evaluate(()=>window.__nh.game.local.x)-x)<2);
	await shot(a,'living-attack');
	await a.keyboard.down('a');
	await a.waitForFunction(x=>window.__nh.game.local.x<x-15 && window.__nh.game.liveAim?.x>.7,x);
	for(const k of ['a','ArrowUp','ArrowRight']) await a.keyboard.up(k);
	await a.waitForTimeout(920);
	assert(await a.evaluate(()=>!window.__nh.game.liveAim && !window.__nh.game.livingFx.some(x=>x.ev[2]==='knife')));
	console.log('Idle, eight-way aim, independent movement and release OK');
	await a.click('#live-build');
	await a.click('#live-close');
	await a.keyboard.press('Space');
	assert(!await a.locator('#live-book').isVisible(), 'space after reading the book should dash');
	await Promise.all([play(a),play(z)]);
	await shot(a,'living-coop-offer');
	const start=await a.evaluate(()=>window.__nh.game.local.x);
	await a.keyboard.down('d');
	await a.waitForFunction(start=>window.__nh.game.local.x>start+22,start);
	await a.keyboard.up('d');
	assert(!await a.evaluate(()=>window.__nh.game.frozen));
	console.log('Coop movement during offer OK',await a.evaluate(()=>window.__nh.game.local.x)-start);
	const cards=await Promise.all([pick(a,0),pick(z,1)]);
	console.log('Coop keyboard/click OK',cards);
	await shot(z,'living-coop-battle');
	await z.close();
	await a.close();

	const solo=await player('Север');
	await solo.click('#menu-living');
	await solo.click('#lobby-start');
	await solo.waitForFunction(()=>window.__nh.game.latest()?.tm>0);
	await play(solo);
	await solo.waitForFunction(()=>window.__nh.game.frozen);
	const before=await solo.evaluate(()=>window.__nh.game.offer);
	await shot(solo,'living-solo');
	await solo.reload();
	await waitOffer(solo);
	assert.deepEqual(await solo.evaluate(()=>window.__nh.game.offer),before);
	await solo.keyboard.press('r');
	await solo.waitForFunction(epoch=>window.__nh.game.offer?.offerEpoch>epoch,before.offerEpoch);
	await pick(solo,0);
	await solo.waitForFunction(()=>!window.__nh.game.frozen);
	console.log('Solo pause, reload, reroll and resume OK');
	// UI only. Use this isolated page after the server-authoritative flow.
	const overflows = await solo.evaluate(async () => {
		const {ui,game}=window.__nh;
		const {CARDS} = await import('/shared/living.js');
		const issues = [];
		let epoch = 0;
		for (const n of [0,1]) {
			game.living.build = Object.fromEntries(Object.keys(CARDS).map(id => [id,n]));
			for (const c of Object.values(CARDS)) {
				const choices = [c,CARDS.power,CARDS.heat].map(card => ({...card,level:n+1,ban:true}));
				ui.showOffer({t:'lvl',choices,offerEpoch:++epoch,slots:[1,1,0,0],bans:2,rerolls:2});
				for (const box of document.querySelectorAll('#levelup,.live-card')) {
					if (box.scrollWidth>box.clientWidth+1 || box.scrollHeight>box.clientHeight+1) issues.push([c.id,n]);
				}
			}
		}
		return issues;
	});
	assert.deepEqual(overflows,[]);
	console.log('All 70 first offers and repeats fit at 720p');
	// Crossing a school threshold, including both copies granted by the forge.
	await solo.evaluate(async () => {
		const {ui,game}=window.__nh;
		const {CARDS} = await import('/shared/living.js');
		game.living.build = {heat:2,furnace:1,frost:1};
		const choices = [{...CARDS.heat,level:3},{...CARDS.windmill,level:1},
			{id:'forge',kind:'living',target:'frost',name:'Кузница удачи',desc:'Иней · ещё две копии',level:3}];
		ui.showOffer({t:'lvl',choices,offerEpoch:500,slots:[1,1,0,0],bans:2,rerolls:2});
	});
	await solo.waitForTimeout(300);
	assert.match(await solo.locator('.live-bonus.unlocked').first().innerText(),/Огонь 3 → 4/);
	assert.match(await solo.locator('.live-bonus.unlocked').last().innerText(),/Холод 1 → 3/);
	assert(await solo.locator('#levelup').evaluate(n=>n.scrollHeight<=n.clientHeight+1));
	await shot(solo,'living-schools');
	// Prices for the actual inventory, including a two-copy forge.
	await solo.evaluate(async () => {
		const {ui,game}=window.__nh;
		const {CARDS} = await import('/shared/living.js');
		game.living.build = {crescent:1};
		const choices = [{...CARDS.back,level:1,ban:true},{...CARDS.echo,level:1,ban:true},
			{id:'forge',kind:'living',target:'crescent',name:'Кузница удачи',desc:'Полумесяц · ещё две копии',level:3,ban:true}];
		ui.showOffer({t:'lvl',choices,offerEpoch:501,slots:[1,1,0,0],bans:2,rerolls:2});
	});
	await solo.waitForTimeout(170);
	assert.equal(await solo.locator('.live-card .live-cost').count(),3);
	assert.equal(await solo.locator('.live-card canvas').count(),3);
	assert.match(await solo.locator('.live-card .live-cost').last().innerText(),/→.*−37,04%/);
	assert(await solo.locator('#levelup').evaluate(n=>n.scrollHeight<=n.clientHeight+1));
	assert(await solo.locator('.live-card .live-icon').evaluateAll(nodes=>nodes.every(n=>n.style.backgroundImage.includes('living-enchants'))));
	await shot(solo,'living-forms');
	await solo.close();

	const legacy=await player('Ветер');
	await legacy.click('#menu-create');
	await legacy.waitForFunction(()=>window.__nh.state.lobby?.ruleset==='pve');
	assert(await legacy.locator('.camp-tools [data-living-book]').isHidden());
	await legacy.click('#lobby-start');
	await legacy.waitForFunction(()=>window.__nh.game.latest()?.tm>0 && window.__nh.game.ruleset==='pve');
	assert(await legacy.locator('#live-status').isHidden());
	const smithy = await legacy.evaluate(()=>!!window.__nh.net.smithy);
	assert.equal(await legacy.evaluate(()=>!!window.__nh.game.smithy),smithy);
	assert.equal(await legacy.locator('#hud-smithy').isVisible(),smithy);
	console.log('PvE Smithy active:',smithy);
	const orig=await legacy.evaluate(()=>window.__nh.game.local.x);
	await legacy.keyboard.down('ArrowRight');
	await legacy.waitForFunction(x=>window.__nh.game.local.x>x+15,orig);
	await legacy.keyboard.up('ArrowRight');
	await shot(legacy,'classic-regression');
	assert.deepEqual(errors,[]);
	console.log('Classic and browser errors OK');
} finally { console.log('errors',errors.slice(0,8)); await browser.close(); }
