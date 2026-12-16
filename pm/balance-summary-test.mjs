import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const summary = fileURLToPath(new URL('./balance-summary.mjs', import.meta.url));
const early = { win: true, time: 540 };
const limit = { win: true, time: 600 };
const loss = { win: false, time: 300 };
const unfinished = { win: false, time: 60, terminal: false };

function report(t, attempts) {
	const dir = mkdtempSync(join(tmpdir(), 'balance-summary-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const cell = '1-human-lunch';
	mkdirSync(join(dir, cell));
	writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ cells: [cell] }));
	for (const [i, { win, time, terminal = true }] of attempts.entries()) {
		const completion = [{ terminal, state: terminal ? 'over' : 'running', finishCalls: +terminal }];
		const logs = [{ win, time, runLength: 600, team: [] }];
		writeFileSync(join(dir, cell, i + '.json'), JSON.stringify({ exit: 0, result: { completion, logs } }));
	}
	const text = execFileSync(process.execPath, [summary, dir], { encoding: 'utf8' });
	const row = text.split('\n').find(line => line.startsWith(`| ${cell} | кандидат |`));
	return { text, end: row.split('|')[3].trim() };
}

test('ранняя победа учитывает время финала', t => {
	assert.equal(report(t, [early]).end, '9,0');
});

test('победа на лимите учитывает весь забег', t => {
	assert.equal(report(t, [limit]).end, '10,0');
});

test('поражение учитывает время поражения', t => {
	assert.equal(report(t, [loss]).end, '5,0');
});

test('незавершённая попытка с логом исключена из среднего и доли побед', t => {
	const { text, end } = report(t, [early, limit, loss, unfinished]);
	assert.equal(end, '8,0');
	assert.match(text, /2\/3 .*незавершённых 1/);
	assert.match(text, /3:running/);
	assert.equal(report(t, [unfinished]).end, '—');
});
