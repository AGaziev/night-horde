// Rebuilds the #687 part of the sprite manifest from sprites/evo687/<hero>/art.json.
// Safe to run from several terminals: one atomic rename, a stable key order.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..');
const file = path.join(root, 'app/public/sprites/manifest.json');
const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
const sprites = manifest.sprites ?? manifest;
const heroes = fs.readdirSync(here, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
for (const hero of heroes) {
	const art = path.join(here, hero, 'art.json');
	if (!fs.existsSync(art)) continue;
	const own = JSON.parse(fs.readFileSync(art, 'utf8'));
	for (const [key, def] of Object.entries(own)) {
		if (!key.startsWith('evo_' + hero + '_')) throw Error(`${hero}: чужой ключ ${key}`);
		const png = fs.readFileSync(path.join(root, 'app/public/sprites', def.file));
		const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
		if (w !== def.cell[0] * def.frames || h !== def.cell[1]) throw Error(`${key}: лента ${w}×${h}, а в описании ${def.cell} × ${def.frames}`);
		sprites[key] = def;
	}
}
const tmp = file + '.' + process.pid;
fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2) + '\n');
fs.renameSync(tmp, file);
console.log('манифест собран', heroes.join(' '));
