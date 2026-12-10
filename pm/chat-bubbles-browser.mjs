// Issue #144: chat bubbles over heroes on real WS clients. A (desktop 1280×800 host), B (phone 320×568), C and D (desktop) share a run;
// E (desktop) plays in its own room. Test-only IPC calms the run, moves heroes and fills a crowd; game code is untouched.
// Usage: PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/out [REVIEW_PORT=34644] [BASE=origin/main]
//   node pm/chat-bubbles-browser.mjs
// BASE serves the client (public/js, style.css) from that git ref for «before» screenshots; checks run only without it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT, base = process.env.BASE || '';
assert.ok(out, 'Set REVIEW_OUTPUT');
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.REVIEW_PORT || 34644), url = 'http://127.0.0.1:' + port;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'bubbles-runs-')), work = fs.mkdtempSync(path.join(os.tmpdir(), 'bubbles-wrap-'));
const imp = (p) => JSON.stringify(path.join(root, p));
const wrapper = `
let rng=144144;Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
const {Room}=await import(${imp('app/server/game.js')});
const rooms=new Map(),start=Room.prototype.start;
Room.prototype.start=function(){const v=start.call(this);rooms.set(this.code,this);this.audit={skip:true};return v;};
const keep=new Set();
setInterval(()=>{for(const r of rooms.values()){if(r.state!=='play')continue;for(const h of r.heroes.values()){if(h.st===0)h.hp=h.maxHp;
 for(let k=0;k<3&&h.offer&&!keep.has(h.pid);k++)r.handle(h.pid,{t:"skip"});}}},15);
function clear(r){r.enemies=[];r.hostile=[];r.projectiles=[];r.gems=[];r.items=[];r.traps=[];r.puddles=[];r.orbs=[];r.steams=[];r.banners=[];}
const scenes={
 calm(r){r.spawn=()=>{};r.events.next=Infinity;r.nextEliteT=r.nextInvasionT=Infinity;r.peaks=[];r.bossIdx=r.bossAt.length;r.nextCaravanTry=Infinity;clear(r);return{}},
 tp(r,m){for(const [pid,x,y] of m.to){const h=r.heroes.get(pid);h.moveEpoch=(h.moveEpoch??0)+1;h.x=x;h.y=y;h.lastPosT=r.time;}return{epochs:Object.fromEntries(m.to.map(([pid])=>[pid,r.heroes.get(pid).moveEpoch]))}},
 offer(r,m){const h=r.heroes.get(m.pid);keep.add(m.pid);if(!h.offer)r.grantOffer(h);return{epoch:h.offerEpoch,cards:h.offer.map(c=>c.kind+':'+c.id)}},
 release(r,m){keep.delete(m.pid);return{}},
 crowd(r,m){const h=[...r.heroes.values()][0],types=['ghoul','skel','bat','wisp','brute','spitter','bloater'];
  for(let i=0;i<m.n;i++){const a=i*2.399963,d=90+(i*37)%460;const e=r.spawnEnemy(types[i%types.length],[...r.heroes.values()],1,[h.x+Math.cos(a)*d,h.y+Math.sin(a)*d]);e.hp=e.maxHp=5e4;e.speed=0;}
  return{enemies:r.enemies.length}},
};
process.on('message',m=>{const r=rooms.get(m.code);let res={};try{res=r?scenes[m.cmd](r,m):{error:'no room'};}catch(e){res={error:String(e&&e.stack||e)};}process.send({request:m.request,...res});});
await import(${imp('app/server/server.js')});
`;
fs.writeFileSync(path.join(work, 'wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(work, 'wrapper.mjs')], { cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log, 'ipc'] });
const exit = once(child, 'exit');
let request = 0;
const ipc = (cmd, code, extra = {}) => new Promise((resolve, reject) => {
	const id = ++request, t = setTimeout(() => reject(new Error('ipc timeout ' + cmd)), 10000);
	const l = (m) => { if (m.request !== id) return; clearTimeout(t); child.off('message', l); m.error ? reject(new Error(m.error)) : resolve(m); };
	child.on('message', l);
	child.send({ request: id, cmd, code, ...extra });
});
const XSS = '<img src=x onerror="window.__xss=1"><b>жирный?</b>';
const LONG = 'Это очень длинное сообщение, чтобы проверить, как пузырь режет текст: '.repeat(4).slice(0, 200);
const errors = [], checks = {}, tag = base ? 'before' : 'after';
let browser;
const gitShow = (file) => execFileSync('git', ['show', `${base}:app/public/${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });

async function client(name, width, height, mobile) {
	const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
	const p = await ctx.newPage();
	if (base) await p.route(/\/(js\/[\w-]+\.js|style\.css)(\?.*)?$/, (route) => {
		const file = new URL(route.request().url()).pathname.slice(1);
		try { return route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: gitShow(file) }); } catch { return route.continue(); }
	});
	p.on('pageerror', (e) => errors.push({ name, error: String(e) }));
	p.on('console', (m) => { if (m.type() === 'error') errors.push({ name, console: m.text() }); });
	await p.goto(url + '/?unlockall=1');
	await p.waitForFunction(() => window.__nh?.net.connected && window.__nh.state.me);
	await p.fill('#menu-name', name.split('-')[0]);
	return { name, p, mobile, tap: (sel) => mobile ? p.locator(sel).tap() : p.locator(sel).click() };
}
const shot = (c, label) => c.p.screenshot({ path: path.join(out, `${tag}-${c.name}-${label}.png`) });
async function say(c, text) {
	if (!(await c.p.evaluate(() => __nh.chat.isOpen()))) await c.tap('#chat-toggle');
	await c.p.locator('#chat-input').fill(text);
	await c.p.locator('#chat-input').press('Enter');
	await c.p.evaluate(() => __nh.chat.close());
}
const bubbleOf = (c, pid) => c.p.evaluate((pid) => { const b = __nh.chatBubbles?.items.get(pid); return b ? { text: b.text, shout: b.shout, chorus: b.chorus, lines: b.art?.lines ?? null } : null; }, pid);
const waitBubble = (c, pid, text) => c.p.waitForFunction(([pid, text]) => !window.__nh.chatBubbles || __nh.chatBubbles.items.get(pid)?.text === text, [pid, text], { timeout: 5000 });

try {
	for (let i = 0; i < 200; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	const A = await client('A-desktop', 1280, 800, false), B = await client('B-phone', 320, 568, true);
	const C = await client('C-desktop', 1024, 700, false), D = await client('D-desktop', 1024, 700, false), E = await client('E-other', 1024, 700, false);
	await A.p.locator('#menu-create').click();
	await A.p.waitForFunction(() => __nh.state.lobby?.code);
	const code = await A.p.evaluate(() => __nh.state.lobby.code);
	for (const c of [B, C, D]) {
		await c.p.locator('#menu-code').fill(code);
		await c.p.locator('#menu-code').press('Enter');
		await c.p.waitForFunction((k) => __nh.state.lobby?.code === k, code);
	}
	await E.p.locator('#menu-create').click();
	await E.p.waitForFunction(() => __nh.state.lobby?.code);
	await A.p.locator('#lobby-start').click();
	for (const c of [A, B, C, D]) await c.p.waitForFunction(() => __nh.ui.screen === 'game' && __nh.game.running, null, { timeout: 15000 });
	await E.p.locator('#lobby-start').click();
	await E.p.waitForFunction(() => __nh.game.running);
	await ipc('calm', code);
	const pid = {};
	for (const c of [A, B, C, D]) pid[c.name] = await c.p.evaluate(() => __nh.state.me);
	const place = async (to) => {
		const res = await ipc('tp', code, { to: to.map(([c, x, y]) => [pid[c.name], x, y]) });
		for (const [c, x, y] of to) await c.p.evaluate(({ e, x, y }) => { const g = __nh.game; g.moveEpoch = e; g.local.x = x; g.local.y = y; g.pendingPositions?.clear?.(); }, { e: res.epochs[pid[c.name]], x, y });
		await wait(600);
	};
	// A group fighting side by side: two heroes almost on top of each other.
	await place([[A, 0, 0], [B, 70, 20], [C, -60, 35], [D, 30, -45]]);

	// 1. A teammate's message pops over the author's hero for everyone in the run.
	await say(A, 'Иду к сундуку, держитесь рядом');
	await waitBubble(B, pid[A.name], 'Иду к сундуку, держитесь рядом');
	await wait(400);
	await shot(A, 'say'); await shot(B, 'say');
	checks.say = await bubbleOf(B, pid[A.name]);

	// 2. Markup is text: nothing created, no script run, the bubble keeps the literal string.
	await say(B, XSS);
	await waitBubble(A, pid[B.name], XSS);
	await wait(300);
	checks.xss = await Promise.all([A, B].map((c) => c.p.evaluate(() => ({ imgs: document.querySelectorAll('img[src="x"]').length + [...document.querySelectorAll('b')].filter((n) => n.textContent === 'жирный?').length, flag: window.__xss ?? null }))));
	checks.xssBubble = await bubbleOf(A, pid[B.name]);
	await shot(A, 'xss');

	// 3. Long text is cut in the bubble and whole in the panel; 4. a repeat replaces the previous bubble.
	await say(C, LONG);
	await A.p.waitForFunction((p) => !window.__nh.chatBubbles || __nh.chatBubbles.items.get(p)?.art, pid[C.name], { timeout: 5000 });
	checks.long = await bubbleOf(A, pid[C.name]);
	checks.longPanel = await A.p.evaluate(() => [...document.querySelectorAll('#chat-log .chat-text')].map((n) => n.textContent.length).at(-1));
	await shot(A, 'long'); await shot(B, 'long');
	await say(C, 'второе');
	await waitBubble(A, pid[C.name], 'второе');
	checks.replace = await A.p.evaluate((p) => __nh.chatBubbles ? [...__nh.chatBubbles.items.values()].filter((b) => b.pid === p).map((b) => b.text) : null, pid[C.name]);

	// 5. Shout and chorus: the same short phrase from two players within 3 s.
	await say(C, 'РАССВЕТ!');
	await say(D, 'рассвет');
	await waitBubble(A, pid[D.name], 'рассвет');
	await wait(250);
	checks.chorus = await Promise.all([C, D].map((c) => bubbleOf(A, pid[c.name])));
	await shot(A, 'chorus'); await shot(B, 'chorus');

	// 6. Crowd and an attack warning under a bubble: the bubble turns into a ghost and stays above the head.
	await ipc('crowd', code, { n: 300 });
	await wait(800);
	for (const [c, t] of [[A, 'Держитесь, хилю'], [C, 'Слева толпа!'], [D, 'Иду к Владыке']]) await say(c, t);
	await waitBubble(A, pid[D.name], 'Иду к Владыке');
	await wait(300);
	await shot(A, 'crowd'); await shot(B, 'crowd');
	for (const c of [A, B]) await c.p.evaluate((p) => { const g = __nh.game, pos = g.playerPos(p, { x: 0, y: 0 }); if (pos) g.warns.push({ x: pos.x, y: pos.y - 70, r: 70, t: 0, life: 6 }); }, pid[D.name]);
	await wait(300);
	await shot(A, 'warn'); await shot(B, 'warn');
	for (const c of [A, B]) await c.p.evaluate(() => { __nh.game.warns.length = 0; });

	// 7. An author off screen: the phrase rides on the author's edge arrow.
	await place([[D, 1600, 0]]);
	await say(D, 'Я справа, иду к вам');
	await wait(600);
	checks.edge = await A.p.evaluate(() => [...document.querySelectorAll('.fx-arrow span')].map((s) => s.textContent).filter((t) => t.includes('💬')));
	await shot(A, 'edge');

	// 8. Phone in landscape: one line, inside the screen.
	await B.p.setViewportSize({ width: 568, height: 320 });
	await wait(400);
	await say(A, 'Собираемся у каравана, все сюда быстрее');
	await waitBubble(B, pid[A.name], 'Собираемся у каравана, все сюда быстрее');
	await wait(300);
	checks.landscape = await bubbleOf(B, pid[A.name]);
	await shot(B, 'landscape');
	await B.p.setViewportSize({ width: 320, height: 568 });

	// 9. Frame cost on the crowd frame with live bubbles: draw with and without bubbles alternately, and measureText
	// calls in steady frames (pictures are already built).
	if (!base) {
		await place([[D, 30, -45]]);
		for (const [c, t] of [[A, 'раз, держимся'], [B, 'два: иду справа'], [C, 'три — хил'], [D, 'четыре!']]) await say(c, t);
		await wait(400);
		checks.perf = await A.p.evaluate(() => {
			const r = __nh.renderer, g = __nh.game, bb = __nh.chatBubbles;
			const proto = (globalThis.OffscreenCanvasRenderingContext2D ?? CanvasRenderingContext2D).prototype;
			const measure = proto.measureText;
			let calls = 0;
			r.draw(g, 0, bb);
			proto.measureText = function (...a) { calls++; return measure.apply(this, a); };
			// 10 alternating blocks of 40 frames; a 1 px readback after each draw flushes the canvas work into the time.
			const on = [], off = [], ctx = r.ctx;
			const frame = (arg, into) => { const t = performance.now(); r.draw(g, 0, arg); ctx.getImageData(0, 0, 1, 1); into.push(performance.now() - t); };
			const keep = () => { for (const b of bb.items.values()) b.born = performance.now() / 1000 - 0.5; };
			keep();
			const count = bb.live().length;
			for (let blk = 0; blk < 10; blk++) {
				keep();
				for (let i = 0; i < 40; i++) { if (blk % 2) { frame(bb, on); frame(null, off); } else { frame(null, off); frame(bb, on); } }
			}
			proto.measureText = measure;
			const st = (a) => { a.sort((x, y) => x - y); return { median: +a[a.length >> 1].toFixed(3), p95: +a[Math.floor(a.length * 0.95)].toFixed(3) }; };
			return { bubbles: count, enemies: g.view.b?.e?.length ?? 0, off: st(off), on: st(on), measureCallsSteady: calls };
		});
	}

	// 9b. «Пузыри чата» setting on the phone (#144 wave 2): «Кличи» hides an ordinary phrase, keeps a shout; «Все» back.
	const pick = (c, v) => c.p.evaluate((v) => document.querySelector(`input[name="vfx-bubbles"][value="${v}"]`).click(), v);
	if (!base) {
		await pick(B, 'shouts');
		await say(A, 'обычная фраза');
		await waitBubble(B, pid[A.name], 'обычная фраза');
		await say(C, 'ВПЕРЁД!');
		await waitBubble(B, pid[C.name], 'ВПЕРЁД!');
		await wait(300);
		checks.setting = await B.p.evaluate(() => ({ stored: JSON.parse(localStorage.getItem('nh.vfx')).bubbles, live: __nh.chatBubbles.live().map((b) => b.text) }));
		await shot(B, 'setting-shouts');
		await pick(B, 'all');
	}

	// 9c. Answer to a mark (#144 wave 2b): C calls for help, B taps «Держись!», A presses X — two equal answers, a chorus.
	if (!base) {
		await wait(1500);
		await C.tap('.hud-mark[data-kind="help"]');
		for (const c of [A, B]) await c.p.waitForSelector('#hud-marks .hud-mark-reply:not([hidden])', { timeout: 5000 });
		await wait(250);
		checks.replyButton = await B.p.evaluate(() => { const b = document.querySelector('#hud-marks .hud-mark-reply'), r = b.getBoundingClientRect();
			return { text: b.textContent, label: b.getAttribute('aria-label'), inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
		await shot(B, 'reply-button'); await shot(A, 'reply-button');
		await B.tap('#hud-marks .hud-mark-reply');
		await A.p.keyboard.press('x');
		for (const c of [A, B]) await waitBubble(A, pid[c.name], 'Держись!');
		await wait(300);
		checks.reply = { A: await bubbleOf(A, pid[A.name]), B: await bubbleOf(A, pid[B.name]),
			hiddenAfter: await A.p.evaluate(() => document.querySelector('#hud-marks .hud-mark-reply').hidden),
			panel: await C.p.evaluate(() => [...document.querySelectorAll('#chat-log .chat-text')].slice(-2).map((n) => n.textContent)) };
		await shot(A, 'reply-chorus'); await shot(B, 'reply-chorus');
	}

	// 9d. CEO review of wave 2b: X with a card focused answers the fresh mark and keeps the cards and their epoch.
	if (!base) {
		await wait(4200); // C's mark cooldown
		const before = await ipc('offer', code, { pid: pid[A.name] });
		await A.p.waitForFunction(() => __nh.ui.offerOpen(), null, { timeout: 5000 });
		await A.p.evaluate(() => document.querySelector('#levelup-cards button')?.focus());
		await C.tap('.hud-mark[data-kind="gather"]');
		await A.p.waitForSelector('#hud-marks .hud-mark-reply:not([hidden])', { timeout: 5000 });
		const skipHint = await A.p.evaluate(() => getComputedStyle(document.querySelector('#levelup-skip kbd')).display);
		await A.p.keyboard.press('x');
		await waitBubble(A, pid[A.name], 'Иду!');
		await wait(400);
		const after = await ipc('offer', code, { pid: pid[A.name] });
		checks.replyOverOffer = { before, after, skipHint, open: await A.p.evaluate(() => __nh.ui.offerOpen()),
			focusOnCard: await A.p.evaluate(() => !!document.activeElement?.closest?.('#levelup-cards')) };
		await shot(A, 'reply-offer');
		// Answered: nothing left to answer, so X is «Отказаться» again and spends the cards.
		await A.p.waitForSelector('#hud-marks .hud-mark-reply', { state: 'hidden', timeout: 5000 });
		await A.p.keyboard.press('x');
		await wait(500);
		const later = await ipc('offer', code, { pid: pid[A.name] });
		checks.replyOverOffer.skipAfter = later.epoch !== before.epoch;
		await ipc('release', code, { pid: pid[A.name] });
		await wait(300);
	}

	// 10. Bubbles fade out after their life; the other room never saw any.
	await wait(6500);
	checks.expired = await A.p.evaluate(() => __nh.chatBubbles?.live().length ?? null);
	checks.otherRoom = await E.p.evaluate(() => ({ bubbles: __nh.chatBubbles?.items.size ?? null, log: document.querySelectorAll('#chat-log .chat-msg').length }));
	// 11. Reconnect: the history replay does not pop bubbles.
	await say(C, 'перед переподключением');
	await wait(300);
	await B.p.reload();
	await B.p.waitForFunction(() => window.__nh?.game.running, null, { timeout: 15000 }).catch(() => {});
	await wait(1200);
	checks.reconnect = await B.p.evaluate(() => ({ running: __nh.game.running, bubbles: __nh.chatBubbles?.items.size ?? null, log: document.querySelectorAll('#chat-log .chat-msg').length }));

	const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
	fs.writeFileSync(path.join(out, `results-${tag}.json`), JSON.stringify({ node: process.version, head, base: base || null, checks, errors }, null, 2));
	if (!base) {
		assert.equal(checks.say.text, 'Иду к сундуку, держитесь рядом');
		assert.deepEqual(checks.xss, [{ imgs: 0, flag: null }, { imgs: 0, flag: null }], 'markup is text');
		assert.equal(checks.xssBubble.text, XSS);
		assert.ok(checks.long.lines.length <= 2 && checks.long.lines.at(-1).endsWith('…'), JSON.stringify(checks.long));
		assert.equal(checks.longPanel, 200, 'the panel keeps the whole message');
		assert.deepEqual(checks.replace, ['второе']);
		assert.ok(checks.chorus.every((b) => b.chorus), JSON.stringify(checks.chorus));
		assert.ok(checks.edge.some((t) => t.includes('Я справа')), JSON.stringify(checks.edge));
		assert.equal(checks.landscape.lines.length, 1);
		assert.deepEqual(checks.setting, { stored: 'shouts', live: ['ВПЕРЁД!'] }, JSON.stringify(checks.setting));
		assert.ok(checks.replyButton.text.startsWith('Держись!') && checks.replyButton.inside, JSON.stringify(checks.replyButton));
		assert.ok(checks.reply.A.chorus && checks.reply.B.chorus, 'two answers sing: ' + JSON.stringify(checks.reply));
		assert.equal(checks.reply.hiddenAfter, true, 'answered: the button goes');
		const pickOffer = ({ epoch, cards }) => ({ epoch, cards });
		assert.deepEqual(pickOffer(checks.replyOverOffer.after), pickOffer(checks.replyOverOffer.before), 'X answered, the cards and epoch stayed: ' + JSON.stringify(checks.replyOverOffer));
		assert.equal(checks.replyOverOffer.open, true);
		assert.equal(checks.replyOverOffer.skipAfter, true, 'with nothing to answer X skips as before');
		assert.equal(checks.replyOverOffer.skipHint, 'none', 'the skip button drops its X hint while X answers');
		assert.deepEqual(checks.reply.panel, ['Держись!', 'Держись!'], 'answers are chat messages');
		assert.equal(checks.perf.measureCallsSteady, 0, 'no measureText in steady frames');
		assert.equal(checks.expired, 0);
		assert.deepEqual(checks.otherRoom, { bubbles: 0, log: 0 });
		assert.equal(checks.reconnect.bubbles, 0, 'history replay pops no bubbles');
		assert.deepEqual(errors, []);
	}
	console.log(JSON.stringify(checks, null, 1));
	console.log(`PASS chat bubbles browser (${tag})`);
} finally {
	await browser?.close().catch(() => {});
	child.kill();
	await exit;
}
