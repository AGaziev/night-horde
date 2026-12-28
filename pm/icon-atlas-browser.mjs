// #121 / #351, PC. Run twice with separate REVIEW_OUTPUT directories, first with UI_BASE=<base SHA>.
// NODE_PATH=$(npm root -g)/@playwright/test/node_modules PORT=34351 node pm/icon-atlas-browser.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = process.env.PLAYWRIGHT_MODULE ? await import(process.env.PLAYWRIGHT_MODULE) : createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'icon-atlas');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js', 'js/combinations.js', 'shared/icon-atlas.js', 'sprites/icons.png', 'sprites/icons.json'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root })])) : null;
const viewport = { width: 1280, height: 720 };
const WEAPONS = ['bolt', 'whip', 'traps', 'lightning', 'frost', 'prism'], PASSIVES = ['might', 'haste', 'magnet', 'luck', 'clover', 'coil'];
const port = +(process.env.PORT || 34351), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'icon-atlas-'));
// Server wrapper: no spawns, the hero kept alive and armed with the loadout above.
const imp = (p) => JSON.stringify(path.join(root, p));
const wrapper = `const { Room } = await import(${imp('app/server/game.js')});
const start = Room.prototype.start, rooms = new Set();
Room.prototype.start = function () { const v = start.call(this); rooms.add(this); this.spawn = () => {};
	for (const h of this.heroes.values()) { h.weapons = new Map(${JSON.stringify(WEAPONS)}.map((id, k) => [id, { lvl: 1 + k % 5, t: 1e9 }]));
		h.passives = new Map(${JSON.stringify(PASSIVES)}.map((id, k) => [id, 1 + k % 5])); this.recalcMods(h); }
	return v; };
setInterval(() => { for (const r of rooms) { r.enemies = []; r.events.next = Infinity; r.bossIdx = r.bossAt.length; for (const h of r.heroes.values()) { h.hp = h.maxHp; h.offer = null; }
	if (!r.sentPassives && r.time > 0.5) { r.sentPassives = true; for (const h of r.heroes.values()) r.sendPassives(h); } } }, 50);
await import(${imp('app/server/server.js')});`;
fs.writeFileSync(path.join(dir, 'wrapper.mjs'), wrapper);
const child = spawn(process.execPath, ['--import', path.join(root, 'pm/test-runtime.mjs'), path.join(dir, 'wrapper.mjs')], { cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [], errors = [];
// Offer fixtures use the same content and DOM methods as a server offer.
async function offer({ kind, ids }) {
	const C = await import('/shared/content.js');
	const choices = ids.map(id => {
		const d = ({ weapon: C.WEAPONS, passive: C.PASSIVES, duo: C.DUOS, upgrade: C.DUOS, evo: C.EVOS, ember: C.EMBERS })[kind][id];
		const choice = { id, kind, name: d.name, desc: d.desc, icon: d.icon, level: 1 };
		if (kind === 'duo') return { ...choice, parts: d.parts, items: d.parts.filter(p => C.RELICS[p]),
			partNames: d.parts.map(p => C.partDef(p).name), partIcons: d.parts.map(p => C.partDef(p).icon) };
		if (kind === 'upgrade') return { ...choice, kind: 'weapon', level: 2 };
		if (kind === 'evo') {
			const from = C.partDef(d.from), req = C.PASSIVES[d.requires];
			return { ...choice, from: d.from, fromIcon: from.icon, fromName: from.name, requires: d.requires,
				reqName: req.name, reqIcon: req.icon, item: !!C.RELICS[id] };
		}
		if (kind === 'weapon') choice.affHint = { id: C.affinityOf(id, 'aura'), withName: C.WEAPONS.aura.name };
		return choice;
	});
	__nh.ui.hideOffer();
	__nh.ui.showOffer({ t: 'lvl', choices, slots: [3, 6, 2, 6] });
}
const offers = {
	weapon: ['traps', 'lightning', 'sickle'], passive: ['coil', 'frostcore', 'magnet'],
	duo: ['minefield', 'singularity', 'nighthunter'], upgrade: ['minefield', 'singularity', 'thundermarks'],
	evo: ['pitfall', 'bastion', 'beacon'], ember: ['ember_dmg', 'ember_cd', 'ember_hp'],
};
const measure = (p) => p.evaluate(() => ({
	ready: document.documentElement.classList.contains('icons-ready'),
	wide: document.documentElement.scrollWidth > innerWidth,
	pics: [...document.querySelectorAll('.px-atlas')].filter((n) => n.getClientRects().length).map((n) => {
		// The merging parts translate by fractional pixels. Check the CSS cell before translation.
		const s = getComputedStyle(n);
		return { label: n.ariaLabel, w: parseFloat(s.width), h: parseFloat(s.height), bg: /icons\.png/.test(s.backgroundImage), pixel: s.imageRendering, font: s.fontSize };
	}),
}));
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const blocked of base ? [false] : [false, true]) {
		const tag = blocked ? 'blocked' : base ? 'before' : 'after';
		const ctx = await browser.newContext({ viewport });
		const p = await ctx.newPage();
		p.on('pageerror', e => errors.push(tag + ': ' + e.message));
		const capture = async scene => {
			await wait(320);
			await p.screenshot({ path: path.join(out, tag + '-' + scene + '.png') });
			results.push({ tag, scene, ...(await measure(p)) });
		};
		if (base) for (const f of BASE_FILES) await p.route(game + '/' + f + '*', r => r.fulfill({
			contentType: ({ css: 'text/css', png: 'image/png', json: 'application/json' })[f.split('.').pop()] || 'text/javascript', body: base[f],
		}));
		// The world manifest still preloads legacy PNGs. Block these too and check the actual UI nodes.
		await p.route('**/sprites/icon_duo_*.png', r => blocked ? r.abort() : r.continue());
		const gate = Promise.withResolvers();
		if (!base) await p.route('**/sprites/icons.png', async r => {
			if (blocked) return r.abort();
			await gate.promise;
			return r.continue();
		});
		await p.goto(game + '/', { waitUntil: 'domcontentloaded' });
		await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click();
		await p.waitForSelector('#screen-lobby:not([hidden])');
		await p.locator('[aria-controls="camp-book-dialog"]').click();
		assert.equal(await p.locator('.duo-cell.open').count(), 0);
		await p.evaluate(async () => {
			const { DUOS } = await import('/shared/content.js');
			const { rememberDuos } = await import('/js/ui.js');
			rememberDuos(Object.keys(DUOS).slice(0, -1));
			__nh.ui.renderDuoBook();
			document.querySelector('#duo-book').scrollIntoView();
		});
		assert.equal(await p.locator('.duo-cell:not(.open) .duo-cell-icon').textContent(), '?');
		if (!base) {
			assert.equal(await p.locator('.duo-cell.open .duo-cell-icon .px-atlas').count(), 42);
			const delayed = await measure(p);
			assert.ok(!delayed.ready && delayed.pics.length && delayed.pics.every(i => !i.bg && i.font !== '0px'));
			gate.resolve();
		}
		if (!blocked) await p.waitForSelector('html.icons-ready');
		await capture('book');
		await p.locator('#duo-book-aff').scrollIntoViewIfNeeded();
		await capture('roles');
		await p.locator('#duo-book [data-open-combinations]').click();
		await capture('matrix');
		await p.keyboard.press('Escape');
		await p.locator('#camp-book-dialog form button').click();
		await p.locator('#lobby-heroes').scrollIntoViewIfNeeded();
		await capture('lobby');
		await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest() && document.querySelectorAll('#hud-weapons .hud-icon').length >= 6 && document.querySelectorAll('#hud-passives .hud-icon').length >= 6);
		await capture('hud');
		if (!blocked && !base) {
			const clean = await p.locator('#hud-weapons .hud-icon').evaluateAll(slots => slots.every(slot => {
				const rect = selector => slot.querySelector(selector).getBoundingClientRect();
				const icon = rect(':scope > .px-atlas'), role = rect('.hud-role .px-atlas'), level = rect('b');
				return role.right <= icon.left && icon.width === 16 && icon.bottom <= level.top;
			}));
			assert.ok(clean, 'role, weapon and level have separate space');
		}
		// Hold only the HUD inputs stable while snapshots keep arriving from the isolated server.
		await p.evaluate(async () => {
			const { P } = await import('/js/game.js');
			const { ui } = __nh, update = ui.updateHud.bind(ui);
			ui.updateHud = game => {
				game.latest().pMap.get(game.me)[P.w] = window.loadout;
				game.embers = { ember_dmg: 2, ember_cd: 1, ember_hp: 2 };
				game.relics = ['anchor', 'beacon'];
				update(game);
			};
			window.loadout = [['minefield', 1], ['singularity', 3], ['traps', 3], ['nighthunter', 2], ['sunprism', 1], ['pitfall', 1]];
		});
		await p.waitForSelector('#hud-evo:not([hidden])');
		assert.match(await p.locator('#hud-evo').textContent(), /капкан держит толпу/);
		assert.match(await p.locator('#hud-embers').textContent(), /×2 \+10%/);
		await capture('recipes');
		await p.evaluate(() => { window.loadout = ['thundermarks', 'nighthunter', 'icefortress', 'firestep', 'pitfall', 'swarm'].map(id => [id, 1]); });
		await p.waitForFunction(() => document.querySelector('#hud-evo').textContent.includes('Эволюции'));
		if (!base) {
			assert.equal(await p.locator('#hud-evo .px-atlas').count(), 2);
			assert.equal(await p.locator('#hud-weapons .hud-icon-duo .px-atlas').count(), 4);
		}
		await capture('migrated');
		for (const [kind, ids] of Object.entries(offers)) {
			await p.evaluate(offer, { kind, ids });
			await p.locator('#levelup-cards .card').first().focus();
			await p.keyboard.press('Tab');
			assert.ok(await p.locator('#levelup-cards .card:focus-visible').count());
			if (!base) {
				const selector = ['duo', 'evo'].includes(kind) ? '.duo-main' : '.card-icon';
				const centres = p.locator('#levelup-cards ' + selector + ' > .px-atlas');
				assert.equal(await centres.count(), 3);
				if (!blocked) assert.ok(await centres.evaluateAll(nodes => nodes.every(n => n.offsetWidth === 32)));
				if (kind === 'weapon') assert.equal(await p.locator('.card-hint-aff .px-atlas').count(), 3);
			}
			await capture(kind);
		}
		if (!base) assert.equal(await p.locator('img[src*="icon_duo_"]').count(), 0);
		if (!base) await p.evaluate(async () => {
			const { DUOS, WEAPONS, EVOS, RELICS } = await import('/shared/content.js');
			const { iconCell, iconCellStyle } = await import('/shared/icon-atlas.js');
			const { game, ui } = __nh;
			function verify(node, kind, id) {
				const cell = iconCell(kind, id);
				const position = iconCellStyle(cell).backgroundPosition;
				if (cell < 0 || node.style.backgroundPositionX !== position.split(' ')[0]) throw Error(kind + ':' + id);
			}
			for (const [kind, defs] of [['duo', DUOS], ['evo', EVOS], ['weapon', WEAPONS]]) {
				for (const [id, def] of Object.entries(defs)) {
					if (kind === 'evo' && RELICS[id]) continue;
					const marks = kind === 'duo' ? ['I', 'II', 'III'] : [kind === 'evo' ? '★' : '1'];
					marks.forEach((mark, i) => {
						window.loadout = [[id, i + 1]];
						ui.updateHud(game);
						const slot = document.querySelector('#hud-weapons .hud-icon');
						verify(slot.querySelector('.px-atlas'), kind, id);
						if (!slot.title.includes(def.name) || slot.querySelector('b').textContent !== mark) throw Error(id);
						if (kind === 'weapon') verify(slot.querySelector('.hud-role .px-atlas'), 'role', def.role);
						if (kind === 'evo') verify(document.querySelector('#hud-evo .px-atlas'), kind, id);
					});
				}
			}
		});
		if (blocked) {
			await p.unroute('**/sprites/icons.png');
			await p.reload();
			await p.waitForSelector('html.icons-ready');
		}
		await ctx.close();
	}
} catch (e) { console.error('page errors:', errors); throw e; } finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
for (const r of results) console.log(r.tag, r.scene, 'ready', r.ready, 'pics', r.pics.length, 'wide', r.wide);
if (!base) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		const t = `${r.tag} ${r.scene}`;
		assert.equal(r.wide, false, `${t}: no sideways scroll`);
		if (r.tag.endsWith('blocked')) { assert.equal(r.ready, false, `${t}: no atlas`); for (const i of r.pics) assert.equal(i.bg || i.font === '0px' || !i.label, false, `${t}: the symbol, not an empty box`); continue; }
		assert.equal(r.ready, true, `${t}: the atlas loaded`);
		assert.ok(r.pics.length >= (r.scene === 'hud' ? 12 : 1), `${t}: atlas icons drawn (${r.pics.length})`);
		for (const i of r.pics) {
			assert.ok(i.bg && i.pixel === 'pixelated' && i.font === '0px', `${t}: ${i.label} is a crisp atlas cell`);
			assert.ok([16, 32].includes(i.w) && i.w === i.h, `${t}: ${i.label} at a whole multiple (${i.w}×${i.h})`);
		}
	}
	console.log('Icon atlas: lobby, «Книга связок», HUD and level-up cards draw the weapon and artifact atlas at 16/32 px; the symbols on a blocked atlas: OK');
}
