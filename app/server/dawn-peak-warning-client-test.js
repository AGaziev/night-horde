// #201: the warning of the last peak of the finale does not read as the countdown to the dawn. The HUD shows
// «До рассвета 00:18» / «Светает · 00:14»; the banner used to say «Светает через 4 с» next to it. Runs the actual
// `peakw`/`peak` cases of main.js game.onEvent with the real PEAKS. node server/dawn-peak-warning-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PEAKS, PEAK_WARN } from '../public/shared/content.js';
import { BANNER, peakWarnBanner } from '../public/shared/banner-queue.js';

const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const cases = main.match(/\t\tcase 'peakw':[\s\S]*?\n\t\tcase 'peak':[\s\S]*?\n\t\t\tbreak;/)?.[0];
assert.ok(cases, 'the actual main.js peakw/peak cases found');
const run = new Function('kind', 'arg', 'PEAK_WARN', 'ui', 'BANNER', 'peakWarnBanner', 'game', `switch (kind) {\n${cases}\n}`);
const shown = [];
// #263: the warning's text is counted when it shows (the banner queue); shown at once it says PEAK_WARN.
const ui = { banner: (text) => shown.push(['banner', typeof text === 'function' ? text(0) : text]), toast: (text) => shown.push(['toast', text]) };
const dawn = PEAKS.find((p) => p.id === 'dawn');
const squad = { solo: () => false };
run('peakw', dawn, PEAK_WARN, ui, BANNER, peakWarnBanner, squad);
run('peak', dawn, PEAK_WARN, ui, BANNER, peakWarnBanner, squad);
assert.deepEqual(shown, [['banner', `Предрассветный натиск через ${PEAK_WARN} с`], ['toast', dawn.hint], ['banner', 'Предрассветный натиск!']]);
// The words of the finale's dawn countdown in the HUD (ui.js) never start a peak warning.
const hud = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
assert.ok(hud.includes("'Светает · '") && hud.includes("'До рассвета '"), 'the HUD countdown words');
// It starts together with the Lord's «Владыка в ярости!» (main.js `finph`), so it is not another «ярость».
assert.ok(main.includes("'Владыка в ярости! Фаза 3'"), 'the Lord rage banner');
assert.doesNotMatch(dawn.name, /ярост/i, 'the dawn peak is not named like the Lord rage');
for (const p of PEAKS) assert.doesNotMatch(p.name, /^(Светает|До рассвета|Рассвет)/, `peak «${p.name}» reads like the dawn countdown`);
console.log('#201 dawn peak warning: «Предрассветный натиск через 4 с», no peak named like the dawn countdown: OK');
