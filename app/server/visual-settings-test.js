import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VISUAL_KEY, DEFAULT_VISUAL, parseVisual, loadVisual, saveVisual, syncVisual } from '../public/js/visual.js';

// Issue #11: damage numbers «all / crits / off» and effects «full / lite», kept in localStorage.

assert.deepEqual(parseVisual(null), DEFAULT_VISUAL, 'nothing stored: defaults');
assert.deepEqual(parseVisual('{broken'), DEFAULT_VISUAL, 'broken JSON: defaults');
assert.deepEqual(parseVisual('{"numbers":"loud","effects":7}'), DEFAULT_VISUAL, 'unknown values: defaults');
assert.deepEqual(parseVisual('{"numbers":"crits"}'), { numbers: 'crits', effects: 'full', bubbles: 'all' }, 'missing field keeps its default');

const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
saveVisual({ numbers: 'off', effects: 'lite', junk: 1 }, DEFAULT_VISUAL, storage);
assert.deepEqual(JSON.parse(mem.get(VISUAL_KEY)), { numbers: 'off', effects: 'lite', bubbles: 'all' }, 'only known fields are stored');
assert.deepEqual(loadVisual(storage), { numbers: 'off', effects: 'lite', bubbles: 'all' }, 'stored choice survives a reload');
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
assert.deepEqual(loadVisual(broken), DEFAULT_VISUAL, 'storage that throws (private mode): defaults');
assert.deepEqual(saveVisual({ effects: 'lite' }, { numbers: 'crits', effects: 'full', bubbles: 'all' }, broken), { numbers: 'crits', effects: 'lite', bubbles: 'all' },
	'storage that throws: the change is applied over this tab\'s settings');

// Two tabs: each writes only the field it changed over what is stored now.
mem.clear();
const tabA = saveVisual({ numbers: 'crits' }, DEFAULT_VISUAL, storage); // tab A loaded defaults
const tabB = saveVisual({ effects: 'lite' }, DEFAULT_VISUAL, storage); // tab B also loaded defaults, then changed effects
assert.deepEqual(tabA, { numbers: 'crits', effects: 'full', bubbles: 'all' });
assert.deepEqual(tabB, { numbers: 'crits', effects: 'lite', bubbles: 'all' }, 'tab B keeps tab A\'s «crits»');
assert.deepEqual(loadVisual(storage), { numbers: 'crits', effects: 'lite', bubbles: 'all' }, 'stored: both changes');
mem.set(VISUAL_KEY, '{broken');
assert.deepEqual(saveVisual({ effects: 'lite' }, { numbers: 'off', effects: 'full', bubbles: 'all' }, storage), { numbers: 'off', effects: 'lite', bubbles: 'all' },
	'broken stored value: this tab\'s settings plus the change');
assert.deepEqual(JSON.parse(mem.get(VISUAL_KEY)), { numbers: 'off', effects: 'lite', bubbles: 'all' }, 'broken stored value is replaced');
mem.set(VISUAL_KEY, '{"numbers":"crits","effects":7}');
assert.deepEqual(saveVisual({ numbers: 'loud' }, { numbers: 'off', effects: 'lite', bubbles: 'all' }, storage), { numbers: 'crits', effects: 'lite', bubbles: 'all' },
	'unknown change is ignored, unknown stored field comes from this tab');

// Readable storage that refuses writes (quota): each choice is kept in memory, the stale stored value does not undo it.
const frozen = new Map([[VISUAL_KEY, JSON.stringify(DEFAULT_VISUAL)]]);
const readOnly = { getItem: (k) => frozen.get(k) ?? null, setItem() { throw new Error('QuotaExceededError'); } };
let tab = saveVisual({ numbers: 'crits' }, DEFAULT_VISUAL, readOnly);
assert.deepEqual(tab, { numbers: 'crits', effects: 'full', bubbles: 'all' }, 'failed write: the first choice is applied');
tab = saveVisual({ effects: 'lite' }, tab, readOnly);
assert.deepEqual(tab, { numbers: 'crits', effects: 'lite', bubbles: 'all' }, 'failed write: the next choice keeps the first one');

// A late storage event from another tab: the tab follows what is stored now, not the stale event value.
mem.clear();
const staleEvent = JSON.stringify(saveVisual({ numbers: 'crits' }, DEFAULT_VISUAL, storage)); // tab A writes crits/full
const tabBNow = saveVisual({ effects: 'lite' }, DEFAULT_VISUAL, storage); // tab B writes crits/lite before A's event reaches it
assert.deepEqual(parseVisual(staleEvent), { numbers: 'crits', effects: 'full', bubbles: 'all' }, 'the event carries the older value');
assert.deepEqual(tabBNow, { numbers: 'crits', effects: 'lite', bubbles: 'all' });
// Tab A applied its own choice; then B's newer write lands and A's handler runs: A must take crits/lite, not keep full.
assert.deepEqual(syncVisual(parseVisual(staleEvent), storage), { numbers: 'crits', effects: 'lite', bubbles: 'all' }, 'late event: the tab follows storage, not the event');
assert.deepEqual(syncVisual({ numbers: 'off', effects: 'full', bubbles: 'all' }, storage), { numbers: 'crits', effects: 'lite', bubbles: 'all' }, 'other tab: takes the stored value');
mem.set(VISUAL_KEY, '{"numbers":"off","effects":7}');
assert.deepEqual(syncVisual({ numbers: 'crits', effects: 'lite', bubbles: 'all' }, storage), { numbers: 'off', effects: 'lite', bubbles: 'all' }, 'broken stored field stays as in this tab');
assert.deepEqual(syncVisual({ numbers: 'crits', effects: 'lite', bubbles: 'all' }, broken), { numbers: 'crits', effects: 'lite', bubbles: 'all' }, 'unreadable storage: tab unchanged');
mem.delete(VISUAL_KEY);
assert.deepEqual(syncVisual({ numbers: 'crits', effects: 'lite', bubbles: 'all' }, storage), DEFAULT_VISUAL, 'key removed in another tab: defaults, as after a reload');

// #144 wave 2: chat bubbles «all / shouts / off», unknown values fall back to «all», other fields untouched.
assert.equal(parseVisual('{"bubbles":"shouts"}').bubbles, 'shouts');
assert.equal(parseVisual('{"bubbles":"loud"}').bubbles, 'all');
mem.delete(VISUAL_KEY);
assert.deepEqual(saveVisual({ bubbles: 'off' }, { numbers: 'crits', effects: 'lite', bubbles: 'all' }, storage), { numbers: 'crits', effects: 'lite', bubbles: 'off' });
assert.deepEqual(loadVisual(storage), { numbers: 'crits', effects: 'lite', bubbles: 'off' }, 'bubbles choice survives a reload');
mem.delete(VISUAL_KEY);

// Blocked site data: the localStorage getter itself throws (Chrome «block all cookies», sandboxed iframe).
const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
try {
	assert.deepEqual(loadVisual(), DEFAULT_VISUAL, 'blocked localStorage getter: defaults, no throw');
	assert.doesNotThrow(() => saveVisual({ numbers: 'off', effects: 'lite', bubbles: 'all' }), 'blocked localStorage getter: save is a no-op');
} finally {
	if (had) Object.defineProperty(globalThis, 'localStorage', had);
	else delete globalThis.localStorage;
}

// Keys on a focused radio group: arrows switch the option, WASD and other game keys reach the hero.
const { isTyping } = await import('../public/js/input.js');
const radio = { tagName: 'INPUT', type: 'radio', closest: (s) => (s === '.vfx-group' ? {} : null) };
for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) assert.equal(isTyping({ target: radio, code }), true, code);
for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Digit1', 'KeyM']) assert.equal(isTyping({ target: radio, code }), false, code);
assert.equal(isTyping({ target: { tagName: 'INPUT', type: 'text' }, code: 'KeyW' }), true, 'text field keeps every key');
const rating = { tagName: 'INPUT', type: 'radio', closest: () => null };
assert.equal(isTyping({ target: rating, code: 'KeyD' }), true, 'feedback rating radio keeps every key');
assert.equal(isTyping({ target: { tagName: 'TEXTAREA' }, code: 'KeyW' }), true);
assert.equal(isTyping({ target: { tagName: 'CANVAS' }, code: 'ArrowRight' }), false, 'canvas: arrows move the hero');

// The real browser state module; only its browser-root imports are adapted for Node.
const url = (p) => JSON.stringify(new URL(p, import.meta.url).href);
const source = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

function play(visual) {
	const g = new Game({ send() {} });
	g.me = 1;
	g.begin({ players: [{ pid: 1, hero: 'knight', name: 'One', x: 0, y: 0 }] });
	g.visual = visual;
	g.effect(['hit', 10, 10, 12]);
	g.effect(['hit', 20, 20, 40, 1, 1]);
	g.effect(['die', 30, 30, 0]);
	g.effect(['die', 60, 40, 5]); // У босса остаётся разлёт частиц в обоих режимах.
	g.effect(['warn', 50, 50, 70, 0.6]);
	g.effect(['bline', 0, 0, 100, 0, 60, 0.8]);
	g.shotEvent(['eshot', 7, 0, 0, 10, 0, 1, 0]);
	return g;
}

const full = play({ numbers: 'all', effects: 'full' });
assert.deepEqual(full.numbers.map((n) => n.crit), [false, true], '«all» shows both numbers');
assert.deepEqual(play({ numbers: 'crits', effects: 'full' }).numbers.map((n) => n.crit), [true], '«crits» keeps only the crit');
assert.equal(play({ numbers: 'off', effects: 'full' }).numbers.length, 0, '«off» hides every number');

const lite = play({ numbers: 'off', effects: 'lite' });
assert.ok(lite.particles.length > 0 && lite.particles.length * 3 < full.particles.length,
	`lite keeps a fraction of particles (${lite.particles.length} of ${full.particles.length})`);
const boss = (effects) => {
	const g = play({ numbers: 'all', effects });
	g.particles.length = 0;
	g.burst(0, 0, '#fff', 60, 10);
	g.burst(0, 0, '#fff', 3, 10);
	return g.particles.length;
};
assert.equal(boss('full'), 63);
assert.equal(boss('lite'), 15 + 1, 'lite: a quarter of a burst, at least one particle');
// Switching mid-run drops numbers the new mode hides.
const mid = play({ numbers: 'all', effects: 'full' });
mid.setVisual({ numbers: 'crits', effects: 'full' });
assert.deepEqual(mid.numbers.map((n) => n.crit), [true], 'switch to «crits» keeps only crits on screen');
mid.setVisual({ numbers: 'off', effects: 'full' });
assert.equal(mid.numbers.length, 0, 'switch to «off» clears the screen');
for (const g of [full, lite]) {
	assert.equal(g.warns.length, 1, 'attack warning circle is kept at every setting');
	assert.equal(g.blines.length, 1, 'charge line is kept at every setting');
	assert.equal(g.hostile.size, 1, 'enemy shot is kept at every setting');
}

console.log(`Visual settings: storage, numbers all/crits/off, lite particles ${lite.particles.length}/${full.particles.length}, warnings kept: OK`);

{
	const g = new Game({send() {}});
	g.me=1;
	g.begin({ruleset:'living', players:[{pid:1,hero:'witch',name:'One',x:0,y:0}]});
	for(let i=0;i<30;i++) g.effect(['hit',10+i%5,20,180,1,1]);
	assert.equal(g.numbers.length,1, 'nearby living ticks should not stack labels');
	g.effect(['hit',95,20,20]);
	assert.equal(g.numbers.length,2);
	for(let i=0;i<20;i++) g.effect(['hit',200+i*90,10,20,1,1]);
	assert.ok(g.numbers.length<=12);
	assert.ok(g.numbers.some(n=>n.v===180));
}
