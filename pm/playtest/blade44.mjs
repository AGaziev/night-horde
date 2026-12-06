// v44 «Клинок дугой»: Страж with Клинок 3, then 4 (arc behind), stands in a crowd; a burst of shots every 70 ms
// around the hero catches the swing. Stand build — for the look only.
// . pm/playtest/env.sh; PORT=35261 node pm/playtest/blade44.mjs
import { chromium, stand, client, room, bot, wait } from './lib.mjs';
const issues = [];
const S = await stand('blade44', +(process.env.PORT || 35261));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
	const A = await client(browser, S.url, 'Анна', 'desk', issues, 'b44');
	await room([A], { heroes: ['Страж'], mode: 'lunch' });
	S.cmd(['god', 'Анна', 1], ['warp', 3]);
	await wait(20000); S.cmd(['warp', 1]);
	await bot(A, { seed: 3 }); // picks the cards (a solo offer pauses the run) and keeps the hero by the crowd
	for (const lvl of [3, 4]) {
		S.cmd(['build', 'Анна', `whip:${lvl}`]); await wait(1500);
		for (let i = 0; i < 30; i++) { await A.screenshot({ path: `${process.env.OUT}/shots/b44-whip${lvl}-${String(i).padStart(2, '0')}.png`, clip: { x: 340, y: 150, width: 600, height: 500 } }); await wait(70); }
	}
	console.log('issues', JSON.stringify(issues));
} finally { await S.stop(); await browser.close(); }
