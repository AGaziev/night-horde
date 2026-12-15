// The same evolution goes in a different slot depending on where the source was picked.
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'horde-slots-'));
try {
	const cell = '1-human-night';
	mkdirSync(join(dir, cell));
	writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ cells: [cell] }));
	for (const [source, evo] of [['ward', 'bastion'], ['lantern', 'beacon']]) {
		for (const kind of ['relic', 'weapon']) {
			const p = {
				hero: 'knight', picks: [[10, 2, 'pick', source, kind], [90, 8, 'pick', evo, 'evo']],
				build: { weapons: kind === 'weapon' ? ['whip1', evo + '1'] : ['whip1'] },
				downs: [], dmgBy: [], rarity: { seen: [], took: [] },
			};
			const log = { team: [p], time: 600, runLength: 900, win: false };
			const completion = [{ terminal: true, state: 'over', finishCalls: 1 }];
			writeFileSync(join(dir, cell, '0.json'), JSON.stringify({ exit: 0, result: { completion, logs: [log] } }));
			const summary = execFileSync(process.execPath, [fileURLToPath(new URL('../balance-summary.mjs', import.meta.url)), dir], { encoding: 'utf8' });
			assert.match(summary, /1\/1 игроков/);
			const line = summary.split('\n').find(s => s.startsWith('| ' + cell + ' | кандидат |'));
			assert.equal(line.split('|')[7].trim(), kind === 'weapon' ? '2,0' : '1,0');
		}
	}
} finally {
	rmSync(dir, { recursive: true, force: true });
}
