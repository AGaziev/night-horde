import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';

test('отзывы принимают комментарий, переживают рестарт и читаются только администратором', async (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-feedback-'));
	const port = 20_000 + Math.floor(Math.random() * 10_000);
	const url = 'http://127.0.0.1:' + port;
	const admin = {
		'X-Vibe-User-Id': '7654321', 'X-Vibe-User-Role': 'ADMIN',
		'X-Vibe-Authorization': 'Bearer vibe_session_' + 'x'.repeat(43),
	};
	let stop = async () => {};
	t.after(async () => {
		await stop();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	async function start() {
		const child = spawn(process.execPath, [new URL('./server.js', import.meta.url).pathname], {
			env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore',
		});
		const exited = once(child, 'exit');
		stop = async () => { child.kill(); await exited; };
		for (let i = 0; i < 50; i++) {
			if (await fetch(url + '/health').then((r) => r.ok, () => false)) return;
			await setTimeout(50);
		}
		assert.fail('сервер не запустился');
	}
	const session = async () => (await (await fetch(url + '/api/session')).json()).sid;
	const post = (body) => fetch(url + '/api/feedback', {
		method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
	});
	await start();
	const sid = await session();
	assert.equal((await post({ sid, comment: 'Хорошо' })).status, 201);
	assert.equal((await post({ sid, comment: 'Ещё раз' })).status, 429);
	const sid2 = await session();
	assert.equal((await post({ sid: sid2, comment: '  Дайте цвет стрелкам.  ', runId: 'MISSING' })).status, 201);
	const sid3 = await session();
	assert.equal((await post({ sid: sid3, comment: '   ' })).status, 400);
	assert.equal((await post({ sid: sid3, rating: 'broken' })).status, 400);
	assert.equal((await post({ sid: sid3, comment: 'a'.repeat(1001) })).status, 400);
	assert.equal((await post({ sid: sid3, comment: 'a'.repeat(10_000) })).status, 413);
	assert.equal((await post({ comment: 'без сессии' })).status, 401);
	assert.equal((await fetch(url + '/api/feedback')).status, 403);
	assert.equal((await fetch(url + '/api/feedback', { headers: { 'X-Vibe-User-Role': 'ADMIN' } })).status, 403);
	assert.equal((await fetch(url + '/api/feedback', { headers: { ...admin, 'X-Vibe-Authorization': '' } })).status, 403);
	assert.equal((await fetch(url + '/api/feedback', { headers: { ...admin, 'X-Vibe-User-Role': 'MEMBER' } })).status, 403);
	await stop();
	await start();
	const response = await fetch(url + '/api/feedback', { headers: admin });
	assert.equal(response.status, 200);
	assert.equal(response.headers.get('cache-control'), 'no-store');
	const { feedback } = await response.json();
	assert.deepEqual(feedback.map(({ rating, comment, runId }) => ({ rating, comment, runId })), [
		{ rating: null, comment: 'Дайте цвет стрелкам.', runId: null },
		{ rating: null, comment: 'Хорошо', runId: null },
	]);
	assert.ok(feedback.every((row) => row.v === 'v108.1' && Number.isFinite(Date.parse(row.at))));
	assert.ok(feedback.every((row) => !('sid' in row) && !('uid' in row)));
});

test('оценка сложности — только своего забега, одна на игрока и забег; гость оставляет лишь комментарий', async (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-feedback-'));
	const port = 20_000 + Math.floor(Math.random() * 10_000);
	const url = 'http://127.0.0.1:' + port;
	const owner = '7654321', stranger = '87654321';
	const run = {
		id: 'Z00001', at: '2026-11-12T10:00:00.000Z', v: 'v38', mode: 'lunch', win: false, grade: 0, time: 300,
		team: [{ name: 'Аня', hero: 'witch', level: 7 }], summary: ['Сводка забега'],
	};
	fs.writeFileSync(path.join(dir, run.id + '.json'), JSON.stringify({ log: run, uids: [owner] }));
	const file = path.join(dir, 'feedback.json');
	const rows = () => JSON.parse(fs.readFileSync(file, 'utf8'));
	let stop = async () => {};
	t.after(async () => {
		await stop();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	async function start() {
		const child = spawn(process.execPath, [new URL('./server.js', import.meta.url).pathname], {
			env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore',
		});
		const exited = once(child, 'exit');
		stop = async () => { child.kill(); await exited; };
		for (let i = 0; i < 50; i++) {
			if (await fetch(url + '/health').then((r) => r.ok, () => false)) return;
			await setTimeout(50);
		}
		assert.fail('сервер не запустился');
	}
	const as = (uid) => (uid ? { 'X-Vibe-User-Id': uid } : {});
	const session = async (uid) => {
		const body = await (await fetch(url + '/api/session', { headers: as(uid) })).json();
		return { uid, sid: body.sid, portal: body.portal };
	};
	const post = ({ uid, sid }, body) => fetch(url + '/api/feedback', {
		method: 'POST', headers: { 'Content-Type': 'application/json', ...as(uid) }, body: JSON.stringify({ sid, ...body }),
	});
	await start();

	const first = await session(owner);
	assert.equal(first.portal, true, 'сессия портала помечена для показа кнопок оценки');
	assert.equal((await post(first, { runId: run.id, rating: 'hard' })).status, 201, 'участник оценивает свой забег');
	// A fresh session (new tab, lost sessionStorage) of the same portal user must not add a second rating.
	const second = await session(owner);
	assert.equal((await post(second, { runId: run.id, rating: 'easy', comment: 'Передумал' })).status, 201,
		'участник меняет свою оценку');
	assert.deepEqual(rows().map(({ runId, rating, comment }) => ({ runId, rating, comment })), [
		{ runId: run.id, rating: 'easy', comment: 'Передумал' },
	], 'повтор из новой сессии заменяет прежнюю оценку');

	const other = await session(stranger);
	assert.equal((await post(other, { runId: run.id, rating: 'hard' })).status, 403, 'чужой забег не оценить');
	assert.equal((await post(other, { runId: run.id, comment: 'Чужой забег' })).status, 403,
		'комментарий не привязать к чужому забегу');
	assert.equal((await post({ ...other, uid: owner }, { runId: run.id, rating: 'hard' })).status, 403,
		'заголовок пользователя не подменяет участника сессии');
	const guest = await session(null);
	assert.equal(guest.portal, false, 'гостю кнопки оценки не показываются');
	assert.equal((await post(guest, { runId: run.id, rating: 'hard' })).status, 403, 'гость не оценивает забег');
	assert.equal((await post(await session(owner), { rating: 'hard' })).status, 400, 'оценке нужен забег');
	assert.equal((await post(await session(owner), { runId: 'MISSING', rating: 'hard' })).status, 400,
		'оценке нужен существующий забег');
	assert.equal((await post(guest, { comment: 'Гостевой отзыв' })).status, 201, 'гость оставляет комментарий');
	assert.equal(rows().length, 2);

	await stop();
	await start();
	const again = await session(owner);
	assert.equal((await post(again, { runId: run.id, rating: 'right' })).status, 201, 'после рестарта оценка меняется');
	assert.deepEqual(rows().map(({ runId, rating }) => ({ runId, rating })), [
		{ runId: null, rating: null },
		{ runId: run.id, rating: 'right' },
	], 'после рестарта у игрока остаётся одна оценка забега');
	const admin = {
		'X-Vibe-User-Id': owner, 'X-Vibe-User-Role': 'ADMIN',
		'X-Vibe-Authorization': 'Bearer vibe_session_' + 'x'.repeat(43),
	};
	const { feedback } = await (await fetch(url + '/api/feedback', { headers: admin })).json();
	assert.equal(feedback.length, 2);
	assert.ok(feedback.every((row) => !('sid' in row) && !('uid' in row)), 'GET не раскрывает участников');
});
