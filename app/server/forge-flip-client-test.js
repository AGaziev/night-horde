import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { Room } from './game.js';
import { Net } from '../public/js/net.js';

// #81: actual Room messages -> the actual main.js handlers -> production UI. Only the DOM, clock and timers are adapted.
const gameSource = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const gameUrl = 'data:text/javascript;base64,' + Buffer.from(gameSource).toString('base64');
const uiSource = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href)
	.replace("import { drawHeroPreview } from './render.js';", '')
	.replace("import { sprites } from './sprites.js';", '')
	.replace("import { renderResults } from './results.js';", '')
	.replace("'./game.js'", JSON.stringify(gameUrl));
const mainSource = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const FLIP_MS = 280, READ_MS = 5000;
let forgeText; // the actual ui.js reforgeMessage, used by the main.js `reforge` handler

class Node {
	constructor(tag = 'div') {
		this.tagName = tag.toUpperCase(); this.children = []; this.parent = null; this.style = {}; this.hidden = true;
		this.classes = new Set(); this.attrs = {};
		const self = this;
		this.classList = {
			add: (c) => self.classes.add(c), remove: (c) => self.classes.delete(c),
			toggle: (c, on) => ((on ?? !self.classes.has(c)) ? self.classes.add(c) : self.classes.delete(c)),
			contains: (c) => self.classes.has(c),
		};
	}
	set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
	get className() { return [...this.classes].join(' '); }
	set textContent(v) { for (const c of this.children) c.parent = null; this.text = v; this.children = []; }
	get textContent() { return (this.text ?? '') + this.children.map((c) => c.textContent).join(' '); }
	appendChild(child) { child.parent?.children.splice(child.parent.children.indexOf(child), 1); child.parent = this; this.children.push(child); return child; }
	append(...nodes) { for (const n of nodes) this.appendChild(n); }
	remove() { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } }
	addEventListener() {}
	setAttribute(k, v) { this.attrs[k] = String(v); }
	removeAttribute(k) { delete this.attrs[k]; }
	contains(n) { for (; n; n = n.parent) if (n === this) return true; return false; }
	descendants() { return this.children.flatMap((c) => [c, ...c.descendants()]); }
	querySelectorAll(sel) {
		const tags = sel.split(',').map((s) => s.trim()).filter((s) => /^[a-z]+$/.test(s)).map((s) => s.toUpperCase());
		const classes = sel.split(/[\s,]+/).filter((s) => s.startsWith('.')).map((s) => s.slice(1));
		return this.descendants().filter((n) => tags.includes(n.tagName) || classes.some((c) => n.classes.has(c)));
	}
	focus() { globalThis.document.activeElement = this; }
}

function fixed(value, action) { const old = Math.random; Math.random = () => value; try { return action(); } finally { Math.random = old; } }

async function harness({ reduce = false } = {}) {
	const nodes = new Map(), node = (id) => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
	const saved = { document: globalThis.document, now: performance.now, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, matchMedia: globalThis.matchMedia };
	let clock = 0, timers = [];
	globalThis.document = { getElementById: node, createElement: (tag) => new Node(tag), querySelectorAll: () => [], activeElement: null, hidden: false };
	globalThis.matchMedia = (q) => ({ matches: reduce && q.includes('prefers-reduced-motion') });
	performance.now = () => clock;
	globalThis.setTimeout = (fn, ms) => { const t = { fn, at: clock + ms }; timers.push(t); return t; };
	globalThis.clearTimeout = (t) => { timers = timers.filter((x) => x !== t); };
	const { UI, reforgeMessage } = await import('data:text/javascript;base64,' + Buffer.from(uiSource).toString('base64'));
	forgeText = reforgeMessage;
	const { Game } = await import(gameUrl);
	const ui = Object.create(UI.prototype); ui.levelup = node('levelup'); ui.offerKey = ''; ui.revealTimers = [];
	node('levelup-continue').hidden = true;
	const toasts = []; ui.toast = (text) => { toasts.push(text); };
	const advance = (ms) => {
		const end = clock + ms;
		for (;;) {
			const due = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
			if (!due) break;
			clock = Math.max(clock, due.at); timers = timers.filter((x) => x !== due); due.fn();
		}
		clock = end;
	};
	const restore = () => {
		globalThis.document = saved.document; performance.now = saved.now; globalThis.matchMedia = saved.matchMedia;
		globalThis.setTimeout = saved.setTimeout; globalThis.clearTimeout = saved.clearTimeout;
	};
	return { ui, Game, node, box: node('levelup-cards'), cont: node('levelup-continue'), advance, toasts, restore };
}

// The actual main.js handlers (`lvl`, `reforge`, the card's close hook) and pick/reroll/skip/ban over a real Game.
function wire(ui, Game, r, sent, pid) {
	const outbox = [], game = new Game({ send: (msg) => outbox.push(msg) }); game.me = pid;
	if (!r.lateDrafts.has(pid)) {
		game.begin(r.startMsg());
		ui.screen = 'game';
	}
	const handlers = new Map();
	const net = { on: (name, fn) => handlers.set(name, fn), emit: (name, msg) => handlers.get(name)?.(msg) };
	const lvl = mainSource.match(/net\.on\('lvl', \(msg\) => \{[\s\S]*?\n\}\);/)?.[0];
	const reforge = mainSource.match(/net\.on\('reforge', \(msg\) => \{[\s\S]*?\n\}\);\n[\s\S]*?ui\.onForgeClose = [\s\S]*?\n\};/)?.[0];
	const actions = mainSource.slice(mainSource.indexOf('function pick(i, drop) {'), mainSource.indexOf('ui.onSkip = input.onSkip = skip;') + 'ui.onSkip = input.onSkip = skip;'.length);
	assert.ok(lvl && reforge && actions.includes('function reroll()'), 'actual main.js handlers found');
	const input = {}, sounds = [], sound = { card: (k) => sounds.push(k), legendary: () => sounds.push('legendary') };
	const paused = [];
	new Function('net', 'game', 'ui', 'sound', lvl)(net, game, ui, sound);
	new Function('net', 'game', 'ui', 'sound', 'togglePause', 'reforgeMessage', reforge)(net, game, ui, sound, (on) => paused.push(on), forgeText);
	new Function('game', 'ui', 'input', 'sound', actions)(game, ui, input, sound);
	let seen = 0;
	const deliver = () => {
		const fresh = sent.slice(seen).filter((x) => x.pid === pid).map((x) => x.msg);
		seen = sent.length;
		for (const msg of fresh) handlers.get(msg.t)?.(msg);
		return fresh;
	};
	return { game, input, outbox, deliver, sounds, paused, net };
}

const FORGE = { id: 'forge', kind: 'rare', name: 'Кузня удачи', icon: '⚒', desc: 'Легендарная перековка случайного предмета: оружию +2 уровня и +1 переброс, артефакту — легендарная прибавка', level: 0 };

// A coop room: the hero has an open offer whose second card is «Кузня удачи», one more offer waits in the queue.
function scene({ weapons = [['frost', 3]], passives = [], solo = false, queue = 1 } = {}) {
	const sent = [], r = new Room('FORGE-FLIP', (pid, msg) => sent.push({ pid, msg: structuredClone(msg) }));
	r.addPlayer(1, 'One', 'knight'); if (!solo) r.addPlayer(2, 'Two', 'witch'); r.start();
	const h = r.heroes.get(1);
	h.weapons = new Map(weapons.map(([id, lvl]) => [id, { lvl, t: 0 }]));
	h.passives = new Map(passives); h.pval = {};
	h.forgeUsed = true;
	r.recalcMods(h); r.updateCombos(h);
	const base = fixed(0.5, () => r.makeChoices(h));
	h.offer = [base[0], { ...FORGE }, base[1] ?? base[0]];
	r.sendOffer(h); h.queue = queue; r.updateFrozen();
	return { r, h, sent };
}

async function picked(opts = {}, harnessOpts = {}) {
	const env = await harness(harnessOpts);
	const s = scene(opts);
	const w = wire(env.ui, env.Game, s.r, s.sent, s.h.pid);
	w.deliver();
	w.r = s.r;
	assert.equal(w.game.offer.choices[1].id, 'forge');
	const card = env.box.children[1].children[0];
	return { ...env, ...s, ...w, card };
}

const offerMessages = (outbox) => outbox.filter((m) => ['pick', 'reroll', 'skip', 'ban'].includes(m.t));

test('#81: a weapon result flips the same card, holds 5 s, then the queued offer appears once', async () => {
	const { ui, box, cont, card, r, h, outbox, deliver, advance, toasts, sounds, restore } = await picked({ weapons: [['frost', 3]] });
	try {
		const rerolls = h.rerolls;
		ui.onPick(1); // a click on «Кузня удачи»
		assert.equal(outbox.at(-1).t, 'pick');
		assert.equal(ui.levelup.hidden, false, 'the panel stays open after the pick');
		assert.deepEqual(box.children.map((w) => w.children[0]), [card], 'only the same card is left');
		assert.equal(box.children[0].querySelectorAll('.card-ban').length, 0, 'no banish button on the held card');

		r.handle(h.pid, outbox.at(-1));
		const got = deliver();
		assert.deepEqual(got.map((m) => m.t).filter((t) => t === 'reforge' || t === 'lvl'), ['reforge', 'lvl'], 'the result comes before the next offer');
		assert.equal(h.weapons.get('frost').lvl, 5); assert.equal(h.rerolls, rerolls + 1);
		assert.deepEqual(toasts, [], 'no toast: the result is on the card');
		assert.ok(sounds.includes('legendary'));

		assert.equal(box.children[0].children[0], card, 'the same card turned over');
		assert.ok(box.children[0].classes.has('card-reveal'), 'it flips');
		const back = card.textContent;
		assert.match(back, /Иней/); assert.match(back, /3 → 5/); assert.match(back, /\+1 переброс/);
		// #142: the back reads as a legendary card — title, rarity label and frame, the gain in large print.
		assert.equal(document.getElementById('levelup-title-text').textContent, 'Легендарная перековка');
		assert.ok(ui.levelup.classes.has('forge-legend'), 'the panel title takes the legendary colour');
		assert.ok(card.classes.has('rar-legend') && card.classes.has('rar'), 'the legendary frame from RARITIES');
		assert.equal(card.querySelectorAll('.card-rarity')[0]?.textContent, 'Легендарная');
		assert.equal(card.querySelectorAll('.card-forge-gain')[0]?.textContent, '+2 уровня');
		assert.equal(box.children[0].attrs.role, 'status', 'the result is announced');
		assert.equal(cont.hidden, false); assert.equal(cont.disabled, true, '«Продолжить» waits until the back is readable');

		advance(FLIP_MS);
		assert.equal(cont.disabled, false); assert.equal(document.activeElement, cont, 'focus moves to «Продолжить»');
		advance(READ_MS - 1);
		assert.equal(ui.levelup.hidden, false, 'still readable at 4.999 s');
		assert.equal(box.children.length, 1, 'the next offer does not cover the result');
		advance(1);
		assert.equal(cont.hidden, true);
		assert.equal(ui.levelup.hidden, false, 'the queued offer is shown');
		assert.equal(box.children.length, h.offer.length);
		assert.ok(!box.children.some((w) => w.children[0] === card));
		const before = offerMessages(outbox).length;
		advance(10000);
		assert.equal(offerMessages(outbox).length, before, 'no second pick');
		assert.equal(h.weapons.get('frost').lvl, 5, 'the reward is applied once');
	} finally { restore(); }
});

test('#81: an artifact result names the level and the exact bonus', async () => {
	const { ui, card, r, h, outbox, deliver, restore } = await picked({ weapons: [['frost', 8]], passives: [['might', 2]] });
	try {
		h.weapons.get('frost').lvl = 99; // nothing to forge among weapons
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		const res = deliver().find((m) => m.t === 'reforge').result;
		assert.equal(res.kind, 'passive'); assert.equal(res.id, 'might');
		assert.equal(h.passives.get('might'), 3);
		assert.match(card.textContent, new RegExp(res.name)); assert.match(card.textContent, /2 → 3/);
		assert.ok(res.bonus && card.textContent.includes(res.bonus), `the bonus «${res.bonus}» is shown`);
	} finally { restore(); }
});

test('#81: «Продолжить» closes earlier, not before the back is readable', async () => {
	const { ui, box, cont, r, h, outbox, deliver, advance, restore } = await picked();
	try {
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		deliver();
		assert.equal(ui.closeForge(), false, 'a tap during the flip is ignored');
		assert.equal(box.children.length, 1);
		advance(FLIP_MS + 1000);
		assert.equal(ui.closeForge(), true, '«Продолжить» after 1.3 s');
		assert.equal(cont.hidden, true);
		assert.equal(box.children.length, h.offer.length, 'the queued offer at once');
		const n = offerMessages(outbox).length;
		advance(READ_MS);
		assert.equal(box.children.length, h.offer.length, 'the old timer does not close the new offer');
		assert.equal(ui.levelup.hidden, false);
		assert.equal(offerMessages(outbox).length, n);
	} finally { restore(); }
});

test('#81: with reduced motion the back is readable at once and still held 5 s', async () => {
	const { ui, cont, r, h, outbox, deliver, advance, box, restore } = await picked({}, { reduce: true });
	try {
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		deliver();
		assert.equal(cont.disabled, false, 'readable without the flip');
		assert.ok(!box.children[0].classes.has('card-reveal'), 'no flip animation');
		advance(READ_MS - 1);
		assert.equal(box.children.length, 1);
		advance(1);
		assert.equal(box.children.length, h.offer.length);
	} finally { restore(); }
});

test('#81: an empty result states the reason without an invented upgrade', async () => {
	const { ui, card, cont, advance, restore } = await picked();
	try {
		ui.onPick(1);
		assert.ok(ui.showForgeResult({ t: 'reforge', source: 'forge', result: null }));
		assert.match(card.textContent, /максимального уровня/);
		assert.doesNotMatch(card.textContent, /→|\+1/);
		advance(FLIP_MS);
		assert.equal(cont.disabled, false);
	} finally { restore(); }
});

test('#81: an outpost reforge keeps its toast and does not fill the waiting card', async () => {
	const { ui, card, net, toasts, restore } = await picked();
	try {
		ui.onPick(1);
		const front = card.textContent;
		net.emit('reforge', { t: 'reforge', source: 'outpost', result: { id: 'whip', kind: 'weapon', name: 'Кнут', from: 2, to: 3, bonus: '+1 переброс' } });
		assert.equal(toasts.length, 1);
		assert.equal(card.textContent, front, 'the card still waits for its own result');
		assert.ok(ui.forgeBusy());
	} finally { restore(); }
});

test('#81: an offer that comes instead of a result drops the waiting card', async () => {
	const { ui, box, h, r, deliver, toasts, restore } = await picked();
	try {
		ui.onPick(1);
		h.offerEpochRequired = true; r.sendOffer(h); // the server refused the pick and sent the current offer
		deliver();
		assert.equal(ui.forgeBusy(), false);
		assert.equal(ui.levelup.hidden, false);
		assert.equal(box.children.length, h.offer.length, 'the current offer is shown at once');
		assert.deepEqual(toasts, []);
	} finally { restore(); }
});

test('#81: digits, reroll, skip and banish do nothing while the card is held', async () => {
	const { ui, input, outbox, r, h, deliver, advance, restore } = await picked();
	try {
		ui.onPick(1);
		const n = offerMessages(outbox).length;
		for (const act of [() => ui.onPick(0), () => input.onDigit?.(0), () => ui.onReroll(), () => ui.onSkip(), () => input.onBan(), () => ui.onBan(0)]) act();
		r.handle(h.pid, outbox.at(-1));
		deliver();
		advance(FLIP_MS);
		for (const act of [() => ui.onPick(0), () => input.onDigit?.(0), () => ui.onReroll(), () => ui.onSkip(), () => input.onBan(), () => ui.onBan(0)]) act();
		assert.equal(offerMessages(outbox).length, n, 'nothing is sent while the result is on screen');
	} finally { restore(); }
});

test('#81: a reconnect resending the result does not restart the timer or repeat the sound', async () => {
	const { ui, box, r, h, outbox, deliver, advance, net, sounds, toasts, restore } = await picked();
	try {
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		deliver();
		advance(3000);
		const legendary = sounds.filter((s) => s === 'legendary').length;
		net.emit('reforge', structuredClone(h.lastReforge));
		assert.equal(sounds.filter((s) => s === 'legendary').length, legendary);
		assert.deepEqual(toasts, []);
		advance(FLIP_MS + READ_MS - 3000);
		assert.equal(box.children.length, h.offer.length, 'closed on the original schedule');
	} finally { restore(); }
});

test('#81: leaving the offer (run over) drops the card without showing the queued offer', async () => {
	const { ui, box, r, h, outbox, deliver, advance, restore } = await picked();
	try {
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		deliver();
		ui.hideOffer();
		assert.equal(ui.forgeBusy(), false);
		advance(READ_MS * 2);
		assert.equal(ui.levelup.hidden, true);
		assert.equal(box.children.length, 1);
	} finally { restore(); }
});

// The actual main.js pause wiring: togglePause, ⏸, Esc/Enter, visibilitychange and the `pause` handler, sent to the Room.
function wirePause(env, w, sandbox = { active: false }) {
	const { ui } = env, { game, r, deliver, net } = w, pid = 1;
	const pauseHandler = mainSource.match(/net\.on\('pause', \(msg\) => \{[\s\S]*?\n\}\);/)?.[0];
	const controls = mainSource.slice(mainSource.indexOf('function togglePause('), mainSource.indexOf("\nnet.on('s', "));
	assert.ok(pauseHandler && controls.includes("addEventListener('visibilitychange'"), 'actual main.js pause controls found');
	const listeners = {}, doc = { hidden: false, activeElement: null, addEventListener: (k, fn) => { listeners[k] = fn; } };
	const nodes = {}, $ = (id) => (nodes[id] ??= { hidden: true, contains: () => false, addEventListener: (k, fn) => { nodes[id][k] = fn; }, blur() {} });
	const sentPause = [];
	net.send = (msg) => { sentPause.push(msg); r.handle(pid, msg); deliver(); };
	ui.showPause = (on) => { ui.pauseShown = on; };
	const input = { setEnabled() {} };
	const chat = { isOpen: () => false, close() {} }; // #13: the room chat is closed in these scenarios
	new Function('net', 'game', 'ui', 'input', 'HORDE_RULESET', '$', 'addEventListener', 'document', 'toggleSoundPanel', 'chat', 'sandbox', 'bossPick', pauseHandler + '\n' + controls)(
		net, game, ui, input, 'horde', $, (k, fn) => { listeners['win:' + k] = fn; }, doc, () => {}, chat, sandbox, { menu() {} });
	const key = (code) => listeners['win:keydown']({ code, repeat: false, preventDefault() {} });
	return { pauseButton: () => nodes['hud-pause'].click({ currentTarget: { blur() {} } }), key, doc,
		visibility: (hidden) => { doc.hidden = hidden; listeners.visibilitychange(); }, sentPause };
}

test('#708: the sandbox has no pause, Esc leads back to the lobby', async () => {
	const env = await picked({ solo: true, queue: 0 });
	try {
		let left = 0;
		const p = wirePause(env, env, { active: true, leave: () => left++ });
		p.key('Escape');
		p.visibility(true);
		p.pauseButton();
		assert.deepEqual([left, p.sentPause.length], [1, 0]);
	} finally { env.restore(); }
});
const backShown = (box) => box.children.length === 1 && box.children[0].children[0].classes.has('card-back');

test('#81: ⏸ pauses a solo run at once while only the result is open; the back and its time are kept', async () => {
	const env = await picked({ solo: true, queue: 0 });
	const { ui, box, r, h, outbox, deliver, advance, game, restore } = env;
	try {
		const p = wirePause(env, env);
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		r.updateFrozen(); // the next server tick
		deliver();
		assert.equal(r.frozen, false, 'no next offer: the server runs the solo run again');
		advance(FLIP_MS + 1000);
		p.pauseButton();
		assert.deepEqual(p.sentPause.at(-1), { t: 'pause', v: true }, '⏸ is not ignored');
		assert.equal(r.frozen, true); assert.equal(r.paused, true);
		assert.equal(game.menuPause, true); assert.equal(ui.pauseShown, true);
		advance(20000);
		assert.ok(backShown(box), 'the result waits under the pause menu');
		p.key('Enter');
		assert.ok(backShown(box), 'Enter on the pause menu does not close the result');
		p.key('Escape');
		assert.equal(game.menuPause, false, 'Esc resumes the run first'); assert.equal(r.frozen, false);
		assert.ok(backShown(box), 'the result is still there after the pause');
		advance(READ_MS - 1000 - 1);
		assert.ok(backShown(box), 'the paused time is not counted');
		advance(1);
		assert.equal(ui.levelup.hidden, true, 'closed after 5 s of reading in total');
	} finally { restore(); }
});

test('#81: a solo tab going to the background pauses at once while the result is open', async () => {
	const env = await picked({ solo: true, queue: 0 });
	const { ui, box, r, h, outbox, deliver, advance, game, restore } = env;
	try {
		const p = wirePause(env, env);
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		r.updateFrozen(); // the next server tick
		deliver();
		advance(FLIP_MS);
		p.visibility(true);
		assert.equal(r.frozen, true); assert.equal(game.menuPause, true);
		advance(60000);
		p.visibility(false);
		assert.ok(backShown(box), 'the result is still readable on return');
		p.pauseButton(); // ⏸ while paused stays paused
		assert.equal(game.menuPause, true);
	} finally { restore(); }
});

test('#81: with an offer waiting behind the result the run stays held by it, and the offer appears after it', async () => {
	const env = await picked({ solo: true, queue: 1 });
	const { ui, box, r, h, outbox, deliver, advance, game, restore } = env;
	try {
		const p = wirePause(env, env);
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		r.updateFrozen(); // the next server tick
		deliver();
		assert.equal(r.frozen, true, 'the next offer holds the solo run');
		advance(FLIP_MS);
		p.pauseButton(); p.visibility(true); p.visibility(false);
		assert.deepEqual(p.sentPause, [], 'the waiting offer already holds the run, as before');
		assert.equal(r.paused, false); assert.equal(game.menuPause, false);
		assert.ok(backShown(box));
		advance(READ_MS);
		assert.equal(box.children.length, h.offer.length, 'the queued offer is shown');
		assert.equal(r.frozen, true, 'the offer holds the run again');
	} finally { restore(); }
});

test('#81: in coop ⏸ and a background tab do not pause while the result is open', async () => {
	const env = await picked({ queue: 0 });
	const { ui, box, r, h, outbox, deliver, advance, game, restore } = env;
	try {
		const p = wirePause(env, env);
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		r.updateFrozen(); // the next server tick
		deliver();
		advance(FLIP_MS);
		p.pauseButton(); p.visibility(true);
		assert.deepEqual(p.sentPause, []);
		assert.equal(r.frozen, false); assert.equal(game.menuPause, false);
		p.visibility(false);
		advance(READ_MS);
		assert.equal(ui.levelup.hidden, true, 'the result closes on its own time');
	} finally { restore(); }
});

test('#81: a pause during the flip keeps the rest of the flip and the full reading time', async () => {
	const env = await picked({ solo: true, queue: 0 });
	const { ui, box, cont, r, h, outbox, deliver, advance, game, restore } = env;
	try {
		const p = wirePause(env, env);
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		r.updateFrozen();
		deliver();
		advance(100);
		p.pauseButton();
		assert.equal(game.menuPause, true);
		advance(10000);
		ui.forgeTick(); // the tab came back
		assert.equal(cont.disabled, true, 'still flipping');
		assert.ok(backShown(box));
		p.key('Escape');
		advance(FLIP_MS - 100);
		assert.equal(cont.disabled, false, 'readable after the rest of the flip');
		advance(READ_MS - 1);
		assert.ok(backShown(box));
		advance(1);
		assert.equal(ui.levelup.hidden, true);
	} finally { restore(); }
});

// CEO repro: the tab goes to the background between the pick and the server's `pause:false`, and the other way round.
for (const order of ['hidden, then pause:false', 'pause:false, then hidden']) {
	test(`#81: a solo tab hidden around the result (${order}) pauses and keeps the result`, async () => {
		const env = await picked({ solo: true, queue: 0 });
		const { ui, box, r, h, outbox, deliver, advance, game, restore } = env;
		try {
			const p = wirePause(env, env);
			ui.onPick(1);
			r.handle(h.pid, outbox.at(-1));
			deliver(); // reforge and the closed lvl; the server unfreezes on its next tick
			assert.equal(game.frozen, true);
			if (order.startsWith('hidden')) {
				p.visibility(true);
				r.updateFrozen(); deliver(); // pause:false reaches the hidden tab
			} else {
				r.updateFrozen(); deliver();
				assert.equal(game.frozen, false);
				p.visibility(true);
			}
			assert.equal(p.sentPause.filter((m) => m.v === true).length, 1, 'one pause command');
			assert.equal(r.frozen, true); assert.equal(r.paused, true); assert.equal(game.menuPause, true);
			const time = r.time;
			for (let i = 0; i < 60; i++) r.step(1 / 30);
			assert.equal(r.time, time, 'the hidden solo run stands');
			advance(60000);
			p.visibility(false);
			assert.ok(backShown(box), 'the result is still there to read');
			p.key('Escape');
			assert.equal(game.menuPause, false);
			advance(FLIP_MS + READ_MS);
			assert.equal(ui.levelup.hidden, true);
		} finally { restore(); }
	});
}

// #9: a latecomer can meet «Кузня удачи» among its catch-up cards. The draft screen runs the same handlers before the
// run starts for it (no `game.running`): the result turns the card over and the next catch-up offer follows it.
test('#9: «Кузня удачи» on the catch-up draft flips its card and does not block the next pick', async () => {
	const env = await harness();
	const { ui, box, advance, restore } = env;
	try {
		const sent = [], r = new Room('FORGE-LATE', (pid, msg) => sent.push({ pid, msg: structuredClone(msg) }));
		r.addPlayer(1, 'One', 'knight'); r.addPlayer(2, 'Two', 'witch'); r.start();
		r.time = 120;
		for (const o of r.heroes.values()) o.level = 6;
		assert.equal(r.beginLateJoin(3, 'Three', 'knight'), null);
		const h = r.lateDrafts.get(3);
		assert.equal(h.level, 4); assert.equal(h.queue, 2);
		h.forgeUsed = true;
		const base = h.offer;
		h.offer = [base[0], { ...FORGE }, base[1] ?? base[0]];
		r.sendOffer(h);

		const outbox = [], game = new env.Game({ send: (msg) => outbox.push(msg) }); game.me = 3;
		ui.screen = 'late';
		ui.lateLevel = h.level;
		ui.focusScreen = () => {};
		const handlers = new Map(), net = { on: (name, fn) => handlers.set(name, fn), emit: (name, msg) => handlers.get(name)?.(msg) };
		const lvl = mainSource.match(/net\.on\('lvl', \(msg\) => \{[\s\S]*?\n\}\);/)?.[0];
		const reforge = mainSource.match(/net\.on\('reforge', \(msg\) => \{[\s\S]*?\n\}\);\n[\s\S]*?ui\.onForgeClose = [\s\S]*?\n\};/)?.[0];
		const actions = mainSource.slice(mainSource.indexOf('function pick(i, drop) {'), mainSource.indexOf('ui.onSkip = input.onSkip = skip;') + 'ui.onSkip = input.onSkip = skip;'.length);
		const sound = { card() {}, legendary() {} };
		new Function('net', 'game', 'ui', 'sound', lvl)(net, game, ui, sound);
		new Function('net', 'game', 'ui', 'sound', 'togglePause', reforge)(net, game, ui, sound, () => {});
		new Function('game', 'ui', 'input', 'sound', actions)(game, ui, {}, sound);
		let seen = 0;
		const deliver = () => { const fresh = sent.slice(seen).filter((x) => x.pid === 3).map((x) => x.msg); seen = sent.length; for (const m of fresh) handlers.get(m.t)?.(m); return fresh; };

		deliver();
		assert.equal(game.running, false, 'the run has not started for the latecomer');
		assert.equal(game.offer.choices[1].id, 'forge');
		const card = box.children[1].children[0];
		ui.onPick(1);
		r.handle(3, outbox.at(-1));
		const got = deliver().map((m) => m.t).filter((t) => t === 'reforge' || t === 'lvl');
		assert.deepEqual(got, ['reforge', 'lvl'], 'the result comes before the next catch-up offer');
		assert.equal(box.children[0].children[0], card, 'the same card turned over on the draft screen');
		assert.ok(card.classes.has('card-back'), 'the result is shown, not swallowed');
		assert.equal(box.children.length, 1, 'the next offer waits behind the result');

		advance(FLIP_MS + READ_MS);
		assert.equal(ui.forgeBusy(), false);
		assert.equal(box.children.length, h.offer.length, 'the next catch-up offer is shown');
		assert.match(env.node('late-info').text ?? env.node('late-info').textContent, /осталось выбрать: 2/);
		const before = outbox.length;
		ui.onPick(0);
		assert.equal(outbox.length, before + 1, 'the next card can be taken');
		assert.equal(outbox.at(-1).t, 'pick');
	} finally { restore(); }
});

// #225: a hero who falls with the result on screen keeps it: its reading time stands until the lift.
test('#225: down with the result open — the reading time stands, after the lift it closes and the queue opens once', async () => {
	const { ui, box, cont, card, r, h, outbox, deliver, advance, restore } = await picked();
	try {
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		deliver();
		advance(FLIP_MS + 1000);
		ui.syncOfferDowned(true, 0);
		advance(READ_MS * 3);
		assert.equal(box.children[0].children[0], card, 'the result waits for the lift');
		ui.syncOfferDowned(false, 0);
		advance(READ_MS - 1000 - 1);
		assert.equal(box.children[0].children[0], card, 'the rest of the reading time after the lift');
		advance(1);
		assert.equal(cont.hidden, true);
		assert.equal(ui.levelup.hidden, false, 'the queued offer is shown');
		const before = offerMessages(outbox).length;
		advance(10000);
		assert.equal(offerMessages(outbox).length, before, 'no second pick');
	} finally { restore(); }
});

// #225: the run ends while the hero is down with the result open; the down pause must not outlive that result.
test('#225: a run that ends before the lift leaves no pause: the next result flips, closes and opens the queue once', async () => {
	const env = await picked();
	const { ui, box, cont, r, h, outbox, deliver, advance, restore } = env;
	try {
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		deliver();
		ui.syncOfferDowned(true, 0);
		ui.hideOffer(); // run over, then leave
		assert.equal(ui.forgeBusy(), false);
		// The next coop run on the same page: the first HUD row shows the hero alive.
		const s = scene();
		const w = wire(ui, env.Game, s.r, s.sent, s.h.pid);
		ui.syncOfferDowned(false, 0);
		w.deliver();
		const card = box.children[1].children[0];
		ui.onPick(1);
		s.r.handle(s.h.pid, w.outbox.at(-1));
		w.deliver();
		assert.equal(box.children[0].children[0], card, 'the same card turned over');
		assert.ok(box.children[0].classes.has('card-reveal'), 'it flips');
		advance(FLIP_MS);
		assert.equal(cont.disabled, false, '«Продолжить» is available');
		assert.equal(ui.closeForge(), true, 'Enter / «Продолжить» closes it');
		assert.equal(cont.hidden, true);
		assert.equal(ui.levelup.hidden, false, 'the queued offer is shown');
		assert.equal(box.children.length, s.h.offer.length);
		const before = offerMessages(w.outbox).length;
		advance(READ_MS * 3);
		assert.equal(offerMessages(w.outbox).length, before, 'no second pick');
		assert.equal(box.children.length, s.h.offer.length, 'the queue opened once');
	} finally { restore(); }
});

// #93: A and B have identical cards and upgrade the same item. Only the server knows whether B arrived.
function chooseSecondForge({ ui, game, box, r, h, net, outbox, deliver, advance }, queue) {
	net.on('start', msg => game.begin(msg));
	const cards = h.offer;
	ui.onPick(1);
	r.handle(h.pid, outbox.at(-1)); deliver();
	advance(FLIP_MS);
	assert.match(box.textContent, /1 → 3/);
	assert.ok(ui.closeForge());
	h.offer = structuredClone(cards); h.queue = queue;
	r.sendOffer(h); deliver();
	const epoch = game.offer.offerEpoch;
	assert.notEqual(epoch, outbox.at(-1).offerEpoch);
	ui.onPick(1);
	assert.equal(outbox.at(-1).offerEpoch, epoch);
	return epoch;
}

for (const [loss, event] of [['pick'], ['reply'], ['reply', 'caravan'], ['reply', 'outposts']]) {
	test(`#93: reconnect after lost ${loss} on the second forge${event ? ' followed by ' + event : ''}`, async () => {
		const env = await picked({ weapons: [['frost', 1]], queue: 0 });
		const { ui, game, box, r, h, sent, outbox, deliver, advance, sounds, toasts, restore } = env;
		try {
			const log = r.runLog.p.get(h.pid).reforges;
			const inventory = () => structuredClone({ levels: [...h.weapons].map(([id, w]) => [id, w.lvl]), rerolls: h.rerolls, log });
			const reconnect = () => { r.resync(h.pid); deliver(); };
			const pick = () => fixed(0.5, () => r.handle(h.pid, outbox.at(-1)));
			const rolls = h.rerolls;
			const b = chooseSecondForge(env, 1);
			const before = inventory();
			sounds.length = 0;
			if (loss === 'pick') {
				reconnect();
				assert.equal(ui.forgeBusy(), false, 'B must be available immediately, without flipping to A');
				assert.equal(game.offer.offerEpoch, b);
				assert.deepEqual(inventory(), before);
				assert.deepEqual(sounds, []); assert.deepEqual(toasts, []);
				ui.onPick(1);
				assert.equal(outbox.at(-1).offerEpoch, b);
				pick(); deliver();
			} else {
				const from = sent.length;
				pick();
				if (event) {
					h.weapons.set('whip', { lvl: 1, t: 0 });
					fixed(0.5, () => r.legendaryReforge(h, event));
				}
				sent.splice(from); // lose all replies until the new connection
				reconnect();
			}
			assert.ok(backShown(box), 'the accepted B must turn over before the queued offer');
			assert.match(box.textContent, /Иней.*3 → 5/);
			assert.equal(h.weapons.get('frost').lvl, 5);
			assert.equal(h.rerolls, rolls + (event ? 3 : 2));
			assert.deepEqual(log.filter(x => x.source === 'forge').map(x => [x.from, x.to]), [[1, 3], [3, 5]]);
			if (event) {
				assert.equal(h.weapons.get('whip').lvl, 3);
				assert.equal(log.at(-1).source, event);
				assert.match(toasts[0], /1 → 3/);
			} else assert.deepEqual(toasts, []);
			const after = inventory(), queue = h.offerEpoch, back = box.children[0];
			assert.notEqual(queue, b);
			assert.equal(game.offer, null);
			advance(FLIP_MS + 100);
			reconnect();
			assert.equal(box.children[0], back);
			assert.equal(game.offer, null);
			advance(READ_MS - 100);
			assert.equal(game.offer?.offerEpoch, queue);
			const next = box.children[0];
			reconnect(); advance(READ_MS * 2);
			assert.equal(box.children[0], next, 'the queued offer was drawn only once');
			assert.equal(game.offer.offerEpoch, queue);
			assert.deepEqual(inventory(), after);
			assert.equal(sounds.filter(x => x === 'legendary').length, event ? 2 : 1);
			assert.equal(toasts.length, event ? 1 : 0);
		} finally { restore(); }
	});
}

for (const source of ['caravan', 'outposts']) {
	test(`#93: ${source} during an unaccepted pick keeps its toast and never flips B`, async () => {
		const env = await picked({ weapons: [['frost', 1]], queue: 0 });
		const { ui, game, box, r, h, outbox, deliver, sounds, toasts, restore } = env;
		try {
			chooseSecondForge(env, 0);
			const stale = outbox.at(-1);
			// A reward replaces the now impossible Иней upgrade before the server sees the pick.
			fixed(0.5, () => r.legendaryReforge(h, source));
			assert.notEqual(h.offerEpoch, stale.offerEpoch);
			r.handle(h.pid, stale);
			deliver();
			assert.equal(game.offer.offerEpoch, h.offerEpoch);
			assert.equal(ui.forgeBusy(), false);
			assert.equal(backShown(box), false);
			assert.match(toasts[0], /Иней 3 → 5/);
			r.resync(h.pid); deliver();
			assert.equal(toasts.length, 1);
			assert.equal(sounds.filter(x => x === 'legendary').length, 2);
			assert.deepEqual(r.runLog.p.get(h.pid).reforges.map(x => x.source), ['forge', source]);
		} finally { restore(); }
	});
}

function useTabStorage(t) {
	const saved = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage'), tab = new Map();
	Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
		getItem: key => tab.get(key) ?? null, setItem: (key, value) => tab.set(key, String(value)),
		removeItem: key => tab.delete(key),
	} });
	t.after(() => {
		if (saved) Object.defineProperty(globalThis, 'sessionStorage', saved);
		else delete globalThis.sessionStorage;
	});
}

// #93 / PR #631: F5 keeps sessionStorage, but neither the held card nor Game survives the reload.
for (const scenario of ['lost pick', 'lost reply', 'lost reply + caravan', 'lost reply + outposts', 'already shown']) {
	test(`#93: reload the tab after the second forge (${scenario})`, async t => {
		useTabStorage(t);
		let env;
		try {
			env = await picked({ weapons: [['frost', 1]], queue: 0 });
			const { r, h, sent, outbox, deliver } = env;
			const b = chooseSecondForge(env, 1);
			const event = scenario.split(' + ')[1];
			if (scenario !== 'lost pick') {
				fixed(0.5, () => r.handle(h.pid, outbox.at(-1)));
				if (event) {
					h.weapons.set('whip', { lvl: 1, t: 0 });
					fixed(0.5, () => r.legendaryReforge(h, event));
				}
				if (scenario === 'already shown') deliver();
			}
			const inventory = () => structuredClone([h.weapons, h.rerolls, r.runLog.p.get(h.pid).reforges, h.offer, h.queue]);
			const before = inventory();
			for (let reload = 0; reload < 2; reload++) {
				env.restore();
				sent.length = 0;
				env = await harness();
				const w = wire(env.ui, env.Game, r, sent, h.pid);
				w.net.on('start', msg => w.game.begin(msg));
				const reconnect = () => { r.resync(h.pid); w.deliver(); };
				reconnect();
				const first = env.box.children[0];
				assert.ok(first && !env.ui.forgeBusy());
				assert.equal(w.game.offer.offerEpoch, scenario === 'lost pick' ? b : h.offerEpoch);
				const unseen = !reload && scenario.startsWith('lost reply');
				if (unseen) assert.match(env.toasts[0] ?? '', /Иней 3 → 5/);
				if (unseen && event) assert.match(env.toasts[1], /Клинок 1 → 3/);
				reconnect();
				assert.equal(env.box.children[0], first);
				assert.equal(env.toasts.length, unseen ? (event ? 2 : 1) : 0);
				assert.equal(w.sounds.filter(x => x === 'legendary').length, env.toasts.length);
				assert.deepEqual(inventory(), before);
			}
		} finally {
			env?.restore();
		}
	});
}

for (const source of ['caravan', 'outposts']) {
	test(`#636: два героя в одной вкладке помнят свою Кузню и награду ${source}`, async t => {
		useTabStorage(t);
		const { r, sent } = scene({ weapons: [['frost', 1]], queue: 0 });
		const heroes = [...r.heroes.values()];
		for (const h of heroes) {
			h.offer = null;
			r.legendaryReforge(h, 'forge');
		}
		const inventory = () => structuredClone(heroes.map(h => [h.weapons, h.rerolls, r.runLog.p.get(h.pid).reforges]));
		let before = inventory();
		let env, client;
		async function reload(pid) {
			env?.restore();
			env = await harness();
			client = wire(env.ui, env.Game, r, sent, pid);
			client.net.on('start', msg => client.game.begin(msg));
		}
		function reconnect(h, expected) {
			sent.length = 0;
			client.game.me = h.pid; // welcome перед resync
			r.resync(h.pid);
			for (const { pid, msg } of sent) if (pid === h.pid) client.net.emit(msg.t, msg);
			assert.deepEqual(env.toasts.splice(0), expected);
			assert.deepEqual(client.sounds.splice(0), expected.map(() => 'legendary'));
			assert.deepEqual(inventory(), before);
		}
		try {
			await reload(heroes[0].pid);
			for (const h of heroes) reconnect(h, [forgeText(h.lastForge)]);
			for (const h of heroes) {
				r.legendaryReforge(h, source);
				before = inventory();
				reconnect(h, [forgeText(h.lastReforge)]);
				await reload(h.pid);
				reconnect(h, []);
			}
			// Вернуться к каждому герою в той же вкладке после просмотра обеих наград.
			for (const h of heroes) reconnect(h, []);
		} finally { env?.restore(); }
	});
}

// Доставляем welcome в настоящем обработчике. Комната уже открыта, меню и чат здесь не участвуют.
function wireWelcome({ game, ui, net }) {
	const begin = mainSource.indexOf('\n', mainSource.indexOf("net.on('ping'"));
	const handler = mainSource.slice(begin, mainSource.indexOf("\n});", begin) + 4);
	const noop = () => {};
	const deps = { game, ui, net, state: {}, $: () => ({}), speech: { connect: noop },
		chat: { setMe: noop, join: noop }, chatBubbles: { setRoom: noop }, store: { get: () => null } };
	new Function(...Object.keys(deps), handler)(...Object.values(deps));
	net.on('start', msg => game.begin(msg));
}

test('#636: смена игрока при открытой карточке Кузни', async t => {
	useTabStorage(t);
	const env = await picked({ queue: 1 });
	const { ui, h, r, net, outbox, deliver, sent, sounds, toasts, advance } = env;
	try {
		wireWelcome(env);
		ui.onPick(1);
		r.handle(h.pid, outbox.at(-1));
		deliver();
		assert.ok(ui.forge.shown && ui.forge.queued);
		net.emit('welcome', { pid: h.pid, room: r.code });
		assert.ok(ui.forge.shown, 'при возврате того же игрока карточка остаётся');
		const second = r.heroes.get(2);
		r.legendaryReforge(second, 'forge');
		assert.equal(h.lastForge.eventId, second.lastForge.eventId);
		sounds.length = 0;
		net.emit('welcome', { pid: second.pid, room: r.code });
		sent.length = 0;
		r.resync(second.pid);
		for (const { pid, msg } of sent) if (pid === second.pid) net.emit(msg.t, msg);
		net.emit('reforge', second.lastForge);
		assert.deepEqual(toasts, [forgeText(second.lastForge)]);
		assert.deepEqual(sounds, ['legendary']);
		advance(FLIP_MS + READ_MS);
		assert.equal(ui.forgeBusy(), false);
		assert.ok(ui.levelup.hidden && !env.game.offer, 'старый таймер и очередь больше не действуют');
	} finally { env.restore(); }
});

for (const same of [true, false]) {
	test(`#636: отметки старой вкладки после F5, сессия ${same ? 'сохранилась' : 'сменилась'}`, async t => {
		useTabStorage(t);
		const { r, h, sent } = scene({ weapons: [['frost', 1]], queue: 0 });
		const other = r.heroes.get(2);
		for (const hero of [h, other]) {
			hero.offer = null;
			r.legendaryReforge(hero, 'forge');
			r.legendaryReforge(hero, 'caravan');
		}
		// Формат sessionStorage версии, в которой просмотрели обе награды.
		sessionStorage.setItem('nh.lastForge', h.lastForge.eventId);
		sessionStorage.setItem('nh.lastReforgeEvent', h.lastReforge.eventId);
		const env = await harness();
		try {
			const c = wire(env.ui, env.Game, r, sent, h.pid);
			c.game.me = null; // новая страница, первое приветствие ещё не пришло
			c.net.sid = 'first';
			wireWelcome({ ...env, ...c });
			function resume(hero, sid, expected) {
				c.net.sid = sid;
				c.net.emit('welcome', { pid: hero.pid, room: r.code });
				sent.length = 0;
				r.resync(hero.pid);
				for (const { pid, msg } of sent) if (pid === hero.pid) c.net.emit(msg.t, msg);
				assert.deepEqual(env.toasts.splice(0), expected);
				assert.deepEqual(c.sounds.splice(0), expected.map(() => 'legendary'));
			}
			if (same) resume(h, 'first', []);
			// Сессия подключения не доказывает, чей результат открыла старая вкладка.
			resume(other, 'second', []);
			for (const [id, receipt] of [['read-forge', other.lastForge], ['read-reforge-event', other.lastReforge]]) {
				assert.equal(env.node(id).hidden, false);
				env.node(id).onclick();
				assert.deepEqual(env.toasts.splice(0), [forgeText(receipt)]);
			}
			assert.deepEqual(c.sounds, []);
			resume(other, 'second', []);
			if (same) resume(h, 'first', []);
		} finally { env.restore(); }
	});
}

for (const source of ['caravan', 'outposts']) {
	test(`#636: неоднозначные отметки Кузни и ${source} открывает только сам герой`, async t => {
		useTabStorage(t);
		const { r, h, sent } = scene({ weapons: [['frost', 1]], queue: 0 });
		const other = r.heroes.get(2);
		other.weapons = new Map([['whip', { lvl: 1, t: 0 }]]);
		for (const hero of [h, other]) {
			hero.offer = null;
			r.legendaryReforge(hero, 'forge');
			r.legendaryReforge(hero, source);
		}
		for (const receipt of ['lastForge', 'lastReforge']) {
			assert.equal(h[receipt].eventId, other[receipt].eventId);
			assert.notEqual(forgeText(h[receipt]), forgeText(other[receipt]));
		}
		// Обе старые истории дают эти же ID и завершаются в сессии второго.
		sessionStorage.setItem('nh.lastForge', h.lastForge.eventId);
		sessionStorage.setItem('nh.lastReforgeEvent', h.lastReforge.eventId);
		const inventory = () => structuredClone([h, other].map(hero => [
			hero.weapons, hero.rerolls, r.runLog.p.get(hero.pid).reforges,
		]));
		const paid = inventory();
		let env, client;
		function reconnect(hero) {
			client.net.sid = String(hero.pid);
			client.net.emit('welcome', { pid: hero.pid, room: r.code });
			sent.length = 0;
			r.resync(hero.pid);
			for (const entry of sent) if (entry.pid === hero.pid) client.net.emit(entry.msg.t, entry.msg);
			assert.deepEqual(env.toasts, []);
			assert.deepEqual(client.sounds, []);
		}
		async function reload(hero) {
			env?.restore();
			env = await harness();
			client = wire(env.ui, env.Game, r, sent, hero.pid);
			client.game.me = null;
			client.net.sid = String(hero.pid);
			wireWelcome({ ...env, ...client });
			reconnect(hero);
		}
		function read(button, receipt) {
			const control = env.node(button);
			assert.equal(control.hidden, false, 'можно открыть свою квитанцию');
			control.onclick();
			assert.deepEqual(env.toasts.splice(0), [forgeText(receipt)]);
			assert.deepEqual(client.sounds, []);
			assert.equal(control.hidden, true);
		}
		try {
			await reload(other);
			const forge = 'read-forge', event = 'read-reforge-event';
			const firstRead = source === 'caravan' ? forge : event;
			const lastRead = firstRead === forge ? event : forge;
			read(event, other.lastReforge);
			reconnect(h);
			read(firstRead, firstRead === forge ? h.lastForge : h.lastReforge);
			await reload(other);
			assert.equal(env.node(event).hidden, true);
			read(forge, other.lastForge);
			reconnect(h);
			assert.equal(env.node(firstRead).hidden, true);
			const unread = lastRead === forge ? h.lastForge : h.lastReforge;
			assert.deepEqual(inventory(), paid);

			// У Кузни есть доступное оружие и для следующей перековки.
			h.weapons.set('lightning', { lvl: 1, t: 0 });
			r.legendaryReforge(h, 'forge');
			const fresh = h.lastForge;
			assert.ok(fresh.result);
			client.net.emit('reforge', fresh);
			assert.deepEqual(env.toasts.splice(0), [forgeText(fresh)]);
			assert.deepEqual(client.sounds.splice(0), ['legendary']);
			const after = inventory();
			assert.deepEqual([h, other].map(hero => r.runLog.p.get(hero.pid).reforges.length), [3, 2]);
			await reload(h);
			read(lastRead, unread);
			await reload(h);
			assert.equal(env.node(lastRead).hidden, true);
			assert.deepEqual(inventory(), after);
		} finally { env?.restore(); }
	});
}

for (const returnFirst of [false, true]) {
	test(`#636: первый выбор второго после смены сессии и F5, возврат к первому ${returnFirst ? 'до' : 'после'} выбора`, async t => {
		useTabStorage(t);
		const { r, h, sent } = scene({ queue: 0 });
		const second = r.heroes.get(2);
		second.offer = h.offer;
		h.offer = null;
		r.legendaryReforge(h, 'forge');
		r.legendaryReforge(h, 'caravan');
		// Старая вкладка сохранила обе отметки первого игрока и уже перешла в сессию второго.
		sessionStorage.setItem('nh.lastForge', h.lastForge.eventId);
		sessionStorage.setItem('nh.lastReforgeEvent', h.lastReforge.eventId);
		sessionStorage.setItem('nh.sid', 'second');
		const env = await harness();
		try {
			sent.length = 0;
			const c = wire(env.ui, env.Game, r, sent, second.pid);
			c.game.me = null;
			c.net.sid = sessionStorage.getItem('nh.sid');
			wireWelcome({ ...env, ...c });
			c.net.emit('welcome', { pid: second.pid, room: r.code });
			r.resync(second.pid);
			assert.ok(!c.deliver().some(msg => msg.t === 'reforge'));

			function returnToFirst() {
				c.net.sid = 'first';
				c.net.emit('welcome', { pid: h.pid, room: r.code });
				const from = sent.length;
				r.resync(h.pid);
				for (const { pid, msg } of sent.slice(from)) if (pid === h.pid) c.net.emit(msg.t, msg);
				assert.deepEqual(env.toasts, []);
				assert.deepEqual(c.sounds, []);
				assert.equal(r.runLog.p.get(h.pid).reforges.length, 2);
			}
			if (returnFirst) {
				returnToFirst();
				c.net.sid = 'second';
				c.net.emit('welcome', { pid: second.pid, room: r.code });
				r.resync(second.pid);
				c.deliver();
			}
			env.ui.onPick(1);
			r.handle(second.pid, c.outbox.at(-1));
			c.deliver();
			assert.equal(second.lastForge.eventId, h.lastForge.eventId);
			assert.ok(env.ui.forge?.shown, 'новый результат показан на выбранной карточке');
			assert.deepEqual(env.toasts, []);
			assert.deepEqual(c.sounds.filter(s => s === 'legendary'), ['legendary']);
			r.legendaryReforge(second, 'caravan');
			c.deliver();
			assert.equal(second.lastReforge.eventId, h.lastReforge.eventId);
			r.resync(second.pid);
			c.deliver();
			assert.deepEqual(env.toasts, [forgeText(second.lastReforge)]);
			assert.deepEqual(c.sounds.filter(s => s === 'legendary'), ['legendary', 'legendary']);
			assert.equal(r.runLog.p.get(second.pid).reforges.length, 2);
			env.toasts.length = c.sounds.length = 0;
			returnToFirst();
		} finally { env.restore(); }
	});
}


test('#635: F5 до выхода на арену возвращает выбор или один результат принятой Кузни', async () => {
	const sent = [], r = new Room('LATE', (pid, msg) => sent.push({ pid, msg: structuredClone(msg) }));
	r.addPlayer(1, '1', 'knight');
	r.start();
	r.heroes.get(1).level = 6; // Три выбора до выхода на арену.
	assert.equal(fixed(0.01, () => r.beginLateJoin(2, '2', 'witch')), null);
	const h = r.lateDrafts.get(2);
	const forgeIndex = h.offer.findIndex(c => c.id === 'forge');
	assert.ok(forgeIndex >= 0);
	const firstOffer = structuredClone(h.offer), firstEpoch = h.offerEpoch;
	const [weapon] = h.weapons.values(), level = weapon.lvl, rerolls = h.rerolls;

	const saved = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage'), tab = new Map();
	Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
		getItem: key => tab.get(key) ?? null, setItem: (key, value) => tab.set(key, String(value)),
	} });
	let env;
	async function reload() {
		env?.restore();
		env = await harness();
		sent.length = 0;
		const w = wire(env.ui, env.Game, r, sent, h.pid);
		env.ui.focusScreen = () => {};
		const late = mainSource.match(/net\.on\('late', \(msg\) => \{[\s\S]*?\n\}\);/)[0];
		const noop = () => {};
		env.ui.show = screen => { env.ui.screen = screen; };
		env.ui.renderLate = noop;
		new Function('net', 'game', 'ui', 'state', 'stopGame', 'hordeUI', 'lobbyInvites', 'input', 'live', 'sound', late)(
			w.net, w.game, env.ui, { resumeRoom: r.code }, noop, { stop: noop }, { update: noop },
			{ setEnabled: noop }, { begin: noop }, { setMode: noop });
		r.resync(h.pid);
		w.deliver();
		assert.equal(env.ui.screen, 'late');
		assert.equal(w.game.running, false);
		return w;
	}
	try {
		let w = await reload();
		env.ui.onPick(forgeIndex); // Первый запрос потерян до обработки.
		assert.equal(w.outbox.at(-1).t, 'pick');
		w = await reload();
		assert.deepEqual(w.game.offer.choices, firstOffer);
		assert.equal(w.game.offer.offerEpoch, firstEpoch);
		assert.equal(w.game.offer.pending, 2);
		assert.deepEqual(env.toasts, []);
		assert.equal(weapon.lvl, level);
		assert.equal(h.rerolls, rerolls);

		env.ui.onPick(forgeIndex);
		fixed(0.999, () => r.handle(h.pid, w.outbox.at(-1))); // Ответ потерян после обработки.
		const next = structuredClone(h.offer), epoch = h.offerEpoch;
		assert.notEqual(epoch, firstEpoch);
		assert.ok(next.some(c => c.rar === 3));
		for (let n = 0; n < 2; n++) {
			w = await reload();
			assert.deepEqual(env.toasts, n === 0 ? [forgeText(h.lastForge)] : []);
			assert.deepEqual(w.sounds, n === 0 ? ['legendary'] : []);
			assert.deepEqual(w.game.offer.choices, next);
			assert.equal(w.game.offer.offerEpoch, epoch);
			assert.equal(w.game.offer.pending, 1);
			assert.equal(weapon.lvl, level + 2);
			assert.equal(h.rerolls, rerolls + 1);
			assert.equal(r.heroes.has(h.pid), false);
		}
		for (const pending of [1, 0]) {
			assert.equal(w.game.offer.pending, pending);
			env.ui.onSkip();
			fixed(0.999, () => r.handle(h.pid, w.outbox.at(-1)));
			w.deliver();
			if (pending === 1) {
				assert.ok(w.game.offer.choices.some(c => c.rar === 3));
				assert.deepEqual(w.sounds, ['skip', 'legendary']);
			}
		}
		assert.equal(r.heroes.get(h.pid), h);
		assert.equal(sent.filter(x => x.pid === h.pid && x.msg.t === 'start').length, 1);
	} finally {
		env?.restore();
		if (saved) Object.defineProperty(globalThis, 'sessionStorage', saved);
		else delete globalThis.sessionStorage;
	}
});

for (const [order, remaining] of [
	['click result release', READ_MS - 1000],
	['result click release', READ_MS - 1000],
	['click release result', FLIP_MS + READ_MS],
	['result click close release', 0],
]) {
	test(`#112: one early solo pause at the first unfreeze (${order})`, async () => {
		const env = await picked({ solo: true, queue: 0 });
		const { ui, game, r, h, outbox, deliver, advance, sent, net, box, restore } = env;
		try {
			const p = wirePause(env, env);
			ui.onPick(1);
			r.handle(h.pid, outbox.at(-1));
			// Deliver the real receipt separately from Room's pause:false.
			const receipt = sent.findIndex(x => x.msg.t === 'reforge');
			assert.ok(receipt >= 0);
			const [result] = sent.splice(receipt, 1);
			const steps = {
				click() {
					p.pauseButton();
					assert.deepEqual(p.sentPause, [], 'still held by the offer');
				},
				result() {
					net.emit('reforge', result.msg);
					advance(FLIP_MS + 1000);
					assert.ok(backShown(box));
				},
				close() {
					p.key('Enter');
					assert.ok(ui.levelup.hidden);
				},
				release() {
					r.updateFrozen(); deliver();
					assert.deepEqual(p.sentPause, [{ t: 'pause', v: true }]);
					assert.ok(r.paused && game.menuPause && ui.pauseShown);
				},
			};
			for (const step of order.split(' ')) steps[step]();
			const time = r.time;
			r.tick(1 / 30);
			assert.equal(r.time, time);
			advance(10000);
			p.key('Escape');
			assert.deepEqual(p.sentPause.map(m => m.v), [true, false]);
			assert.ok(!r.frozen && !game.menuPause);
			if (remaining) {
				advance(remaining - 1);
				assert.ok(backShown(box));
				advance(1);
			}
			assert.ok(ui.levelup.hidden);
		} finally { restore(); }
	});
}

for (const trigger of ['click', 'hide', 'both']) {
	test(`#112: ${trigger} and repeated hiding share one request until the menu is acknowledged`, async () => {
		const env = await picked({ solo: true, queue: 0 });
		const { ui, game, r, h, outbox, net, deliver, restore } = env;
		try {
			const p = wirePause(env, env);
			const requests = [];
			net.send = msg => { requests.push(msg); r.handle(h.pid, msg); };
			ui.onPick(1);
			if (trigger === 'both') p.pauseButton();
			if (trigger !== 'click') p.visibility(true);
			r.handle(h.pid, outbox.at(-1));
			r.updateFrozen(); deliver();
			if (trigger === 'click') p.pauseButton();
			assert.ok(r.paused && !game.menuPause);
			p.visibility(false); p.visibility(true);
			assert.deepEqual(requests, [{ t: 'pause', v: true }]);
			deliver();
			assert.ok(game.menuPause);
		} finally { restore(); }
	});
}

for (const scenario of ['queue', 'refusal', 'cancel']) {
	test(`#112: ${scenario} discards the early pause, including on the next release`, async () => {
		const env = await picked({ solo: true, queue: scenario === 'queue' ? 1 : 0 });
		const { ui, game, r, h, outbox, deliver, advance, restore } = env;
		try {
			const p = wirePause(env, env);
			ui.onPick(1);
			p.pauseButton();
			if (scenario === 'cancel') {
				h.offer = null;
				r.sendOffer(h);
			} else if (scenario === 'refusal') {
				r.handle(h.pid, { ...outbox.at(-1), offerEpoch: -1 });
			} else {
				r.handle(h.pid, outbox.at(-1));
			}
			deliver();
			advance(FLIP_MS + READ_MS);
			if (scenario !== 'cancel') {
				assert.equal(game.offer.offerEpoch, h.offerEpoch);
				ui.onPick(0);
				r.handle(h.pid, outbox.at(-1));
			}
			r.updateFrozen(); deliver();
			assert.ok(!r.frozen && !game.frozen);
			assert.deepEqual(p.sentPause, []);
		} finally { restore(); }
	});
}

for (const close of [false, true]) {
	test(`#112: lost SSE pause permits a new click without replay (result ${close ? 'closed' : 'open'})`, async () => {
		const env = await picked({ solo: true, queue: 0 });
		const { ui, game, r, h, outbox, net, deliver, advance, restore } = env;
		const originalFetch = globalThis.fetch;
		try {
			const p = wirePause(env, env);
			// Keep the handler wiring, but use the actual SSE batch and send-error path.
			Object.assign(net, {
				send: Net.prototype.send, flush: Net.prototype.flush,
				connected: true, transport: 'SSE', outbox: [], attempt: 1,
			});
			const posts = [];
			globalThis.fetch = async (_, { body }) => {
				const batch = [JSON.parse(body)].flat();
				posts.push(batch);
				if (posts.length === 1) throw new Error('lost POST');
				for (const msg of batch) r.handle(h.pid, msg);
				return Response.json({ ok: true });
			};
			ui.onPick(1);
			p.pauseButton();
			r.handle(h.pid, outbox.at(-1));
			r.updateFrozen(); deliver();
			await net.flush();
			advance(FLIP_MS);
			if (close) p.key('Enter');
			await net.flush();
			advance(1000);
			assert.equal(ui.forgeBusy(), !close);
			assert.ok(!r.paused && !game.menuPause);
			const pause = { t: 'pause', v: true };
			assert.deepEqual(posts, [[pause]], 'no automatic replay after a failed POST');
			p.pauseButton();
			await net.flush(); deliver();
			assert.deepEqual(posts, [[pause], [pause]], 'a fresh click sends a second POST');
			assert.ok(r.paused && ui.pauseShown && game.menuPause);
		} finally { globalThis.fetch = originalFetch; restore(); }
	});
}

test('#112: a late SSE error from the previous run cannot unlock the new pause request', async () => {
	const env = await picked({ solo: true, queue: 0 });
	const { ui, game, net, r, h, outbox, deliver, restore } = env;
	try {
		const p = wirePause(env, env);
		const requests = [];
		net.send = msg => requests.push(msg);
		const pickAndPause = () => {
			ui.onPick(1);
			p.pauseButton();
			r.handle(h.pid, outbox.at(-1));
			r.updateFrozen(); deliver();
		};
		const cards = structuredClone(h.offer);
		pickAndPause();
		assert.equal(requests.length, 1);
		r.handle(h.pid, { t: 'quit' });
		ui.hideOffer(); game.stop();
		r.start(); game.begin(r.startMsg());
		const next = r.heroes.get(h.pid);
		next.offer = cards;
		r.sendOffer(next); r.updateFrozen(); deliver();
		pickAndPause();
		assert.equal(requests.length, 2);
		net.emit('send-error', { messages: [requests[0]] });
		p.pauseButton();
		assert.equal(requests.length, 2, 'still awaiting the new confirmation');
		r.handle(h.pid, requests[1]); deliver();
		assert.ok(r.paused && game.menuPause);
	} finally { restore(); }
});

for (const arrival of ['before freeze', 'during offer', 'after pick before tick']) {
	test(`#112: a pause overtaken by a new offer cannot strand the run (${arrival})`, async () => {
		const env = await picked({ solo: true, queue: 0 });
		const { ui, game, net, r, h, outbox, deliver, advance, restore } = env;
		try {
			const p = wirePause(env, env);
			const delayed = [];
			net.send = msg => delayed.push(msg);
			ui.onPick(1);
			p.pauseButton();
			r.handle(h.pid, outbox.at(-1));
			r.updateFrozen(); deliver();
			assert.deepEqual(delayed, [{ t: 'pause', v: true }]);

			// Combat has resumed on the server. Another level arrives before the POST.
			r.grantOffer(h);
			if (arrival === 'before freeze') r.handle(h.pid, delayed.shift());
			r.updateFrozen(); deliver();
			if (arrival === 'during offer') r.handle(h.pid, delayed.shift());
			assert.ok(game.frozen && !game.menuPause && !ui.pauseShown, 'only the offer holds the run');
			advance(FLIP_MS + READ_MS);
			assert.equal(game.offer?.offerEpoch, h.offerEpoch);
			ui.onPick(0);
			r.handle(h.pid, outbox.at(-1));
			if (arrival === 'after pick before tick') r.handle(h.pid, delayed.shift());
			const time = r.time;
			r.tick(1 / 30); deliver();
			assert.ok(r.time > time && !r.paused && !game.frozen, 'the next pick restarts the solo clock');
			assert.deepEqual(delayed, [], 'no replay on the next release');
			p.pauseButton();
			r.handle(h.pid, delayed.shift()); deliver();
			assert.ok(r.paused && game.menuPause && ui.pauseShown, 'a new click still works');
		} finally { restore(); }
	});
}

test('#112: solo pause is usable again after a joining hero overtakes the request', async () => {
	const env = await picked({ solo: true, queue: 0 });
	const { ui, game, net, r, h, outbox, deliver, advance, restore } = env;
	try {
		const p = wirePause(env, env);
		const snapshot = mainSource.match(/net\.on\('s', \(msg\) => \{[\s\S]*?\n\}\);/)[0];
		const { P } = await import(gameUrl);
		new Function('net', 'game', 'P', 'ui', 'HORDE_RULESET', 'sound', 'teamMarks', snapshot)(
			net, game, P, ui, 'horde', { snapshot() {} }, { announce() {} });
		ui.onPick(1);
		p.pauseButton();
		r.handle(h.pid, outbox.at(-1));
		r.lateJoin = true;
		assert.equal(r.beginLateJoin(2, 'Two', 'witch'), null);
		deliver(); // pause:false before the snapshot with the new hero
		assert.equal(p.sentPause.length, 1);
		assert.ok(!r.paused && !r.isSolo());
		const standing = pid => Object.assign([pid], { [P.st]: 0 });
		net.emit('s', { tm: 1, p: [standing(1), standing(2)] });
		assert.ok(!game.solo());
		p.pauseButton();
		assert.equal(p.sentPause.length, 1);
		r.removePlayer(2);
		net.emit('s', { tm: 2, p: [standing(1)] });
		advance(FLIP_MS + READ_MS);
		assert.ok(game.solo() && !game.menuPause);
		p.pauseButton();
		assert.equal(p.sentPause.length, 2, 'the first new solo click reaches the server');
		assert.ok(r.paused && ui.pauseShown && game.menuPause);
	} finally { restore(); }
});

for (const ackFirst of [true, false]) {
	test(`#112: lost POST response after the server paused (menu first: ${ackFirst})`, async () => {
		const env = await picked({ solo: true, queue: 0 });
		const { ui, game, net, r, h, outbox, deliver, restore } = env;
		try {
			const p = wirePause(env, env);
			const requests = [];
			net.send = msg => { requests.push(msg); r.handle(h.pid, msg); };
			ui.onPick(1);
			p.pauseButton();
			r.handle(h.pid, outbox.at(-1));
			r.updateFrozen(); deliver();
			assert.ok(r.paused);
			if (ackFirst) deliver();
			net.emit('send-error', { messages: [requests[0]] });
			deliver();
			p.visibility(true); p.visibility(false);
			assert.ok(ui.pauseShown && game.menuPause);
			assert.deepEqual(requests.map(m => m.v), [true]);
			p.key('Escape'); deliver();
			assert.ok(!r.frozen && !game.menuPause);
			p.pauseButton(); deliver();
			assert.deepEqual(requests.map(m => m.v), [true, false, true]);
			assert.ok(r.paused && game.menuPause);
		} finally { restore(); }
	});
}

for (const phase of ['open', 'expired', 'closed on return', 'late error', 'visible click']) {
	test(`#112: hiding again after a failed pause is a new action (${phase})`, async () => {
		const env = await picked({ solo: true, queue: 0 });
		const { ui, game, net, r, h, outbox, deliver, advance, restore } = env;
		try {
			const p = wirePause(env, env);
			const requests = [];
			net.send = msg => requests.push(msg);
			ui.onPick(1);
			r.handle(h.pid, outbox.at(-1));
			r.updateFrozen(); deliver();
			advance(FLIP_MS);
			if (phase === 'visible click') p.pauseButton();
			else p.visibility(true);
			assert.deepEqual(requests, [{ t: 'pause', v: true }]);
			const fail = () => net.emit('send-error', { messages: [requests[0]] });
			if (phase !== 'late error') fail();
			advance(phase === 'expired' ? READ_MS + 1 : 1000);
			if (phase !== 'visible click') {
				p.visibility(true); // still hidden
				p.visibility(false);
			}
			if (phase === 'closed on return' || phase === 'late error') p.key('Enter');
			if (phase === 'late error') fail();
			assert.equal(requests.length, 1, 'no replay in the background or on return');
			assert.equal(ui.forgeBusy(), phase === 'open' || phase === 'visible click');
			p.visibility(true);
			p.visibility(true); // the same transition must not send twice
			assert.equal(requests.length, 2, 'the next trip to the background pauses again');
			r.handle(h.pid, requests[1]); deliver();
			const time = r.time;
			r.tick(1 / 30);
			assert.equal(r.time, time);
			assert.ok(r.paused && game.menuPause && ui.pauseShown);
		} finally { restore(); }
	});
}

for (const outcome of ['second delivered', 'both lost', 'first confirmed', 'visible again']) {
	test(`#112: another hide while the first POST is pending (${outcome})`, async () => {
		const env = await picked({ solo: true, queue: 0 });
		const { ui, game, net, r, h, outbox, deliver, advance, restore } = env;
		try {
			const p = wirePause(env, env);
			const requests = [];
			net.send = msg => requests.push(msg);
			ui.onPick(1);
			r.handle(h.pid, outbox.at(-1));
			r.updateFrozen(); deliver();
			advance(FLIP_MS);
			p.visibility(true);
			p.visibility(false);
			assert.deepEqual(requests, [{ t: 'pause', v: true }]);
			p.visibility(true);
			assert.equal(requests.length, 1, 'wait for the in-flight request');
			if (outcome === 'first confirmed') {
				r.handle(h.pid, requests[0]); deliver();
				assert.ok(game.menuPause);
			}
			if (outcome === 'visible again') p.visibility(false);
			net.emit('send-error', { messages: [requests[0]] });
			if (outcome === 'visible again') {
				assert.equal(requests.length, 1);
				assert.ok(!game.menuPause && !r.frozen);
				return;
			}
			if (outcome === 'first confirmed') {
				assert.equal(requests.length, 1, 'the menu already covers both hides');
			} else {
				assert.equal(requests.length, 2, 'the second hide still needs a pause');
				if (outcome === 'both lost') {
					net.emit('send-error', { messages: [requests[1]] });
					p.visibility(true);
					advance(READ_MS + 1);
					assert.equal(requests.length, 2, 'no replay in the same hidden interval');
					p.visibility(false); p.visibility(true);
					assert.equal(requests.length, 3, 'a third hide can pause again');
				}
				r.handle(h.pid, requests.at(-1)); deliver();
			}
			const time = r.time;
			r.tick(1 / 30);
			assert.equal(r.time, time);
			assert.ok(r.paused && ui.pauseShown && game.menuPause);
		} finally { restore(); }
	});
}
