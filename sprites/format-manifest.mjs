// Одна строка на лист. Порядок записей сохраняется при правке и слиянии веток.
import fs from 'node:fs';

export function formatManifest(manifest) {
	const entries = Object.entries(manifest).map(([id, sheet]) =>
		'  ' + JSON.stringify(id) + ': ' + JSON.stringify(sheet));
	return '{\n' + entries.join(',\n') + '\n}\n';
}

if (import.meta.main) {
	const file = new URL('../app/public/sprites/manifest.json', import.meta.url);
	fs.writeFileSync(file, formatManifest(JSON.parse(fs.readFileSync(file))));
}
