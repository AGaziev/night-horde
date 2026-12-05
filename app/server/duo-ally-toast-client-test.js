// #197: an ally's duo toast has no gendered verb («Вера открыл связку»); it reads like the evolution and overclock
// toasts: «Вера: связка «Ракетница»». Runs the actual `duo` case of main.js game.onEvent with real DUOS.
// node server/duo-ally-toast-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DUOS } from '../public/shared/content.js';

const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const block = main.match(/\t\tcase 'duo': \{[\s\S]*?\n\t\t\tbreak;\n\t\t\}/)?.[0];
assert.ok(block, 'the actual main.js duo case found');
const run = new Function('kind', 'arg', 'arg2', 'DUOS', 'state', 'game', 'ui', `switch (kind) {\n${block}\n}`);
const id = Object.keys(DUOS)[0];
const toasts = [];
const ui = { toast: (text, type) => toasts.push([text, type]), banner: () => assert.fail('no banner for an ally') };
const names = { 2: 'Вера', 3: 'Олег' };
const game = { meta: (pid) => ({ name: names[pid] }) };
for (const pid of [2, 3]) run('duo', pid, id, DUOS, { me: 1 }, game, ui);
assert.deepEqual(toasts, [[`Вера: связка «${DUOS[id].name}»`, 'info'], [`Олег: связка «${DUOS[id].name}»`, 'info']]);
for (const [text] of toasts) assert.doesNotMatch(text, /открыл|открыла/, 'no gendered verb');
console.log('#197 ally duo toast: «Имя: связка «…»», no gendered verb: OK');
