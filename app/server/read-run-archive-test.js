import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const reader = fileURLToPath(new URL('../../pm/read-run-archive.mjs', import.meta.url));
const trap = 'ИМЯ_ЛОВУШКА';
const owner = '98000001', coauthor = '98000002';

function archive(t) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-reader-'));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	return dir;
}

function row(i, ids = [owner], start = i * 86400) {
	const id = 'RUN' + String(i).padStart(3, '0');
	const log = { id, v: 'v92', time: 720, at: new Date(start * 1000).toISOString(),
		summary: [trap], minutes: Array.from({ length: 12 }, (_, i) => ({ m: i + 1, lvl: [1] })),
		team: [{ name: trap, hpByMin: Array.from({ length: 12 }, () => [180, 60, 200]),
			downs: [[10, 'offline'], [30, 'hit'], [60, 'hit']], ups: [11, 45] }] };
	return { log, uids: ids, card: { text: trap } };
}

function save(dir, record, filename = (record.log ?? record).id + '.json') {
	fs.writeFileSync(path.join(dir, filename), JSON.stringify(record));
}

function read(dir, env = {}, status = 0) {
	const result = spawnSync(process.execPath, ['--permission', '--allow-fs-read=' + reader,
		'--allow-fs-read=' + dir, reader], { encoding: 'utf8',
		env: { HORDE_RUNS_DIR: dir, HORDE_OWNER_UID: owner, HORDE_COAUTHOR_UID: coauthor, ...env } });
	assert.equal(result.status, status);
	assert.doesNotMatch(result.stdout + result.stderr, /ИМЯ_ЛОВУШКА|RUN\d{3}|9800000[12]|7700000\d/);
	if (!status) {
		assert.equal(result.stderr, '');
		assert.equal(result.stdout.trim().split('\n').length, 5);
	}
	return result.stdout + result.stderr;
}

test('границы версий, минут, порога здоровья и возврата половины состава за 15 минут', t => {
	const dir = archive(t);
	for (let i = 0; i < 12; i++) {
		const pair = Math.floor(i / 2);
		const common = String(77000000 + pair);
		const ids = i % 2 ? [common] : [i % 4 ? coauthor : owner, common];
		const start = pair * 86400 + (i % 2 ? 720 + 900 + (pair % 2) : 0);
		const r = row(i, ids, start);
		r.log.v = i % 2 ? 'v100' : 'v92';
		r.log.team[0].hpByMin[7][1] = 0; // восьмая минута
		r.log.team[0].hpByMin[8][1] = 59;
		r.log.team[0].downs.push([65, 'hit']); // последнее падение остаётся без подъёма
		r.log.team[0].ups.push(62);
		if (i % 2 === 0) {
			// Опоздавший провёл в игре последние две минуты. Низкий минимум — на 12-й.
			r.log.team.push({ hpByMin: [[200, 200, 200], [180, 59, 200]], downs: [], ups: [] });
			for (const minute of r.log.minutes.slice(-2)) minute.lvl.push(1);
		}
		save(dir, r);
	}
	for (const [i, version] of [[12, 'v91'], [13, 'v101']]) {
		const r = row(i);
		r.log.v = version;
		save(dir, r);
	}
	const output = read(dir);
	for (const expected of ['в архиве — 12.', 'пропущено — 0.', 'соавтора — 6.', 'концу забега — 3.',
		'героя — 18 из 48.', 'времени) — 8.5 с.']) assert.ok(output.includes(expected), expected);
});

test('битые записи пропускаются, ссылки и посторонние файлы игнорируются', t => {
	const dir = archive(t);
	for (let i = 0; i < 3; i++) {
		const { log } = row(i);
		log.team.push(structuredClone(log.team[0]), structuredClone(log.team[0]));
		for (const minute of log.minutes) minute.lvl = [1, 1, 1];
		save(dir, log);
	}
	fs.writeFileSync(path.join(dir, 'ABC123.json'), trap);
	save(dir, row(4), 'ABC234.json'); // имя файла и номер забега разошлись
	const damaged = row(5);
	damaged.log.team[0].ups = [trap];
	save(dir, damaged);
	save(dir, row(6), 'feedback.json');
	save(dir, row(7), 'RUN007.json.tmp');
	fs.symlinkSync('feedback.json', path.join(dir, 'RUN006.json'));
	const output = read(dir);
	assert.match(output, /в архиве — скрыто \(малая группа\)\. Битых записей пропущено — 3\./);
	assert.match(output, /нет полного состава/);
	assert.match(output, /не хватает состава или длительности/);
	assert.match(output, /героя — скрыто/);
	assert.match(output, /времени\) — скрыто/);
});

test('три места в забеге не раскрывают показатели одного аккаунта', t => {
	const dir = archive(t);
	for (let i = 0; i < 3; i++) {
		const r = row(i, [owner]);
		r.log.team.push(structuredClone(r.log.team[0]), structuredClone(r.log.team[0]));
		save(dir, r);
	}
	const output = read(dir);
	assert.match(output, /в архиве — скрыто/);
	assert.match(output, /времени\) — скрыто/);
});

test('медиана учитывает только героев с парой боевого падения и подъёма', t => {
	const dir = archive(t);
	const ids = [owner, coauthor, '77000001'];
	for (const contributors of [1, 2, 3]) {
		for (let i = 0; i < 3; i++) {
			const r = row(i, ids);
			r.log.team = ids.map((_, j) => ({
				downs: [[10, j < contributors ? 'hit' : 'offline'], [30, 'hit']],
				ups: [25],
			}));
			save(dir, r);
		}
		const output = read(dir);
		assert.match(output, /в архиве — 3\./);
		assert.match(output, contributors < 3 ? /времени\) — скрыто/ : /времени\) — 15 с\./);
	}
});

test('одна пара на забег подтверждает три аккаунта только при достаточном различии составов', t => {
	const dir = archive(t);
	for (const shared of [true, false]) {
		for (let i = 0; i < 3; i++) {
			const r = row(i, [shared ? owner : String(77000000 + 2 * i), String(77000001 + 2 * i)]);
			r.log.team.push({ downs: [], ups: [] });
			save(dir, r);
		}
		assert.match(read(dir), shared ? /времени\) — скрыто/ : /времени\) — 15 с\./);
	}
});

test('выход героя лишает архив его событий, даже если у оставшихся есть оба списка', t => {
	const dir = archive(t);
	for (let i = 0; i < 3; i++) {
		const r = row(i, [owner, String(77000000 + i)]);
		r.log.left = [[30, 2, 1]];
		r.log.team[0].downs = [];
		r.log.team[0].ups = [];
		save(dir, r);
	}
	const output = read(dir);
	assert.match(output, /времени\) — недостаточно данных, есть записи без времени падений или подъёмов/);
});

test('падения и подъёмы после конца портят запись, событие в момент конца допустимо', t => {
	const dir = archive(t);
	for (let i = 0; i < 7; i++) {
		const r = row(i, [String(77000000 + i)]);
		r.log.time = 600 + 20 * i;
		r.log.team[0].downs = [[i === 6 ? r.log.time + 1 : 10, 'hit']];
		r.log.team[0].ups = i === 6 ? [] : [i < 3 ? 86410 : r.log.time];
		save(dir, r);
	}
	const output = read(dir);
	assert.match(output, /в архиве — 3\. Битых записей пропущено — 4\./);
	assert.match(output, /времени\) — 670 с/);
});

test('малые группы и их дополнения скрыты, много событий в одном забеге порог не снимает', t => {
	const dir = archive(t);
	for (let i = 0; i < 7; i++) {
		const r = row(i, [i === 0 ? owner : '77000001']);
		if (i === 0) {
			r.log.team[0].hpByMin.forEach(h => { h[1] = 1; });
			r.log.team[0].downs = [[1, 'hit'], [4, 'hit'], [8, 'hit']];
			r.log.team[0].ups = [2, 5, 9];
		} else r.log.team[0].ups = [];
		save(dir, r);
		if (i === 0) assert.match(read(dir), /в архиве — скрыто/);
	}
	const output = read(dir);
	for (const label of ['соавтора', 'героя', 'времени)']) assert.ok(output.includes(label + ' — скрыто'));
});

test('повторные забеги одной маленькой компании не раскрывают её показатели', t => {
	const dir = archive(t);
	for (let i = 0; i < 10; i++) save(dir, row(i, ['77000001'], i * 800));
	const output = read(dir);
	for (const label of ['в архиве', 'соавтора', 'концу забега', 'героя', 'времени)']) {
		assert.ok(output.includes(label + ' — скрыто'));
	}
});

test('неполный состав, пропуски у выбывшего героя и отсутствие времени подъёмов', t => {
	const dir = archive(t);
	for (let i = 0; i < 3; i++) {
		const r = row(i, ['77000001']);
		r.log.left = [[719, 2, 1]];
		for (const m of r.log.minutes) m.lvl.push(1);
		delete r.log.team[0].ups;
		save(dir, r);
	}
	const output = read(dir);
	assert.match(output, /нет полного состава/);
	assert.match(output, /нет измеренных минут, есть пропуски/);
	assert.match(output, /без времени падений или подъёмов/);
	assert.match(read(dir, { HORDE_COAUTHOR_UID: trap }), /нужны два разных номера/);
});

test('пустой и недоступный каталоги различаются без вывода пути', t => {
	const dir = archive(t);
	assert.match(read(dir), /в архиве — 0/);
	assert.equal(read(path.join(dir, trap), {}, 1), 'Не удалось прочитать каталог архива забегов.\n');
});
