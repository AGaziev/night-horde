// #387: every hero has a verb gauge under the hp bar during the run — from the real snapshot (p[15] + mob) to the bar
// drawn by the renderer. v55: Копейщица had [0, 0] in every sample and Ведьма / Страж (out of the stance) drew nothing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { Room } from './game.js';
import { requestDash } from './mobility.js';
import { onVerbHit } from './hero-verbs.js';
import { HEROES, HERO_VERBS, TICK_HZ } from '../public/shared/content.js';
import { verbFrac, dashFrac } from '../public/shared/verb-gauge.js';

const P_VERB = 15, ALL = Object.keys(HEROES);
const dt = 1 / TICK_HZ;
const tick = (r, n = 1) => { for (let i = 0; i < n; i++) r.tick(dt); };

function room(hero) {
	const r = new Room('GAUGE', () => {});
	r.addPlayer(1, 'P1', hero);
	r.start();
	r.enemies.length = 0;
	r.time = 100;
	r.spawn = () => {};
	r.nextEliteT = r.nextInvasionT = Infinity;
	r.peaks = [];
	const h = r.heroes.get(1);
	h.x = h.y = 0; h.weapons.clear(); h.iframes = 0; h.movedT = r.time;
	return { r, h };
}

// The snapshot the clients get, and the gauge the renderer would draw from it.
function gauge(r, pid = 1) {
	let msg = null;
	r.sendSnapshot = (m) => { msg = m; };
	r.snapshot();
	const row = msg.p.find((p) => p[0] === pid), mob = msg.mob.find((m) => m[0] === pid);
	return { verb: row[P_VERB], mob, tm: msg.tm, frac: verbFrac(r.heroes.get(pid).hero, row[P_VERB], mob, msg.tm) };
}

const dash = (r, request = 1) => requestDash(r, 1, { run: r.runLog?.id, request, expiresAt: Date.now() + 1000, x: 1, y: 0 });

test('all 8 heroes: the run snapshot gives a gauge 0..1 (never null) — the bar is always drawn', () => {
	assert.equal(ALL.length, 8);
	for (const hero of ALL) {
		const { r } = room(hero);
		tick(r, 3);
		const g = gauge(r);
		assert.ok(Array.isArray(g.verb), `${hero}: p[15]`);
		assert.ok(Number.isFinite(g.frac) && g.frac >= 0 && g.frac <= 1, `${hero}: gauge ${g.frac}`);
	}
	assert.equal(verbFrac('nobody', [0, 0], null, 0), null);
});

for (const hero of ['spearmaiden', 'witch']) {
	test(`${HEROES[hero].name}: the gauge is the dash readiness — empty after the dash, refills, full when ready`, () => {
		const { r, h } = room(hero);
		assert.equal(gauge(r).frac, 1, 'never dashed: ready');
		dash(r);
		assert.ok(h.dashReadyAt > r.time, 'dashed');
		tick(r, 1);
		const after = gauge(r).frac;
		assert.ok(after < 0.1, `right after the dash: ${after}`);
		tick(r, TICK_HZ * 2);
		const mid = gauge(r).frac;
		assert.ok(mid > after && mid < 1, `refilling: ${after} → ${mid}`);
		tick(r, Math.ceil(TICK_HZ * (h.dashReadyAt - r.time)) + 1);
		assert.equal(gauge(r).frac, 1, 'ready again');
	});
}

test('Копейщица: pierced foes refund the dash — the gauge jumps forward, the start stays', () => {
	const { r, h } = room('spearmaiden');
	for (let i = 0; i < 4; i++) {
		const e = r.spawnEnemy('ghoul', [h], 1);
		Object.assign(e, { x: 60 + i * 40, y: 0, hp: 1e6, maxHp: 1e6, speed: 0, dmg: 0 });
	}
	r.rebuildGrid();
	const { r: plain, h: ph } = room('spearmaiden');
	dash(r); dash(plain);
	tick(r, 1); tick(plain, 1);
	assert.ok(h.verb.stats.refund > 0, 'refunded');
	const [mob, pmob] = [gauge(r).mob, gauge(plain).mob];
	assert.ok(Math.abs((mob[2] - mob[4]) - (pmob[2] - pmob[4])) < 0.02, 'same start (readyAt − cooldown)');
	assert.ok(gauge(r).frac > gauge(plain).frac, `refund fills: ${gauge(plain).frac} → ${gauge(r).frac}`);
	assert.ok(ph.dashReadyAt > h.dashReadyAt);
});

test('Страж: out of the stance the gauge builds up while he stands, in the stance it is «Твёрдость»', () => {
	const { r, h } = room('knight');
	h.movedT = r.time; // just moved
	assert.equal(gauge(r).frac, 0, 'moving: empty, but drawn');
	r.time += HERO_VERBS.knight.stanceAfter / 2;
	const half = gauge(r);
	assert.equal(half.verb[0], 0, 'not yet in the stance');
	assert.ok(half.frac > 0.3 && half.frac < 0.7, `half way: ${half.frac}`);
	tick(r, Math.ceil(TICK_HZ * HERO_VERBS.knight.stanceAfter) + 1);
	assert.equal(gauge(r).verb[0], 1, 'in the stance');
	assert.equal(gauge(r).frac, 0, 'firmness starts empty');
	const src = { weapon: 'whip', tags: ['phys'] };
	const e = r.spawnEnemy('ghoul', [h], 1);
	Object.assign(e, { x: 900, y: 900, hp: 1e6, maxHp: 1e6, speed: 0, dmg: 0 });
	for (let i = 0; i < HERO_VERBS.knight.firm - 1; i++) onVerbHit(r, h, e, 1, src);
	assert.equal(gauge(r).frac, 1, 'full: the next own hit strikes');
});

test('dashFrac: cooldown math and the refund invariant', () => {
	assert.equal(dashFrac([1, 1, 108, 0, 8], 103), 0.375);
	assert.equal(dashFrac([1, 1, 105, 0, 5], 103), 0.6, 'refund of 3 s: same start, more filled');
	assert.equal(dashFrac([1, 1, 105, 0, 5], 105), 1);
	assert.equal(dashFrac(undefined, 3), 1);
});

test('renderer: drawVerbBar paints a pixel bar for all 8 heroes (opaque fills, whole pixels, no glow)', async () => {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verb-gauge-client-'));
	try {
		fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
		const dir = new URL('../public/js/', import.meta.url);
		for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
			fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
				(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href)));
		}
		const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
		for (const hero of ALL) {
			const { r } = room(hero);
			tick(r, 3);
			const g = gauge(r);
			const rects = [], bad = [];
			const ctx = new Proxy({ fillRect: (x, y, w, h) => rects.push([x, y, w, h]) }, {
				set(t, k, v) {
					if (k === 'shadowBlur' && v) bad.push('shadowBlur');
					if (k === 'globalAlpha' && v !== 1) bad.push('globalAlpha');
					if (k === 'fillStyle' && /rgba|hsla/.test(v)) bad.push(v);
					t[k] = v;
					return true;
				},
				get: (t, k) => (k in t ? t[k] : () => {}),
			});
			const rd = Object.create(Renderer.prototype);
			rd.drawVerbBar(ctx, 1, hero, g.verb, 100.4, 129.6, true, 1, g.mob, g.tm);
			assert.ok(rects.length >= 2, `${hero}: the bar is drawn`);
			assert.deepEqual(bad, [], `${hero}: pixel style`);
			assert.ok(rects.every((q) => q.every(Number.isInteger)), `${hero}: whole pixels`);
		}
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
	}
});
