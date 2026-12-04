import fs from 'node:fs';

const KEEP_FEEDBACK = 500;

export function readFeedback(file) {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch (e) {
		if (e.code === 'ENOENT') return [];
		throw e;
	}
}

export function saveFeedback(file, row) {
	// A repeated rating of the same run by the same player replaces the previous one.
	const rows = readFeedback(file).filter((old) => !(row.uid && row.runId && old.uid === row.uid && old.runId === row.runId));
	rows.push(row);
	const tmp = file + '.tmp';
	try {
		fs.writeFileSync(tmp, JSON.stringify(rows.slice(-KEEP_FEEDBACK)), { mode: 0o600, flush: true });
		fs.renameSync(tmp, file);
	} finally {
		fs.rmSync(tmp, { force: true });
	}
}
