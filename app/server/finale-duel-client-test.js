import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FINALE } from '../public/shared/content.js';

// #42 the finale duel on the client: the Lord's needle spokes are a telegraph like lanes and warn circles (they count
// the windup down, wait over a pause, go with clearTelegraphs), the snapshot's duel phase and window reach finale(),
// a phase roar shakes the screen and reaches the UI, and an older server's six-field `fin` still reads.
const file = new URL('../public/js/game.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const events = [];
const g = new Game({ send() {} }); g.me = 1;
g.onEvent = (...a) => events.push(a);
g.begin({ players: [{ pid: 1, hero: 'knight', name: 'One', x: 0, y: 0 }] });

// Spokes: [x, y, a0, n, len, delay].
g.effect(['lspk', 100, 50, 0.25, 16, 572, 1.2]);
assert.equal(g.spokes.length, 1, 'spokes are kept');
assert.deepEqual([g.spokes[0].x, g.spokes[0].y, g.spokes[0].a0, g.spokes[0].n, g.spokes[0].len, g.spokes[0].life], [100, 50, 0.25, 16, 572, 1.2]);
g.updateEffects(0.5);
g.setPause(true, false);
for (let i = 0; i < 120; i++) g.updateEffects(1 / 60);
assert.ok(g.spokes.length === 1 && Math.abs(g.spokes[0].t - 0.5) < 1e-9, 'they wait over a pause');
g.setPause(false);
g.updateEffects(0.69);
assert.equal(g.spokes.length, 1, 'shown for the whole windup');
g.updateEffects(0.02);
assert.equal(g.spokes.length, 0, 'gone when the needles fly');
g.effect(['lspk', 0, 0, 0, 999, 500, 1.2]);
assert.equal(g.spokes[0].n, 64, 'the spoke count is bounded');
g.clearTelegraphs();
assert.equal(g.spokes.length, 0, 'cleared with the other telegraphs (reconnect, new run)');

{
	const living = new Game({send() {}});
	living.begin({ruleset:'living',players:[{pid:1,hero:'smith',name:'One',x:0,y:0}]});
	living.effect(['warn',180,0,80,1.6]);
	living.effect(['ldark',90,0,40,2]);
	assert.equal(living.warns.length,1);
	living.effect(['finph',2,1.4,0,0,0,1]);
	assert.equal(living.warns.length,0);
	assert.equal(living.lordDarks.length,1);
}

// The phase roar.
g.shake = 0;
g.effect(['finph', 2, 1.4, 0, 0]);
assert.ok(g.shake >= 10 && g.evoFlash, 'shake and flash');
assert.deepEqual(events.at(-1), ['finph', 2, 0]);
g.effect(['finph', 3, 1.4, 0, 0, 1]);
assert.deepEqual(events.at(-1), ['finph', 3, 1], 'the rage says the ring closed on the group');

// finale(): the duel phase and the window from the snapshot; an older server sends six fields.
const snap = (fin) => ({ at: performance.now() / 1000, fin });
g.latest = () => snap([2, 40, 0, 0, 440, 440, 2, 1.5]);
const f = g.finale();
assert.ok(f.duel === 2 && f.open > 1.4 && f.open <= 1.5 && f.phase === 2 && f.r1 === 440, JSON.stringify(f));
g.latest = () => snap([3, 40, 0, 0, 440, 440]);
const old = g.finale();
assert.ok(old.duel === 0 && old.open === 0 && old.phase === 3, 'older server: no duel fields');
console.log('Finale duel (client): needle spokes as a telegraph, phase roar, duel phase and window in finale(), older fin: OK');

// #208 «Полночный вальс» on the client: the new shapes are telegraphs (kept for their windup, wait over a pause, go with
// clearTelegraphs), Midnight and the heart reach the UI, the heart's radius reaches finale(), the renderer draws them.
{
	delete g.latest; // the real snapshot buffer again (the duel checks above stubbed it)
	g.clearTelegraphs();
	events.length = 0;
	g.effect(['lring', 10, 20, 190, 480, 1.4]);
	g.effect(['lcone', 0, 0, 0.5, 150, 340, 1.2]);
	g.effect(['lwhirl', 0, 0, 0.1, 3, 0.873, 2.4, 200, 1.2]);
	g.effect(['ldark', 5, 5, 100, 5]);
	g.effect(['light', 300, 0, 75, 2.4, 2]);
	g.effect(['mid', 2.4, 2]);
	assert.deepEqual([g.lordBands[0].r0, g.lordBands[0].r1, g.lordBands[0].life], [190, 480, 1.4], 'the band of «Прилив»');
	assert.ok(Math.abs(g.lordCones[0].half - (75 * Math.PI) / 180) < 1e-9 && g.lordCones[0].r === 340, 'the cone of «Поклон»: half its arc');
	assert.ok(g.lordWhirls[0].arms === 3 && g.lordWhirls[0].dur === 2.4 && g.lordWhirls[0].speed === 200, 'the spiral of «Вихрь»');
	assert.ok(g.lordDarks[0].life === 5 && g.lordLights[0].cap === 2 && g.lordNight.length === 1, 'pools, islands, the night');
	assert.deepEqual(events.at(-1), ['mid', 2, 2.4], 'Midnight reaches the UI (with its windup for the banner)');
	g.updateEffects(1.3);
	assert.ok(g.lordCones.length === 0 && g.lordWhirls.length === 0 && g.lordBands.length === 1, 'each for its own windup');
	g.setPause(true, false);
	for (let i = 0; i < 120; i++) g.updateEffects(1 / 60);
	assert.equal(g.lordBands.length, 1, 'they wait over a pause');
	g.setPause(false);
	g.updateEffects(1.2);
	assert.ok(g.lordBands.length === 0 && g.lordLights.length === 0 && g.lordNight.length === 0 && g.lordDarks.length === 1, 'the pool stays its life');
	g.effect(['lwhirl', 0, 0, 0, 99, 1, 2, 200, 1.2]);
	assert.equal(g.lordWhirls[0].arms, 8, 'the arm count is bounded');
	g.clearTelegraphs();
	assert.ok([g.lordBands, g.lordCones, g.lordWhirls, g.lordDarks, g.lordLights, g.lordNight].every((l) => l.length === 0), 'cleared');
	// A reconnect: the server resends the telegraphs under way with the time left (`tele`), Midnight says so again.
	g.onTele({ t: 'tele', tm: 12.5, fx: [['mid', 1.6, 2], ['light', 300, 0, 75, 1.6, 2], ['light', -300, 0, 75, 1.6, 2], ['lring', 0, 0, 190, 480, 0.9]] });
	assert.ok(g.lordNight.length + g.teleWait.length >= 1 && events.at(-1)[0] === 'mid', 'Midnight is back with its banner');
	const back = [...g.lordLights, ...g.teleWait.filter(([l]) => l === g.lordLights).map(([, i]) => i)];
	assert.ok(back.length === 2 && back.every((l) => l.life === 1.6 && l.cap === 2), 'both islands with the time they have left');
	g.clearTelegraphs();
	g.effect(['lopen', 0, 0, 2.4, 260, 1.2]);
	g.effect(['lcrash', 0, 0, 2.2]);
	assert.deepEqual(events.slice(-2), [['lopen', 260], ['lcrash']], 'the heart and the crash reach the UI');
	g.latest = () => snap([3, 40, 0, 0, 440, 440, 3, 1.1, 260]);
	assert.equal(g.finale().openR, 260, 'the heart radius from the snapshot');
	g.latest = () => snap([2, 40, 0, 0, 440, 440, 2, 1.5]);
	assert.equal(g.finale().openR, 0, 'an older server: no radius (from anywhere)');

	// The renderer: every shape is drawn under and over the bodies, Midnight cuts the islands out of the dark.
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'finale-waltz-client-'));
	try {
		fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
		const dir = new URL('../public/js/', import.meta.url);
		for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
			fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
				(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href)));
		}
		const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
		const calls = [];
		const ctx = new Proxy({}, { get: (_, k) => (k === 'canvas' ? {} : (...a) => { calls.push([k, ...a]); }), set: () => true });
		const r = Object.create(Renderer.prototype);
		const game = { lordBands: [{ x: 0, y: 0, r0: 190, r1: 480, t: 0.7, life: 1.4 }], lordCones: [{ x: 0, y: 0, a: 0, half: 1.3, r: 340, t: 0.6, life: 1.2 }],
			lordWhirls: [{ x: 0, y: 0, a0: 0, arms: 3, spin: 0.87, dur: 2.4, speed: 200, t: 0.6, life: 1.2 }], lordDarks: [{ x: 0, y: 0, r: 100, t: 1, life: 5 }],
			lordLights: [{ x: 250, y: 0, r: 75, cap: 2, t: 1, life: 2.4 }, { x: -250, y: 0, r: 75, cap: 2, t: 1, life: 2.4 }], lordNight: [{ n: 2, t: 1, life: 2.4 }] };
		r.drawWaltz(ctx, game, 1, false);
		assert.ok(calls.some((c) => c[0] === 'fill' && c[1] === 'evenodd'), 'the band is a ring with a hole');
		const n0 = calls.length;
		r.drawWaltz(ctx, game, 1, true);
		const over = calls.slice(n0);
		assert.ok(over.filter((c) => c[0] === 'stroke').length >= 6 && !over.some((c) => c[0] === 'setLineDash'), '#725: a solid frame over the bodies');
		// The darkness pool is the atlas strip `lord_dark` (#218), its rim at r; no vector fill. Without the atlas — the edge only.
		calls.length = 0;
		r.sprites = { ready: true, get: (id) => (id === 'lord_dark' ? { fps: 6, frames: 4, body: 200, cw: 416, ch: 416, ax: 208, ay: 208, img: 'IMG', flip: 'FLIP' } : null) };
		r.drawWaltz(ctx, { lordBands: [], lordCones: [], lordWhirls: [], lordDarks: [{ x: 10, y: 20, r: 100, t: 1, life: 5 }] }, 1, false);
		const img = calls.find((c) => c[0] === 'drawImage');
		assert.ok(img && img[1] === 'IMG' && img[4] === 416 && Math.abs(img[8] - 208) < 1e-9 && Math.abs(img[6] - (10 - 104)) < 1e-9, `the pool strip: its rim on r 100: ${JSON.stringify(img)}`);
		assert.ok(!calls.some((c) => c[0] === 'fill' || c[0] === 'arc'), 'no procedural fill of the pool');
		const drawnAt = (t) => {
			calls.length = 0;
			r.drawWaltz(ctx, { lordBands: [], lordCones: [], lordWhirls: [], lordDarks: [{ x: 10, y: 20, r: 100, t, life: 5 }] }, 1, false);
			return calls.some((c) => c[0] === 'drawImage');
		};
		assert.ok(drawnAt(4.25) && !drawnAt(4.3), 'it blinks in its last 0.8 s (it is about to dry up)');
		r.sprites = null;
		calls.length = 0;
		r.drawMidnight(ctx, game, 1, -500, -500, 500, 500);
		const arcs = calls.filter((c) => c[0] === 'arc' && c[3] === 75);
		assert.ok(calls.some((c) => c[0] === 'fill' && c[1] === 'evenodd') && arcs.length >= 4, 'the dark with the islands cut out, the islands drawn');
		calls.length = 0;
		r.drawMidnight(ctx, { lordNight: [], lordLights: [] }, 1, 0, 0, 1, 1);
		r.drawWaltz(ctx, { lordBands: [], lordCones: [], lordWhirls: [], lordDarks: [] }, 1, true);
		assert.equal(calls.length, 0, 'nothing to draw — nothing drawn');
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
	}
	console.log('Finale waltz (client): band, cone, spiral, pools, islands and Midnight as telegraphs; the heart radius; drawn: OK');
}

// #208 wave 2: «Капкан», «Цепь», «Метка» are telegraphs; the caught one stands and tugs (only a change of side is sent,
// no dash); the snapshot carries the caught and the «Рассветная метка» stacks; the renderer draws them.
{
	const sent = [];
	const w = new Game({ send: (m) => sent.push(m) }); w.me = 1;
	const ev2 = [];
	w.onEvent = (...a) => ev2.push(a);
	w.begin({ players: [{ pid: 1, hero: 'knight', name: 'One', x: 0, y: 0 }, { pid: 2, hero: 'witch', name: 'Two', x: 50, y: 0 }] });
	w.effect(['ltrap', 10, 20, 70, 1.4]);
	w.effect(['lchain', 1, 2, 2.2, 300]);
	w.effect(['lmark', 2, 140, 3]);
	assert.ok(w.lordTraps[0]?.r === 70 && w.lordChains[0]?.max === 300 && w.lordMarks[0]?.pid === 2, 'the three shapes are kept');
	assert.ok(ev2.some((e) => e[0] === 'lmark' && e[1] === 2) && ev2.some((e) => e[0] === 'lchain'), 'they reach the UI');
	w.clearTelegraphs();
	assert.ok(!w.lordTraps.length && !w.lordChains.length && !w.lordMarks.length, 'cleared');
	const s0 = { at: performance.now() / 1000, tm: 1, pMap: new Map(), trap: [[1, 100, 200, 2, 8, 2.5]], dawn: [[2, 3, 4.2]] };
	w.latest = () => s0;
	w.running = true;
	assert.deepEqual(w.myTrap(), { x: 100, y: 200, done: 2, need: 8, rust: 2.5 }, 'caught, from the snapshot');
	assert.equal(w.dawnOf(2), 3, 'the dawn stacks of an ally');
	w.tugAt = -1e9; // long ago
	const first = w.tug(-1);
	assert.ok(first && sent.at(-1)?.t === 'tug' && sent.at(-1).d === -1, 'a tug is sent');
	assert.ok(!w.tug(-1), 'the same side again is not');
	w.tugAt = -1e9; // long ago
	assert.ok(w.tug(1) && sent.at(-1).d === 1, 'the other side is');
	assert.ok(!w.tug(-1), 'not faster than the server counts');
	assert.equal(w.requestDash({ vector: () => ({ x: 1, y: 0 }) }), false, 'no dash while caught');
	w.effect(['ltrapped', 1, 8, 100, 200]);
	assert.ok(w.tugSide === 0 && ev2.some((e) => e[0] === 'ltrapped' && e[1] === 1 && e[2] === 8), 'caught: the side is reset, the UI told');
	w.effect(['ltrapx', 1, 'freed', 100, 200, 2]);
	assert.ok(ev2.some((e) => e[0] === 'ltrapx' && e[2] === 'freed' && e[3] === 2), 'freed by an ally');
	// #292: a «Рассветная метка» stack gained goes to the UI; main.js names it with its bonus, ui.js keeps a HUD line
	// with the stacks, the bonus and the seconds under the Lord's bar.
	w.effect(['ldawn', 1, 2]);
	assert.ok(ev2.some((e) => e[0] === 'ldawn' && e[1] === 1 && e[2] === 2), 'a dawn stack: the UI told');
	{
		const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
		const body = main.slice(main.indexOf("case 'ldawn':"), main.indexOf('break;', main.indexOf("case 'ldawn':")));
		assert.ok(body.includes("if (arg === state.me) ui.toast(`Рассветная метка ×${arg2}: +${Math.round(arg2 * FINALE.dawnMark.per * 100)}% по Владыке`, 'info');"), 'my stack: a toast with its name and bonus');
		const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
		assert.ok(ui.includes("snap.dawn?.find((d) => d[0] === game.me)") && ui.includes('dawnText(dawnN, +dawn[2], this.dawnShort)'), 'the HUD line: mine');
		// PR #300 review: a reconnect while the mark is on — its first snapshot already carries it, so the step-down of the
		// name starts from a number there too (undefined < 2 is false: the loop used to be skipped, the seconds cut off).
		assert.ok(ui.includes('this.dawnShort = dawnN ? this.dawnShort ?? 0 : 0;') && !/if \(!dawnN\) this\.dawnShort = 0;/.test(ui), 'the step-down is set on the first snapshot with a mark');
		const loop = ui.slice(ui.indexOf("for (const n = $('hud-boss-dawn');"), ui.indexOf('}', ui.indexOf("for (const n = $('hud-boss-dawn');")) + 1);
		const fit = new Function('$', 'dawnN', 'DAWN_NAMES', 'set', `const ui = { dawnShort: this.dawnShort, set }; (function () { ${loop.replaceAll('this.', 'ui.').replace('dawnLine()', 'ui.dawnShort')} }).call(ui); return ui.dawnShort;`);
		// A node 213 px wide and text that needs 236 px with the full name, 205 with «Рассв.», 120 with numbers only.
		const node = { clientWidth: 213, get scrollWidth() { return [236, 205, 120][this.short]; }, short: 0 };
		const short = fit.call({ dawnShort: 0 }, () => node, 3, ['a', 'b', ''], (id, k, v) => { node.short = v; });
		assert.equal(short, 1, 'a fresh UI after a reconnect steps down to «Рассв. метка» on a narrow bar');
		const src = ui.slice(ui.indexOf('const DAWN_NAMES'), ui.indexOf('// #229: the same clock'));
		const { dawnText } = await import('data:text/javascript,' + encodeURIComponent(`const FINALE = ${JSON.stringify({ dawnMark: FINALE.dawnMark })};\n${src}`));
		assert.equal(dawnText(2, 4.2), '☀ Рассветная метка ×2 · +16% · 5 с', 'stacks, bonus, seconds');
		assert.equal(dawnText(3, 0.3, 1), '☀ Рассв. метка ×3 · +24% · 1 с', 'shorter where it does not fit');
		assert.equal(dawnText(1, 6, 2), '☀ ×1 · +8% · 6 с', 'the numbers always stay');
		const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
		assert.match(html, /<div id="hud-boss"[\s\S]*?<div id="hud-boss-dawn" class="hud-boss-dawn" hidden><\/div>\s*<\/div>/, 'inside the Lord\'s bar block');
	}
	// The renderer: the teeth, the chain, the mark ring, the caught one (atlas trap + progress), the pips.
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'finale-waltz2-client-'));
	try {
		fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
		const dir = new URL('../public/js/', import.meta.url);
		for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
			fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
				(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href)));
		}
		const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
		const calls = [];
		const ctx = new Proxy({}, { get: (_, k) => (k === 'canvas' ? {} : (...a) => { calls.push([k, ...a]); }), set: () => true });
		const r = Object.create(Renderer.prototype);
		const strip = (cw) => ({ fps: 8, frames: 5, body: 70, cw, ch: cw, ax: cw / 2, ay: cw / 2, img: 'IMG' + cw, flip: 'F' });
		r.sprites = { ready: true, get: (id) => (id === 'lord_trap' ? strip(160) : id === 'lord_chain' ? strip(24) : id === 'lord_chain_icon' ? strip(32) : null) };
		const g = {
			me: 1, lordTraps: [{ x: 0, y: 0, r: 70, t: 0.7, life: 1.4 }], lordChains: [{ a: 1, b: 2, max: 300, t: 1, life: 2.2 }], lordMarks: [{ pid: 2, r: 140, t: 1, life: 3 }],
			latest: () => ({ trap: [[1, 100, 200, 4, 8, 2]], dawn: [[2, 2, 3]] }),
			playerPos: (pid, out) => Object.assign(out, pid === 1 ? { x: 100, y: 200 } : { x: 500, y: 200 }),
			trapOf: () => ({ x: 100, y: 200, done: 4, need: 8, rust: 2 }),
		};
		r.drawWaltzHeroes(ctx, g, 1);
		assert.ok(calls.some((c) => c[0] === 'drawImage' && c[1] === 'IMG160'), 'the atlas trap under the caught one');
		assert.ok(calls.filter((c) => c[0] === 'drawImage' && c[1] === 'IMG24').length >= 10, 'links of the chain along the line');
		assert.ok(calls.some((c) => c[0] === 'fillText' && /A ⇄ D|тапайте/.test(c[1])), 'the hint over the own caught hero');
		assert.ok(calls.some((c) => c[0] === 'arc' && c[3] === 140), 'the burst ring of the mark');
		calls.length = 0;
		r.drawWaltzHeroes(ctx, { lordTraps: [], lordChains: [], lordMarks: [], latest: () => ({}) }, 1);
		assert.equal(calls.length, 0, 'nothing to draw — nothing drawn');
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
	}
	console.log('Finale waltz wave 2 (client): trap, chain, mark telegraphs; the caught stands and tugs; drawn: OK');
}
