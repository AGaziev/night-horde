// v44 «Вас поднимают…»: a downed hero who watches an ally gets the camera back on the own body while being lifted.
// Боб (390×844) and Вера (320×568) fall and watch Анну; Анна (desktop) is put next to Боб, then next to Веру.
// . pm/playtest/env.sh; PORT=35231 node pm/playtest/revive44.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, stopBot, shot, wait, OUT } from './lib.mjs';
const issues = [], facts = {};
const S = await stand('revive44', +(process.env.PORT || 35231));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const st = (p) => p.evaluate(() => { const { game, renderer } = window.__nh, q = (id) => document.getElementById(id);
	return { down: q('hud-down').hidden ? null : q('hud-down-text').innerText, watched: game.spectate, camToMe: Math.round(Math.hypot(renderer.camX - game.local.x, renderer.camY - game.local.y)),
		row: q('hud-spectate').hidden ? null : q('hud-spectate').innerText.replace(/\s+/g, ' ') }; });
try {
	const A = await client(browser, S.url, 'Анна', 'desk', issues, 'r44'), B = await client(browser, S.url, 'Боб', 'p390', issues, 'r44'), C = await client(browser, S.url, 'Вера', 'p320', issues, 'r44');
	await room([A, B, C], { heroes: ['Страж', 'Ведьма', 'Звонарь'], mode: 'lunch' });
	for (const n of ['Анна', 'Боб', 'Вера']) S.cmd(['god', n, 1]);
	await bot(A, { seed: 1 }); await wait(5000);
	S.cmd(['down', 'Боб'], ['down', 'Вера']); await wait(1000);
	await B.locator('#spectate-next').tap(); await C.locator('#spectate-next').tap(); await wait(800);
	facts.beforeB = await st(B); facts.beforeC = await st(C);
	await shot(B, 'r44-watch-before-p390'); await shot(C, 'r44-watch-before-p320');
	await stopBot(A);
	for (const [P, name, tag] of [[B, 'Боб', 'p390'], [C, 'Вера', 'p320']]) {
		// The client owns its position: put Анна's local hero on the body too, or her next packet walks her back.
		const pid = await P.evaluate(() => window.__nh.game.me);
		// Анна walks to the body by the keys (as a player), then stands still on it.
		await A.evaluate((pid) => { clearInterval(window.__ptWalk); window.__ptWalk = setInterval(() => { const { game, P, input } = window.__nh, r = game.latest().pMap.get(pid), me = game.local;
			const dx = r[P.x] - me.x, dy = r[P.y] - me.y, far = Math.hypot(dx, dy) > 14;
			input.held.left = far && dx < -6; input.held.right = far && dx > 6; input.held.up = far && dy < -6; input.held.down = far && dy > 6; }, 50); }, pid);
		const tl = [];
		for (let i = 0; i < 60; i++) {
			await wait(250); const s = await st(P); tl.push({ t: i * 0.25, ...s });
			if (i === 4) { await shot(P, `r44-being-revived-${tag}`); await shot(A, `r44-reviver-desk-${tag}`); }
			if (!s.down) { await shot(P, `r44-up-${tag}`); break; }
		}
		facts[`lift ${name}`] = tl;
		console.log(name, JSON.stringify(tl.filter((x, i) => i % 2 === 0 || !x.down)));
	}
	// Interrupted lift: Боб falls again and watches Анну; she steps on the body for ~0.5 s and walks away.
	await A.evaluate(() => { clearInterval(window.__ptWalk); const i = window.__nh.input; for (const k in i.held) i.held[k] = false; });
	await A.evaluate(() => { const i = window.__nh.input; i.held.right = true; }); await wait(1500); await A.evaluate(() => { window.__nh.input.held.right = false; });
	for (let k = 0; k < 4; k++) await B.evaluate(() => document.querySelector('#levelup:not([hidden]) #levelup-cards button.card')?.click()).then(() => wait(300));
	S.cmd(['down', 'Боб']); await wait(800);
	await B.evaluate(() => document.getElementById('spectate-next').click()); await wait(600);
	const pidB = await B.evaluate(() => window.__nh.game.me), cut = [];
	cut.push({ t: 'watching', ...(await st(B)) });
	await A.evaluate((pid) => { clearInterval(window.__ptWalk); window.__ptWalk = setInterval(() => { const { game, P, input } = window.__nh, r = game.latest().pMap.get(pid), me = game.local;
		const dx = r[P.x] - me.x, dy = r[P.y] - me.y, far = Math.hypot(dx, dy) > 14;
		input.held.left = far && dx < -6; input.held.right = far && dx > 6; input.held.up = far && dy < -6; input.held.down = far && dy > 6; }, 50); }, pidB);
	await B.waitForFunction(() => document.getElementById('hud-down-text').innerText.includes('поднимают'), null, { timeout: 15000, polling: 50 }).catch(() => {});
	cut.push({ t: 'lift started', ...(await st(B)) });
	await A.evaluate(() => { clearInterval(window.__ptWalk); const i = window.__nh.input; for (const k in i.held) i.held[k] = false; i.held.left = true; });
	for (let i = 0; i < 6; i++) { await wait(500); cut.push({ t: `away +${(i + 1) * 0.5}s`, ...(await st(B)) }); }
	await shot(B, 'r44-lift-interrupted-p390');
	await A.evaluate(() => { window.__nh.input.held.left = false; });
	facts['interrupted lift Боб'] = cut;
	console.log('interrupted', JSON.stringify(cut));
	fs.writeFileSync(path.join(OUT, 'revive44.json'), JSON.stringify({ facts, issues }, null, 1));
	console.log('issues', JSON.stringify(issues));
} finally { await S.stop(); await browser.close(); }
