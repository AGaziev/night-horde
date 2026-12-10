import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';
import {
	SEATS, SHELF, SEAT_SPOTS, seatTable, shelfOf, plateOf, readyCount, seatLabel, nextSeated, swipeDir, arrivals,
	SEAT_GEOMETRY, SEAT_K, CAMP_FIRE, CAMP_FRAME, GROUND, PHONE_CELLS, socketRule,
} from '../public/shared/camp.js';
import { MAX_PLAYERS, HEROES } from '../public/shared/content.js';

// #453 «Ночной лагерь»: the lobby as a camp fire with eight places, a closeup with the shelf of things, Codex art from
// ui_key.json. The pure parts are checked here; the browser frames are pm/lobby453-browser.mjs (qa-evidence/453).
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const artSource = read('../public/js/camp-art.js');
const { sheetVars, sitSheets, sitFromAtlas, UI_SCALE } = await import('data:text/javascript;base64,' + Buffer.from(artSource).toString('base64'));
const html = read('../public/index.html');
const css = read('../public/camp.css').replace(/\/\*[\s\S]*?\*\//g, '');
const key = JSON.parse(read('../public/sprites/ui_key.json'));

// Minimal decoder for 8-bit RGBA, non-interlaced PNG.
function decodePng(buf) {
	assert.equal(buf.toString('latin1', 1, 4), 'PNG');
	let pos = 8, width = 0, height = 0;
	const idat = [];
	while (pos < buf.length) {
		const len = buf.readUInt32BE(pos), kind = buf.toString('latin1', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
		if (kind === 'IHDR') {
			width = data.readUInt32BE(0); height = data.readUInt32BE(4);
			assert.deepEqual([data[8], data[9], data[12]], [8, 6, 0], 'RGBA 8 bit, not interlaced');
		} else if (kind === 'IDAT') idat.push(data);
		pos += 12 + len;
	}
	const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * 4, px = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), o = y * stride;
		for (let x = 0; x < stride; x++) {
			const a = x >= 4 ? px[o + x - 4] : 0, b = y ? px[o - stride + x] : 0, c = x >= 4 && y ? px[o - stride + x - 4] : 0;
			const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
			const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
			px[o + x] = (row[x] + pred) & 255;
		}
	}
	return { width, height, px };
}

const P = (pid, seat, extra = {}) => ({ pid, name: 'P' + pid, hero: 'knight', ready: false, seat, ...extra });

test('eight places, one per player; the server seat wins, the rest fill free places', () => {
	assert.equal(SEATS, MAX_PLAYERS);
	assert.equal(SEATS, 8);
	assert.equal(SEAT_SPOTS.length, SEATS);
	const table = seatTable([P('a', 5), P('b', 0), P('c', 5), P('d'), P('e', 99)]);
	assert.equal(table.length, SEATS);
	assert.equal(table[5].pid, 'a');
	assert.equal(table[0].pid, 'b');
	// c collides with a, d and e have no valid seat: they take the first free places in order.
	assert.deepEqual([table[1].pid, table[2].pid, table[3].pid], ['c', 'd', 'e']);
	assert.equal(table.filter(Boolean).length, 5);
	assert.deepEqual(seatTable(null), Array(SEATS).fill(null));
});

test('places stand where the frame A-Lobby puts them, turned to the fire; the phone grid is 4×2', () => {
	// The points of the design system's generator (#449, pm/design/system/frames/A-Lobby.png), CSS px of 1280×800.
	assert.deepEqual(SEAT_SPOTS.map((p) => [...p]),
		[[170, 350], [310, 262], [510, 262], [650, 350], [120, 548], [300, 596], [520, 596], [700, 548]]);
	assert.deepEqual({ ...CAMP_FIRE }, { left: 362, top: 380, size: 96 });
	assert.deepEqual({ ...CAMP_FRAME }, { w: 1280, h: 800 });
	assert.equal(GROUND, 24);
	const fx = CAMP_FIRE.left + CAMP_FIRE.size / 2;
	for (const [i, g] of SEAT_GEOMETRY.entries()) {
		assert.equal(g.face, g.x > fx ? -1 : 1, `place ${i} turned to the fire`);
		// The block of a place (160 wide, from y−150 to the plate) stays left of the closeup (x 820) and inside the frame.
		assert.ok(g.x - 80 >= 0 && g.x + 80 <= 820 && g.y - 150 >= 96 && g.y + 40 <= 680, `place ${i} inside the scene`);
		for (const [j, o] of SEAT_GEOMETRY.entries()) {
			if (j <= i) continue;
			assert.ok(Math.abs(g.x - o.x) >= 140 || Math.abs(g.y - o.y) >= 48, `places ${i} and ${j} do not overlap`);
		}
	}
	// Whole multiples only, the same for every hero.
	for (const k of Object.values(SEAT_K)) assert.ok(Number.isInteger(k) && k >= 1);
	const cells = PHONE_CELLS.map(([r, c]) => `${r},${c}`);
	assert.equal(new Set(cells).size, SEATS);
	assert.ok(PHONE_CELLS.every(([r, c]) => r >= 1 && r <= 2 && c >= 1 && c <= 4));
});

test('the shelf always has five sockets in order; empty ones stay', () => {
	const bare = shelfOf({ name: 'x' });
	assert.deepEqual(bare.map((s) => s.slot), SHELF);
	assert.ok(bare.every((s) => s.id === null && s.facet === null));
	const full = shelfOf({ hat: 'crown', wear: { sign: 's_owl', plate: 'p_parchment', title: 't_midnight', weapon: 'w_future', facets: { sign: 'gold', hat: 'x' } } });
	const by = Object.fromEntries(full.map((s) => [s.slot, s]));
	assert.equal(by.hat.id, 'crown');
	assert.ok(by.hat.name);
	assert.equal(by.sign.id, 's_owl');
	assert.equal(by.sign.facet, 'gold');
	assert.equal(by.hat.facet, 'x');
	assert.equal(by.plate.id, 'p_parchment');
	assert.equal(by.weapon.id, 'w_future', 'a later wave thing still shows its socket as taken');
	assert.equal(by.set.id, null);
	// A thing of the wrong slot does not land in a socket.
	assert.equal(shelfOf({ wear: { sign: 'p_parchment' } })[1].id, null);
	assert.equal(shelfOf({ hat: 'not-a-hat' })[0].id, null);
});

test('plate, ready count and the words of a place', () => {
	const p = P('a', 0, { wear: { title: 't_midnight', plate: 'p_parchment' }, ready: true });
	const plate = plateOf(p);
	assert.equal(plate.name, 'Pa');
	assert.ok(plate.title);
	assert.equal(plate.plate, 'p_parchment');
	assert.deepEqual(readyCount([p, P('b', 1), P('c', 2, { ready: true })]), { ready: 2, total: 3 });
	assert.deepEqual(readyCount(undefined), { ready: 0, total: 0 });
	assert.match(seatLabel(p), /^Pa · .+ · .+ · готов$/);
	assert.match(seatLabel(P('d', 3, { role: 'director' })), /За орду · не готов$/);
	assert.equal(seatLabel(null), 'Свободное место');
});

test('swipe browses taken places around the fire and closes down', () => {
	const table = seatTable([P('a', 1), P('b', 4), P('c', 7)]);
	assert.equal(nextSeated(table, 'a', 1), 'b');
	assert.equal(nextSeated(table, 'c', 1), 'a', 'wraps around');
	assert.equal(nextSeated(table, 'a', -1), 'c');
	assert.equal(nextSeated(table, 'gone', 1), 'a');
	assert.equal(nextSeated(seatTable([P('a', 2)]), 'a', 1), 'a');
	assert.equal(swipeDir(-80, 5), 'left');
	assert.equal(swipeDir(80, -10), 'right');
	assert.equal(swipeDir(4, 90), 'down');
	assert.equal(swipeDir(10, -90), null, 'up does nothing');
	assert.equal(swipeDir(20, 10), null, 'a tap');
	assert.equal(swipeDir(60, 55), null, 'a diagonal is unclear');
});

test('who comes out of the dark: new pids only, not on the first lobby', () => {
	assert.equal(arrivals(null, [P('a', 0)]).size, 0);
	assert.deepEqual([...arrivals(new Set(['a']), [P('a', 0), P('b', 1)])], ['b']);
});

test('Codex art comes only from ui_key.json: every sheet exists and matches its cells', () => {
	for (const [name, e] of Object.entries(key)) {
		const png = fs.readFileSync(new URL('../public/sprites/' + e.file, import.meta.url));
		assert.equal(png.toString('ascii', 1, 4), 'PNG', name);
		const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
		assert.equal(w, e.cell[0] * e.frames, `${name} width = cell × frames`);
		assert.equal(h, e.cell[1], `${name} height = cell`);
	}
	for (const name of ['ui_nameplate', 'ui_closeup', 'ui_night']) assert.ok(key[name]?.slice, name);
	const v = sheetVars('ui_night', key.ui_night, ['a', 'b', 'c']);
	assert.equal(v['--ui-night-bw'], key.ui_night.slice.map((n) => `${n * UI_SCALE}px`).join(' '));
	assert.match(v['--ui-night-2-bi'], /^url\("c"\) 6 12 6 12 fill \/ 12px 24px 12px 24px stretch$/);
	assert.deepEqual(sheetVars('icon_close', { file: 'x.png', cell: [16, 16], frames: 1 }, ['u']), { '--ui-icon-close': 'url("u")' });
	// The sitting poses of #452 plug in by key: sit_<hero> with a file and a cell.
	assert.deepEqual(Object.keys(sitSheets({ sit_knight: { file: 'k.png', cell: [96, 96] }, sit_bad: {}, ui_night: key.ui_night })), ['knight']);
	// Every CSS use of the art keeps a fallback, so a missing sheet never leaves an empty frame.
	for (const m of css.matchAll(/var\((--ui-[a-z0-9-]+)\)/g)) assert.fail(`${m[1]} without a fallback`);
});

test('the sitting poses of #452 come from ui.json and hat-anchors-sit.json without code', () => {
	const ui = { sit: { cell: [96, 96], frames: 4, fps: 2, loop: [1, 2], anchor: [48, 90], heroes: ['knight', 'witch', '../x'] } };
	const anchors = { knight: [[51, 38], [54, 48], [54, 49], [54, 48]] };
	const sit = sitFromAtlas(ui, anchors);
	assert.deepEqual(Object.keys(sit), ['knight', 'witch'], 'only hero ids, no paths');
	assert.deepEqual(sit.knight, {
		file: 'knight_sit.png', mask: 'knight_sit_mask.png', cell: [96, 96], frames: 4, anchor: [48, 90], fps: 2,
		hat: anchors.knight, pose: 1,
	});
	assert.equal(sit.witch.hat, undefined, 'no anchors — no hat point, the hat is not drawn');
	assert.deepEqual(sitFromAtlas(null, null), {});
	// The sheets of #452 in the game: every hero sits, strips match the cell, a hat point for every frame.
	const real = sitFromAtlas(JSON.parse(read('../public/sprites/ui.json')), JSON.parse(read('../public/sprites/hat-anchors-sit.json')));
	assert.deepEqual(Object.keys(real).sort(), Object.keys(HEROES).sort());
	for (const [hero, e] of Object.entries(real)) {
		for (const file of [e.file, e.mask]) {
			const png = fs.readFileSync(new URL('../public/sprites/' + file, import.meta.url));
			assert.equal(png.readUInt32BE(16), e.cell[0] * e.frames, file);
			assert.equal(png.readUInt32BE(20), e.cell[1], file);
		}
		assert.equal(e.hat.length, e.frames, hero);
		assert.ok(e.pose < e.frames, hero);
	}
	assert.deepEqual(sitFromAtlas({ other: {} }, anchors), {});
});

test('a worn hat sits on the head of every sitting hero in every frame (#453: «шапки летают»)', () => {
	const ui = JSON.parse(read('../public/sprites/ui.json'));
	const anchors = JSON.parse(read('../public/sprites/hat-anchors-sit.json'));
	const sheets = sitFromAtlas(ui, anchors);
	for (const hero of Object.keys(HEROES)) {
		const e = sheets[hero];
		assert.ok(e, hero);
		const { width, px } = decodePng(fs.readFileSync(new URL('../public/sprites/' + e.file, import.meta.url)));
		const solid = (x, y) => x >= 0 && y >= 0 && y < e.cell[1] && px[(y * width + x) * 4 + 3] > 127;
		for (let k = 0; k < e.frames; k++) {
			const [hx, hy] = e.hat[k];
			const ox = k * e.cell[0];
			// The head is right under the point (within 2 px down, 2 px aside): the hat does not hang in the air.
			let touch = false;
			for (let dy = 0; dy <= 2 && !touch; dy++) for (let dx = -2; dx <= 2 && !touch; dx++) touch = solid(ox + hx + dx, hy + dy);
			assert.ok(touch, `${hero} frame ${k}: the hat point [${hx}, ${hy}] hangs in the air`);
		}
	}
});

test('the lobby markup keeps every control and adds the camp', () => {
	for (const id of ['lobby-code', 'lobby-copy', 'lobby-leave', 'lobby-invite', 'lobby-settings', 'lobby-ready', 'lobby-start',
		'lobby-countdown', 'lobby-heroes', 'camp-seats', 'camp-closeup', 'camp-conds', 'lobby-ready-count']) {
		assert.match(html, new RegExp(`id="${id}"`), id);
	}
	assert.match(html, /<section id="screen-lobby" class="screen camp"/);
	assert.match(html, /<link rel="stylesheet" href="\/camp.css">/);
	// Icon buttons have words for the screen reader.
	for (const m of html.matchAll(/<button[^>]*class="[^"]*camp-icon[^"]*"[^>]*>/g)) assert.match(m[0], /aria-label="[^"]+"/, m[0]);
});

// #453 CEO review: the paths of pm/lobby453-a11y.mjs (24 browser checks on 320×568) kept by their source here.
test('rules on request: every socket and the room conditions open a note; the note closes back to its element', () => {
	const camp = read('../public/js/camp.js'), main = read('../public/js/main.js'), ui = read('../public/js/ui.js');
	for (const slot of SHELF) {
		const lines = socketRule(slot, { id: 'x', facet: null });
		assert.ok(lines.length >= 2 && lines.every((l) => l.endsWith('.')), slot);
		assert.match(lines.join(' '), /на силу героя не влияет/);
	}
	assert.match(socketRule('hat', { id: 'crown', facet: 'Искра' }).join(' '), /Огранка: Искра\./);
	// Every socket is a button: an own hat opens the picker, an own sign or plate the shop, the rest the note.
	assert.match(camp, /const s = mk\(doc, 'button', 'camp-socket'\);/);
	assert.match(camp, /showRule\(s, \[label, \.\.\.socketRule\(slot, item\)\]\)/);
	// The guest's conditions are a button with the note; the host's open the settings.
	assert.match(camp, /const box = mk\(doc, 'button', 'camp-conds-row'\);/);
	assert.match(camp, /showRule\(box, \['Условия комнаты'/);
	// The note: a dialog with ×, Esc and a tap outside; the focus back to the element by its key after a redraw.
	assert.match(camp, /rule\.setAttribute\('role', 'dialog'\)/);
	assert.match(camp, /ruleClose\.setAttribute\('aria-label', 'Закрыть'\)/);
	assert.match(camp, /data-rule-key="\$\{key\}"/);
	// Closed heroes, hats and looks explain themselves in the same note, not in a toast.
	assert.match(main, /heroRule\(id, \[`\$\{HEROES\[id\]\.name\} пока закрыт\.`/);
	assert.equal((main.match(/onLocked: \(text, b\) => ruleNote\(b, \[text\]\)/g) || []).length, 2);
	assert.match(read('../public/js/hats.js'), /onLocked\?\.\(b\.lockedText, b\)/);
	assert.match(read('../public/js/cosmetics.js'), /onLocked\?\.\(b\.lockedText, b\)/);
	// The picker: a dialog with ×; Esc closes a note over it first, then the picker, back to the hat socket.
	assert.match(html, /id="camp-pick" class="camp-pick" role="dialog"/);
	assert.match(html, /id="camp-pick-close"[^>]*aria-label="Закрыть"/);
	assert.match(main, /!document\.querySelector\('\.camp-rule:not\(\[hidden\]\)'\)/);
	// Hero buttons keep their names: the chosen one is pressed, a closed one says so in words.
	assert.match(ui, /card\.setAttribute\('aria-pressed', String\(hid === id\)\)/);
	assert.match(ui, /el\('span', 'hero-sr', ', закрыт'\)/);
});

test('phone: the picker stays reachable from the closeup, names stay for the screen reader', () => {
	const phone = css.slice(css.indexOf('@media (max-width: 560px)'));
	// The closeup hides the hero row but not the picker inside its box (it was the hidden parent).
	assert.match(phone, /#screen-lobby\.camp\.camp-focus #lobby-hero-box > :not\(\.camp-pick\) \{ display: none; \}/);
	assert.doesNotMatch(css, /camp-focus #lobby-hero-box \{ display: none; \}/);
	// Above the bottom with «Готов» and «В ночь»: it scrolls.
	assert.match(phone, /\.camp-pick \{ top: 52px;[^}]*max-height: calc\(100dvh - 52px - 148px\); \}/);
	// Names hidden for the eye only, never display: none.
	assert.doesNotMatch(phone, /\.hero-name[^{]*\{[^}]*display: none/);
	assert.match(phone, /\.hero-card \.hero-name,\s*#screen-lobby\.camp \.hero-taken \{\s*position: absolute !important;[^}]*clip-path: inset\(50%\);/);
});

test('camp CSS: own font, pixel art at whole sizes, readable text, phone targets, scoped to the camp', () => {
	for (const f of ['500-cyrillic', '500-latin', '700-cyrillic', '700-latin']) {
		assert.match(css, new RegExp(`url\\(/fonts/alegreya-sc-${f}\\.woff2\\)`));
		assert.ok(fs.existsSync(new URL(`../public/fonts/alegreya-sc-${f}.woff2`, import.meta.url)), f);
	}
	assert.match(css, /font-variant-numeric: lining-nums tabular-nums/);
	assert.match(css, /image-rendering: pixelated/);
	for (const m of css.matchAll(/font-size: (\d+)px/g)) assert.ok(+m[1] >= 16 || +m[1] === 0, `font-size ${m[1]}px`);
	// No boards, bevels or gradients on the interface: a gradient is only light (the fire on the ground, the beam over the
	// chosen place, the glow of «моё» — components.md «Код: луч над выбранным, подсветка „моё“»).
	for (const rule of css.split('}').filter((r) => r.includes('gradient('))) {
		assert.match(rule.split('{')[0].trim(), /^#screen-lobby\.camp \.camp-scene::(before|after)$|\.selected::before$|\.mine \.camp-body::after$/, rule);
	}
	assert.doesNotMatch(css, /body:has\(#screen-lobby/, 'phone floats stay in style.css (#194)');
	for (const rule of css.split('}')) {
		const sel = rule.split('{').at(-2)?.trim();
		if (!sel || sel.startsWith('@') || /^(from|to|\d+%)$/.test(sel) || sel === '') continue;
		if (/font-family|src:/.test(rule) && !sel.includes('#screen-lobby')) continue;
		for (const one of sel.split(',')) assert.match(one.trim(), /#screen-lobby\.camp|^:root/, `scoped: ${one.trim()}`);
	}
	const phone = css.slice(css.indexOf('@media (max-width: 560px), (max-height: 500px)'));
	assert.match(phone, /\.camp-seat \{[^}]*height: 118px/);
	assert.match(phone, /\.camp-socket \{ width: 40px; height: 40px; \}/);
	assert.match(phone, /button\.camp-socket::before \{ content: ''; position: absolute; inset: -2px; \}/, 'touch area 44');
	assert.match(phone, /\.camp-bottom \{ position: sticky;[^}]*bottom: 0;/);
});

console.log('Camp lobby (#453): seats, shelf, swipe, art key, markup and CSS: OK');
