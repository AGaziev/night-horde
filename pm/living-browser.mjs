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
	assert.equal(await a.locator('#live-pages .live-row').count(),64);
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
	await a.waitForFunction(()=>window.__nh.game.livingFx.length>0);
	await shot(a,'living-attack');
	await a.click('#live-build');
	await a.click('#live-close');
	await a.keyboard.press('Space');
	assert(!await a.locator('#live-book').isVisible(), 'space after reading the book should dash');
	await Promise.all([waitOffer(a),waitOffer(z)]);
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
	await waitOffer(solo);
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
	console.log('All 64 first offers and repeats fit at 720p');
	await solo.close();

	const legacy=await player('Ветер');
	await legacy.click('#menu-create');
	await legacy.waitForFunction(()=>window.__nh.state.lobby?.ruleset==='pve');
	assert(await legacy.locator('.camp-tools [data-living-book]').isHidden());
	await legacy.click('#lobby-start');
	await legacy.waitForFunction(()=>window.__nh.game.latest()?.tm>0 && window.__nh.game.ruleset==='pve');
	assert(await legacy.locator('#live-status').isHidden());
	await shot(legacy,'classic-regression');
	assert.deepEqual(errors,[]);
	console.log('Classic and browser errors OK');
} finally { console.log('errors',errors.slice(0,8)); await browser.close(); }
