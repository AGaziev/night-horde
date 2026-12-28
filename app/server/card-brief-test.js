import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { HEROES } from '../public/shared/content.js';
import { evolutionCards } from '../public/shared/evolutions.js';
import { allowed, common, dealt } from '../public/shared/arsenal.js';
import { BRIEF_LENGTH, MOVES, cardBrief, evolutionBriefs } from '../public/shared/card-brief.js';

test('#692: every evolution and development has a movement and a line that fits the card', () => {
	assert.deepEqual(Object.keys(evolutionBriefs).sort(), Object.keys(evolutionCards).sort());
	for (const [id, [move, line]] of Object.entries(evolutionBriefs)) {
		assert.ok(MOVES[move], id);
		assert.ok(line.length <= BRIEF_LENGTH, id + ': ' + line);
		assert.equal(cardBrief(evolutionCards[id][7], {}, id).line, line);
	}
	assert.equal(new Set(Object.values(evolutionBriefs).map(b => b[1])).size, Object.keys(evolutionBriefs).length);
});

test('#692: every ordinary card of every hero has a short line at every rank', () => {
	for (const hero of Object.keys(HEROES)) {
		for (const [id, def] of Object.entries(common)) {
			if (def[1] >= 6) continue;
			const b = Object.fromEntries((def[6] ?? []).map(k => [k, 1]));
			for (let turn = 0; turn < 5 && allowed(b, id, hero); turn++) {
				const { line, title } = cardBrief(hero, b, id, { party: true, hp: 60, maxHp: 100 });
				assert.ok(line && line.length <= 50 && !/undefined|NaN|function/.test(line), hero + ' ' + title + ': ' + line);
				for (const k of dealt(b, id)) b[k] = (b[k] || 0) + 1;
			}
		}
	}
});

// The line repeats numbers of the full text, so a tuning change must reach both.
test('#692: the numbers in a short line come from the full text of the same step', () => {
	const numbers = s => s.replaceAll(',', '.').match(/\d+(\.\d+)?/g) ?? [];
	for (const [id, ranks] of Object.entries({ blast: 4, ice: 3, pin: 3, ash: 3, spur: 3, hammer: 2, fly: 2, rime: 2, cordWeight: 5, pawl: 4, silk: 4, stake: 4, sink: 4, burr: 4, flag: 3, edge: 3, reach: 5, dash: 5, width: 8 })) {
		const def = common[id], b = Object.fromEntries((def[6] ?? []).map(k => [k, 1]));
		for (let n = 0; n < ranks; n = b[id]) {
			const { line, body, note } = cardBrief('ranger', b, id);
			const last = numbers(line).at(-1);
			assert.ok(numbers(body + ' ' + note).includes(last), id + ' ' + n + ': ' + line + ' / ' + body + ' ' + note);
			for (const k of dealt(b, id)) b[k] = (b[k] || 0) + 1;
		}
	}
});

test('#692: the line names what a card closes and what happens to a fallen hero', () => {
	assert.equal(cardBrief('witch', {}, 'fly').closes, 'Литая рукоять');
	assert.equal(cardBrief('witch', { cord: 1 }, 'spring').closes, 'Знамя');
	assert.equal(cardBrief('witch', { fly: 1 }, 'fly').closes, '');
	assert.equal(cardBrief('witch', { heart: 1 }, 'mail', { party: false }).closes, 'остальные линии');
	assert.match(cardBrief('witch', {}, 'bandage', { party: true, hp: 10, maxHp: 100 }).line, /^\+\d+ сейчас и ещё раз ниже 35%$/);
	assert.match(cardBrief('witch', {}, 'bandage', { party: true, hp: 0, maxHp: 100, down: true }).line, /^В запас/);
	assert.match(cardBrief('witch', {}, 'cup', { party: false }).line, /Союзников сейчас нет/);
});

test('#692: the strip of movements holds one 32 px frame per movement', () => {
	const png = readFileSync(new URL('../public/sprites/evo_moves.png', import.meta.url));
	assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [32 * Object.keys(MOVES).length, 32]);
});

test('#692: only the cards of the hero own weapon carry its mark', () => {
	const marked = Object.keys(common).filter(id => common[id][1] < 6 && cardBrief('witch', {}, id).own);
	assert.deepEqual(marked.sort(), ['edge', 'fly', 'grip', 'hammer', 'hold', 'ratchet', 'scythe', 'special', 'teeth', 'width']);
});

test('#692: «Иней» does not promise bosses more than the server allows', () => {
	for (const n of [1, 2]) assert.match(cardBrief('witch', { ice: n }, 'ice').line, /боссы до 40%/);
});

test('#693: a card names the whole gain: both ranks or what comes along', () => {
	assert.match(cardBrief('witch', { cord: 1, ash: 1 }, 'edge').line, /36 → 44,64/);
	const first = cardBrief('witch', { cord: 1 }, 'edge');
	assert.match(first.line, /36 → 40,32/);
	assert.equal([first.extra, first.hint].join(': '), '+ Угли: жар с убитых');
	assert.match(first.body, /Вместе с ней «Угли»: убитый оставит жар на 1,7 с\.$/);
	assert.equal(cardBrief('witch', { cord: 1 }, 'cord').extra, '+ Вертлюг');
	assert.equal(cardBrief('witch', { cord: 1 }, 'cord').hint, 'колышек стреляет');
	assert.equal(cardBrief('witch', { cord: 1 }, 'blast').extra, '+ Запал');
	assert.equal(cardBrief('witch', { cord: 1 }, 'blast').hint, undefined, 'a long line leaves no row for the words');
	// A pal that changes a number of its card changes it in the text of the card too.
	assert.match(cardBrief('witch', { cord: 1, ice: 1, rime: 1 }, 'ice').body, /в течение 2,25 с\. Вместе с ней «Холодное железо»/);
	assert.match(cardBrief('witch', { cord: 1, pin: 1, comb: 1 }, 'pin').line, /28% удара каждый 21 шаг врага/);
	assert.match(cardBrief('witch', { cord: 1, pin: 1, comb: 1 }, 'pin').body, /урон за каждый 21 шаг\. .*раз в 25 → 21 шаг\.$/);
	assert.match(cardBrief('witch', { cord: 1 }, 'cord').line, /2 шнуров/);
	const linked = cardBrief('witch', { cord: 1 }, 'spindle');
	assert.equal(linked.extra, '+ Шнур ×2');
	assert.match(linked.body, /ещё один ранг «Шнур»/);
	assert.equal(cardBrief('witch', { cord: 3 }, 'spindle').extra, undefined, 'a full base gets nothing');
	const [form, next] = Object.keys(evolutionCards).filter(id => evolutionCards[id][7] === 'witch');
	assert.equal(cardBrief('witch', { cord: 1 }, form).extra, undefined);
	assert.doesNotMatch(cardBrief('witch', { cord: 1 }, form).body, /Вместе с ней/);
	assert.equal(cardBrief('witch', { cord: 1, [form]: 1 }, next).extra, 'удар +12%');
});

// #711. Layout itself is measured in Chrome by pm/card-pick/names.mjs. This pins the rule that makes it work.
test('#711: a tag that does not fit goes to its own row instead of the name', () => {
	const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
	const rule = name => css.split(name + ' {')[1].split('}')[0];
	assert.match(rule('\n.forge-levels .smithy-option'), /display: flex;\s+flex-wrap: wrap;/);
	assert.doesNotMatch(rule('\n.forge-levels .smithy-option.arsenal-evolution'), /display|grid|flex-wrap/);
	assert.match(css, /\n\.card-brief, [^{]*\.smithy-effect, [^{]*\.smithy-need \{ flex: 0 0 100%; \}/, 'the text starts a new row');
});

test('#863 Каждый следующий ранг называет изменение прямо в руке', () => {
	for (const id of ['stormcallerHold', 'stormcallerPet', 'stormcallerArrow']) {
		const lines = new Set();
		for (let rank = 0; rank < common[id][0]; rank++) {
			const card = cardBrief('stormcaller', rank ? { [id]: rank } : {}, id);
			assert(card.line.length <= BRIEF_LENGTH);
			assert.equal(card.n, rank + 1);
			assert.equal(card.max, common[id][0]);
			assert.equal(card.extra, rank ? 'удар +12%' : undefined);
			lines.add(card.line);
		}
		assert.equal(lines.size, common[id][0]);
	}
});
