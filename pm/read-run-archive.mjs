// Запуск на машине с доступом на чтение к HORDE_RUNS_DIR (на сервере по умолчанию /opt/data/runs).
// HORDE_OWNER_UID и HORDE_COAUTHOR_UID задаёт владелец в окружении.
import fs from 'node:fs';
import path from 'node:path';

const hidden = 'скрыто (малая группа)';
const small = n => n > 0 && n < 3;
const seconds = n => Number.isFinite(n) && n >= 0;
const uid = n => (typeof n === 'string' || Number.isSafeInteger(n)) && /^\d+$/.test(n);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function check(condition) {
	if (!condition) throw new Error('Повреждённая запись');
}

// Для оставшихся до конца героев замеры выровнены по последней минуте, включая поздний вход.
// В режиме Орды в итогах остаются и выбывшие герои стартового состава, их ряд начинается с первой.
function health(log) {
	let observed = 0, low = 0;
	let missing = false;
	if (log.minutes == null) return { observed, low, missing: true };
	check(Array.isArray(log.minutes));
	for (const [i, minute] of log.minutes.entries()) {
		check(minute?.m === i + 1);
		if (minute.m < 9 || minute.m > 12) continue;
		let sampled = 0, below = false;
		for (const hero of log.team) {
			if (hero.hpByMin == null) continue;
			check(Array.isArray(hero.hpByMin) && hero.hpByMin.length <= log.minutes.length);
			const start = log.ruleset === 'horde' ? 0 : log.minutes.length - hero.hpByMin.length;
			const sample = hero.hpByMin[i - start];
			if (sample == null) continue;
			check(Array.isArray(sample) && seconds(sample[1]) && seconds(sample[2]) && sample[2] > 0);
			sampled++;
			if (sample[1] < 0.3 * sample[2]) below = true;
		}
		// Вышедшего героя может не быть в team. Одного низкого замера уже достаточно для «да».
		if (below || (sampled > 0 && sampled === minute.lvl?.length)) {
			observed++;
			if (below) low++;
		} else missing = true;
	}
	return { observed, low, missing };
}

function revivalWaits(log, departed) {
	const waits = [];
	let contributors = 0;
	let missing = log.ruleset !== 'horde' && departed > 0;
	const inRun = t => seconds(t) && (log.time == null || t <= log.time);
	for (const { downs, ups } of log.team) {
		check(downs == null || (Array.isArray(downs) && downs.every((d, i) =>
			Array.isArray(d) && inRun(d[0]) && typeof d[1] === 'string'
			&& (i === 0 || downs[i - 1][0] <= d[0]))));
		check(ups == null || (Array.isArray(ups) && ups.every((t, i) =>
			inRun(t) && (i === 0 || ups[i - 1] <= t))));
		if (downs == null || ups == null) {
			missing = true;
			continue;
		}
		const before = waits.length;
		let next = 0;
		for (const [i, [at, cause]] of downs.entries()) {
			while (next < ups.length && ups[next] < at) next++;
			const up = ups[next];
			// Если между падением и подъёмом было ещё одно падение, пару образует последнее.
			if (up == null || (downs[i + 1] && up > downs[i + 1][0])) continue;
			if (cause !== 'offline') waits.push(up - at);
			next++;
		}
		if (waits.length > before) contributors++;
	}
	return { waits, missing, contributors };
}

function readRun(dir, file) {
	const flags = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;
	const fd = fs.openSync(path.join(dir, file), flags);
	let record;
	try {
		check(fs.fstatSync(fd).isFile());
		record = JSON.parse(fs.readFileSync(fd, 'utf8'));
	} finally { fs.closeSync(fd); }
	const log = record?.log ?? record;
	check(log?.id === file.slice(0, -5) && /^v\d+(?:\.\d+)*$/.test(log.v)
		&& typeof log.at === 'string' && Number.isFinite(Date.parse(log.at))
		&& new Date(log.at).toISOString() === log.at
		&& Array.isArray(log.summary) && Array.isArray(log.team) && log.team.every(object));
	if (!/^v(?:9[2-9]|100)$/.test(log.v)) return null;

	const ids = record.uids ?? [];
	check(Array.isArray(ids) && ids.every(uid));
	const uids = new Set(ids.map(String));
	const changes = log.left ?? [];
	check(Array.isArray(changes) && changes.every(c => Array.isArray(c)
		&& [c[1], c[2]].every(n => Number.isInteger(n) && n >= 0)));
	const departed = changes.reduce((n, c) => n + Math.max(0, c[1] - c[2]), 0);
	const people = log.team.length + (log.ruleset === 'horde' ? 1 : departed);
	check(log.time == null || seconds(log.time));
	const start = Date.parse(log.at);
	const revives = revivalWaits(log, departed);
	// Каждый участник без пары событий может объяснить не более одного номера в архиве.
	const otherSeats = people - revives.contributors;
	const minContributors = uids.size <= people ? Math.max(0, uids.size - otherSeats) : 0;
	return { start, end: log.time == null ? null : start + 1000 * log.time,
		uids, full: uids.size > 0 && uids.size >= people,
		hp: health(log), revives, minContributors };
}

// В архиве нет соответствия между героем и номером аккаунта. Проверяем, могли ли
// одни и те же два аккаунта дать все подтверждённые наблюдения во всех составах.
function couldBeTwoAccounts(runs, accounts = []) {
	const run = runs.find(r => accounts.filter(id => r.uids.has(id)).length < r.minContributors);
	if (!run) return true;
	if (accounts.length === 2 || run.minContributors > 2) return false;
	// Хотя бы один недостающий аккаунт должен входить в этот состав.
	return [...run.uids].some(id => !accounts.includes(id) && couldBeTwoAccounts(runs, [...accounts, id]));
}

// Для ненулевой группы нужны три забега и подтверждение участия хотя бы трёх людей.
// Один аккаунт может занимать несколько мест в команде.
function smallGroup(runs) {
	if (!runs.length) return false;
	if (small(runs.length)) return true;
	const people = new Set(runs.flatMap(r => [...r.uids]));
	return people.size < 3;
}

function countGroup(runs, selected) {
	const rest = runs.filter(r => !selected.has(r));
	return smallGroup([...selected]) || smallGroup(rest) ? hidden : String(selected.size);
}

function repeats(runs) {
	// Считаем новый старт один раз, даже если в окне было несколько подходящих составов.
	const matched = new Set();
	for (const [i, run] of runs.entries()) {
		const match = runs.slice(0, i).some(prev => {
			if (prev.end === null || prev.start === run.start) return false;
			const gap = run.start - prev.end;
			if (gap < 0 || gap > 15 * 60_000) return false;
			let shared = 0;
			for (const id of prev.uids) if (run.uids.has(id)) shared++;
			return 2 * shared >= prev.uids.size;
		});
		if (match) matched.add(run);
	}
	return matched;
}

function report(runs, broken, env) {
	const total = runs.length;
	const privateTotal = smallGroup(runs);
	const lines = [`Завершённых забегов v92–v100 в архиве — ${privateTotal ? hidden : total}. Битых записей пропущено — ${broken}.`];
	const owners = [env.HORDE_OWNER_UID, env.HORDE_COAUTHOR_UID];
	let absent;
	if (!owners.every(uid) || owners[0] === owners[1]) {
		absent = 'нужны два разных номера в HORDE_OWNER_UID и HORDE_COAUTHOR_UID';
	} else {
		const classified = runs.filter(r => r.full || owners.some(id => r.uids.has(id)));
		const without = new Set(classified.filter(r => !owners.some(id => r.uids.has(id))));
		absent = countGroup(classified, without);
		if (small(total - without.size)) absent = hidden;
		if (classified.length < total) {
			absent = classified.length ? absent + ' по известным составам' : 'недостаточно данных';
			absent += ', в части записей нет полного состава';
		}
	}
	lines.push('Забегов без владельца и соавтора — ' + absent + '.');
	const complete = runs.filter(r => r.full);
	const matched = repeats(complete);
	let repeat = small(total - matched.size) ? hidden : countGroup(complete, matched);
	if (runs.some(r => !r.full || r.end === null)) {
		repeat = complete.length >= 2 && complete.some(r => r.end !== null) ? repeat + ' по известным составам' : 'недостаточно данных';
		repeat += ', не хватает состава или длительности';
	}
	lines.push('Повторов за 15 минут по расчётному концу забега — ' + repeat + '.');

	const minutes = runs.reduce((n, r) => n + r.hp.observed, 0);
	const lows = runs.reduce((n, r) => n + r.hp.low, 0);
	const shortGroup = predicate => smallGroup(runs.filter(predicate));
	let hp = 'нет измеренных минут';
	if (minutes) {
		hp = shortGroup(r => r.hp.observed) || shortGroup(r => r.hp.low)
			|| shortGroup(r => r.hp.observed > r.hp.low) ? hidden : `${lows} из ${minutes}`;
	}
	if (runs.some(r => r.hp.missing)) hp += ', есть пропуски в поминутных замерах';
	lines.push('Минуты 9–12 со здоровьем ниже 30% хотя бы у одного героя — ' + hp + '.');

	const waits = runs.flatMap(r => r.revives.waits).sort((a, b) => a - b);
	const missingWaits = runs.some(r => r.revives.missing);
	let wait = missingWaits ? 'недостаточно данных' : 'нет пар «боевое падение и подъём»';
	if (privateTotal) wait = hidden;
	if (waits.length) {
		const middle = Math.floor(waits.length / 2);
		const median = (waits[middle] + waits[Math.floor((waits.length - 1) / 2)]) / 2;
		const contributingRuns = runs.filter(r => r.revives.waits.length);
		wait = small(contributingRuns.length) || couldBeTwoAccounts(contributingRuns)
			? hidden : Math.round(median * 10) / 10 + ' с';
	}
	if (missingWaits) wait += ', есть записи без времени падений или подъёмов';
	lines.push('Ожидание состоявшегося подъёма после боевого падения (медиана игрового времени) — ' + wait + '.');
	return lines.join('\n');
}

try {
	const dir = process.env.HORDE_RUNS_DIR || '/opt/data/runs';
	const runs = [];
	let broken = 0;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (!entry.isFile() || !/^[A-Z0-9]{6}\.json$/.test(entry.name)) continue;
		try {
			const run = readRun(dir, entry.name);
			if (run) runs.push(run);
		} catch (error) {
			if (error.code && !['ENOENT', 'ELOOP'].includes(error.code)) throw error;
			broken++;
		}
	}
	runs.sort((a, b) => a.start - b.start);
	console.log(report(runs, broken, process.env));
} catch {
	console.error('Не удалось прочитать каталог архива забегов.');
	process.exitCode = 1;
}
