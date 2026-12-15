// node pm/issue-15/details.mjs <v35> <v59> <expedition> <control>
// Raw directories are the output of pm/balance-matrix.mjs and expedition.mjs.
import fs from 'node:fs';
import { HEROES } from '../../app/public/shared/content.js';
import assert from 'node:assert/strict';

const [base, head, trip, control] = process.argv.slice(2);
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const heroes = 'knight witch ranger herald smith stormcaller alchemist spearmaiden'.split(' ');
const cells = read(head + '/manifest.json').cells;
assert.equal(cells.length, 10);
assert.equal(new Set(cells).size, 10);
const sum = (rows, get) => rows.reduce((total, row) => total + get(row), 0);
const avg = (rows, get) => rows.length ? (sum(rows, get) / rows.length).toFixed(1) : '—';
const row = (...values) => console.log('| ' + values.join(' | ') + ' |');
function table(title, cols) {
	console.log('\n### ' + title + '\n');
	row(...cols);
	row(...cols.map(() => '---'));
}

function load(dir, version) {
	const manifest = read(dir + '/manifest.json');
	assert.deepEqual(manifest.cells, cells);
	assert.equal(manifest.node, 'v24.18.0');
	assert.equal(manifest.seed0, 150000);
	assert.equal(manifest.runs, 60);
	return cells.map((cell, index) => {
		const [players, bot, mode] = cell.split('-'), n = +players;
		const path = dir + '/' + cell;
		assert.equal(fs.readdirSync(path).filter(x => x.endsWith('.json')).length, 60);
		return Array.from({ length: 60 }, (_, i) => {
			const a = read(path + '/' + i + '.json');
			assert.equal(a.seed, 150000 + index * 1000 + i);
			assert.equal(a.k0, i);
			assert.equal(a.exit, 0);
			const { logs, completion, pick } = a.result;
			assert.equal(pick, bot);
			assert.equal(logs.length, 1);
			assert.equal(completion.length, 1);
			const [l] = logs, [c] = completion;
			assert.ok(c.terminal === true && c.state === 'over' && c.finishCalls === 1);
			assert.ok(c.k === i && c.logId === l.id && c.win === l.win);
			assert.equal(l.mode, mode);
			assert.equal(l.v, version);
			assert.equal(l.runLength, mode === 'night' ? 900 : 600);
			assert.ok(c.time <= l.runLength + 1 / 30 + 1e-6);
			assert.deepEqual(l.team.map(p => p.hero), Array.from({ length: n }, (_, j) => heroes[(i * n + j) % heroes.length]));
			return l;
		});
	});
}
const old = load(base, 'v35'), current = load(head, 'v59');

table('Падения и боссы', ['Ячейка', 'Версия', 'Две частые причины падений', 'Урон по боссам за забег', 'Из него по Владыке', 'Победы I / II']);
for (const [i, cell] of cells.entries()) for (const logs of [old[i], current[i]]) {
	const causes = new Map();
	for (const l of logs) for (const p of l.team) for (const [, key] of p.downs) causes.set(key, (causes.get(key) ?? 0) + 1);
	const top = [...causes].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => k + ' ' + v).join(', ');
	row(cell, logs[0].v, top, avg(logs, l => sum(l.bosses, b => b.dmg)),
		avg(logs, l => sum(l.bosses, b => b.type === 'boss' ? b.dmg : 0)),
		[1, 2].map(g => logs.filter(l => l.win && l.grade === g).length).join(' / '));
}

const human = current.filter((_, i) => cells[i].includes('human')).flat();
const players = human.flatMap(l => l.team.map(p => ({ p, l })));
table('Сборки human v59', ['Источник', 'Владельцев', 'Получено, с', 'Доля урона владельца, %', 'Урон владельца по боссам', 'Побед у владельцев']);
for (const id of ['rockets', 'molotov', 'minefield', 'flask', 'quagmire', 'forge', 'imprint', 'heal']) {
	const owners = players.map(({ l, p }) => {
		const choice = HEROES[p.hero].weapon === id ? [0] :
			p.picks.find(x => x[2] === 'pick' && (id === 'imprint' ? x[4] : x[3]) === id);
		return { l, p, choice };
	}).filter(x => x.choice);
	row(id, owners.length, avg(owners, x => x.choice[0]),
		['forge', 'imprint', 'heal'].includes(id) ? '—' : avg(owners, ({ p }) => p.dmgBy.find(d => d.id === id)?.pct ?? 0),
		avg(owners, ({ p, l }) => sum(l.bosses, b => b.by[p.name] ?? 0)), sum(owners, x => +x.l.win));
}
table('Герои human v59, группы 2–4', ['Герой', 'Участий', 'Побед отряда', 'Падений', 'Принято', 'Блоки, HP', 'Лечение, HP', 'Контроль, с', 'Урон по боссам']);
for (const id of heroes) {
	const rows = players.filter(({ p, l }) => p.hero === id && l.players > 1);
	row(id, rows.length, sum(rows, x => +x.l.win), avg(rows, x => x.p.downs.length), avg(rows, x => x.p.takenTotal),
		...['blocked', 'healing', 'control'].map(key => avg(rows, x => x.p.support[key])),
		avg(rows, ({ l, p }) => sum(l.bosses, b => b.by[p.name] ?? 0)));
}

table('Поход к аванпостам v59', ['Ячейка', 'Seed', 'Контакт, с', 'Охрана убита', 'Зачищено / всего', 'Сундуки', 'Знамя, с', 'Урон охраны', 'Падения обычно / поход', 'Итог обычно / поход']);
for (const [i, cell] of cells.entries()) {
	if (!cell.includes('human')) continue;
	for (let k = 0; k < 3; k++) {
		const seed = 150000 + i * 1000 + k;
		const a = read(trip + '/' + seed + '.json'), l = current[i][k];
		const b = read(control + '/' + seed + '.json');
		assert.ok(!a.control && b.control && b.seed === seed && b.terminal && b.finish === 1 && b.state === 'over');
		assert.ok(b.time === l.time && b.grade === l.grade && b.win === +l.win && b.heroes === a.heroes);
		assert.equal(b.downs, sum(l.team, p => p.downs.length));
		assert.equal(b.selected, sum(l.team, p => p.picks.filter(x => x[2] === 'pick' && x[3] === 'heal').length));
		assert.ok(Math.abs(b.self + b.others - sum(l.team, p => p.support.healing)) <= .051 * b.n);
		assert.ok(a.seed === seed && a.k === k && a.mode === l.mode && a.n === l.players && a.status === 0);
		assert.ok(a.terminal && a.finish === 1 && a.state === 'over' && a.time <= l.runLength);
		assert.equal(a.heroes, l.team.map(p => p.hero).join('+'));
		assert.ok(a.won === null || (a.won < a.pre && a.banner === a.n && a.guards === 40 * a.target));
		row(cell, seed, a.contact ?? '—', a.guards, a.clears.filter(Boolean).length + ' / ' + a.target, a.open.filter(Boolean).length,
			a.won ?? '—', a.damage, sum(l.team, p => p.downs.length) + ' / ' + a.downs, l.grade + ' / ' + a.grade);
	}
}

table('Обычный маршрут тех же попыток v59', ['Seed', 'Контакт, с', 'Охрана убита', 'Открыто', 'Знамя, с', 'Выборы с лечением / взято', 'HP карт', 'HP Росы', 'HP поддержки себе / другим']);
for (const [i, cell] of cells.entries()) {
	if (!cell.includes('human')) continue;
	for (let k = 0; k < 3; k++) {
		const seed = 150000 + i * 1000 + k;
		const b = read(control + '/' + seed + '.json');
		row(seed, b.contact ?? '—', b.guards, b.open.filter(Boolean).length, b.won ?? '—',
			b.offers + ' / ' + b.selected, Math.round(b.cards), Math.round(b.dew), Math.round(b.self) + ' / ' + Math.round(b.others));
	}
}
