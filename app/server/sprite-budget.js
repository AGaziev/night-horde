// Оба предела считаются по файлам на диске, каждый относительный путь ровно один раз.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEROES } from '../public/shared/content.js';

const defaultRoot = fileURLToPath(new URL('../public/sprites/', import.meta.url));
const ENTRY_LIMIT = 3 * 1024 ** 2;
export function spriteBudget(root = defaultRoot, manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'))) {
	const groups = new Map();
	for (const sheet of Object.values(manifest)) {
		for (const file of [sheet.file, sheet.mask].filter(Boolean)) {
			if (!groups.has(file)) groups.set(file, new Set());
			groups.get(file).add(sheet.load || 'entry');
		}
	}
	const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => {
		const path = join(e.parentPath, e.name), file = relative(root, path);
		return { file, bytes: statSync(path).size, groups: groups.get(file) };
	});
	const total = files.reduce((n, f) => n + f.bytes, 0);
	// Вне манифеста есть прямые ссылки из JS, CSS и встроенного лагеря.
	// Считаем все такие PNG и WebP в стартовом бюджете даже при попадании в кэш.
	let base = 0;
	const costs = {};
	for (const { file, groups, bytes } of files) {
		if (!/\.(?:png|webp)$/i.test(file)) continue;
		if (!groups || groups.has('entry')) base += bytes;
		else for (const group of groups) costs[group] = (costs[group] ?? 0) + bytes;
	}
	const initial = Object.entries(HEROES).map(([hero, { weapon }]) => ({
		// Наибольший вход для героя включает его карты, если включены пути оружия.
		hero, bytes: base + (costs['hero:' + hero] ?? 0) + (costs['move:' + weapon] ?? 0) + (costs['cards:' + hero] ?? 0),
	})).sort((a, b) => b.bytes - a.bytes);
	return { total, initial, files, preload: { remaining: ENTRY_LIMIT - base, costs } };
}

export function checkSpriteBudget() {
	const { total, initial: [max] } = spriteBudget();
	assert.ok(total <= 4 * 1024 ** 2, 'Каталог спрайтов: ' + total + ' байт');
	assert.ok(max.bytes <= ENTRY_LIMIT, 'Вход с героем ' + max.hero + ': ' + max.bytes + ' байт');
}
