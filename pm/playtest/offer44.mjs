// Co-op with an open level-up offer: (1) the active item button state and its label; (2) a downed hero whose offer is
// still open — can ‹ › and «К себе» be tapped? Анна desktop (bot), Боб 390×844 (no bot, never picks).
// . pm/playtest/env.sh; PORT=35271 node pm/playtest/offer44.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const issues = [], facts = {};
const S = await stand('offer44', +(process.env.PORT || 35271));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
	const A = await client(browser, S.url, 'Анна', 'desk', issues, 'o44'), B = await client(browser, S.url, 'Боб', 'p390', issues, 'o44');
	await room([A, B], { heroes: ['Страж', 'Ведьма'], mode: 'lunch' });
	S.cmd(['god', 'Анна', 1], ['god', 'Боб', 1], ['relic', 'Боб', 'horn']);
	await bot(A, { seed: 9 });
	await B.waitForFunction(() => !document.getElementById('levelup').hidden, null, { timeout: 60000 });
	await wait(500);
	facts.itemWhileOffer = await B.evaluate(() => { const b = document.getElementById('hud-item'), r = b.getBoundingClientRect(); return { disabled: b.disabled, label: b.getAttribute('aria-label'), text: b.innerText, top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#levelup') ? 'levelup' : 'button' }; });
	await shot(B, 'o44-item-while-offer-p390');
	S.cmd(['down', 'Боб']); await wait(1200);
	facts.downWithOffer = await B.evaluate(() => { const hit = (id) => { const e = document.getElementById(id); if (!e || e.hidden) return 'hidden'; const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e.contains(t) ? 'reachable' : `covered by ${t?.closest('[id]')?.id}`; };
		return { levelup: !document.getElementById('levelup').hidden, next: hit('spectate-next'), prev: hit('spectate-prev'), downText: document.getElementById('hud-down-text').innerText }; });
	await shot(B, 'o44-down-with-offer-p390');
	console.log(JSON.stringify(facts, null, 1));
	fs.writeFileSync(path.join(OUT, 'offer44.json'), JSON.stringify({ facts, issues }, null, 1));
} finally { await S.stop(); await browser.close(); }
