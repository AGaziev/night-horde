// #81 browser check (#142: the result is a legendary card, a weapon gains +2): the «Кузня удачи» result on the back of the picked card (desktop and phone, mouse, keys, taps,
// reduced motion, coop). REVIEW_OUTPUT=<dir> PLAYWRIGHT_MODULE=<.../playwright/index.mjs> node pm/forge-flip-browser.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('..', import.meta.url).pathname.replace(/\/$/, ''), out = process.env.REVIEW_OUTPUT;
assert.ok(out, 'Set persistent REVIEW_OUTPUT'); fs.mkdirSync(out, { recursive: true });
const port = 34681, url = 'http://127.0.0.1:' + port, runs = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-81-'));
const wrapper = `const {Room}=await import(${JSON.stringify(root + '/app/server/game.js')});
const {weaponMaxLevel}=await import(${JSON.stringify(root + '/app/public/shared/content.js')});
const rooms=new Map(),start=Room.prototype.start;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.spawn=()=>{};this.events.next=Infinity;return v;};
const FORGE={id:'forge',kind:'rare',name:'Кузня удачи',icon:'⚒',desc:'Легендарная перековка случайного предмета: оружию +2 уровня и +1 переброс, артефакту — легендарная прибавка',level:0};
process.on('message',m=>{const r=rooms.get(m.code);if(!r)return process.send({request:m.request,err:'no room'});
 const h=[...r.heroes.values()][0];r.enemies=[];
 if(m.cmd==='forge'){
  for(const x of r.heroes.values()){x.hp=x.maxHp;}
  const [wid]=[...h.weapons.keys()];
  if(m.kind==='passive'){for(const w of h.weapons.values())w.lvl=weaponMaxLevel(wid);h.passives=new Map([['might',2]]);h.pval={};}
  else{h.weapons.get(wid).lvl=3;}
  r.recalcMods(h);r.updateCombos(h);r.sendPassives(h);h.forgeUsed=true;
  const base=r.makeChoices(h);h.offer=[base[0],{...FORGE},base[1]??base[0]];h.queue=m.queue??1;r.sendOffer(h);r.updateFrozen();
 }
 process.send({request:m.request,time:r.time,frozen:r.frozen,weapons:[...h.weapons].map(([id,w])=>[id,w.lvl]),passives:[...h.passives],rerolls:h.rerolls,lastReforge:h.lastReforge,offer:h.offer?.map(c=>c.id)});});
await import(${JSON.stringify(root + '/app/server/server.js')});`;
fs.writeFileSync(path.join(out, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(out, 'server-wrapper.mjs')], { cwd: root + '/app', env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0, browser;
function ipc(cmd, code, extra = {}) { const id = ++request; return new Promise((resolve) => { const l = (m) => { if (m.request === id) { child.off('message', l); resolve(m); } }; child.on('message', l); child.send({ request: id, cmd, code, ...extra }); }); }
const rows = [];

async function watch(p) {
	await p.evaluate(() => {
		const w = window.__forge81 = { back: 0, closed: 0, readable: 0 };
		const panel = document.querySelector('#levelup'), box = document.querySelector('#levelup-cards'), cont = document.querySelector('#levelup-continue');
		new MutationObserver(() => {
			const now = performance.now();
			if (!w.back && box.querySelector('.card-back')) w.back = now;
			if (w.back && !w.readable && !cont.disabled) w.readable = now;
			if (w.back && !w.closed && (panel.hidden || !box.querySelector('.card-back'))) w.closed = now;
		}).observe(panel, { subtree: true, childList: true, attributes: true });
	});
}
async function geometry(p) {
	return p.evaluate(() => {
		const r = (s) => document.querySelector(s)?.getBoundingClientRect().toJSON();
		const vw = innerWidth, vh = innerHeight, inside = (b) => b && b.left >= 0 && b.top >= 0 && b.right <= vw + 0.5 && b.bottom <= vh + 0.5;
		const card = r('#levelup-cards .card'), cont = r('#levelup-continue');
		const c = document.querySelector('#levelup-cards .card');
		return {
			vw, vh, cards: document.querySelectorAll('#levelup-cards .card').length, card, cont,
			cardInside: inside(card), contInside: inside(cont), contEnabled: !document.querySelector('#levelup-continue').disabled,
			contVisible: !document.querySelector('#levelup-continue').hidden, focus: document.activeElement?.id || document.activeElement?.className,
			text: c?.innerText.replace(/\s+/g, ' ').trim(), flipping: !!document.querySelector('#levelup-cards .card-reveal'),
			role: document.querySelector('#levelup-cards .card-wrap')?.getAttribute('role'),
			rerollVisible: getComputedStyle(document.querySelector('#levelup-reroll')).display !== 'none',
			overflowX: document.querySelector('#levelup-cards .card').scrollWidth > document.querySelector('#levelup-cards .card').clientWidth + 1,
			hudTime: document.querySelector('#hud-time')?.textContent, title: document.querySelector('#levelup-title-text')?.textContent,
			legend: !!document.querySelector('#levelup-cards .card.card-back.rar-legend'),
		};
	});
}

async function scenario({ name, viewport, mobile = false, reduce = false, kind = 'weapon', how = 'click', close = 'timer', coop = false, queue = 1, pause = null }) {
	const contexts = [];
	const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, reducedMotion: reduce ? 'reduce' : 'no-preference' }); contexts.push(ctx);
	const p = await ctx.newPage();
	const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
	await p.goto(url); await p.locator('#menu-create').click();
	await p.waitForFunction(() => __nh.state.lobby?.code);
	const code = await p.evaluate(() => __nh.state.lobby.code);
	if (coop) {
		const g = await browser.newContext({ viewport: { width: 800, height: 600 } }); contexts.push(g);
		const gp = await g.newPage(); await gp.goto(url); await gp.locator('#menu-code').fill(code); await gp.locator('#menu-join').click();
		await gp.locator('#lobby-ready').click(); await p.waitForFunction(() => __nh.state.lobby.players.length === 2);
	}
	await p.locator('#lobby-start').click(); await p.waitForFunction(() => __nh.game.latest());
	await wait(300);
	const before = await ipc('forge', code, { kind, queue });
	await p.locator('#levelup').waitFor({ state: 'visible' });
	await p.waitForFunction(() => document.querySelectorAll('#levelup-cards .card').length === 3);
	await wait(400);
	await p.screenshot({ path: path.join(out, `${name}-1-offer.png`) });
	await watch(p);
	const forgeCard = p.locator('#levelup-cards .card-wrap').nth(1).locator('.card');
	if (how === 'key') await p.keyboard.press('Digit2');
	else if (how === 'tap') await forgeCard.tap();
	else await forgeCard.click();
	await p.waitForFunction(() => window.__forge81.back > 0);
	const flip = await geometry(p);
	await wait(reduce ? 50 : 400);
	const readable = await geometry(p);
	await p.screenshot({ path: path.join(out, `${name}-2-back.png`) });
	const mid = await ipc('read', code);
	// Keys that would act on an offer do nothing now.
	if (how === 'key') { for (const k of ['Digit1', 'KeyR', 'KeyX', 'KeyB']) await p.keyboard.press(k); }
	// #81 review: with no offer behind the result the solo run goes on, so ⏸ / a background tab must pause it.
	let pausePhase = null;
	if (pause) {
		await wait(300);
		const running = await ipc('read', code);
		if (pause === 'button') await p.locator('#hud-pause').click();
		else await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
		await p.waitForFunction(() => __nh.game.menuPause, null, { timeout: 3000 });
		const at = await ipc('read', code);
		await wait(6000);
		const later = await ipc('read', code), held = await geometry(p);
		await p.screenshot({ path: path.join(out, `${name}-2b-paused.png`) });
		if (pause !== 'button') await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
		const menu = await p.evaluate(() => !document.querySelector('#pause')?.hidden);
		await p.locator('#pause-resume').click();
		await p.waitForFunction(() => !__nh.game.menuPause);
		const resumed = await geometry(p);
		pausePhase = { running, at, later, held, resumed, menu };
	}
	let early = null;
	if (close === 'button') { await wait(800); early = await geometry(p); if (mobile) await p.locator('#levelup-continue').tap(); else await p.locator('#levelup-continue').click(); }
	else if (close === 'enter') { await wait(800); await p.keyboard.press('Enter'); }
	else if (close === 'escape') { await wait(800); await p.keyboard.press('Escape'); }
	else { await wait(2000); early = await geometry(p); }
	await p.waitForFunction(() => window.__forge81.closed > 0, null, { timeout: 8000 });
	await wait(300);
	const after = await geometry(p);
	await p.screenshot({ path: path.join(out, `${name}-3-next.png`) });
	const t = await p.evaluate(() => window.__forge81);
	const end = await ipc('read', code);
	const paused = await p.evaluate(() => __nh.game.menuPause);
	rows.push({ name, viewport, mobile, reduce, kind, how, close, coop, queue, pause: pausePhase, before, mid, end, flip, readable, early, after, t, heldMs: t.closed - t.readable, flipMs: t.readable - t.back, errors, paused });
	for (const c of contexts) await c.close();
}

try {
	for (let i = 0; i < 100; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(30); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	await scenario({ name: 'desktop-weapon-mouse-timer', viewport: { width: 1280, height: 800 } });
	await scenario({ name: 'desktop-weapon-keys-enter-reduced', viewport: { width: 1280, height: 800 }, how: 'key', close: 'enter', reduce: true });
	await scenario({ name: 'desktop-artifact-escape', viewport: { width: 1280, height: 800 }, kind: 'passive', how: 'key', close: 'escape' });
	await scenario({ name: 'mobile390-artifact-tap-continue', viewport: { width: 390, height: 844 }, mobile: true, kind: 'passive', how: 'tap', close: 'button' });
	await scenario({ name: 'mobile320-weapon-tap-timer', viewport: { width: 320, height: 568 }, mobile: true, how: 'tap' });
	await scenario({ name: 'mobile390-coop-weapon-timer', viewport: { width: 390, height: 844 }, mobile: true, how: 'tap', coop: true });
	await scenario({ name: 'desktop-solo-nothing-queued-pause-button', viewport: { width: 1280, height: 800 }, queue: 0, pause: 'button' });
	await scenario({ name: 'mobile390-solo-nothing-queued-background-tab', viewport: { width: 390, height: 844 }, mobile: true, how: 'tap', queue: 0, pause: 'hidden' });
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), node: process.version, rows }, null, 2));
	for (const r of rows) {
		const tag = r.name;
		assert.deepEqual(r.errors, [], tag);
		assert.equal(r.flip.cards, 1, tag + ': only the picked card');
		assert.equal(r.flip.rerollVisible, false, tag);
		assert.equal(r.readable.role, 'status', tag);
		assert.ok(r.readable.cardInside && r.readable.contInside, tag + ': card and «Продолжить» on screen');
		assert.equal(r.readable.overflowX, false, tag);
		assert.equal(r.readable.contEnabled, true, tag); assert.equal(r.readable.focus, 'levelup-continue', tag);
		if (r.kind === 'weapon') assert.match(r.readable.text, /3 → 5.*\+2 уровня.*\+1 переброс/, tag); // #142
		else assert.match(r.readable.text, /2 → 3/, tag);
		assert.equal(r.readable.title, 'Легендарная перековка', tag); assert.equal(r.readable.legend, true, tag + ': legendary frame');
		assert.ok(r.reduce ? r.flipMs < 50 : r.flipMs >= 250, tag + ' flip ' + r.flipMs);
		if (r.close === 'timer' && !r.pause) { assert.ok(r.heldMs >= 4990 && r.heldMs < 5600, tag + ' held ' + r.heldMs); assert.equal(r.early.cards, 1, tag); }
		else if (!r.pause) assert.ok(r.heldMs < 2000, tag + ' early ' + r.heldMs);
		if (r.queue) { assert.equal(r.after.cards, 3, tag + ': the queued offer'); assert.equal(r.after.contVisible, false, tag); }
		else assert.equal(r.after.contVisible, false, tag);
		assert.equal(r.paused, false, tag + ': no pause menu left');
		if (r.pause) {
			assert.equal(r.pause.running.frozen, false, tag + ': nothing queued, the solo run goes on');
			assert.equal(r.pause.at.frozen, true, tag + ': paused at once');
			assert.ok(r.pause.later.time - r.pause.at.time < 0.05, tag + ': the clock stands ' + JSON.stringify([r.pause.at.time, r.pause.later.time]));
			assert.equal(r.pause.held.cards, 1, tag + ': the result waits under the pause');
			assert.ok(r.pause.resumed.text.includes('→'), tag + ': and is there after the pause');
			assert.ok(r.heldMs > 5000 + 5000, tag + ': the paused time does not eat the reading time ' + r.heldMs);
		}
		const lv = (s) => (r.kind === 'weapon' ? s.weapons[0][1] : s.passives.find(([id]) => id === 'might')[1]);
		assert.equal(lv(r.end), lv(r.before) + (r.kind === 'weapon' ? 2 : 1), tag + ': reward once');
		if (r.coop) assert.ok(r.end.time > r.mid.time + 1, tag + ': coop clock runs');
	}
	console.log('PASS', rows.map((r) => `${r.name}: flip ${Math.round(r.flipMs)} ms, held ${Math.round(r.heldMs)} ms`).join('; '));
} finally {
	await browser?.close(); child.kill(); await exit; fs.closeSync(log); fs.rmSync(runs, { recursive: true, force: true });
}
