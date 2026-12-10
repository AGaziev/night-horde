import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Chat bubbles (#144) on the client: which messages pop, text cut and wrap, replace by player, life, shout, chorus,
// crowd layout with speech dots, ghosts over attack warnings, the off-screen teaser and text-only drawing.
const XSS = '<img src=x onerror="window.__xss=1"><b>жирный?</b>';
const saved = {};
for (const k of ['addEventListener', 'document', 'OffscreenCanvas']) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
Object.defineProperty(globalThis, 'addEventListener', { configurable: true, writable: true, value: () => {} });
Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => null, querySelector: () => null } });
// Offscreen bubble pictures: a fake 2D context that records text and counts measureText (8 px per code point).
const calls = { measure: 0, fill: [], canvases: 0 };
class FakeCtx {
	constructor() { this.font = ''; }
	measureText(t) { calls.measure++; return { width: [...String(t)].length * 8 }; }
	fillText(t) { calls.fill.push(String(t)); }
	set innerHTML(_) { throw new Error('innerHTML is not allowed'); }
	setTransform() {} fillRect() {} strokeText() {}
}
class FakeCanvas { constructor(w, h) { this.width = w; this.height = h; calls.canvases++; } getContext() { return new FakeCtx(); } }
Object.defineProperty(globalThis, 'OffscreenCanvas', { configurable: true, writable: true, value: FakeCanvas });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-bubbles-client-'));
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	const B = await import(pathToFileURL(path.join(tmp, 'chat-bubbles.js')));
	const { BUBBLE, ChatBubbles, bubbleText, bubbleLife, wrapLines, isShout, chorusKey, placeBubbles, bubbleLayout, farness } = B;
	const { Game } = await import(pathToFileURL(path.join(tmp, 'game.js')));
	const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));

	// Text: cut by code points with an ellipsis, emoji never split; life grows with length; shout and chorus keys.
	assert.equal(bubbleText('я'.repeat(200)).length, BUBBLE.maxChars);
	assert.ok(bubbleText('я'.repeat(200)).endsWith('…'));
	const emoji = bubbleText('😀'.repeat(100));
	assert.equal([...emoji].length, BUBBLE.maxChars);
	assert.ok(!/[\uD800-\uDBFF]…/.test(emoji) && [...emoji].slice(0, -1).every((c) => c === '😀'), 'no broken surrogate pair');
	assert.equal(bubbleLife('ок', false), BUBBLE.lifeMin);
	assert.equal(bubbleLife('я'.repeat(90), false), BUBBLE.lifeMax);
	assert.equal(bubbleLife('Держитесь!', true), BUBBLE.shoutLife);
	assert.equal(isShout('Держитесь!'), true);
	assert.equal(isShout('РАССВЕТ'), true);
	assert.equal(isShout('!!!'), false, 'no letters — an ordinary bubble');
	assert.equal(isShout('иду к сундуку'), false);
	assert.equal(isShout('Это очень длинная фраза!'), false);
	assert.equal(chorusKey('Рассвет!'), chorusKey('РАССВЕТ'));
	assert.equal(chorusKey('!!!'), null);
	assert.equal(chorusKey('я'.repeat(30)), null);
	const m8 = (t) => [...t].length * 8;
	assert.deepEqual(wrapLines(m8, 'один два три четыре пять', 80, 2), ['один два', 'три четыр…']);
	assert.deepEqual(wrapLines(m8, 'ааааааааааааааааааааа', 80, 2), ['аааааааааа', 'ааааааааа…'], 'long word is hard-broken');
	assert.deepEqual(wrapLines(m8, 'коротко', 80, 1), ['коротко']);
	assert.deepEqual(bubbleLayout(1280, 800), { maxW: 220, lines: 2, visible: 5, phone: false });
	assert.deepEqual(bubbleLayout(390, 844), { maxW: 150, lines: 2, visible: 3, phone: true });
	assert.deepEqual(bubbleLayout(844, 390), { maxW: 180, lines: 1, visible: 3, phone: true });

	// Which messages pop: only live `m` of the own room during a run; never the join log; no duplicate ids.
	let clock = 100;
	const events = [];
	const game = new Game({ connected: true, send() {} });
	game.me = 1;
	const bubbles = new ChatBubbles({ game, clock: () => clock, onEvent: (k, pid) => events.push([k, pid]) });
	bubbles.setRoom('ROOM');
	const msg = (id, pid, text, extra = {}) => ({ code: 'ROOM', m: { id, pid, name: pid === 1 ? 'Один' : XSS, text, at: 0, cid: 'c' + id }, ...extra });
	assert.equal(bubbles.receive(msg(1, 2, 'привет')), false, 'no bubbles before the run');
	game.begin({ players: [{ pid: 1, name: 'Один', hero: 'knight', x: 0, y: 0 }, { pid: 2, name: XSS, hero: 'witch', x: 0, y: 0 }, { pid: 3, name: 'Три', hero: 'smith', x: 0, y: 0 }] });
	assert.equal(bubbles.receive({ code: 'ROOM', log: [msg(2, 2, 'старое').m] }), false, 'history on join never pops');
	assert.equal(bubbles.receive(msg(3, 2, 'привет', { code: 'OTHER' })), false, 'another room');
	assert.equal(bubbles.receive(msg(4, 2, XSS)), true);
	assert.equal(bubbles.receive(msg(4, 2, XSS)), false, 'same id once');
	assert.deepEqual(events, [['say', 2]]);
	assert.equal(bubbles.live().length, 1);
	assert.equal(bubbles.live()[0].text, XSS, 'markup stays a plain string');
	clock += 1;
	bubbles.receive(msg(5, 2, 'новое'));
	assert.equal(bubbles.live().length, 1, 'one bubble per player');
	assert.equal(bubbles.live()[0].text, 'новое', 'a new message replaces the previous one');
	assert.equal(bubbles.live()[0].scale < 1, true, 'pops in again');
	bubbles.receive(msg(6, 1, 'моё'));
	assert.deepEqual(events.at(-1), ['say', 2], 'own message is silent');
	clock += BUBBLE.lifeMin + 0.01;
	assert.equal(bubbles.live().length, 0, 'bubbles expire');
	bubbles.receive(msg(7, 3, 'Держитесь!'));
	assert.deepEqual(events.at(-1), ['shout', 3]);
	assert.equal(bubbles.live()[0].shout, true);

	// Chorus: two players, the same short phrase within 3 s — both gold, one event; cooldown 10 s.
	clock += 10;
	bubbles.receive(msg(8, 2, 'Рассвет!'));
	clock += 1;
	bubbles.receive(msg(9, 3, 'РАССВЕТ'));
	assert.deepEqual(events.at(-1), ['chorus', 3]);
	assert.ok(bubbles.live().filter((b) => b.chorus).length === 2, 'every voice of the chorus sings in gold');
	clock += 0.5;
	bubbles.receive(msg(10, 1, 'рассвет'));
	assert.equal(bubbles.items.get(1).chorus, true, 'a late voice joins the ongoing chorus');
	assert.equal(events.filter((e) => e[0] === 'chorus').length, 1, 'one chord per chorus');
	clock += 4;
	bubbles.receive(msg(11, 2, 'ещё раз')); bubbles.receive(msg(12, 2, 'ура!'));
	clock += 0.2; bubbles.receive(msg(13, 3, 'ура!'));
	assert.equal(bubbles.items.get(3).chorus, false, 'no new chorus within the cooldown');
	clock += 11;
	bubbles.receive(msg(14, 2, 'ура!')); clock += 0.2; bubbles.receive(msg(15, 3, 'ура'));
	assert.equal(bubbles.items.get(3).chorus, true, 'after the cooldown a chorus may start again');

	// Teaser for an off-screen author's edge arrow.
	const teaser = bubbles.teaser(3, 'Очень длинное имя');
	assert.ok([...teaser].length <= BUBBLE.teaser + 1, teaser);
	assert.ok(teaser.startsWith('Очень дл…: '), teaser);
	assert.equal(bubbles.teaser(99, 'x'), null);
	bubbles.setRoom('NEXT');
	assert.equal(bubbles.live().length, 0, 'a new room starts clean');

	// Layout: above the head, clamped to the screen, lifted over at most two others, then a speech dot.
	const view = { w: 400, h: 300, top: 40 };
	const it = (pid, x, y, born, w = 100, h = 26) => ({ pid, x, y, w, h, born });
	let placed = placeBubbles([it(1, 200, 200, 1)], view);
	assert.equal(placed[0].top + placed[0].h, 200 - BUBBLE.tail, 'right above the head');
	assert.equal(placed[0].left, 150);
	placed = placeBubbles([it(1, 5, 200, 1)], view);
	assert.equal(placed[0].left, BUBBLE.margin, 'clamped to the screen edge');
	placed = placeBubbles([1, 2, 3, 4].map((k) => it(k, 200, 280, k)), { w: 400, h: 300, top: 0 });
	const byPid = new Map(placed.map((p) => [p.pid, p]));
	assert.equal(byPid.get(4).dot, false, 'the newest keeps the spot over the head');
	assert.ok(byPid.get(3).top + byPid.get(3).h <= byPid.get(4).top, 'older one is lifted above');
	assert.equal(byPid.get(1).dot, true, 'over two lifts it shrinks to a speech dot');
	for (const p of placed) assert.ok(p.top + p.h <= 280 - BUBBLE.tail + 0.001, 'never below the head');
	placed = placeBubbles([1, 2, 3, 4].map((k) => it(k, 60 + k * 100 - 100, 200, k, 60)), view, [], 3);
	assert.equal(placed.filter((p) => p.dot).length, 1, 'beyond the visible limit: a speech dot');
	placed = placeBubbles([it(1, 200, 60, 1)], view);
	assert.equal(placed[0].dot, true, 'no room under the top HUD: a dot instead');
	placed = placeBubbles([it(1, 200, 200, 1)], view, [{ x0: 180, y0: 150, x1: 260, y1: 190 }]);
	assert.equal(placed[0].ghost, true, 'over an attack warning: ghost');
	placed = placeBubbles([it(1, 200, 200, 1)], view, [{ x0: 240, y0: 100, x1: 300, y1: 160, cx: 270, cy: 130, r: 30 }]);
	assert.equal(placed[0].ghost, false, 'only the bounding box of a circle touches: still solid');
	placed = placeBubbles([it(1, 200, 200, 1)], view, [{ x0: 220, y0: 130, x1: 280, y1: 190, cx: 250, cy: 160, r: 30 }]);
	assert.equal(placed[0].ghost, true, 'the circle reaches the bubble: ghost');
	assert.equal(placeBubbles([it(1, 900, 200, 1)], view).length, 0, 'author off screen: no bubble');

	// Renderer: text only via fillText into the offscreen picture; a steady frame measures nothing; ghost alpha.
	const g2 = new Game({ connected: true, send() {} });
	g2.me = 1;
	g2.begin({ players: [{ pid: 1, name: 'Один', hero: 'knight', x: 0, y: 0 }, { pid: 2, name: XSS, hero: 'witch', x: 0, y: 0 }] });
	const r = Object.create(Renderer.prototype);
	Object.assign(r, { w: 800, h: 600, dpr: 2, zoom: 1, camX: 0, camY: 0, arrowBox: { at: 0, w: 800, h: 600, t: 60 }, tmp: {}, reducedMotion: false });
	r.updateArrowBox = () => {};
	g2.playerPos = (pid, out) => Object.assign(out, pid === 2 ? { x: 100, y: 50 } : { x: 0, y: 0 });
	let t = 500;
	const bb = new ChatBubbles({ game: g2, clock: () => t });
	bb.receive({ code: null, m: { id: 1, pid: 2, name: XSS, text: XSS, cid: 'x' } });
	const alphas = [], images = [];
	const ctx = { set globalAlpha(v) { alphas.push(v); }, get globalAlpha() { return alphas.at(-1) ?? 1; }, fillStyle: '', beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, fillRect() {},
		drawImage(img, x, y, w, h) { images.push({ img, x, y, w, h }); }, fillText() { throw new Error('bubbles draw text only into their picture'); } };
	r.drawChatBubbles(ctx, g2, bb, t);
	assert.equal(images.length, 1);
	assert.ok(calls.fill.includes(XSS) || calls.fill.some((s) => XSS.startsWith(s.replace('…', ''))), 'markup is drawn as literal text: ' + calls.fill.join('|'));
	const measured = calls.measure;
	t += 1;
	r.drawChatBubbles(ctx, g2, bb, t);
	assert.equal(calls.measure, measured, 'no measureText in a steady frame');
	assert.equal(images.length, 2);
	assert.equal(images[1].img, images[0].img, 'the cached picture is reused');
	g2.warns.push({ x: 100, y: 20, r: 60, t: 0, life: 1 });
	r.drawChatBubbles(ctx, g2, bb, t);
	assert.ok(alphas.includes(BUBBLE.ghost), 'ghost over the warning: ' + alphas.join(','));
	g2.warns.length = 0;

	// Off-screen author: the phrase rides on the author's edge arrow.
	g2.view.b = { p: [[2]], pMap: new Map([[2, [2]]]), e: [], it: [], mk: [] };
	g2.view.a = g2.view.b;
	Object.assign(r, { arrowBuf: [], allyArrows: [], itemArrows: [], bubbles: bb });
	r.toScreen = (x, y, o) => Object.assign(o, { x: 5000, y });
	r.onScreen = () => false;
	r.edgeArrow = (point, options) => options;
	g2.finale = () => null;
	let arrow;
	try { arrow = r.arrowList(g2, t).find((a) => a.kind === 'chat'); } catch (e) { arrow = { error: String(e) }; }
	assert.ok(arrow && !arrow.error, 'chat arrow: ' + JSON.stringify(arrow));
	assert.equal(arrow.icon, '💬');
	assert.ok(arrow.name.includes(': '), arrow.name);

	// «Пузыри чата» setting (wave 2): all / only shouts and choruses / off; hidden bubbles are silent and keep living.
	{
		let t = 500;
		const ev = [];
		const gs = new Game({ connected: true, send() {} });
		gs.me = 1;
		gs.begin({ players: [{ pid: 1, name: 'Один', hero: 'knight', x: 0, y: 0 }, { pid: 2, name: 'Два', hero: 'witch', x: 0, y: 0 }, { pid: 3, name: 'Три', hero: 'smith', x: 0, y: 0 }] });
		const bs = new ChatBubbles({ game: gs, clock: () => t, onEvent: (k, pid) => ev.push([k, pid]) });
		bs.setRoom('S');
		const say = (id, pid, text) => bs.receive({ code: 'S', m: { id, pid, name: 'x', text } });
		gs.setVisual({ numbers: 'all', effects: 'full', bubbles: 'shouts' });
		say(1, 2, 'иду к сундуку');
		say(2, 3, 'Держитесь!');
		assert.deepEqual(bs.live().map((b) => b.pid), [3], '«Кличи»: only the shout is shown');
		assert.deepEqual(ev, [['shout', 3]], '«Кличи»: the hidden bubble is silent');
		assert.equal(bs.teaser(2, 'Два'), null, 'hidden bubble: no edge teaser');
		assert.ok(bs.teaser(3, 'Три'), 'shown bubble keeps its edge teaser');
		gs.setVisual({ numbers: 'all', effects: 'full', bubbles: 'off' });
		assert.equal(bs.live().length, 0, '«Выкл»: nothing over heroes');
		say(3, 2, 'ещё');
		assert.equal(ev.length, 1, '«Выкл»: no sound');
		gs.setVisual({ numbers: 'all', effects: 'full', bubbles: 'all' });
		assert.deepEqual(bs.live().map((b) => b.pid).sort(), [2, 3], 'back to «Все»: what is still being said shows again');
	}

	// Wave 2b: bubbles near the own hero (screen centre) keep full alpha, a corner one fades by farFade.
	assert.equal(farness(640, 400, 1280, 800), 0);
	assert.equal(farness(640 + 200, 400, 1280, 800), 0, 'within the near zone');
	assert.equal(farness(0, 0, 1280, 800), 1);
	assert.ok(farness(1100, 400, 1280, 800) > 0 && farness(1100, 400, 1280, 800) < 1);
	assert.equal(farness(160, 284, 320, 568), 0, 'phone centre');
	const rsrc = fs.readFileSync(new URL('../public/js/render.js', import.meta.url), 'utf8');
	assert.match(rsrc, /b\.pid === game\.me \? 0 : farness\(/, 'the own bubble never fades');
	assert.match(rsrc, /\(1 - BUBBLE\.farFade \* p\.far\)/);

	// No markup sinks in the bubble code; bubbles are drawn after the world, in screen pixels.
	const src = fs.readFileSync(new URL('../public/js/chat-bubbles.js', import.meta.url), 'utf8');
	assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(src));
	const render = fs.readFileSync(new URL('../public/js/render.js', import.meta.url), 'utf8');
	const body = render.slice(render.indexOf('drawChatBubbles(ctx, game, bubbles, now) {'), render.indexOf('	// Screen boxes of the live attack warnings'));
	assert.ok(body.length > 100 && !/innerHTML/.test(body));
	assert.ok(render.indexOf('this.drawChatBubbles(ctx, game, bubbles, now)') > render.indexOf('ctx.setTransform(dpr, 0, 0, dpr, 0, 0);'), 'screen layer');
	console.log('Chat bubbles client: run-only live messages, no history replay, cut/wrap, replace, life, shout, chorus, crowd layout, dots, ghosts, teaser, text-only, steady frame: OK');
} finally {
	fs.rmSync(tmp, { recursive: true, force: true });
	for (const [k, d] of Object.entries(saved)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
}
