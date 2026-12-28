import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('#638: на ПК боковой ряд меток не поднимает панель наблюдения', () => {
	const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8')
		.replace(/\/\*[\s\S]*?\*\//g, '');
	// На 1280×720 нижняя граница здоровья союзника находится на y=386.
	// Если поднять панель над метками, её низ будет на y=446. Даже без
	// текста отступы, рамка и строка кнопок занимают 70 px и закрывают здоровье.
	const mediaBlocks = /@media\s+([^{}]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g;
	const raiseAboveMarks = /#hud:has\(#hud-marks:not\(\[hidden\]\)\)\s+\.hud-down\s*\{[^}]*bottom:[^;}]*var\(--dash-bottom\)/;
	for (const [, condition, rules] of css.matchAll(mediaBlocks)) {
		if (!raiseAboveMarks.test(rules)) continue;
		const limit = condition.match(/\(max-width:\s*(\d+)px\)/);
		assert.ok(limit && Number(limit[1]) < 1280, `Подъём панели действует на ПК: ${condition.trim()}`);
	}
});
