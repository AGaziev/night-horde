// Joins the card pictures into app/public/sprites/evo_cards.png, in the order of the registry.
// One 32×32 file for each card: sprites/evo687/icons/<id>.png. A card without a picture borrows its pair's.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { evolutionCards, iconStrip } from '../../app/public/shared/evolutions.js';
const { PNG } = createRequire(import.meta.url)(process.env.PNGJS || 'pngjs');
const here = path.dirname(fileURLToPath(import.meta.url)), sprites = path.join(here, '../../app/public/sprites');
const file = id => path.join(here, 'icons', id + '.png');
const out = new PNG({ width: iconStrip.length * 32, height: 32 }), missing = [];
iconStrip.forEach((id, k) => {
	const twin = evolutionCards[id]?.[6]?.[0];
	const from = [id, twin, 'old_' + id, 'old_' + twin].find(x => x && fs.existsSync(file(x)));
	if (from !== id) missing.push(id);
	if (!from) return;
	const png = PNG.sync.read(fs.readFileSync(file(from)));
	if (png.width !== 32 || png.height !== 32) throw Error(`${from}: ${png.width}×${png.height}`);
	PNG.bitblt(png, out, 0, 0, 32, 32, k * 32, 0);
});
fs.writeFileSync(path.join(sprites, 'evo_cards.png'), PNG.sync.write(out));
const list = path.join(sprites, 'manifest.json'), manifest = JSON.parse(fs.readFileSync(list, 'utf8'));
(manifest.sprites ?? manifest).evo_cards.frames = iconStrip.length;
fs.writeFileSync(list, JSON.stringify(manifest, null, 2) + '\n');
console.log(iconStrip.length, 'кадров; ещё не нарисованы:', missing.join(' ') || 'нет');
