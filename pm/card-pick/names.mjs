// Every evolution and development in the real client, 1280x720: in the fight, on R and in the Escape menu.
// Fails when the name, the tag and the text of a card meet each other or leave the card.
//   PLAYWRIGHT=/path/to/playwright/index.mjs [APP=/other/checkout/app] node pm/card-pick/names.mjs <out dir> [hero,hero]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), app = process.env.APP ?? path.join(here, '../../app');
const [out, wanted] = process.argv.slice(2);
const { HEROES } = await import(pathToFileURL(path.join(app, 'public/shared/content.js')).href);
const { common } = await import(pathToFileURL(path.join(app, 'public/shared/arsenal.js')).href);
const viewport = { width: 1280, height: 720 }, proof = {};
let shots = 0; // the first ten failures and the wanted hands
// Two evolutions and an ordinary card is the tightest hand the server deals. Ordinary cards that do not
// depend on the hero are measured once, new, as the second rank and as the last one.
const hands = (hero, first) => {
	const own = Object.keys(common).filter(id => [6, 7].includes(common[id][1]) && common[id][7] === hero);
	const rest = Object.keys(common).filter(id => common[id][1] < 6 && (first || ['teeth', 'special'].includes(id)));
	return rest.flatMap(id => [[own[0], own[1], id], ...[...new Set([1, common[id][0] - 1])].filter(n => n > 0 && n < common[id][0]).map(n => [own[0], own[1], id, n])]).concat(own.flatMap((a, i) => own.slice(i + 1).map(b => [a, b, 'edge'])), own.map(a => ['edge', a, 'width']));
};
// Runs in the page until the hand is on the screen: a message about the pause brings the dealt hand back.
// The hand is replaced on the client only, the server knows its own.
const lay = hand => {
	const { game } = __nh, c = game.smithy.choice, id = 'names-' + hand?.join(), options = hand?.slice(0, 3);
	const build = window.dealtBuild ??= game.arsenalBuild.bind(game);
	game.arsenalBuild = () => { const b = build(); return hand?.[3] ? { ...b, ranks: { ...b.ranks, [hand[2]]: hand[3] } } : b; };
	if (!String(c.id).startsWith('names-')) window.dealtHand = { id: c.id, options: c.options };
	if (options) Object.assign(c, { id, options });
	else if (String(c.id).startsWith('names-')) Object.assign(c, window.dealtHand);
	__nh.ui.smithy.sync(); // a paused panel waits for the server
	return __nh.ui.smithy.optionId === c.id;
};
const reading = on => document.querySelector('#smithy-choices').classList.contains('reading') === on;
const measure = () => {
	const boxes = n => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()].filter(b => b.width && b.height); };
	const meet = (a, b) => a.some(x => b.some(y => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 0.5 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2));
	const panel = document.querySelector('#smithy-choices').getBoundingClientRect(), bad = [];
	for (const card of document.querySelectorAll('.smithy-option')) {
		const c = card.getBoundingClientRect();
		const parts = [...card.children].filter(n => n.getClientRects().length).map(n => ({ n: n.className || n.tagName, t: n.textContent, r: n.textContent ? boxes(n) : [n.getBoundingClientRect()] }));
		const key = card.querySelector('kbd').getBoundingClientRect(), title = card.querySelector('b');
		if (boxes(title)[0].top > key.bottom - 4) bad.push('название ушло под цифру: ' + title.textContent);
		parts.forEach((p, i) => {
			if (p.r.some(b => b.left < c.left - 0.5 || b.right > c.right + 0.5 || b.top < c.top - 0.5 || b.bottom > c.bottom + 0.5)) bad.push('вышло за карту: ' + p.t);
			for (const q of parts.slice(i + 1)) if (meet(p.r, q.r)) bad.push(p.t + ' × ' + q.t);
		});
	}
	return { height: Math.round(panel.height), bottom: Math.round(panel.bottom), rows: [...document.querySelectorAll('.arsenal-evolution b')].map(b => new Set(boxes(b).map(r => Math.round(r.top))).size), bad };
};
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--window-size=1280,900', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
try {
	const heroes = wanted ? wanted.split(',') : Object.keys(HEROES);
	for (const hero of heroes) {
		const home = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR ?? '/tmp'), 'card-names-'));
		const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'server-scene.mjs')).href, 'server/server.js'], {
			cwd: app, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
			env: { PATH: process.env.PATH, HOME: home, TMPDIR: home, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: '19692', HORDE_RUNS_DIR: home + '/runs', HERO: hero, CARDS: 'cord,blast', QUEUE: '0' },
		});
		try {
			const [{ ready }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
			const url = 'http://127.0.0.1:' + ready, errors = [];
			const p = await browser.newPage({ viewport, screen: viewport, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block' });
			p.on('pageerror', e => errors.push(e.stack.slice(0, 600)));
			await p.route('**/*', r => (r.request().url().startsWith(url + '/') ? r.continue() : r.abort()));
			await p.addInitScript(id => { for (const [k, v] of Object.entries({ name: 'Проверка', mode: 'night', hero: id, unlockall: '1' })) localStorage.setItem('nh.' + k, v); }, hero);
			await p.goto(url + '/');
			await p.waitForFunction(() => window.__nh?.net.connected && __nh.renderer.sprites.ready);
			await p.locator('#menu-create').click();
			await p.waitForFunction(() => __nh.state.lobby?.code);
			await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.smithy?.choice);
			await p.mouse.move(8, 295);
			await sleep(1200);
			for (const [mode, key, back] of [['fight'], ['read', 'KeyR', 'KeyR'], ['menu', 'Escape', 'Escape']]) {
				if (key) await p.keyboard.press(key);
				await p.waitForFunction(reading, !!key);
				for (const hand of hands(hero, hero === heroes[0])) {
					await p.waitForFunction(lay, hand);
					await sleep(120);
					const name = [mode, ...hand].join('-'), r = await p.evaluate(measure);
					proof[name] = { hero, ...r };
					if ((r.bad.length && shots++ < 10) || process.env.SHOTS?.split(',').includes(name)) await p.screenshot({ path: path.join(out, name + '.png') });
				}
				await p.waitForFunction(lay, null);
				if (back) await p.keyboard.press(back);
				await p.waitForFunction(reading, false);
			}
			proof[hero] = { errors, bad: errors };
			await p.close();
		} finally {
			child.kill();
			fs.rmSync(home, { recursive: true, force: true });
		}
	}
} finally {
	await browser.close();
	fs.writeFileSync(path.join(out, 'names.json'), JSON.stringify(proof, null, '\t'));
}
const bad = Object.entries(proof).filter(([, x]) => x.bad.length);
for (const [name, x] of bad) console.log(name, x.height ?? '', x.bad.join(' | '));
for (const mode of ['fight', 'read', 'menu']) {
	const list = Object.entries(proof).filter(([k]) => k.startsWith(mode + '-')).map(([, x]) => x.height);
	if (list.length) console.log(mode, 'троек', list.length, 'высота панели', Math.min(...list) + '–' + Math.max(...list));
}
console.log(bad.length ? 'наложений: ' + bad.length : 'наложений нет');
if (bad.length) process.exitCode = 1;
