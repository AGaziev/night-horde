// v53: the refusal toast in the menu («Комната закрыта хостом», «Комната не найдена») — is it above the menu panel?
// For each view: join by a code, then two measures 0.4 s and 1.6 s later: toast box, opacity, transform, z-index,
// what elementFromPoint finds at the toast centre, and whether the menu panel box covers it. Works on v52 too.
// VIEWS=p390,p320,land320,desk PORT=… TAG=mt53 [CLOSED=1] node pm/playtest/menutoast53.mjs
import fs from 'node:fs'; import path from 'node:path';
import { chromium, stand, client, shot, OUT } from './lib.mjs';
const TAG = process.env.TAG || 'mt53', VIEWS = (process.env.VIEWS || 'p390,p320,land320,desk').split(',');
const issues = [], out = {};
const S = await stand(TAG, +(process.env.PORT || 38211));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const probe = (p) => p.evaluate(() => {
	const t = document.querySelector('#toasts > *'); if (!t) return null;
	const r = t.getBoundingClientRect(), cs = getComputedStyle(t), tc = getComputedStyle(document.getElementById('toasts'));
	const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, top = document.elementFromPoint(cx, cy);
	const panel = document.querySelector('#screen-menu .panel, #screen-menu > *');
	const pr = panel?.getBoundingClientRect();
	return { text: t.innerText, box: [r.left, r.top, r.right, r.bottom].map(Math.round), opacity: cs.opacity, transform: cs.transform, z: tc.zIndex, toastsPos: tc.position,
		topAtCentre: top ? (top.id ? '#' + top.id : top.tagName.toLowerCase() + '.' + String(top.className).split(' ')[0]) : null, topInToast: !!top?.closest('#toasts'),
		panel: pr ? [pr.left, pr.top, pr.right, pr.bottom].map(Math.round) : null, panelZ: panel ? getComputedStyle(panel).zIndex : null, menuZ: getComputedStyle(document.getElementById('screen-menu')).zIndex };
});
try {
	let code = 'ZZZZ';
	if (process.env.CLOSED) {
		const H = await client(browser, S.url, 'Хост', 'desk', issues, TAG);
		await H.locator('#menu-create').click(); await H.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
		code = (await H.textContent('#lobby-code')).trim();
		await H.evaluate(() => window.__nh.net.send({ t: 'room-open', open: false })); await H.waitForTimeout(400);
	}
	for (const v of VIEWS) {
		const p = await client(browser, S.url, 'Новичок', v, issues, TAG);
		await p.fill('#menu-code', code); await p.click('#menu-join');
		await p.waitForTimeout(400); const a = await probe(p); await shot(p, `${TAG}-${v}-a`);
		await p.waitForTimeout(1200); const b = await probe(p); await shot(p, `${TAG}-${v}-b`);
		out[v] = { a, b }; console.log(v, JSON.stringify(out[v]));
		await p.context().close();
	}
} catch (e) { console.log('ERROR', e.stack); out.error = e.message; }
finally { fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ out, issues }, null, 1)); await S.stop(); await browser.close(); }
