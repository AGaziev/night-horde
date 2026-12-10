// v51 (#328): the connection rows of the run log measured against known stalls (role p. 12: counters, not eyes).
// Solo «Обед», desk, god. Real minute 1: the page's JS frozen 2.5 s (no input, no ping) — one pause > 1 s, the longest
// gap ≈ 2.5 s. Minute 2: pongs held 3 s in the page for 12 s (pings answered late — `late`, RTT max ≈ 3 s). Minute 3: frozen 3 s and
// the hero downed by the stand at the end of the freeze — deaths[].sinceIn ≈ 3 s, deaths[].rtt. Then the run ends (god off,
// down) and /api/runs/:id is read: netByMin, net, deaths, netFormat. The game minutes match the real ones (no warp).
// . pm/playtest/env.sh; PORT=37401 TAG=n51 node pm/playtest/net51.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'n51', issues = [], marks = [];
const S = await stand(TAG, +(process.env.PORT || 37401));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const clock = (p) => p.evaluate(() => document.getElementById('hud-time').innerText);
try {
	const A = await client(browser, S.url, 'Анна', 'desk', issues, TAG);
	await room([A], { heroes: ['Страж'], mode: 'lunch' });
	S.cmd(['god', 'Анна', 1]);
	await A.evaluate(() => { setInterval(() => { const c = document.querySelector('#levelup-cards button.card'); if (c && c.offsetParent) c.click(); }, 150);
		let k = 0; setInterval(() => { const i = window.__nh.input; k++; i.held.left = k % 40 < 20; i.held.right = k % 40 >= 20; }, 100); });
	const freeze = (ms) => A.evaluate((ms) => { const t = performance.now(); while (performance.now() - t < ms); }, ms);
	const at = async (sec) => { for (;;) { const t = await clock(A); const [m, s] = t.split(':').map(Number); if (m * 60 + s >= sec) return t; await wait(250); } };
	marks.push(['freeze 2.5 s at', await at(25)]); await freeze(2500);
	// CDP latency does not reach the game's socket (headless shell): the pongs are held 3 s in the page instead — the client
	// then sends pings while the last one has no answer (late) and measures RTT ≈ 3 s, as on a lagging network.
	marks.push(['pongs held 3000 ms for 12 s at', await at(75)]);
	await A.evaluate(() => { const n = window.__nh.net, d = n.dispatch.bind(n); window.__ptHold = true;
		n.dispatch = (m) => (m?.t === 'pong' && window.__ptHold ? setTimeout(() => d(m), 3000) : d(m)); });
	await wait(12000);
	await A.evaluate(() => { window.__ptHold = false; });
	marks.push(['hold off at', await clock(A)]);
	marks.push(['freeze 3 s + down at', await at(140)]);
	const fz = freeze(3000);
	await wait(2900); S.cmd(['god', 'Анна', 0], ['down', 'Анна']);
	await fz;
	await wait(4000);
	marks.push(['after down', await clock(A), await A.evaluate(() => !document.getElementById('screen-over').hidden)]);
	// a solo run waits for a lift; end it: the stand downs the hero again if lifted, the run ends by its own rules or here
	for (let i = 0; i < 40 && !(await A.evaluate(() => !document.getElementById('screen-over').hidden)); i++) await wait(1000);
	const over = await A.evaluate(() => !document.getElementById('screen-over').hidden);
	marks.push(['over', over, await clock(A)]);
	const { runs } = await fetch(S.url + 'api/runs').then((r) => r.json());
	const logs = [];
	for (const r of runs ?? []) logs.push(await fetch(S.url + 'api/runs/' + r.id).then((x) => x.json()));
	const txt = runs?.[0] ? await fetch(S.url + 'api/runs/' + runs[0].id + '.txt').then((x) => x.text()) : '';
	const me = logs[0]?.team?.[0];
	fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ issues, marks, netFormat: logs[0]?.netFormat, net: me?.net, netByMin: me?.netByMin, deaths: me?.deaths, txtNet: txt.split('\n').filter((l) => /пинг|ping|rtt|пауз|связ/i.test(l)).slice(0, 20), logs }, null, 1));
	console.log(JSON.stringify(marks));
	console.log('netFormat', logs[0]?.netFormat);
	console.log('net', JSON.stringify(me?.net));
	console.log('netByMin', JSON.stringify(me?.netByMin));
	console.log('deaths', JSON.stringify(me?.deaths?.map((d) => ({ t: d.t, from: d.from, rtt: d.rtt, sinceIn: d.sinceIn }))));
	console.log('txt', txt.split('\n').filter((l) => /пинг|ping|rtt|пауз|связ/i.test(l)).slice(0, 10).join('\n'));
	console.log('issues', issues.length, JSON.stringify(issues.slice(0, 6)));
} catch (e) { console.log('RUN ERROR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ error: e.message, issues, marks }, null, 1)); }
finally { await S.stop(); await browser.close(); }
