// #155: the downed hero of the Horde reads what finished them: «Вы пали! Добил: Яд Чумного жезла» and a short toast
// with the top sources of the last 5 s. Runs the shared text, the production client Game and the actual
// `case 'down'` of main.js. node server/horde-down-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { HORDE_WEAPONS, hordeDownText, hordeHitName } from '../public/shared/horde-content.js';

const browserSource = (name) => fs.readFileSync(new URL('../public/js/' + name, import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game, P } = await import('data:text/javascript;base64,' + Buffer.from(browserSource('game.js')).toString('base64'));
const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');

test('the shared text: the cause in the banner, at most three sources in a phone-sized line', () => {
	assert.deepEqual(hordeDownText(null), { banner: 'Вы пали!', cause: null, detail: null });
	assert.deepEqual(hordeDownText({ cause: 'Яд Чумного жезла', sources: [['Яд Чумного жезла', 14], ['Костяной арбалет', 6.4]] }),
		{ banner: 'Вы пали! Добил: Яд Чумного жезла', cause: 'Яд Чумного жезла', detail: 'За 5 с: Яд Чумного жезла 14, Костяной арбалет 6' });
	const bad = hordeDownText({ cause: 7, sources: [['', 5], ['Упырь', -1], ['Упырь', NaN], 'x', ['Упырь', 3]] });
	assert.deepEqual(bad, { banner: 'Вы пали!', cause: null, detail: 'За 5 с: Упырь 3' });
	// The longest real names: the line stays short enough for 320 px (two lines of a toast) by dropping the third.
	const names = [hordeHitName('conductor'), hordeHitName('poison'), ...Object.values(HORDE_WEAPONS).map((w) => w.name)];
	const long = [...names].sort((a, b) => b.length - a.length).slice(0, 3).map((n) => [n, 100]);
	const text = hordeDownText({ cause: long[0][0], sources: long });
	assert.ok(text.detail.length <= 60, text.detail);
	assert.ok(text.banner.length <= 45, text.banner);
});

test('the client keeps one fresh report for its own down and says when the down was already shown', () => {
	const game = Object.create(Game.prototype);
	game.me = 2; game.downReport = null;
	let st = 0;
	game.latest = () => ({ pMap: new Map([[2, Object.assign([], { [P.st]: st })]]) });
	assert.equal(game.onDownReport({ t: 'down-report', pid: 2, cause: 'Костяной арбалет', sources: [['Костяной арбалет', 12]] }), false);
	assert.equal(game.takeDownReport().banner, 'Вы пали! Добил: Костяной арбалет');
	assert.equal(game.takeDownReport(), null, 'given once');
	assert.equal(game.onDownReport({ t: 'down-report', pid: 3, cause: 'x', sources: [] }), false, 'someone else');
	assert.equal(game.takeDownReport(), null);
	st = 1;
	assert.equal(game.onDownReport({ t: 'down-report', pid: 2, cause: 'Костяной арбалет', sources: [] }), true, 'the snapshot was first');
	game.downReport.at -= 6000;
	assert.equal(game.takeDownReport(), null, 'stale');
	const reset = Game.prototype.reset.toString();
	assert.match(reset, /this\.downReport = null/, 'a new run starts without an old report');
});

test('main.js: own Horde down shows the cause and the sources; PvE and allies keep their lines', () => {
	const down = main.match(/\t\tcase 'down':[\s\S]*?\n\t\t\tbreak;/)?.[0];
	assert.ok(down, 'the actual main.js down case found');
	const run = new Function('kind', 'arg', 'state', 'ui', 'game', '$', `${main.match(/const helpSuffix = .*?;/)[0]}\nswitch (kind) {\n${down}\n}`);
	const shown = [];
	const ui = { banner: (t) => shown.push(['banner', t]), toast: (t) => shown.push(['toast', t]) };
	const report = { banner: 'Вы пали! Добил: Яд Чумного жезла', cause: 'Яд Чумного жезла', detail: 'За 5 с: Яд Чумного жезла 14' };
	const game = (r) => ({ takeDownReport: () => r, isDirector: () => false, canLift: () => true, meta: () => ({ name: 'Артём' }) });
	const page = () => ({ children: [] });
	run('down', 2, { me: 2 }, ui, game(report), page);
	assert.deepEqual(shown.splice(0), [['banner', report.banner], ['toast', report.detail]]);
	run('down', 2, { me: 2 }, ui, game(null), page);
	assert.deepEqual(shown.splice(0), [['banner', 'Вы пали!']]);
	run('down', 3, { me: 2 }, ui, game(report), page);
	assert.deepEqual(shown.splice(0), [['toast', 'Артём на земле — помогите встать!']]);
	const late = main.match(/net\.on\('down-report'[\s\S]*?\n\}\);/)?.[0];
	assert.ok(late, 'the down-report handler');
	assert.match(late, /onDownReport/);
	assert.match(late, /toast/);
});
