// #432: «будники» (public/shared/budniki.js) — the weekday board of three tasks: the same portal task for everyone,
// a seeded personal board, «про твоё», the target Π p₂ ≥ 0.72, one free swap, rest for missed weekdays, seals → bundles,
// no board on weekends. node server/budniki-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	TEMPLATES, BOARD_TARGET, ensureBoard, makeBoard, swapSlot, applyRun, emptyBud, isWeekday, weekdaysBetween, portalTask,
	mainMode, mineHero, budText, budProgress, budTemplate, sanitizeBudState, sanitizeFacts, heroBy, SEALS_PER_CASE, REST_MAX,
} from '../public/shared/budniki.js';
import { HEROES } from '../public/shared/content.js';

const MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', SAT = '2026-12-19', NEXT_MON = '2026-12-21';
const player = (hist = []) => ({ cases: 0, ...emptyBud(), hist });
const p2 = (slots) => slots.reduce((p, s) => p * budTemplate(s.k).p2, 1);
const huge = { present: 900, mode: 'lunch', hero: 'witch', kills: 5000, bosses: 9, weapons: 8, lvl: 40, duos: 3, awards: 6, revives: 9, knifeKills: 900, startLvl: 9, daily: true, squad: true };

test('даты: будни, выходные, пропущенные будни между днями', () => {
	assert.deepEqual([MON, TUE, SAT, '2026-12-20'].map(isWeekday), [true, true, false, false]);
	assert.equal(isWeekday('x'), false);
	assert.equal(weekdaysBetween(MON, TUE), 0);
	assert.equal(weekdaysBetween(MON, THU), 2);
	assert.equal(weekdaysBetween('2026-12-18', NEXT_MON), 0, 'a weekend is not a missed weekday');
	assert.equal(weekdaysBetween(MON, NEXT_MON), 4);
});

test('доска: общий будник портала, личные по сиду, Π p₂ ≥ 0,72, «про твоё» по герою ≥ 30 %', () => {
	for (const t of TEMPLATES) assert.ok(t.p2 > 0.7 && t.p2 <= 1 && t.thr.lunch > 0 && t.thr.night >= t.thr.lunch, t.k);
	const a = player(), b = player();
	const ba = ensureBoard(a, MON, 'u:1'), bb = ensureBoard(b, MON, 'u:2');
	assert.equal(ba.slots[0].k, bb.slots[0].k, 'the portal task is the same for everyone');
	assert.equal(ba.slots[0].k, portalTask(MON).k);
	assert.deepEqual(makeBoard(player(), MON, 'u:1').map((s) => s.k), ba.slots.map((s) => s.k), 'deterministic by seed and day');
	let differ = 0;
	for (let u = 0; u < 40; u++) {
		const w = player([{ h: 'witch', m: 'lunch' }, { h: 'knight', m: 'lunch' }, { h: 'witch', m: 'night' }, { h: 'smith', m: 'lunch' }]);
		const slots = makeBoard(w, MON, 'u:' + u);
		assert.ok(p2(slots) >= BOARD_TARGET - 1e-9, `Π p₂ ${p2(slots)}`);
		assert.equal(new Set(slots.map((s) => budTemplate(s.k).group)).size, 3, 'one task per counter');
		if (slots[1].k !== ba.slots[1].k) differ++;
	}
	assert.ok(differ > 10, 'personal tasks differ between players');
	// «Про твоё»: the hero of ≥ 3 of the last 10 runs.
	const hist = [...Array(4)].map(() => ({ h: 'ranger', m: 'lunch' })).concat([{ h: 'witch', m: 'lunch' }]);
	assert.equal(mineHero(hist), 'ranger');
	assert.equal(mineHero([{ h: 'ranger' }, { h: 'ranger' }]), null);
	const mine = makeBoard(player(hist), MON, 'u:7')[2];
	assert.equal(mine.where, 'mine');
	assert.equal(mine.hero, 'ranger');
	assert.match(budText(mine), /^Следопытом/);
	for (const id of Object.keys(HEROES)) assert.notEqual(heroBy(id), 'Героем', id);
	assert.equal(mainMode([{ m: 'night' }, { m: 'lunch' }, { m: 'lunch' }]), 'lunch');
	assert.equal(mainMode([{ m: 'night' }, { m: 'lunch' }]), 'night');
	// A newbie gets no «Подними союзников» and no «Испытание дня» (decision §3.3).
	for (let u = 0; u < 40; u++) {
		const ks = makeBoard(player(), TUE, 'n:' + u).map((s) => s.k);
		assert.equal(ks.slice(1).includes('revives') || ks.slice(1).includes('daily'), false, ks.join());
	}
});

test('выходные: доски нет, забег ничего не закрывает', () => {
	const w = player();
	assert.equal(ensureBoard(w, SAT, 'u:1'), null);
	assert.equal(applyRun(w, huge, SAT, 'u:1'), null);
	assert.equal(w.seals, 0);
	assert.equal(w.hist.length, 1, 'the history still grows');
});

test('печати: будник — печать, три печати — свёрток сразу; день закрыт за один большой забег', () => {
	const w = player();
	ensureBoard(w, MON, 'u:1');
	const r = applyRun(w, huge, MON, 'u:1');
	assert.deepEqual(r, { done: [0, 1, 2], seals: 3, cases: 1, closed: true, rested: false });
	assert.deepEqual([w.seals, w.cases], [0, 1]);
	assert.ok(w.bud.slots.every((s) => s.done && s.src === 'run'));
	assert.equal(applyRun(w, huge, MON, 'u:1').done.length, 0, 'a closed day gives nothing more');
	assert.equal(SEALS_PER_CASE, 3);
});

test('прогресс дня копится по забегам, а «в одном забеге» — нет', () => {
	const w = player([{ h: 'witch', m: 'lunch' }]);
	const b = ensureBoard(w, TUE, 'u:3');
	b.slots = [
		{ k: 'kills', where: 'portal', thr: { lunch: 600, night: 1000 }, need: 600, prog: 0, done: false, src: null },
		{ k: 'survive', where: 'personal', thr: { lunch: 300, night: 420 }, need: 300, prog: 0, done: false, src: null },
		{ k: 'bosses', where: 'personal', thr: { lunch: 2, night: 3 }, need: 2, prog: 0, done: false, src: null },
	];
	const run = { present: 200, mode: 'lunch', hero: 'witch', kills: 350, bosses: 1 };
	assert.deepEqual(applyRun(w, run, TUE, 'u:3').done, []);
	assert.equal(budProgress(b.slots[0]), '350 / 600');
	assert.equal(budProgress(b.slots[1]), '3:20 / 5:00');
	const r = applyRun(w, run, TUE, 'u:3');
	assert.deepEqual(r.done, [0, 2], 'kills and bosses add up over the day');
	assert.equal(b.slots[1].done, false, '3:20 twice is not 5:00 in one run');
	assert.equal(w.seals, 2);
	assert.equal(budText(b.slots[1]), 'Продержись 5:00 в одном забеге');
});

test('отдых: пропущенный будний день даёт 2 печати за будник; копится до 2; тратится первым закрытием дня', () => {
	const w = player();
	ensureBoard(w, MON, 'u:1');
	applyRun(w, { ...huge, kills: 0, bosses: 0, present: 900, weapons: 0, lvl: 0, duos: 0, awards: 0, revives: 0, startLvl: 0, daily: false }, MON, 'u:1');
	assert.equal(w.last, MON);
	// Tue and Wed missed: rest 2 on Thursday.
	const b = ensureBoard(w, THU, 'u:1');
	assert.equal(b.rested, true);
	assert.equal(b.restNow, 2);
	const r = applyRun(w, huge, THU, 'u:1');
	assert.equal(r.rested, true);
	assert.equal(r.seals, 6, '3 tasks × 2 seals');
	assert.equal(w.rest, 1, 'one rest spent, one left');
	// Friday: the leftover rest still doubles; opening the board without playing spends nothing.
	const fri = ensureBoard(w, '2026-12-18', 'u:1');
	assert.equal(fri.rested, true);
	assert.equal(w.rest, 1);
	// Never more than REST_MAX.
	const v = { ...player(), last: '2026-11-02', rest: 0 };
	assert.equal(ensureBoard(v, MON, 'u:9').restNow, REST_MAX);
	assert.equal(ensureBoard(player(), MON, 'u:9').rested, false, 'a new player has no rest');
});

test('замена: одна бесплатная в день, только личные места, не на закрытом; цель Π p₂ сохраняется', () => {
	const w = player([{ h: 'witch', m: 'lunch' }, { h: 'witch', m: 'lunch' }, { h: 'witch', m: 'lunch' }]);
	const b = ensureBoard(w, WED, 'u:5');
	const before = b.slots[1].k;
	assert.deepEqual(swapSlot(w, 0, WED, 'u:5'), { code: 'swap' }, 'the portal task stays');
	assert.deepEqual(swapSlot(w, 1, WED, 'u:5'), { ok: true });
	assert.notEqual(b.slots[1].k, before);
	assert.ok(p2(b.slots) >= BOARD_TARGET - 1e-9);
	assert.deepEqual(swapSlot(w, 2, WED, 'u:5'), { code: 'swap' }, 'one swap a day');
	assert.deepEqual(swapSlot(w, 1, THU, 'u:5'), { code: 'swap' }, 'not another day');
	const u = player();
	ensureBoard(u, WED, 'u:6');
	u.bud.slots[2].done = true;
	assert.deepEqual(swapSlot(u, 2, WED, 'u:6'), { code: 'swap' }, 'a closed task stays');
});

test('очистка: факты забега и сохранённое состояние из браузера гостя', () => {
	assert.equal(sanitizeFacts(null), null);
	const f = sanitizeFacts({ present: 1e9, mode: 'x', hero: '__proto__', kills: -5, daily: 'yes' });
	assert.deepEqual([f.present, f.mode, f.hero, f.kills, f.daily], [3600, 'night', null, 0, false]);
	const st = sanitizeBudState({ rest: 9, last: 'x', seals: 7, hist: [null, { h: 'witch', m: 'lunch', sq: 1 }], past: [[MON, ['kills', 'nope']]], bud: { day: MON, slots: [1] } });
	assert.deepEqual([st.rest, st.last, st.seals, st.hist, st.past, st.bud], [2, null, 2, [{ h: 'witch', m: 'lunch', sq: 1 }], [[MON, ['kills']]], null]);
	const w = player();
	ensureBoard(w, MON, 'u:1');
	const back = sanitizeBudState(JSON.parse(JSON.stringify(w)));
	assert.deepEqual(back.bud.slots.map((s) => s.k), w.bud.slots.map((s) => s.k), 'a board survives the round trip');
	assert.equal(applyRun(player(), { ...huge, horde: true }, MON, 'u:1'), null, 'Орда does not count');
});

test('запасной подбор и бесплатная замена соблюдают ограничения новичка', () => {
	const w = player(), seed = 'board:0';
	let previous = [];
	// На четвёртой доске (6 января) прежний запасной подбор выдавал новичку испытание.
	for (const day of ['2026-01-01', '2026-01-02', '2026-01-05', '2026-01-06', '2026-01-07']) {
		const b = ensureBoard(w, day, seed);
		const personal = b.slots.slice(1).map(s => s.k);
		assert.ok(personal.every(k => !['daily', 'revives', 'h_weapon'].includes(k)));
		assert.ok(personal.every(k => !previous.includes(k)));
		assert.equal(new Set(b.slots.map(s => budTemplate(s.k).group)).size, 3);
		assert.ok(p2(b.slots) >= BOARD_TARGET);
		previous = personal;
	}
	assert.deepEqual(swapSlot(w, 1, w.bud.day, seed), { ok: true });
	assert.ok(!['daily', 'revives', 'h_weapon'].includes(w.bud.slots[1].k));
	assert.deepEqual(w.past.at(-1)[1].slice(0, 2), w.bud.slots.slice(1).map(s => s.k));
});

const oldSlot = (k, where, extra) => {
	const { thr } = budTemplate(k);
	return { k, where, thr: { ...thr }, need: thr.lunch, prog: 0, done: false, src: null, ...extra };
};

test('утренняя доска после чтения сохраняет награды, героя и потраченную замену', () => {
	const raw = { ...player(), rest: 1, seals: 2, past: [[MON, ['daily', 'h_weapon']]],
		bud: { day: MON, rested: true, restNow: 1, swap: 1, slots: [
			oldSlot('awards', 'portal', { prog: 2 }), oldSlot('daily', 'personal'), oldSlot('h_weapon', 'mine', { hero: 'witch', prog: 1 }),
		] } };
	const w = sanitizeBudState(JSON.parse(JSON.stringify(raw)));
	const b = ensureBoard(w, MON, 'old');
	assert.deepEqual(b.slots.map(s => s.k), ['awards', 'gain', 'h_cards']);
	assert.deepEqual(new Set(w.past[0][1]), new Set(['daily', 'h_weapon', 'gain', 'h_cards']));
	assert.deepEqual(b.slots[0], raw.bud.slots[0]);
	assert.deepEqual([w.rest, w.seals, b.rested, b.swap, b.slots[2].hero], [1, 2, true, 1, 'witch']);
	assert.equal(budText(b.slots[2], 'lunch', true, true), 'Ведьмой возьми 5 карт за забег');
	const play = (hero, lvl, smithy) => applyRun(w, { mode: 'lunch', hero, lvl, smithy }, MON, 'old');
	assert.deepEqual(play('knight', 7, 8).done, []);
	assert.equal(budProgress(b.slots[1]), '6 / 12');
	assert.equal(budProgress(b.slots[2]), '0 / 5');
	assert.deepEqual(play('witch', 7, 4).done, [1]);
	assert.deepEqual(play('witch', 1, 4).done, []);
	assert.deepEqual(play('witch', 1, 5).done, [2]);
	assert.deepEqual([w.seals, w.cases], [0, 2]);
	assert.deepEqual(play('witch', 1, 5).done, []);
	assert.deepEqual(ensureBoard(sanitizeBudState(w), MON, 'old'), b);
});

test('готовые старые карточки остаются в истории, открытые не дублируют соседнее условие', () => {
	for (const k of ['daily', 'h_weapon']) {
		const slots = [oldSlot('arsenal', 'portal', { prog: 3 }), oldSlot('daily', 'personal'), oldSlot('h_weapon', 'mine', { hero: 'witch' })];
		const done = slots.find(s => s.k === k);
		Object.assign(done, { done: true, src: 'run', prog: done.need });
		const w = player();
		w.bud = { day: MON, slots: structuredClone(slots), swap: 0 };
		const b = ensureBoard(w, MON, 'old');
		assert.deepEqual(b.slots.find(s => s.k === k), done);
		assert.deepEqual(b.slots[0], slots[0]);
		assert.equal(b.swap, 0);
		assert.equal(new Set(b.slots.map(s => budTemplate(s.k).group)).size, 3);
		assert.ok(p2(b.slots) >= BOARD_TARGET);
	}
});

test('после трёх забегов испытание доступно раз в семь дней, включая замену', () => {
	const hist = ['witch', 'knight', 'alchemist'].map(h => ({ h, m: 'lunch', sq: 0 }));
	for (const elapsed of [6, 7]) {
		let issued = 0;
		const day = '2026-12-17';
		const previous = elapsed === 6 ? '2026-12-11' : '2026-12-10';
		for (let i = 0; i < 80; i++) {
			const w = player(hist);
			w.past = [[previous, ['daily', 'level']], [MON, ['arsenal', 'gain']], [TUE, ['kills', 'bosses']], [WED, ['awards', 'survive']]];
			const seed = 'weekly:' + i, b = ensureBoard(w, day, seed);
			const daily = b.slots.findIndex(s => s.k === 'daily');
			swapSlot(w, daily > 0 ? daily : 1, day, seed);
			if (daily > 0 || b.slots.some(s => s.k === 'daily')) {
				issued++;
				assert.ok(w.past.at(-1)[1].includes('daily'));
				assert.ok(!ensureBoard(w, '2026-12-18', seed).slots.some(s => s.k === 'daily'));
			}
		}
		if (elapsed === 6) assert.equal(issued, 0);
		else assert.ok(issued > 0);
	}
});

test('третий забег новичка засчитывается в заменённую утреннюю карточку', () => {
	const w = player([{ h: 'knight', m: 'lunch' }, { h: 'witch', m: 'lunch' }]);
	w.bud = { day: MON, slots: [oldSlot('awards', 'portal'), oldSlot('daily', 'personal'), oldSlot('kills', 'personal')], swap: 0 };
	const r = applyRun(w, { mode: 'lunch', hero: 'witch', lvl: 13 }, MON, 'third');
	assert.equal(w.bud.slots[1].k, 'gain');
	assert.deepEqual(r.done, [1]);
	assert.equal(w.bud.swap, 0);
});

test('после замены испытания на старой доске миграция и чтение кошелька сохраняют неделю ожидания', () => {
	const day = '2026-01-05', seed = 'u:83';
	const w = player(Array(3).fill({ h: 'witch', m: 'lunch', sq: 0 }));
	// Старая доска хранит утреннюю пару в past даже после замены daily на bosses.
	w.past = [[day, ['daily', 'h_weapon']]];
	w.bud = { day, swap: 1, slots: [
		oldSlot('arsenal', 'portal'), oldSlot('bosses', 'personal'), oldSlot('h_weapon', 'mine', { hero: 'witch' }),
	] };
	const b = ensureBoard(w, day, seed);
	assert.equal(b.swap, 1);
	assert.notEqual(b.slots[2].k, 'h_weapon');
	const saved = sanitizeBudState(JSON.parse(JSON.stringify(w)));
	assert.ok(saved.past[0][1].includes('daily'));
	const tomorrow = ensureBoard(saved, '2026-01-06', seed);
	assert.ok(tomorrow.slots.every(s => s.k !== 'daily'));
	assert.deepEqual(swapSlot(saved, 1, tomorrow.day, seed), { ok: true });
	assert.ok(tomorrow.slots.every(s => s.k !== 'daily'));
});

test('испытание из вчерашней замены выдерживает недельный интервал после обновления', () => {
	const day = '2026-01-05', next = '2026-01-06', seed = 'u:6';
	const raw = player(Array(3).fill({ h: 'witch', m: 'lunch', sq: 0 }));
	raw.past = [[day, ['level', 'h_kills']]];
	raw.bud = { day, swap: 1, slots: [
		oldSlot('arsenal', 'portal'), oldSlot('daily', 'personal'), oldSlot('h_kills', 'mine', { hero: 'witch' }),
	] };
	for (const evening of [false, true]) {
		let w = sanitizeBudState(raw);
		if (evening) {
			assert.equal(ensureBoard(w, day, seed).slots[1].k, 'daily');
			w = sanitizeBudState(JSON.parse(JSON.stringify(w)));
		}
		const b = ensureBoard(w, next, seed);
		assert.ok(b.slots.every(s => s.k !== 'daily'));
		assert.deepEqual(new Set(w.past.find(([d]) => d === day)[1]), new Set(['level', 'daily', 'h_kills']));
		assert.deepEqual(swapSlot(w, 1, next, seed), { ok: true });
		assert.ok(b.slots.every(s => s.k !== 'daily'));
	}
});

test('после трёх забегов два просмотра с любым перерывом не повторяют испытание', () => {
	const friday = '2025-12-19', start = Date.parse(friday);
	for (const prefix of ['u:', 'g:']) {
		let issued = 0;
		for (let id = 1; id <= 200; id++) {
			const seed = prefix + id, w = player();
			for (let i = 0; i < 3; i++) applyRun(w, { hero: 'witch', mode: 'lunch' }, friday, seed);
			let offers = 0;
			for (let i = 1; i <= 60; i++) {
				const day = new Date(start + i * 864e5).toISOString().slice(0, 10);
				if (!isWeekday(day)) continue;
				// Любая пара этих входов возможна без промежуточной записи.
				const loaded = sanitizeBudState(w);
				const b = ensureBoard(loaded, day, seed);
				const morning = b.slots.some(s => s.k === 'daily');
				swapSlot(loaded, 1, day, seed);
				if (morning || b.slots.some(s => s.k === 'daily')) offers++;
			}
			assert.ok(offers <= 1, seed);
			issued += offers;
		}
		assert.ok(issued > 0, prefix);
	}
});
