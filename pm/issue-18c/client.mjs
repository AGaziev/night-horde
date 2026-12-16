// Serve only v65 files from the staged APP. No listening socket or real portal.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { OfferWindow } from './window.mjs';

const { chromium } = await import(pathToFileURL(process.argv[2]).href);
const root = resolve(process.env.APP, 'public');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
try {
	const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
	await page.route('**/*', route => {
		const url = new URL(route.request().url());
		const file = resolve(root, '.' + url.pathname);
		if (url.origin !== 'http://fixture.invalid' || !file.startsWith(root + sep)) return route.abort();
		if (url.pathname === '/index.html') return route.fulfill({ contentType:'text/html',
			body: readFileSync(file, 'utf8').replace('<script type="module" src="/js/main.js"></script>', '') });
		return file.endsWith('.js') ? route.fulfill({ path: file, contentType: 'text/javascript' }) : route.abort();
	});
	await page.goto('http://fixture.invalid/index.html');
	await page.evaluate(async () => {
		const { UI } = await import('/js/ui.js');
		const ui = new UI();
		ui.show('game');
		ui.hideOffer();
		let now = 0, id = 0;
		const timers = new Map(), callbacks = [];
		performance.now = () => now;
		window.setTimeout = (fn, delay) => { timers.set(++id, { fn, at: now+delay }); return id; };
		window.clearTimeout = n => timers.delete(n);
		ui.onReveal = i => callbacks.push(i);
		ui.onForgeClose = msg => { if (msg) ui.showOffer(msg); };
		window.sample = ({k, op, msg, down}) => {
			now = k*1000/30 + k*1e-8;
			if (op === 'close' || op === 'reconnect') ui.hideOffer();
			if (op === 'forge') {
				if (!ui.holdForge(0) || !ui.showForgeResult({source:'forge',result:null})) throw Error('forge');
			}
			if (msg && !ui.holdOffer(msg)) ui.showOffer(msg);
			ui.syncOfferDowned(down,0);
			if (!down && ui.forgeBusy() && !ui.closeForge()) throw Error('continue');
			for (const [i,t] of timers) if (t.at <= now) { timers.delete(i); t.fn(); }
			const visible = ui.offerOpen() && !ui.forgeBusy();
			const cards = Array.from(document.querySelector('#levelup-cards').children);
			return { visible, callbacks: callbacks.splice(0),
				ready: visible ? cards.map((el,i) => ui.cardReady(i) && !el.classList.contains('card-veil')) : [] };
		};
	});
	const model = new OfferWindow();
	const offer = (spin, level = 1, last = 'prism') => ({ spin, choices: ['bomb','frost',last].map((id,i) =>
		({id, kind:'weapon', name:id, level:i ? 1 : level, from:0, rar:0})) });
	const steps = [
		[0,'instant',offer(false)], [1,'close'], [2,'spin',offer(true)], [19,'resync',offer(true)],
		[20,'first'], [25,'refresh',offer(true,2)], [38,'second'], [56,'close'],
		[60,'spin',offer(true)], [78,'first'], [79,'partial',offer(false,2,'orbit')],
		[79,'rejected',offer(false,2,'orbit')], [80,'reroll',{...offer(false,2,'orbit'),rerolled:true}], [81,'ban',offer(false)],
		[82,'close'], [90,'spin',offer(true)], [100,'refresh',offer(true,2)],
		[108,'down',null,true], [110,'up'], [111,'reconnect',offer(true,2)],
		[129,'first'], [147,'second'], [165,'third'], [166,'resync',offer(true,2)],
		[167,'close'], [170,'forgeCard',{choices:[{kind:'rare',id:'forge',name:'Кузня удачи'}]}],
		[171,'forge',offer(true),true], [180,'continue'], [198,'first'], [199,'close'],
		[201,'spin',offer(true)], [203,'spinOff',offer(false,2)], [205,'close'],
	];
	console.log(browser.version());
	for (const [k, op, msg, down=false] of steps) {
		if (op === 'close' || op === 'reconnect') model.show(null,k);
		if (op === 'forge') model.hold();
		if (msg) model.show(msg,k);
		model.advance(k,down,()=>{});
		const visible = !!model.packet && !down;
		const actual = await page.evaluate(x => window.sample(x), {k,op,msg,down});
		console.log(JSON.stringify({k,op,actual}));
		assert.equal(actual.visible,visible);
		assert.deepEqual(actual.ready, visible ? model.ready.map(at => at <= k) : []);
		const slot = {first:0,second:1,third:2,down:0}[op];
		assert.deepEqual(actual.callbacks, slot === undefined ? [] : [slot]);
	}
} finally { await browser.close(); }
