// Проверки рисунка читают именно файл поставки. Для WebP нужен dwebp из libwebp.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../test-png.js';

export function readSprite(file) {
	const path = file instanceof URL ? fileURLToPath(file) : file;
	const png = path.endsWith('.webp')
		? execFileSync('dwebp', ['-quiet', path, '-o', '-'], { maxBuffer: 128 * 1024 ** 2 })
		: readFileSync(path);
	return decodePng(png);
}
