// Small probes behind single findings: chat typed right after Enter, the fusion report banner after the 3+3 fusion.
// . pm/playtest/env.sh; PORT=35171 node pm/playtest/probe.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, bot, shot, wait, OUT } from './lib.mjs';
const issues = [], facts = {};
const S = await stand('probe', +(process.env.PORT || 35171));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
	const A = await client(browser, S.url, 'Анна', 'desk', issues, 'probe'), B = await client(browser, S.url, 'Боб', 'desk', issues, 'probe');
	await room([A, B], { heroes: ['Страж', 'Ведьма'], mode: 'lunch' });
	S.cmd(['god', 'Анна', 1], ['god', 'Боб', 1]);
	await wait(1500);
	// 1) Enter, then type at once (as a fast typist does) / after 50 ms / after 300 ms
	for (const [label, ms] of [['0ms', 0], ['50ms', 50], ['300ms', 300]]) {
		await A.keyboard.press('Enter'); if (ms) await wait(ms);
		await A.keyboard.type(`проба ${label}`); await A.keyboard.press('Enter'); await wait(400);
		await A.keyboard.press('Escape'); await A.evaluate(() => document.activeElement?.blur?.()); await wait(300);
	}
	facts.chatLog = await B.evaluate(() => document.getElementById('chat-log').innerText);
	facts.chatFocusAfterEnter = await A.evaluate(async () => { dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' })); const a = document.activeElement?.id; await new Promise((r) => setTimeout(r, 0)); const b = document.activeElement?.id; await new Promise((r) => setTimeout(r, 100)); return [a, b, document.activeElement?.id]; });
	await A.keyboard.press('Escape'); await A.evaluate(() => document.activeElement?.blur?.());
	await shot(A, 'probe-chat-desk');
	// 2) fusion report: poll the banner and toasts for 40 s after taking the duo card
	await bot(A, { seed: 5 }); await bot(B, { seed: 6 });
	await A.evaluate(() => { window.__ptNoPick = true; });
	S.cmd(['build', 'Анна', 'bolt:3,bomb:3']);
	await A.waitForFunction(() => !document.getElementById('levelup').hidden && document.querySelector('#levelup-cards .card-duo'), null, { timeout: 90000 });
	await A.evaluate(() => {
		window.__ptSeen = []; const t0 = performance.now();
		const grab = () => { for (const e of [document.getElementById('banner'), ...document.querySelectorAll('#toasts > *')]) if (e && !e.hidden && e.innerText.trim()) { const t = e.innerText.trim().replace(/\s+/g, ' '); if (!window.__ptSeen.some((s) => s.t === t)) window.__ptSeen.push({ at: +((performance.now() - t0) / 1000).toFixed(1), t }); } };
		setInterval(grab, 150);
		document.querySelector('#levelup-cards .card-duo').click();
	});
	await A.evaluate(() => { window.__ptNoPick = false; });
	for (let i = 0; i < 8; i++) { await wait(5000); await shot(A, `probe-fusion-${i}`); }
	facts.fusionMessages = await A.evaluate(() => window.__ptSeen);
	fs.writeFileSync(path.join(OUT, 'probe.json'), JSON.stringify({ facts, issues }, null, 1));
	console.log(JSON.stringify(facts, null, 1)); console.log('issues', JSON.stringify(issues));
} finally { await S.stop(); await browser.close(); }
