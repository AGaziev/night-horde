import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MARKS, MARK_INDEX, MARK_BY_CODE } from '../public/shared/marks.js';

// Team marks (#22) on the client: snapshot field, arena/arrow/minimap selection, HUD buttons, keys and taps.
// A tiny fake DOM records how text gets in: innerHTML is forbidden, names stay plain text.
class El {
	constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}; this.hidden = false; this.disabled = false; this.style = {}; this._text = ''; this.className = ''; this.dataset = {}; }
	set innerHTML(_) { throw new Error('innerHTML is not allowed for team marks'); }
	set textContent(v) { this._text = String(v); this.children = []; }
	get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
	append(...nodes) { this.children.push(...nodes); }
	appendChild(n) { this.children.push(n); return n; }
	setAttribute(k, v) { this.attrs[k] = String(v); }
	getAttribute(k) { return this.attrs[k] ?? null; }
	addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
	fire(type, ev = {}) { for (const fn of this.listeners[type] ?? []) fn({ preventDefault() {}, stopPropagation() {}, currentTarget: this, ...ev }); }
	blur() { this.blurred = true; }
}
const doc = { createElement: (tag) => new El(tag) };

const saved = {};
for (const k of ['addEventListener', 'document']) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
const listeners = {};
Object.defineProperty(globalThis, 'addEventListener', { configurable: true, writable: true, value: (type, fn) => { (listeners[type] ??= []).push(fn); } });
Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => null, querySelector: () => null } });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'marks-client-'));
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	const { Game } = await import(pathToFileURL(path.join(tmp, 'game.js')));
	const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
	const { Input } = await import(pathToFileURL(path.join(tmp, 'input.js')));
	const { TeamMarks } = await import(pathToFileURL(path.join(tmp, 'team-marks.js')));

	const sent = [];
	const net = { connected: true, send: (m) => sent.push(m) };
	const game = new Game(net); game.me = 1;
	const two = [{ pid: 1, name: 'Один', hero: 'knight', x: 0, y: 0 }, { pid: 2, name: '<img src=x onerror=alert(1)>', hero: 'witch', x: 0, y: 0 }];
	game.begin({ players: two });
	assert.equal(game.canMark(), true, 'co-op run');

	// Snapshot field and lifetime at the render clock.
	const help = MARK_INDEX.get('help');
	game.onSnapshot({ tm: 100, p: [], e: [], fx: [], mk: [[2, help, 300, -40, 104, 104]] });
	game.view.b = game.latest();
	assert.equal(game.liveMarks(101).length, 1);
	assert.deepEqual(game.liveMarks(101)[0], { pid: 2, kind: help, def: MARKS.list[help], x: 300, y: -40, until: 104, left: 3 });
	assert.equal(game.liveMarks(104.1).length, 0, 'expired mark is not drawn');
	assert.equal(game.markCooldown(), 0, 'a teammate mark does not lock own buttons');
	assert.deepEqual(game.takeMarkNews(), [], 'marks already live at the first snapshot are not announced');

	// Off-screen arrow names the command and the author; on screen there is no arrow.
	const renderer = Object.create(Renderer.prototype);
	Object.assign(renderer, { arrowBuf: [], allyArrows: [], itemArrows: [], tmp: {}, w: 800, h: 600, camX: 0, camY: 0 });
	renderer.toScreen = (x, y, o) => Object.assign(o, { x, y });
	renderer.edgeArrow = (point, options) => options;
	renderer.updateArrowBox = () => {};
	game.view.tm = 101;
	renderer.onScreen = () => false;
	const arrow = renderer.arrowList(game, 0).find((a) => a.kind === 'mark');
	assert.ok(arrow, 'off-screen mark gets an edge arrow');
	assert.equal(arrow.icon, MARKS.list[help].icon);
	assert.ok(arrow.name.startsWith(MARKS.list[help].short + ' · '), arrow.name);
	assert.ok(arrow.name.includes('<img'), 'author name passes as text; display.js writes it with textContent');
	renderer.onScreen = () => true;
	assert.equal(renderer.arrowList(game, 0).some((a) => a.kind === 'mark'), false);
	// Arena drawing (#157): no caption in the world — without the icon strip (no Image here) only the command symbol;
	// the author is named on the edge arrow. Under the attack warnings (drawn before drawWarns).
	const text = [];
	const ctx = new Proxy({}, { get: (_, key) => (key === 'fillText' || key === 'strokeText' ? (v) => text.push(v) : () => ({ addColorStop() {} })), set: () => true });
	renderer.drawMarks(ctx, game, 0);
	assert.ok(text.length > 0 && text.every((t) => t === MARKS.list[help].icon), text.join('|'));
	const src = fs.readFileSync(new URL('../public/js/render.js', import.meta.url), 'utf8');
	const body = src.slice(src.indexOf('\tdrawMarks(ctx, game, now) {'), src.indexOf('\tdrawEventGround('));
	assert.match(body, /ctx\.drawImage\(strip, cell \* 32, 0, 32, 32,/, 'with the strip: the 32 px cell of the command');
	assert.doesNotMatch(body, /shortName|meta\.name|def\.short/, 'no author or command words in the world');
	const order = fs.readFileSync(new URL('../public/js/render.js', import.meta.url), 'utf8');
	assert.ok(order.indexOf('this.drawMarks(ctx, game, now)') < order.indexOf('this.drawWarns(ctx, game, now)'), 'marks never cover attack warnings');

	// HUD: buttons built from MARKS with text only; tap and click send just the kind.
	const root = new El('div'), live = new El('div');
	const replies = [];
	const marks = new TeamMarks({ root, live, game, net, doc, onReply: (text) => { replies.push(text); return true; } });
	const kids = root.children.filter((b) => b.dataset.kind);
	const reply = root.children.find((b) => b.className.includes('hud-mark-reply'));
	assert.ok(reply && reply.hidden, 'the answer button waits for a teammate mark');
	assert.equal(kids.length, MARKS.list.length);
	kids.forEach((b, i) => {
		const m = MARKS.list[i];
		assert.equal(b.tagName, 'BUTTON');
		assert.equal(b.attrs.type, 'button');
		assert.equal(b.dataset.kind, m.id);
		assert.equal(b.attrs['aria-keyshortcuts'], m.key);
		assert.ok(b.attrs['aria-label'].includes(m.label));
		assert.ok(b.textContent.includes(m.short));
	});
	marks.update();
	assert.equal(root.hidden, false);
	assert.ok(kids.every((b) => !b.disabled));
	kids[help].fire('pointerdown', { pointerType: 'touch', button: 0 });
	assert.deepEqual(sent, [{ t: 'mark', kind: 'help' }], 'no coordinates leave the client');
	marks.update();
	assert.ok(kids.every((b) => b.disabled), 'buttons wait for the server answer');
	assert.equal(marks.send('here'), false, 'no second request while waiting');
	assert.equal(sent.length, 1);
	// Server confirms: cooldown from the own row; the label shows seconds left.
	game.onSnapshot({ tm: 101, p: [], e: [], fx: [], mk: [[2, help, 300, -40, 104, 104], [1, help, 0, 0, 105, 105]] });
	game.view.b = game.latest();
	assert.equal(game.markCooldown(), 4);
	marks.update();
	assert.ok(kids.every((b) => b.disabled));
	assert.match(kids[0].textContent, /4/);
	assert.deepEqual(game.takeMarkNews(), [], 'own marks are not announced');
	// A new teammate mark is announced as text (screen readers).
	game.onSnapshot({ tm: 102, p: [], e: [], fx: [], mk: [[2, MARK_INDEX.get('gather'), 300, -40, 106, 106], [1, help, 0, 0, 105, 105]] });
	marks.announce();
	assert.equal(live.textContent, `${two[1].name}: ${MARKS.list[MARK_INDEX.get('gather')].label}`);
	// #144 wave 2b: the answer to the fresh teammate mark — text only, the author's colour, once, then gone.
	game.view.b = game.latest();
	marks.update();
	assert.equal(reply.hidden, false, 'a fresh teammate mark: the answer shows');
	assert.ok(reply.textContent.startsWith(MARKS.list[MARK_INDEX.get('gather')].reply), reply.textContent);
	assert.equal(reply.style.borderColor, game.meta(2).color);
	assert.ok(reply.attrs['aria-label'].includes(two[1].name), 'the author name is plain text');
	assert.equal(reply.attrs['aria-keyshortcuts'], 'X');
	reply.fire('pointerdown', { pointerType: 'touch', button: 0 });
	assert.deepEqual(replies, ['Иду!'], 'the answer goes out through the chat');
	assert.ok(!sent.some((m) => m.t === 'chat'), 'TeamMarks itself sends no chat frame');
	marks.update();
	assert.equal(reply.hidden, true, 'answered once');
	assert.equal(marks.answer(), false, 'no second answer to the same mark');
	assert.deepEqual(MARKS.list.map((m) => m.reply), ['Иду!', 'Держись!', 'Иду!']);
	game.onSnapshot({ tm: 106, p: [], e: [], fx: [], mk: [] });
	game.view.b = game.latest();
	marks.update();
	assert.ok(kids.every((b) => !b.disabled), 'ready again after the cooldown');
	kids[0].fire('click', { detail: 0 });
	assert.deepEqual(sent.at(-1), { t: 'mark', kind: 'here' }, 'keyboard click (Enter/Space on the focused button)');
	assert.equal(kids[0].blurred, undefined, 'keyboard users keep focus on the button');
	game.onSnapshot({ tm: 120, p: [], e: [], fx: [], mk: [] });
	kids[2].fire('pointerdown', { pointerType: 'mouse', button: 0 });
	assert.deepEqual(sent.at(-1), { t: 'mark', kind: 'gather' });
	assert.equal(kids[2].blurred, true, 'a mouse click gives Space back to the dash');
	game.onSnapshot({ tm: 130, p: [], e: [], fx: [], mk: [] });
	net.connected = false;
	marks.update();
	assert.ok(kids.every((b) => b.disabled), 'disabled without connection');
	assert.equal(marks.send('here'), false);
	net.connected = true;

	// A new mark answers again; an expired one does not; a downed answerer gets nothing.
	game.onSnapshot({ tm: 140, p: [], e: [], fx: [], mk: [[2, help, 0, 0, 144, 144]] });
	game.view.b = game.latest();
	marks.update();
	assert.equal(reply.hidden, false);
	assert.ok(reply.textContent.startsWith('Держись!'));
	game.onSnapshot({ tm: 144.5, p: [], e: [], fx: [], mk: [] });
	game.view.b = game.latest();
	marks.update();
	assert.equal(reply.hidden, true, 'the mark expired: nothing to answer');
	assert.equal(marks.answer(), false);
	const fails = new TeamMarks({ root: new El('div'), live: new El('div'), game, net, doc, onReply: () => false });
	game.onSnapshot({ tm: 150, p: [], e: [], fx: [], mk: [[2, help, 0, 0, 154, 154]] });
	game.view.b = game.latest();
	assert.equal(fails.answer(), false, 'chat refused: the mark stays answerable');
	assert.ok(game.replyTarget(), 'still answerable');

	// Solo: no panel, nothing sent.
	game.begin({ players: [two[0]] });
	assert.equal(game.canMark(), false);
	marks.update();
	assert.equal(root.hidden, true);
	// #135 the Horde: heroes mark like in co-op (players of the start message are heroes only, the director is apart).
	game.begin({ players: two, ruleset: 'horde', directorPid: 3 });
	assert.equal(game.canMark(), true, 'Horde hero with a teammate marks');
	marks.update();
	assert.equal(root.hidden, false, 'Horde hero sees the panel');
	sent.length = 0;
	assert.equal(marks.send('help'), true);
	assert.deepEqual(sent.at(-1), { t: 'mark', kind: 'help' });
	game.onSnapshot({ tm: 200, p: [], e: [], fx: [], mk: [[2, help, 10, 20, 204, 204]] });
	game.view.b = game.latest();
	assert.equal(game.liveMarks(201).length, 1, 'Horde hero sees a teammate mark');
	game.begin({ players: [two[0]], ruleset: 'horde', directorPid: 3 });
	assert.equal(game.canMark(), false, 'a lone Horde hero has nobody to call');
	// The director neither marks nor draws marks, even if a row reached him.
	game.me = 3;
	game.begin({ players: two, ruleset: 'horde', directorPid: 3 });
	assert.equal(game.canMark(), false, 'director has no panel');
	marks.update();
	assert.equal(root.hidden, true);
	sent.length = 0;
	assert.equal(marks.send('here'), false);
	assert.equal(sent.length, 0);
	game.onSnapshot({ tm: 300, p: [], e: [], fx: [], mk: [[2, help, 10, 20, 304, 304]] });
	game.view.b = game.latest();
	assert.deepEqual(game.liveMarks(301), [], 'director draws no marks');
	assert.deepEqual(game.takeMarkNews(), [], 'director hears no marks');
	game.me = 1;
	game.stop();
	assert.equal(game.canMark(), false);

	// Keys Z / C / V: no repeat, not while typing (chat field), not outside the run.
	const surface = new El('canvas'), joy = new El('div'); joy.append(new El('div'));
	const input = new Input(surface, joy);
	const kinds = [];
	input.onMark = (k) => kinds.push(k);
	input.markKeys = MARK_BY_CODE;
	const key = (code, extra = {}) => { for (const fn of listeners.keydown) fn({ code, repeat: false, target: { tagName: 'CANVAS' }, preventDefault() {}, ...extra }); };
	key('KeyZ');
	assert.deepEqual(kinds, [], 'keys are off outside the run');
	input.enabled = true;
	for (const m of MARKS.list) key(m.code);
	assert.deepEqual(kinds, MARKS.list.map((m) => m.id));
	key('KeyZ', { repeat: true });
	key('KeyZ', { target: { tagName: 'INPUT' } });
	key('KeyZ', { ctrlKey: true });
	assert.equal(kinds.length, MARKS.list.length);
	const spectate = [];
	input.onSpectate = (d) => spectate.push(d);
	key('KeyQ'); key('KeyE');
	assert.deepEqual(spectate, [-1, 1], 'spectator keys Q/E are untouched');
	let back = 0;
	input.onReturnCamera = () => back++;
	key('KeyF');
	assert.equal(back, 1, '#129: F returns the camera to the own body');
	key('KeyF', { repeat: true });
	key('KeyF', { target: { tagName: 'INPUT' } });
	key('KeyF', { target: { tagName: 'TEXTAREA' } });
	key('KeyF', { ctrlKey: true }); key('KeyF', { metaKey: true }); key('KeyF', { altKey: true });
	assert.equal(back, 1, 'F ignores auto-repeat, text fields and Ctrl/Cmd/Alt+F');
	// #144 wave 2b: X answers a mark when there is one; otherwise it stays «skip» of an upgrade offer.
	let answers = 0, skips = 0, can = true;
	input.onReply = () => { if (!can) return false; answers++; return true; };
	input.onSkip = () => skips++;
	key('KeyX');
	assert.deepEqual([answers, skips], [1, 0], 'X answers the mark');
	key('KeyX', { repeat: true });
	key('KeyX', { target: { tagName: 'INPUT' } });
	assert.equal(answers, 1, 'no repeat, not while typing');
	can = false;
	skips = 0;
	key('KeyX');
	assert.deepEqual([answers, skips], [1, 1], 'nothing to answer: X skips as before');
	input.enabled = false; key('KeyF'); input.enabled = true;
	assert.equal(back, 1, 'F is off outside the run');
	assert.deepEqual(spectate, [-1, 1], 'F does not cycle allies');
	console.log('Team marks client: snapshot, lifetime, arrows, arena label, HUD buttons, tap/click/keys, cooldown, solo, Horde heroes yes / director no, text-only output: OK');
} finally {
	fs.rmSync(tmp, { recursive: true, force: true });
	for (const [k, d] of Object.entries(saved)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
}
