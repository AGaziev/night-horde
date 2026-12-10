import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import {
	SEATS, SHELF, SEAT_SPOTS, seatTable, shelfOf, plateOf, readyCount, seatLabel, nextSeated, swipeDir, arrivals,
	scaleFor, seatScales, SEAT_GEOMETRY, SEAT_ELLIPSE, FIRE_SPOT, PHONE_CELLS, seatPerspective,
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

test('places stand on an ellipse round the fire, turned to it, far ones smaller and darker', () => {
	const [fx, fy] = FIRE_SPOT;
	for (const [i, g] of SEAT_GEOMETRY.entries()) {
		assert.ok(g.x > 5 && g.x < 95 && g.y > 15 && g.y < 90, `place ${i} inside the scene`);
		const nx = (g.x - fx) / SEAT_ELLIPSE[0], ny = (g.y - fy) / SEAT_ELLIPSE[1];
		assert.ok(Math.abs(nx * nx + ny * ny - 1) < 0.02, `place ${i} on the ellipse`);
		assert.equal(g.face, g.x > fx ? -1 : 1, `place ${i} turned to the fire`);
		assert.ok(Math.abs(g.x - fx) > 10, `place ${i} does not hide the fire`);
	}
	const far = seatPerspective(0), near = seatPerspective(1);
	assert.ok(far.scale < 1 && near.scale > 1 && near.scale / far.scale < 1.4, 'a little smaller, not another size');
	assert.ok(far.light < 1 && near.light > 1);
	// Depth follows the height on the screen: lower places are nearer.
	const byY = [...SEAT_GEOMETRY].sort((a, b) => a.y - b.y);
	for (let i = 1; i < byY.length; i++) assert.ok(byY[i].depth >= byY[i - 1].depth);
	// Phone: the eight cells round the middle one, where the fire is.
	const cells = PHONE_CELLS.map(([r, c]) => `${r},${c}`);
	assert.equal(new Set(cells).size, SEATS);
	assert.ok(!cells.includes('2,2'));
	assert.ok(PHONE_CELLS.every(([r, c]) => r >= 1 && r <= 3 && c >= 1 && c <= 3));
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

test('every place at the fire shares one whole multiple', () => {
	assert.equal(scaleFor(50, 112), 2);
	assert.equal(scaleFor(500, 112), 1, 'never below 1');
	// Standing bodies of ~44 art px give ×2; a sitting one of 34 alone would give ×3 — together they stay ×2.
	assert.deepEqual(seatScales([44, 46]), { seat: 2, phone: 1 });
	assert.deepEqual(seatScales([34, 36]), { seat: 3, phone: 2 });
	assert.deepEqual(seatScales([34, 44]), { seat: 2, phone: 1 });
	assert.deepEqual(seatScales([NaN, 0]), { seat: null, phone: null });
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
		assert.match(rule.split('{')[0].trim(), /^#screen-lobby\.camp \.camp-scene::before$|\.selected::before$|\.mine \.camp-body::after$/, rule);
	}
	assert.doesNotMatch(css, /body:has\(#screen-lobby/, 'phone floats stay in style.css (#194)');
	for (const rule of css.split('}')) {
		const sel = rule.split('{').at(-2)?.trim();
		if (!sel || sel.startsWith('@') || /^(from|to|\d+%)$/.test(sel) || sel === '') continue;
		if (/font-family|src:/.test(rule) && !sel.includes('#screen-lobby')) continue;
		for (const one of sel.split(',')) assert.match(one.trim(), /#screen-lobby\.camp|^:root/, `scoped: ${one.trim()}`);
	}
	const phone = css.slice(css.indexOf('@media (max-width: 560px), (max-height: 500px)'));
	assert.match(phone, /\.camp-seat \{[^}]*min-height: 44px/);
	assert.match(phone, /\.camp-socket \{ width: 44px; height: 44px; \}/);
	assert.match(phone, /\.camp-bottom \{ position: sticky; bottom: 0;/);
});

console.log('Camp lobby (#453): seats, shelf, swipe, art key, markup and CSS: OK');
