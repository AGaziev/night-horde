import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Room } from './game.js';
import { FINALE } from '../public/shared/content.js';

// #313: a banner already on the screen is placed again when the Lord's bar or its «Рассветная метка» line comes or goes
// under it (the mark earned while «Капкан!» is up), once per change and only while it is shown. A real Room brings the
// finale to phase 2; its snapshots go through the real Game into the real UI.updateHud.
// The browser check is pm/banner-dawn-browser.mjs (568×320, 844×390 and 320×568, the mark before and after the banner).
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
// Any other element: takes every write, answers reads with harmless values.
const any = () => new Proxy({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }, {
	get: (t, k) => (k in t ? t[k] : k === 'getBoundingClientRect' ? () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 })
		: k === 'getClientRects' || k === 'querySelectorAll' ? () => [] : k === 'contains' || k === 'closest' || k === 'querySelector' ? () => null
			: /^(scroll|client|offset)(Width|Height|Top|Left)$/.test(k) ? 0 : typeof k === 'string' && /^[a-z]/.test(k) ? () => any() : undefined),
	set: (t, k, v) => { t[k] = v; return true; },
});
// The mark's line as wide as the bar lets it be: `room` px, its text measured at 6.5 px a character.
let room = 1000;
const line = { text: '', hidden: false, style: {}, get scrollWidth() { return Math.round(this.text.length * 6.5); }, get clientWidth() { return room; } };
const els = new Map();
Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: (id) => (id === 'hud-boss-dawn' ? line : els.get(id) ?? els.set(id, any()).get(id)), createElement: () => any(), createTextNode: () => any(), querySelector: () => null, querySelectorAll: () => [], documentElement: any(), body: any(), activeElement: null } });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'banner-dawn-'));
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, f) => JSON.stringify(new URL('../public/shared/' + f, import.meta.url).href)));
	}
	const { Game } = await import(pathToFileURL(path.join(tmp, 'game.js')));
	const { UI } = await import(pathToFileURL(path.join(tmp, 'ui.js')));

	// The finale on the real server: the Lord out, phase 2, the hero with two stacks.
	const r = new Room('DAWN', () => {});
	r.addPlayer(1, 'Анна', 'knight');
	r.start();
	r.time = r.finPlan.pre - 1; r.bossIdx = r.bossAt.length - 1; r.events.next = Infinity;
	r.hurtPlayer = () => {};
	for (let i = 0; i < 60 * 60 && !(r.fin?.lord && r.time >= r.fin.lord.immuneT); i++) r.tick(1 / 20);
	const L = r.fin.lord, h = r.heroes.get(1);
	assert.ok(L, 'the Lord is out');
	r.lordPhase(L, 2);

	const g = new Game({ send() {} }); g.me = 1;
	g.begin({ players: [{ pid: 1, hero: 'knight', name: 'Анна', x: 0, y: 0 }] });
	const ui = Object.create(UI.prototype), banner = { hidden: true };
	els.set('banner', banner);
	ui.cache = { passives: '{}', embers: '{}', allies: '' };
	ui.set = (id, prop, value) => { if (id === 'hud-boss-dawn' && prop === 'text') line.text = value; };
	for (const k of ['placeSound', 'placeBoss', 'placeToasts', 'placeOffer', 'placeRail']) ui[k] = () => {};
	let placed = 0;
	ui.placeBanner = (b) => { assert.equal(b, banner, 'the banner element'); placed++; };
	const hud = () => { g.onSnapshot({ ...r.snapshot(), tm: r.time }); ui.updateHud(g); r.time += 0.05; };

	hud();
	assert.equal(placed, 0, 'the bar came with no banner up: nothing to place');
	banner.hidden = false; // «Капкан!» is up
	hud(); hud();
	assert.equal(placed, 0, 'nothing changed under the banner: it stays where showBanner put it');
	r.dawnMark(h); r.dawnMark(h); r.dawnMark(h);
	hud();
	assert.equal(placed, 1, 'the mark line came under the shown banner: placed again');
	hud(); hud();
	assert.equal(placed, 1, 'once per change, not every frame');
	h.dawnT = r.time - 1;
	hud();
	assert.equal(placed, 2, 'the line went: placed again');
	banner.hidden = true;
	r.dawnMark(h);
	hud();
	assert.equal(placed, 2, 'a hidden banner is left alone');
	const src = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
	assert.match(src, /box\(\$\('hud-boss'\), false\), box\(\$\('hud-boss-dawn'\), false\)/, 'placeBanner keeps under the mark line too');
	console.log('Banner over the dawn mark: a shown banner is placed again when the Lord\'s bar or the mark line comes or goes: OK');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document; }
