// v53 (#122): one Трубач (tough) at 330 px from the hero, no horde nearby: every 120 ms for 7 s — its windup flag, the
// sprite frame the renderer picks, its screen box, and a clip shot of it. Shows whether the raised trumpet is seen
// before the fan, and what is drawn over it (the fan's lanes). VIEW=desk PORT=… TAG=bu53 node pm/playtest/bugler53.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, room, wait, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'bu53', VIEW = process.env.VIEW || 'desk';
const issues = [], out = { frames: [] };
const S = await stand(TAG, +(process.env.PORT || 38251));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
	const p = await client(browser, S.url, 'Анна', VIEW, issues, TAG);
	await room([p], { heroes: ['Страж'], mode: 'lunch' });
	S.cmd(['god', 'Анна', 1], ['build', 'Анна', 'ward:1']);
	await wait(1200);
	await p.evaluate(async () => { const C = await import('/shared/content.js'); window.__pt = { t: C.ENEMY_TYPES.indexOf('sniper'), w: C.ST.windup }; });
	S.cmd(['clear'], ['spawn', `sniper:${process.env.N || 1}:1e7`, 330]);
	for (let k = 0; k < 60; k++) {
		await wait(120);
		const f = await p.evaluate(() => {
			const R = window.__nh.renderer, { t, w } = window.__pt, n = R.ecount[t];
			if (!n) return null;
			const s = R.toScreen(R.ex[t][0], R.ey[t][0], { x: 0, y: 0 });
			const me = window.__nh.game.local, all = [];
			for (let i = 0; i < n; i++) all.push({ wind: (R.est[t][i] & w) !== 0, dx: +R.edx[t][i].toFixed(2), drawnLeft: R.edx[t][i] < -0.3, heroLeft: me ? me.x < R.ex[t][i] : null });
			return { wind: (R.est[t][0] & w) !== 0, x: Math.round(s.x), y: Math.round(s.y), n, z: R.zoom, all };
		});
		if (!f) continue;
		const file = `${TAG}-${String(k).padStart(2, '0')}-${f.wind ? 'wind' : 'walk'}.png`;
		const half = 46 * (f.z || 1);
		await p.screenshot({ path: path.join(OUT, 'shots', file), clip: { x: Math.max(0, f.x - half), y: Math.max(0, f.y - half * 1.4), width: half * 2, height: half * 2 } }).catch(() => {});
		out.frames.push({ k, ...f, file });
	}
} catch (e) { console.log('ERROR', e.stack); out.error = e.message; }
finally { fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ out, issues }, null, 1)); console.log(out.frames.map((f) => (f.wind ? 'W' : '.')).join(''));
	const w = out.frames.flatMap((f) => f.all ?? []).filter((x) => x.wind);
	out.windSummary = { samples: w.length, facingAway: w.filter((x) => x.drawnLeft !== x.heroLeft).length, heroLeft: w.filter((x) => x.heroLeft).length };
	console.log(JSON.stringify(out.windSummary)); fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ out, issues }, null, 1)); await S.stop(); await browser.close(); }
