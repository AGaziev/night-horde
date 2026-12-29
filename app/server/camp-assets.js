// #645. Package the first frame from the same public files as the renderer.
// No generated copies in Git, no second fetch when CSS reveals a hidden room.
import fs from 'node:fs';
import path from 'node:path';
import { spriteBudget } from './sprite-budget.js';
import { SHEETS } from '../public/shared/ogranka.js';
import { HEROES } from '../public/shared/content.js';

export function campFiles(dir) {
	const read = file => fs.readFileSync(path.join(dir, file));
	const json = file => JSON.parse(read('sprites/' + file));
	const images = {};
	function include(file, prefix = 'sprites/') {
		if (!/^(?:ogranka\/)?[a-z0-9_-]+\.png$/.test(file)) return;
		try {
			images[file] = 'data:image/png;base64,' + read(prefix + file).toString('base64');
		} catch { /* Missing sheets retain the normal URL and client fallback. */ }
	}
	include('ground.png');
	include('campfire.png');
	include('camp-stump.png', '');
	const manifest = json('manifest.json');
	for (const [id, sheet] of Object.entries(manifest)) {
		if (id.startsWith('hat_')) include(sheet.file);
	}
	for (const [id, sheet] of Object.entries(SHEETS)) {
		if (id.startsWith('sign_')) include('ogranka/' + sheet.file);
	}
	const heroes = {};
	for (const id of Object.keys(HEROES)) {
		const sheet = manifest[id];
		if (!sheet) continue;
		heroes[id] = sheet;
		include(sheet.file);
		include(sheet.mask);
		include(id + '_sit.png');
		include(id + '_sit_mask.png');
	}
	const art = {};
	for (const name of ['ui_key.json', 'ui.json', 'hat-anchors-sit.json', 'hats-sit.json']) {
		art['/sprites/' + name] = json(name);
	}
	for (const sheet of Object.values(art['/sprites/ui_key.json'])) include(sheet.file);
	const { preload } = spriteBudget(path.join(dir, 'sprites'), manifest);
	const data = JSON.stringify({ images, heroes, art, preload }).replaceAll('<', '\\u003c');
	const html = read('index.html').toString().replace('<!-- camp-assets -->',
		() => '<script type="application/json" id="camp-assets">' + data + '</script>');
	const css = read('camp.css').toString().replace(/url\(\/(fonts\/alegreya-sc-[\w-]+\.woff2)\)/g, (original, file) => {
		try {
			return 'url(data:font/woff2;base64,' + read(file).toString('base64') + ')';
		} catch { return original; }
	});
	return new Map([['/index.html', Buffer.from(html)], ['/camp.css', Buffer.from(css)]]);
}
