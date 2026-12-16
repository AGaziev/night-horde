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
const { sheetVars, sitSheets, sitFromAtlas, hatsSit, HAT_RULES, UI_SCALE } = await import('data:text/javascript;base64,' + Buffer.from(artSource).toString('base64'));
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

test('achievement signs at the fire and in the closeup, direct sign picker (#596)', () => {
	const camp = read('../public/js/camp.js');
	assert.match(camp, /p\.hat/);
	assert.match(artSource, /HATS_SIT_URL\]/);
	assert.match(html, /<h3 id="lobby-hats-title">Знак достижения<\/h3>/);
	assert.doesNotMatch(html, /lobby-cosmetics|cos-status|sign-picker/);
	assert.match(html, /id="lobby-hats" class="hat-pick" role="radiogroup"/);
	assert.match(html, /id="camp-pick" class="camp-pick" role="dialog"/);
});

test('achievement sign and shop sign occupy distinct sockets, independently of legacy cos (#596)', () => {
	assert.deepEqual(SHELF, ['hat', 'sign', 'weapon', 'plate', 'set']);
	const bare = shelfOf({ name: 'x' });
	assert.deepEqual(bare.map((s) => s.slot), SHELF);
	assert.ok(bare.every((s) => s.id === null && s.facet === null));
	const full = shelfOf({ hat: 'crown', cos: 'dawn', wear: { sign: 's_owl', plate: 'p_parchment', title: 't_midnight', weapon: 'w_future', facets: { sign: 'gold', hat: 'x' } } });
	const by = Object.fromEntries(full.map((s) => [s.slot, s]));
	assert.equal(by.look, undefined);
	assert.equal(by.hat.id, 'crown');
	assert.equal(by.hat.name, 'Призрачная корона');
	for (const cos of ['dawn', 'keeper', 'hunter']) assert.deepEqual(shelfOf({ cos }), bare);
	assert.equal(by.sign.id, 's_owl');
	assert.equal(by.sign.facet, 'gold');
	assert.equal(by.hat.facet, null);
	assert.equal(by.plate.id, 'p_parchment');
	assert.equal(by.weapon.id, 'w_future', 'a later wave thing still shows its socket as taken');
	assert.equal(by.set.id, null);
	// A thing of the wrong slot does not land in a socket.
	assert.equal(shelfOf({ wear: { sign: 'p_parchment' } })[1].id, null);
	assert.equal(shelfOf({ hat: 'not-a-sign' })[0].id, null);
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

test('the sitting hats of #452 by the rule of #468: hats-sit.json is read without code, bad records left out', () => {
	const json = {
		cell: [32, 32], frames: 4, anchor: [16, 30],
		hats: {
			crown: { file: 'hat_crown_sit.png', mount: 'hat_crown_sit_mount.png' }, halo: { file: '../x.png', mount: null },
			hood: { file: 'hat_hood_sit.png', anchor: [16, 11], variants: { ranger: 'hat_hood_sit_ranger.png', smith: '../y.png' } },
		},
		place: {
			witch: { crown: { rule: 'part', sheet: 'mount', points: [[1, 2], [1, 2], [1, 2], [1, 2]] }, feather: { rule: 'no', points: [] } },
			knight: { crown: { rule: 'over', sheet: 'base', points: [[1, 2]] }, halo: { rule: 'float', sheet: 'base', points: [['a', 1]] } },
			ranger: { hood: { rule: 'cover', sheet: 'ranger', points: [[3, 4]] } },
			smith: { hood: { rule: 'full', sheet: 'smith', points: [[3, 4]] } },
		},
	};
	const fit = hatsSit(json);
	assert.deepEqual(fit.sheets, [
		{ id: 'hatsit_crown', file: 'hat_crown_sit.png', anchor: [16, 30] }, { id: 'hatsit_crown_mount', file: 'hat_crown_sit_mount.png', anchor: [16, 30] },
		{ id: 'hatsit_hood', file: 'hat_hood_sit.png', anchor: [16, 11] }, { id: 'hatsit_hood_ranger', file: 'hat_hood_sit_ranger.png', anchor: [16, 11] },
	], 'own anchor of a hat; hero variants; no paths');
	assert.deepEqual(fit.place, {
		witch: { crown: { rule: 'part', sheet: 'hatsit_crown_mount', points: json.place.witch.crown.points }, feather: { rule: 'no', sheet: 'hatsit_feather', points: [] } },
		ranger: { hood: { rule: 'cover', sheet: 'hatsit_hood_ranger', points: [[3, 4]] } },
		smith: { hood: { rule: 'full', sheet: 'hatsit_hood', points: [[3, 4]] } },
	}, 'unknown rule and broken points are left out; a hero sheet only when it is listed');
	assert.deepEqual(hatsSit(null).place, {});
	assert.deepEqual(HAT_RULES, ['full', 'part', 'cover', 'float', 'no']);
});

// The data of #452 kept for #468 (not applied in the lobby: hats are out by the owner's decision): every hero × hat ×
// frame, the hat anchor on the point in the cell.
test('every sitting hero wears every hat on its head in every frame: no stack in the air, the halo floats close (#453, #468)', () => {
	const ui = JSON.parse(read('../public/sprites/ui.json'));
	const fit = hatsSit(JSON.parse(read('../public/sprites/hats-sit.json')));
	const heroes = sitFromAtlas(ui, null);
	const png = (f) => decodePng(fs.readFileSync(new URL('../public/sprites/' + f, import.meta.url)));
	const hatPng = Object.fromEntries(fit.sheets.map(({ id, file, anchor }) => [id, { ...png(file), anchor }]));
	const hats = ['banner', 'crown', 'feather', 'halo', 'hood', 'horns'];
	let worn = 0;
	for (const hero of Object.keys(HEROES)) {
		const e = heroes[hero];
		const body = png(e.file);
		const [cw, ch] = e.cell;
		const solid = (k, x, y) => x >= 0 && y >= 0 && x < cw && y < ch && body.px[(y * body.width + k * cw + x) * 4 + 3] > 127;
		for (const hat of hats) {
			const p = fit.place[hero]?.[hat];
			assert.ok(p, `${hero} × ${hat}: a rule`);
			if (p.rule === 'no') continue;
			assert.equal(p.points.length, e.frames, `${hero} × ${hat}: a point per frame`);
			const sheet = hatPng[p.sheet];
			assert.ok(sheet, p.sheet);
			for (let k = 0; k < e.frames; k++) {
				const [px0, py0] = p.points[k];
				const ox = px0 - sheet.anchor[0], oy = py0 - sheet.anchor[1];
				let touch = 0, lowest = -1;
				const cols = new Set();
				for (let y = 0; y < fit.cell[1]; y++) for (let x = 0; x < fit.cell[0]; x++) {
					if (sheet.px[(y * sheet.width + k * fit.cell[0] + x) * 4 + 3] <= 127) continue;
					const X = ox + x, Y = oy + y;
					if (Y > lowest) lowest = Y;
					cols.add(X);
					// Touches: the hat pixel is on the hero or right above one.
					if (solid(k, X, Y) || solid(k, X, Y + 1)) touch++;
				}
				assert.ok(lowest >= 0, `${hero} × ${hat} frame ${k}: the hat is drawn`);
				if (p.rule === 'float') {
					// The halo: over the head, not on it, at most 4 px of art above the hero under it (its own columns: the
					// spear of the spearmaiden is higher and aside).
					let top = ch;
					for (const x of cols) for (let y = 0; y < top; y++) if (solid(k, x, y)) { top = y; break; }
					const gap = top - lowest - 1;
					assert.ok(gap >= 1 && gap <= 4, `${hero} × halo frame ${k}: ${gap} px above the head`);
				} else assert.ok(touch >= 2, `${hero} × ${hat} frame ${k} (${p.rule}): hangs in the air`);
				worn++;
			}
		}
	}
	// 48 pairs × 4 frames, 8 pairs «no» by the rule of #468.
	assert.equal(worn, (48 - 8) * 4);
	// The hood of 40 px art: a sheet of its own for the heroes with a native hood or a tall head (#452, 2417c86).
	for (const hero of ['ranger', 'herald', 'stormcaller', 'spearmaiden']) assert.equal(fit.place[hero].hood.sheet, `hatsit_hood_${hero}`, hero);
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
	assert.match(socketRule('sign', { id: 's_owl', facet: 'Искра' }).join(' '), /Огранка: Искра\./);
	// Every socket is a button: an achievement sign opens the picker, an own sign or plate the shop, the rest the note.
	assert.match(camp, /const s = mk\(doc, 'button', 'camp-socket'\);/);
	assert.match(camp, /showRule\(s, \[label, \.\.\.socketRule\(slot, item\)\]\)/);
	// The guest's conditions are a button with the note; the host's open the settings.
	assert.match(camp, /const box = mk\(doc, 'button', 'camp-conds-row'\);/);
	assert.match(camp, /showRule\(box, \['Условия комнаты'/);
	// The note: a dialog with ×, Esc and a tap outside; the focus back to the element by its key after a redraw.
	assert.match(camp, /rule\.setAttribute\('role', 'dialog'\)/);
	assert.match(camp, /ruleClose\.setAttribute\('aria-label', 'Закрыть'\)/);
	assert.match(camp, /data-rule-key="\$\{key\}"/);
	// Closed heroes and signs explain themselves in the same note, not in a toast.
	assert.match(main, /heroRule\(id, \[`\$\{HEROES\[id\]\.name\} пока закрыт\.`/);
	assert.equal((main.match(/onLocked: \(text, b\) => ruleNote\(b, \[text\]\)/g) || []).length, 1);
	assert.match(read('../public/js/hats.js'), /onLocked\?\.\(b\.lockedText, b\)/);
	assert.doesNotMatch(main, /store\.set\('nh\.cos'|t: 'cos'|renderCosmetics/);
	// The picker: a dialog with ×; Esc closes a note over it first, then the picker, back to the sign socket.
	assert.match(html, /id="camp-pick" class="camp-pick" role="dialog"/);
	assert.match(html, /id="camp-pick-close"[^>]*aria-label="Закрыть"/);
	assert.match(main, /!document\.querySelector\('\.camp-rule:not\(\[hidden\]\)'\)/);
	// The ember on a touch screen marks every element with a rule (components.md): 6×6 wax, upper left.
	const ember = css.slice(css.indexOf('@media (pointer: coarse)'));
	for (const sel of ['.camp-conds-row[aria-haspopup]::after', '.camp-socket[aria-haspopup]::after', '.hero-card.locked::after',
		'.hero-card.taken::after', '.hat-btn.hat-locked::after']) assert.ok(ember.includes(sel), sel);
	assert.match(ember, /width: 6px;\s*height: 6px;\s*background: var\(--wax\);/);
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

// #502. Compare actual opaque pixels, including every animation phase and every walk/sit point.
test('six floating signs keep a transparent row above the eight native headpieces', () => {
	const manifest = JSON.parse(read('../public/sprites/manifest.json'));
	const sit = hatsSit(JSON.parse(read('../public/sprites/hats-sit.json')));
	const png = (file) => decodePng(fs.readFileSync(new URL('../public/sprites/' + file, import.meta.url)));
	const forbidden = new Set([0xffd54f, 0xb3e5fc, 0x82e8ff, 0x4fc3f7, 0xff8a32, 0xe1f5fe]);
	let lowest = -Infinity;
	for (const id of ['crown', 'horns', 'feather', 'banner', 'hood', 'halo']) {
		const sheet = manifest['hat_' + id];
		const { px, width } = png(sheet.file);
		const palette = new Set(), phases = new Set();
		let maxWidth = 0, maxHeight = 0;
		for (let k = 0; k < sheet.frames; k++) {
			const xs = [], ys = [], rows = [];
			for (let y = 0; y < 64; y++) {
				const start = (y * width + k * 64) * 4;
				rows.push(px.subarray(start, start + 256));
				for (let x = 0; x < 64; x++) {
					const offset = start + x * 4;
					if (!px[offset + 3]) continue;
					assert.equal(px[offset + 3], 255);
					const color = px.readUIntBE(offset, 3);
					assert.ok(!forbidden.has(color), id);
					palette.add(color);
					xs.push(x);
					ys.push(y);
				}
			}
			assert.ok(xs.length, id + ' empty frame ' + k);
			phases.add(Buffer.concat(rows).toString('base64'));
			maxWidth = Math.max(maxWidth, Math.max(...xs) - Math.min(...xs) + 1);
			maxHeight = Math.max(maxHeight, Math.max(...ys) - Math.min(...ys) + 1);
			lowest = Math.max(lowest, Math.max(...ys) - sheet.anchor[1]);
		}
		if (id !== 'halo') {
			assert.ok(maxWidth <= 36 && maxHeight <= 16, id);
			assert.ok(phases.size > 1, id);
		}
		console.log(id, sheet.frames, 'frames', sheet.fps, 'fps', maxWidth, '×', maxHeight,
			[...palette].map((c) => '#' + c.toString(16).padStart(6, '0')).join(' '));
	}
	for (const hero of Object.keys(HEROES)) {
		for (const seated of [false, true]) {
			const points = seated ? sit.place[hero].halo.points : manifest[hero].hatHalo;
			const { px, width } = png(seated ? hero + '_sit.png' : manifest[hero].file);
			assert.equal(points.length, 4);
			for (const [k, [, anchor]] of points.entries()) {
				for (let y = 0; y <= anchor + lowest + 1; y++) for (let x = 0; x < 96; x++) {
					// Only the tip of the spear passes in front of a sign, never the head.
					if (hero === 'spearmaiden' && (seated ? x >= 47 && x <= 53 : x >= 52 && x <= 62)) continue;
					assert.equal(px[(y * width + k * 96 + x) * 4 + 3], 0, `${hero} seated=${seated} frame=${k} (${x},${y})`);
				}
			}
		}
	}
});
