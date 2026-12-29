import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { spriteBudget } from './sprite-budget.js';
import { startTestServer } from './test-support/start-server.js';

test('Вход считает WebP в базовом наборе, маске, группе героя и вне манифеста', t => {
	const dir = mkdtempSync(join(tmpdir(), 'sprite-budget-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	mkdirSync(join(dir, 'items'));
	for (const [file, bytes] of Object.entries({ 'base.webp': 11, 'mask.png': 3, 'items/other.webp': 9,
		'hero.webp': 17, 'hero-mask.webp': 5, 'boss.webp': 23 })) {
		writeFileSync(join(dir, file), Buffer.alloc(bytes));
	}
	const budget = spriteBudget(dir, { base: { file: 'base.webp', mask: 'mask.png' }, same: { file: 'base.webp' },
		hero: { file: 'hero.webp', mask: 'hero-mask.webp', load: 'hero:smith' },
		boss: { file: 'boss.webp', load: 'event:boss' } });
	assert.equal(budget.total, 68);
	assert.deepEqual(budget.initial[0], { hero: 'smith', bytes: 45 });
	assert.equal(budget.preload.remaining, 3 * 1024 ** 2 - 23);
	assert.deepEqual(budget.preload.costs, { 'hero:smith': 22, 'event:boss': 23 });
});

test('Старая вкладка получает рисунки по прежним именам PNG. GET и HEAD сохраняют тип и кеш', async t => {
	const dir = mkdtempSync(join(tmpdir(), 'sprite-http-'));
	const server = startTestServer({ ...process.env, HORDE_RUNS_DIR: dir });
	t.after(async () => {
		server.child.kill();
		await server.closed;
		rmSync(dir, { recursive: true, force: true });
	});
	const { port } = await server.ready;
	const url = 'http://127.0.0.1:' + port + '/sprites/';
	const manifest = await (await fetch(url + 'manifest.json')).json();
	const files = Object.values(manifest).flatMap(sheet => [sheet.file, sheet.mask]).filter(f => f?.endsWith('.webp'));
	assert.ok(files.length);
	for (const file of new Set(files)) {
		const bytes = readFileSync(new URL('../public/sprites/' + file, import.meta.url));
		for (const name of [file, file.replace(/\.webp$/, '.png')]) {
			for (const method of ['GET', 'HEAD']) {
				const res = await fetch(url + name, { method });
				assert.equal(res.status, 200, name);
				assert.equal(res.headers.get('content-type'), 'image/webp');
				assert.equal(res.headers.get('content-length'), String(bytes.length));
				assert.equal(res.headers.get('cache-control'), 'no-cache');
				assert.deepEqual(Buffer.from(await res.arrayBuffer()), method === 'HEAD' ? Buffer.alloc(0) : bytes);
			}
		}
	}
	assert.equal((await fetch(url + 'ground.png')).headers.get('content-type'), 'image/png');
	assert.equal((await fetch(url + 'absent.png')).status, 404);
});
