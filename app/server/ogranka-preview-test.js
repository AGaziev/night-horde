import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const html = readFileSync(new URL('../../pm/design/ogranka-preview.html', import.meta.url), 'utf8');
const preview = JSON.parse(html.match(/^const ITEMS = (.*);$/m)[1]);
const manifest = JSON.parse(readFileSync(new URL('../public/sprites/ogranka/ogranka.json', import.meta.url), 'utf8'));

test('Предпросмотр передаёт число кадров и частоту из манифеста для каждой вещи', () => {
	const timing = ({ frames, fps }) => ({ frames, fps });
	assert.deepEqual(
		Object.fromEntries(preview.map(item => [item.id, timing(item)])),
		Object.fromEntries(Object.entries(manifest.items).map(([id, item]) => [id, timing(item)])),
	);
});
