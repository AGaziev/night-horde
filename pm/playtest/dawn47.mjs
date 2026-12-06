// v47: «за секунду до срока» in the results (#265) — solo, the Lord is finished in the last second before the dawn; and
// the item button's name under the pause in solo (#227).
// . pm/playtest/env.sh; VIEW=desk MODE=lunch PORT=35751 node pm/playtest/dawn47.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'dw47', VIEW = process.env.VIEW || 'desk', MODE = process.env.MODE || 'lunch', AT = process.env.AT || '09:59';
const issues = [], facts = {};
const fact = (k, v) => { facts[k] = v; console.log(k, JSON.stringify(v).slice(0, 900)); };
const S = await stand(TAG, +(process.env.PORT || 35751));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const item = (p) => p.evaluate(() => { const b = document.getElementById('hud-item'); return b && !b.hidden ? { disabled: b.disabled, aria: b.getAttribute('aria-label') } : null; });
try {
	const A = await client(browser, S.url, 'Анна', VIEW, issues, TAG);
	await room([A], { heroes: ['Ведьма'], mode: MODE });
	S.cmd(['god', 'Анна', 1]);
	await bot(A, { seed: 7 });
	await wait(3000);
	S.cmd(['relic', 'Анна', 'anchor']);
	await wait(1000);
	fact('item ready', await item(A));
	await A.evaluate(() => document.getElementById('hud-pause').click());
	await wait(700);
	fact('item paused', await item(A)); await shot(A, `${TAG}-pause-${VIEW}`);
	await A.evaluate(() => document.getElementById('hud-pause').click());
	await A.keyboard.press('Escape');
	await wait(700);
	fact('pause after', await A.evaluate(() => ({ menu: window.__nh.game.menuPause, item: document.getElementById('hud-item').getAttribute('aria-label') })));
	if (await A.evaluate(() => window.__nh.game.menuPause)) { await A.keyboard.press('Escape'); await wait(500); }
	S.cmd(['finale']);
	await wait(600);
	S.cmd(['build', 'Анна', 'whip:5,bolt:5,knives:5,aura:5,lightning:5,frost:5']);
	let sent = false;
	const t0 = Date.now();
	while ((Date.now() - t0) / 1000 < 200) {
		await wait(150);
		const t = await A.evaluate(() => document.getElementById('hud-time')?.innerText.trim()).catch(() => '');
		if (!sent && t >= AT) { S.cmd(['lordhp', 0.000001]); sent = true; fact('lordhp sent at', t); }
		if (await A.evaluate(() => !document.getElementById('screen-over').hidden)) break;
	}
	await wait(1200);
	fact('over', await A.evaluate(() => ({ title: document.getElementById('over-title').innerText, sub: document.getElementById('over-sub').innerText })));
	await shot(A, `${TAG}-over-${VIEW}`);
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, facts }, null, 1));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, facts }, null, 1)); }
finally { await S.stop(); await browser.close(); }
