// #708: the panel of the sandbox and the marks of the squad. node server/sandbox-client-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Hub } from './game.js';
import { PROTO, clientProto } from './snapshot-codec.js';
import { VoiceQueue } from './voice-queue.js';
import { Speech } from '../public/js/speech.js';
import { readyCount, seatLabel, SANDBOX_LABEL } from '../public/shared/camp.js';
import { evolutionCards, evolutionPairs } from '../public/shared/evolutions.js';
import { common } from '../public/shared/arsenal.js';
import { MOVES, evolutionBriefs } from '../public/shared/card-brief.js';

registerHooks({ resolve: (id, context, next) => next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context) });

// Just enough of a page for the panel: children, text, classes, attributes and clicks.
class Node {
	constructor(tag = 'div') {
		Object.assign(this, { tag, children: [], dataset: {}, style: { setProperty() {} }, attrs: {}, on: {}, hidden: true, text: '', className: '' });
		const own = () => new Set(this.className.split(' ').filter(Boolean)), set = s => { this.className = [...s].join(' '); };
		this.classList = { add: c => set(own().add(c)), remove: c => { const s = own(); s.delete(c); set(s); }, contains: c => own().has(c), toggle: (c, on) => this.classList[on ? 'add' : 'remove'](c) };
	}
	append(...list) { this.children.push(...list); }
	replaceChildren(...list) { this.children = list; this.text = ''; }
	contains(n) { return n === this || this.children.some(c => c instanceof Node && c.contains(n)); }
	setAttribute(k, v) { this.attrs[k] = v; }
	addEventListener(k, fn) { this.on[k] = fn; }
	click(detail = 1) { this.blurred = false; this.on.click({ currentTarget: this, detail }); }
	blur() { this.blurred = true; }
	focus() { doc.activeElement = this; }
	get textContent() { return this.text + this.children.map(c => (c instanceof Node ? c.textContent : c)).join(' '); }
	set textContent(v) { this.text = v; this.children = []; }
}
const nodes = {}, doc = { activeElement: null, createElement: tag => new Node(tag), getElementById: id => (nodes[id] ??= new Node()) };
globalThis.document = doc;
const { setupSandbox } = await import('../public/js/sandbox.js');

function setup() {
	for (const id of Object.keys(nodes)) delete nodes[id];
	const sent = [], toasts = [], sounds = [], on = {}, hud = new Node();
	const box = setupSandbox({ net: { send: m => sent.push(m), on: (t, fn) => { on[t] = fn; } }, sound: { card: k => sounds.push(k) }, me: () => 2, hud,
		notify: t => toasts.push(t), doc, win: { performance, setInterval: () => 1, clearInterval() {} } });
	const lobby = (mine, extra = {}) => box.lobby({ host: 1, serverNow: 0, players: [{ pid: 1 }, { pid: 2, sandbox: mine || undefined }], ...extra });
	const [[first, then], [second]] = evolutionPairs('knight');
	return { box, sent, toasts, sounds, on, hud, lobby, first, then, second };
}

test('the panel names the movement and switches by keys and clicks', () => {
	const { box, sent, hud, first, then, second } = setup();
	assert.equal(box.active, false);
	box.open(first);
	assert.deepEqual(sent.pop(), { t: 'sandbox', op: 'open', evo: first, grow: false });
	box.begin({ sandbox: { evo: first, grow: false } });
	assert.ok(box.active && !nodes.sandbox.hidden && hud.classList.contains('in-sandbox'));
	const { children: rows } = nodes['sandbox-moves'];
	assert.equal(rows.length, 1);
	assert.ok(rows[0].textContent.includes(MOVES[evolutionBriefs[first][0]]) && rows[0].textContent.includes(evolutionBriefs[first][1]) && rows[0].textContent.includes(evolutionCards[first][2]));
	const tabs = nodes['sandbox-tabs'].children;
	assert.deepEqual(tabs.map(t => t.attrs['aria-pressed']), ['true', 'false', 'false']);

	assert.equal(box.key(0), true);
	assert.equal(sent.length, 0, 'the one on the meadow is not asked again');
	box.key(1);
	assert.deepEqual(sent.pop(), { t: 'sandbox', op: 'set', evo: second, grow: false });
	assert.equal(box.key(3), true);
	assert.deepEqual(sent.pop(), { t: 'sandbox', op: 'set', evo: first, grow: true });
	assert.equal(box.key('read'), false);
	tabs[1].click();
	assert.equal(sent.pop().evo, second);
	assert.ok(tabs[1].blurred, 'the next Space is the dash');
	tabs[1].click(0);
	assert.ok(!tabs[1].blurred, 'the keyboard stays on the button');

	box.begin({ sandbox: { evo: first, grow: true } });
	assert.deepEqual(nodes['sandbox-moves'].children.map(n => n.dataset.card), [first, then]);
});

test('a move that worked is praised once and aloud for a screen reader', () => {
	const { box, on, sounds, first, then } = setup();
	on.sandbox({ done: first });
	assert.equal(sounds.length, 0, 'nothing outside the sandbox');
	box.begin({ sandbox: { evo: first, grow: false } });
	on.sandbox({ done: first });
	assert.ok(nodes['sandbox-moves'].children[0].classList.contains('worked'));
	const live = nodes['sandbox-live'], said = [];
	assert.equal(live.textContent, evolutionCards[first][2] + '. Получилось!');
	assert.equal(sounds.length, 1);

	const text = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
	Object.defineProperty(live, 'textContent', { get() { return this.text; }, set(v) { said.push(v); text.set.call(this, v); } });
	box.begin({ sandbox: { evo: first, grow: true } });
	for (const li of nodes['sandbox-moves'].children) {
		const badge = li.children.find(n => n.className === 'sandbox-praise');
		assert.equal(badge.attrs['aria-hidden'], 'true', 'the hidden badge says nothing before the move');
	}
	assert.deepEqual(said, ['']);
	for (const done of [first, first, then, first, then]) on.sandbox({ done });
	assert.deepEqual(said.slice(1), [first, then].map(id => evolutionCards[id][2] + '. Получилось!'), 'each move is said once');
	assert.equal(sounds.length, 6, 'the flash and the sound are for every success');
});

test('news of the lobby keep the player on the meadow, a closed sandbox or a run takes him away', () => {
	const { box, sent, toasts, lobby, first } = setup();
	assert.equal(lobby(false), false);
	box.begin({ sandbox: { evo: first, grow: false } });
	assert.equal(lobby(true), true);
	assert.match(nodes['sandbox-squad'].textContent, /готовы 1 из 2/);
	assert.equal(lobby(true, { startsAt: 3000 }), true);
	assert.match(nodes['sandbox-squad'].textContent, /начнётся через 3 с/);

	box.leave();
	assert.deepEqual(sent.pop(), { t: 'sandbox', op: 'leave' });
	assert.equal(lobby(false), false);
	assert.deepEqual([box.active, nodes.sandbox.hidden, toasts.length], [false, true, 0]);

	box.begin({ sandbox: { evo: first, grow: false } });
	assert.equal(lobby(false), false);
	assert.equal(toasts.length, 1, 'closed by the room: the player is told why');

	box.begin({ sandbox: { evo: first, grow: false } });
	box.begin({});
	assert.deepEqual([box.active, nodes.sandbox.hidden, toasts.length], [false, true, 1]);
});

test('a new pair without a brief or a picture still opens: its name and what its card says', () => {
	const pairs = evolutionPairs('knight'), odd = ['newMove', 'newGrowth'];
	pairs.push(odd);
	for (const id of odd) evolutionCards[id] = common[id] = [1, 6, 'Новинка', 'Сделай так. И ещё так.', '', 'special', null, 'knight'];
	evolutionBriefs.newGrowth = ['jump', 'Прыгни'];
	try {
		const { box } = setup();
		box.begin({ sandbox: { evo: 'newMove', grow: true } });
		const [one, two] = nodes['sandbox-moves'].children;
		assert.ok(one.textContent.includes('Новинка') && one.textContent.includes('Сделай так.') && !one.textContent.includes('И ещё'));
		assert.ok(two.textContent.includes('Прыгни'));
		assert.ok(!/undefined|null/.test(nodes['sandbox-moves'].textContent + nodes['sandbox-tabs'].textContent + nodes['sandbox-grow'].textContent));
		assert.equal(nodes['sandbox-tabs'].children.length, 4);
	} finally {
		for (const id of odd) { delete evolutionCards[id]; delete common[id]; }
		delete evolutionBriefs.newGrowth;
		pairs.pop();
	}
});

test('the voices of the chat stay with a player on the meadow and turn spatial in the run', async () => {
	assert.match(readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8'), /new Speech\(sound, game, \(\) => sandbox\.speechScreen\(ui\.screen\)/);
	for (const sse of [false, true]) {
		const kind = sse ? 'SSE' : 'WS', { box, first } = setup();
		let screen = 'lobby', room = null, jobs = 0;
		const played = [], subs = [], conn = { sse, send: raw => { speech.packet(JSON.parse(raw)); } };
		const game = { me: 2, local: { x: 0, y: 0 }, playerPos: pid => (screen === 'game' && !box.active && pid === 1 ? { x: 900, y: 0 } : null) };
		const sound = { ready: () => true, spatial: (g, x) => ({ vol: .5, pan: Math.sign(x) }),
			playSpeech(pcm, pos, end) { played.push(pos); queueMicrotask(end); return { stop() {}, update() {}, append() {} }; } };
		const voices = new VoiceQueue(pid => (pid === 2 ? conn : null), () => { jobs++; });
		const speech = new Speech(sound, game, () => box.speechScreen(screen), () => {}, msg => {
			if (msg.done != null) return conn.voice?.pending.delete(msg.done);
			subs.push(msg.screen);
			voices.subscribe(conn, room, msg, 2);
		});
		// What main.js does with these messages, with a frame drawn after each of them.
		const hub = new Hub((pid, msg) => {
			if (pid !== 2) return;
			if (msg.t === 'chat' && msg.m) speech.receive(msg.m);
			if (msg.t === 'start') { box.begin(msg); screen = 'game'; }
			if (msg.t === 'lobby' && !box.lobby(msg)) screen = 'lobby';
			speech.update();
		}, { smithy: true, forgeItems: true, forgeLevels: true });
		hub.onChat = (r, m) => voices.accept(r, m);
		for (const pid of [1, 2]) { hub.addPlayer(pid, 'P' + pid, null); clientProto.set(pid, PROTO); }
		hub.handle(1, { t: 'create', mode: 'lunch', hero: 'witch' });
		room = hub.players.get(1).room;
		hub.handle(2, { t: 'join', code: room.code, hero: 'knight' });
		voices.status('ready');
		speech.connect('key', sse);
		speech.join(room.code);
		speech.enable(true);
		let n = 0;
		const say = async where => {
			const before = played.length, asked = jobs;
			hub.handle(1, { t: 'chat', text: 'У моста.', cid: `aaaaaaaa-${1000 + ++n}` });
			assert.equal(jobs, asked + 1, `${kind}, ${where}: the line is voiced for him`);
			await voices.result(Int16Array.of(1, 2));
			await null;
			assert.equal(played.length, before + 1, `${kind}, ${where}: he hears it`);
			return played.at(-1);
		};
		const flat = { vol: 1, pan: 0 };
		assert.deepEqual(await say('lobby'), flat);
		const { epoch } = speech;
		hub.handle(2, { t: 'sandbox', op: 'open', evo: first, grow: false });
		assert.ok(box.active && screen === 'game');
		assert.deepEqual(await say('meadow'), flat);
		hub.handle(2, { t: 'sandbox', op: 'leave' });
		assert.ok(!box.active && screen === 'lobby');
		assert.deepEqual(await say('lobby again'), flat);
		assert.equal(speech.epoch, epoch, kind + ': the subscription was never dropped');
		hub.handle(2, { t: 'sandbox', op: 'open', evo: first, grow: true });
		hub.handle(1, { t: 'start' });
		assert.ok(!box.active && screen === 'game' && room.state === 'play');
		assert.deepEqual(await say('run'), { vol: .5, pan: 1 }, 'from the side of the speaker');
		assert.deepEqual([...new Set(subs.filter(Boolean))], ['lobby', 'game']);
		speech.enable(false);
	}
});

test('the squad sees where he is and does not wait for him', () => {
	const away = { pid: 2, name: 'Pa', hero: 'witch', role: 'hero', ready: false, sandbox: true };
	assert.deepEqual(readyCount([away, { pid: 3, ready: false }]), { ready: 1, total: 2 });
	assert.ok(seatLabel(away).endsWith(SANDBOX_LABEL));
});
