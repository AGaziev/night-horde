// Run server.mjs with PORT, CTRL, HORDE_RUNS_DIR in a fresh temp directory and VIBE_APP_KEY empty.
// Same PORT and CTRL, plus OUT and PLAYWRIGHT_MODULE=/.../playwright/index.mjs here. BEFORE=1 captures baseline.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const { CTRL, PORT, OUT, BEFORE } = process.env;
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
console.log('Chrome', browser.version());
const errors = [];
fs.mkdirSync(OUT, { recursive: true });

async function client(name, width, height) {
	const mobile = width < 600;
	const p = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
	p.setDefaultTimeout(10000);
	p.on('pageerror', e => errors.push(e.message));
	const picks = [];
	p.on('websocket', ws => ws.on('framesent', ({ payload }) => {
		if (typeof payload !== 'string' || !payload.startsWith('{')) return;
		const msg = JSON.parse(payload);
		if (msg.t === 'pick') picks.push([msg.i, msg.offerEpoch]);
	}));
	await p.goto(`http://127.0.0.1:${PORT}/?unlockall=1`);
	await p.fill('#menu-name', name);
	return { p, name, width, picks };
}

async function start({ p }, guests = []) {
	await p.click('#menu-create');
	await p.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.querySelector('#lobby-code').textContent.trim()));
	for (const guest of guests) {
		await guest.p.fill('#menu-code', (await p.textContent('#lobby-code')).trim());
		await guest.p.click('#menu-join');
		await guest.p.click('#lobby-ready');
	}
	await p.click('#lobby-start');
	await p.locator('#hud').waitFor({ timeout: 18000 });
	await p.waitForTimeout(900);
}

async function deal({ p, name }, scene) {
	const epoch = await p.evaluate(() => __nh.game.offer?.offerEpoch ?? 0);
	fs.writeFileSync(CTRL + '.tmp', JSON.stringify([name, scene]));
	fs.renameSync(CTRL + '.tmp', CTRL);
	await p.waitForFunction(old => __nh.game.offer?.offerEpoch > old && __nh.ui.offerOpen(), epoch);
	await p.waitForTimeout(350);
}

async function geometry(p) {
	return p.evaluate(() => {
		const panel = document.querySelector('#levelup'), rect = panel.getBoundingClientRect();
		const bottom = rect.bottom - (panel.classList.contains('more') ? parseFloat(getComputedStyle(panel, '::after').height) : 0);
		const cards = [...panel.querySelectorAll('.card')];
		const actions = [...panel.querySelectorAll('#levelup-skip, #levelup-reroll')].map(b => b.getBoundingClientRect());
		const summaries = cards.flatMap(c => [...c.querySelectorAll('.card-summary')]);
		const overflow = cards.flatMap(c => [...c.children].filter(n => {
			const r = n.getBoundingClientRect(), b = c.getBoundingClientRect();
			return r.width && (r.left < b.left - 1 || r.right > b.right + 1);
		}).map(n => n.innerText));
		return {
			screen: __nh.ui.screen, tm: __nh.game.view.tm, epoch: __nh.game.offer.offerEpoch,
			scroll: panel.scrollTop, top: rect.top, bottom, clock: document.querySelector('#hud-time').getBoundingClientRect().bottom,
			dashClear: (() => {
				const dash = document.querySelector('#hud-dash').getBoundingClientRect();
				return dash.top >= rect.bottom || dash.left >= rect.right || dash.right <= rect.left;
			})(),
			actionsClear: actions.every(b => b.top >= rect.top && b.bottom <= bottom),
			overflow, horizontal: panel.scrollWidth - panel.clientWidth,
			summary: summaries.map(n => [n.innerText, n.getBoundingClientRect().bottom]),
			slot: cards[0].querySelector('.card-slot')?.getBoundingClientRect().top,
		};
	});
}

async function swipe(p) {
	const session = await p.context().newCDPSession(p);
	for (let i = 0; i <= 12; i++) {
		await session.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x: 65, y: 350 - 15 * i }] });
		await p.waitForTimeout(25);
	}
	await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await session.detach();
	await p.waitForTimeout(450);
}

const snap = (p, file) => p.screenshot({ path: OUT + '/' + file + '.png', scale: 'css' });
async function check(client, scene, result, input) {
	const { p, width, picks } = client;
	const before = picks.length;
	await deal(client, scene);
	const i = await p.evaluate(id => __nh.game.offer.choices.findIndex(c => c.id === id), result);
	assert.ok(i >= 0);
	const card = p.locator('#levelup-cards .card').nth(i);
	const g = await geometry(p);
	console.log(width, scene, result, JSON.stringify(g));
	if (scene === 'forge' && width === 320) await snap(p, 'next');
	if (BEFORE && g.scroll) await p.locator('#levelup').evaluate(n => { n.scrollTop = 0; });
	if (scene !== 'reverse' && result !== 'frost') await snap(p, width + '-' + scene);
	if (!BEFORE) {
		assert.equal(g.scroll, 0);
		assert.equal(g.screen, 'game');
		assert.ok(g.clock < g.top && g.dashClear);
		assert.deepEqual(g.overflow, []);
		assert.equal(g.horizontal, 0);
		assert.ok(g.actionsClear);
		if (width === 320) {
			// Stress the same layout with a taller HUD, a damage sample and queued levels.
			await p.evaluate(() => {
				const panel = document.querySelector('#levelup');
				panel.style.setProperty('--levelup-top', '112px');
				const offer = structuredClone(__nh.game.offer);
				offer.pending = 12;
				offer.rerolled = true;
				if (offer.choices[0].kind === 'duo') offer.choices[0].now = 123;
				__nh.ui.showOffer(offer);
			});
			const tall = await geometry(p);
			console.log('tall', JSON.stringify(tall));
			assert.ok(tall.actionsClear && tall.summary.every(([, y]) => y <= tall.bottom));
			await p.evaluate(() => {
				document.querySelector('#levelup').style.removeProperty('--levelup-top');
				__nh.ui.showOffer({ ...__nh.game.offer, rerolled: true });
			});
		}
		assert.ok(g.summary.length && g.summary.every(([, y]) => y <= g.bottom));
		const a11y = await card.ariaSnapshot();
		console.log(a11y);
		assert.match(a11y, /button .*Оружие .*→2/);
		assert.match(a11y, /слот/i);
	}
	if (!BEFORE && width === 320 && scene === 'reverse') {
		// Closed chest: no summary is exposed or selectable before the first reveal.
		const hidden = await p.evaluate(() => {
			__nh.ui.showOffer({ ...__nh.game.offer, rerolled: true, spin: 1 });
			return !__nh.ui.cardReady(0) && getComputedStyle(document.querySelector('.card-summary')).visibility === 'hidden';
		});
		assert.ok(hidden);
		await p.keyboard.press('Digit1');
		assert.equal(picks.length, before);
		await p.waitForFunction(() => __nh.ui.cardReady(0) && getComputedStyle(document.querySelector('.card-summary')).visibility === 'visible');
		console.log('chest revealed');
	}
	if (width === 320 && scene === 'rockets') {
		await p.locator('#hud-dash').tap();
		await p.waitForFunction(() => __nh.game.dashRemaining() > 0);
		await swipe(p);
		const moved = await geometry(p);
		console.log('swipe', moved.scroll, g.tm, moved.tm);
		assert.ok(moved.scroll > 0 && moved.tm > g.tm && picks.length === before);
		await card.evaluate(c => c.focus({ preventScroll: true }));
		await deal(client, 'refresh');
		const fresh = await geometry(p);
		assert.ok(fresh.epoch > g.epoch && fresh.scroll === moved.scroll && await card.evaluate(c => c === document.activeElement));
		console.log('refresh', fresh.epoch, fresh.scroll);
		if (!BEFORE) {
			await p.evaluate(() => {
				const changed = structuredClone(__nh.game.offer);
				changed.choices[0].level++;
				__nh.ui.showOffer(changed);
			});
			assert.ok(await p.locator('#levelup-cards .card').first().evaluate(c => c === document.activeElement));
			assert.equal((await geometry(p)).scroll, moved.scroll);
			await p.evaluate(() => __nh.ui.showOffer(__nh.game.offer));
			await p.locator('#levelup').evaluate(n => { n.scrollTop = n.scrollHeight; });
			await p.waitForFunction(() => !document.querySelector('#levelup').classList.contains('more'));
			assert.ok(await p.locator('.card-ban').first().evaluate(b => {
				const r = b.getBoundingClientRect(), panel = document.querySelector('#levelup').getBoundingClientRect();
				return r.bottom <= panel.bottom && r.top >= panel.top;
			}));
		}
	}
	const epoch = await p.evaluate(() => __nh.game.offer.offerEpoch);
	if (input === 'key') await p.keyboard.press('Digit' + (i + 1));
	else if (input === 'focus') {
		await p.locator('#levelup-cards .card').first().focus();
		await p.keyboard.press('Tab');
		assert.ok(await card.evaluate(c => c.matches(':focus-visible') && getComputedStyle(c).outlineStyle !== 'none'));
		await p.keyboard.press('Enter');
	} else if (input === 'click') await card.click();
	else {
		const { x, y } = await card.evaluate(c => {
			const r = c.getBoundingClientRect(), panel = document.querySelector('#levelup').getBoundingClientRect();
			return { x: r.left + r.width / 2, y: Math.min(panel.bottom - 50, Math.max(r.top, panel.top) + 60) };
		});
		await p.touchscreen.tap(x, y);
	}
	// A natural level can already have opened the next offer while combat continues.
	await p.waitForFunction(([id, old]) => {
		const row = __nh.game.myRow()[__nh.P.w];
		return row.length === 2 && row.some(w => w[0] === id) && __nh.game.offer?.offerEpoch !== old;
	}, [result, epoch]);
	await p.waitForTimeout(250);
	assert.deepEqual(picks.slice(before), [[i, epoch]]);
	const after = await p.evaluate(() => ({
		weapons: __nh.game.myRow()[__nh.P.w].map(w => w[0]), items: __nh.game.relics,
		slots: document.querySelector('#hud-weapons .hud-slots').textContent,
		plus: !!document.querySelector('#hud-weapons .hud-slot-free'),
	}));
	console.log('pick', input, epoch, JSON.stringify(after));
	assert.equal(after.slots, '2/6');
	assert.deepEqual(after.weapons, ['spectral', 'gravitybell'].includes(result) ? ['knives', result] : [result, 'whip']);
	assert.deepEqual(after.items, result === 'spectral' ? ['tuning'] : result === 'gravitybell' ? ['tuning', 'anchor'] : []);
	if (scene !== 'forge') assert.equal(after.plus, result === 'rockets');
}

try {
	const desk = await client('Хост', 1280, 800), small = await client('Игрок', 320, 568), phone = await client('Друг', 390, 844);
	await start(desk, [small, phone]);
	for (const c of [small, phone, desk]) {
		await check(c, 'rockets', 'rockets', c === desk ? 'key' : 'tap');
		await check(c, 'forge', 'sickle', c === desk ? 'focus' : 'tap');
		if (c === small) {
			await check(c, 'spectral', 'spectral', 'tap');
			await check(c, 'gravitybell', 'gravitybell', 'tap');
			await check(c, 'reverse', 'rockets', 'tap');
		}
	}
	await check(desk, 'forge', 'frost', 'click');
	const solo = await client('Один', 320, 568);
	await start(solo);
	await deal(solo, 'rockets');
	await solo.p.waitForFunction(() => __nh.game.frozen);
	const time = () => solo.p.evaluate(() => __nh.game.latest().tm);
	const t = await time();
	await solo.p.waitForTimeout(1100);
	assert.equal(await time(), t);
	await solo.p.keyboard.press('Digit1');
	await solo.p.waitForFunction(old => __nh.game.latest().tm > old, t);
	console.log('solo paused', t, 'resumed', await time());
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
