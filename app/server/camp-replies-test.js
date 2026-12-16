// #614. Exercise the lobby itself with a deterministic frame and timeout clock.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { setupCamp } = await import('../public/js/camp.js');
hooks.deregister();

function fixture() {
	const make = () => ({
		children: [], dataset: {}, hidden: false, classList: { add() {}, toggle() {} },
		style: { setProperty() {}, removeProperty() {} },
		setAttribute() {}, removeAttribute() {}, addEventListener() {}, querySelector() {}, querySelectorAll: () => [],
		get lastChild() { return this.children.at(-1); },
		get textContent() { return this.children.map(c => c.textContent).join(''); },
		set textContent(s) { this.children = [{ textContent: s }]; },
		append(...nodes) { for (const n of nodes) { n.remove(); n.parent = this; this.children.push(n); } },
		remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); },
		replaceChildren(...nodes) { this.children = []; this.append(...nodes); },
	});
	const nodes = Object.fromEntries(['screen-lobby', 'camp-scene', 'camp-seats', 'camp-closeup', 'camp-pick'].map(id => [id, make()]));
	nodes['camp-pick'].hidden = true;
	nodes['screen-lobby'].querySelector = s => ['.camp-cu-shop', '.camp-cu-story'].includes(s) ? make() : null;
	nodes['camp-scene'].append(nodes['camp-seats']);
	const doc = { createElement: make, getElementById: id => nodes[id], addEventListener() {} };
	const jobs = new Map(), frames = new Map();
	let now = 0, seq = 0, id = 0;
	const win = {
		matchMedia: () => ({ matches: true }), performance: { now: () => now },
		setTimeout(fn, ms) { jobs.set(++seq, { fn, due: now + ms }); return seq; },
		clearTimeout(key) { jobs.delete(key); },
		requestAnimationFrame(fn) { frames.set(++seq, fn); return seq; },
		cancelAnimationFrame(key) { frames.delete(key); },
	};
	const camp = setupCamp({ doc, win });
	function tick(ms = 0) {
		now += ms;
		for (const [k, job] of jobs) if (job.due <= now) { jobs.delete(k); job.fn(); }
		for (const [k, fn] of [...frames]) { frames.delete(k); fn(now); }
	}
	function lobby(seats = [1, 2, 3, 4, 5, 6, 7, 8], code = 'FIRE') {
		camp.render({ code, players: seats.map((pid, seat) => ({ pid, seat, name: 'P' + pid })) }, 1);
	}
	lobby();
	function send(pid, text, key = ++id) {
		camp.chat({ code: 'FIRE', m: { pid, name: 'P' + pid, text, id: key } });
	}
	const visible = n => !n || n.hidden ? [] : [n, ...(n.children ?? []).flatMap(visible)];
	const notes = () => visible(nodes['camp-scene']).filter(n => n.className === 'camp-note')
		.map(n => [Number(n.dataset.seat), n.textContent]).sort(([a], [b]) => a - b);
	return { camp, send, tick, lobby, notes, pending: () => jobs.size + frames.size };
}

test('three seats show their authors, a repeat after 100 ms and a fourth author wait without replacing anyone', () => {
	const f = fixture();
	f.send(4, 'Раз');
	f.send(1, 'Два');
	f.send(7, 'Три');
	f.tick(500); // No frame was painted for the first 500 ms.
	f.tick(100);
	f.send(4, 'Повтор');
	f.send(2, 'Ещё');
	f.tick(5899);
	assert.deepEqual(f.notes(), [[0, 'P1Два'], [3, 'P4Раз'], [6, 'P7Три']]);
	f.tick(1);
	assert.deepEqual(f.notes(), [[1, 'P2Ещё'], [3, 'P4Повтор']]);
	f.tick(6000);
	assert.deepEqual(f.notes(), []);
});

test('60 normalised code points last six seconds, 61 last ten. Same id never queues or restarts', () => {
	const f = fixture();
	const short = '😀'.repeat(60), long = short + '!';
	f.send(1, short);
	f.send(2, long);
	f.tick();
	f.tick(2000);
	f.send(1, short, 1);
	f.tick(4000);
	assert.deepEqual(f.notes(), [[1, 'P2' + long]]);
	f.tick(3999);
	assert.equal(f.notes().length, 1);
	f.tick(1);
	assert.deepEqual(f.notes(), []);
});

test('one wait per author, three total. Take the earliest eligible one, skip overflow and expire stale waits', () => {
	const f = fixture();
	f.send(1, 'x'.repeat(61));
	f.send(1, 'После');
	f.send(1, 'Лишняя');
	f.send(2, 'B');
	f.send(3, 'C');
	f.tick();
	f.tick(100);
	f.send(4, 'D');
	f.send(5, 'E');
	f.send(6, 'Переполнение');
	f.tick(5900);
	assert.deepEqual(f.notes().map(n => n[0]), [0, 3, 4]);
	f.tick(4001);
	assert.deepEqual(f.notes(), [[3, 'P4D'], [4, 'P5E']]);
	f.tick(2000);
	assert.deepEqual(f.notes(), []);
});

test('moving an author keeps the remaining time. Leaving also removes their waiting line', () => {
	const f = fixture();
	f.send(1, 'A');
	f.send(2, 'B');
	f.send(2, 'BB');
	f.tick();
	f.tick(3000);
	f.lobby([3, 1]);
	f.tick();
	assert.deepEqual(f.notes(), [[1, 'P1A']]);
	f.lobby();
	f.tick(3000);
	assert.deepEqual(f.notes(), []);
});

test('history, a different room, system and absent authors never speak. Reset cancels frames and timers', () => {
	const f = fixture();
	const m = { id: 1, pid: 1, name: 'P1', text: 'Вчера' };
	f.camp.chat({ code: 'FIRE', log: [m] });
	f.camp.chat({ code: 'FIRE', m });
	f.camp.chat({ code: 'ELSE', m: { ...m, id: 2 } });
	f.send(0, 'Ночь', 3);
	f.send(99, 'Нет места', 4);
	f.tick();
	assert.deepEqual(f.notes(), []);
	f.send(1, 'Привет', 5);
	f.tick();
	assert.equal(f.notes().length, 1);
	f.lobby([1], 'NEW');
	assert.equal(f.pending(), 0);
	assert.deepEqual(f.notes(), []);
	f.lobby();
	f.send(1, 'A');
	f.tick();
	f.send(2, 'B');
	f.camp.reset();
	assert.equal(f.pending(), 0);
	assert.deepEqual(f.notes(), []);
});
