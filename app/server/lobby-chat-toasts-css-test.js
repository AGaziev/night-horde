import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../public/camp-replies.css', import.meta.url), 'utf8');
const lobby = '#screen-lobby:not([hidden])';
const panel = lobby + ' ~ #chat .chat-panel';
const shelf = lobby + ' ~ #chat:has(.chat-panel:not([hidden])) ~ #toasts';

test('В лобби открытый чат и уведомления занимают непересекающиеся полосы', () => {
	const desktop = css.match(/@media \(min-width: 1280px\) and \(min-height: 720px\) \{([\s\S]*?)\n\}/)[1];
	const rules = [...desktop.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, style]) => ({
		selectors: selectors.replace(/\/\*[\s\S]*?\*\//g, '').split(',').map(s => s.trim()), style,
	}));
	const shared = rules.find(r => r.selectors.includes(panel) && r.selectors.includes(shelf));
	assert.match(shared?.style ?? '', /\bleft:\s*calc\(50% \+ \d+px\)/, 'Общая левая граница для панели и полосы уведомлений');
	const position = rules.find(r => r.selectors.length === 1 && r.selectors[0] === shelf)?.style;
	assert.match(position ?? '', /right:\s*auto;/);
	assert.match(position, /translateX\(calc\(-100% - [1-9]\d*px\)\)/, 'Полоса сдвинута левее чата на всю свою ширину с зазором');
});
