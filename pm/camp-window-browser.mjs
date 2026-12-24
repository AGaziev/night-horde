// #603, #605, #608. Run with PORT and Playwright on NODE_PATH. Optional SHOTS directory.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const { PORT, SHOTS } = process.env;
assert.ok(Number(PORT) > 0);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
try {
	const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
	page.setDefaultTimeout(4000);
	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	await page.goto('http://127.0.0.1:' + PORT, { waitUntil: 'networkidle' });
	let revision = 0;
	const lobby = async (count, guest = false, timer = false, role = null) => page.evaluate(async ({ count, guest, timer, role, revision }) => {
		const { net, state, ui } = window.__nh;
		const { PLAYER_COLORS, START_HEROES } = await import('/shared/content.js');
		ui.setUnlocks(new Set(timer ? START_HEROES : [...ui.heroCards.keys()].filter(id => id !== 'smith')), ui.achStats);
		state.me = guest ? 2 : 1;
		const heroes = ['stormcaller', 'knight', 'witch', 'ranger', 'herald', 'smith', 'alchemist', 'spearmaiden'];
		const names = ['Алан Газиев', 'Иван', 'Вера', 'Костя', 'Катя', 'Зоя', 'Саша', 'ОченьДлинныйНикИгрок'];
		const players = heroes.slice(0, count).map((hero, seat) => ({
			pid: seat + 1, seat, hero, name: names[seat], color: PLAYER_COLORS[seat], loan: timer && seat === 0,
			role: seat === 0 && role ? role : 'hero', ready: !!(seat % 2), hat: 'crown',
			wear: { title: 't_dawnfive', sign: 's_inkwell' },
		}));
		net.emit('lobby', { t: 'lobby', code: 'TEST', host: 1, players, mode: 'lunch', ruleset: role ? 'horde' : 'pve',
			serverNow: Date.now(), startsAt: timer ? Date.now() + 180000 : null,
			inviteRevision: revision, inviteBatchId: timer ? 'test' : null });
		await document.fonts.ready;
		await Promise.all([...document.querySelectorAll('.camp-hero:not([hidden])')].map(img => img.decode()));
	}, { count, guest, timer, role, revision: ++revision });
	const bounds = () => page.evaluate(() => {
		const root = document.querySelector('#screen-lobby');
		const rect = node => node.getBoundingClientRect();
		const box = sel => rect(root.querySelector(sel));
		const bottom = box('.camp-bottom');
		const plates = [...root.querySelectorAll('.camp-seat .camp-plate')].map(rect);
		const issues = [];
		for (const sel of ['.camp-top', '.camp-pages button', '.camp-seat', '.camp-closeup', '.camp-bottom', '.hero-card', '.lobby-actions', '.lobby-countdown']) {
			for (const el of root.querySelectorAll(sel)) {
				const r = rect(el);
				if (r.width && (r.left < 0 || r.top < 0 || r.bottom > innerHeight || r.right > innerWidth)) issues.push(sel);
			}
		}
		const heading = box('#lobby-hero-box h2');
		const hint = box('#lobby-hero-hint');
		const timer = box('#lobby-countdown');
		for (const r of [heading, hint]) {
			if (!r.width) continue;
			if (r.left < 0 || r.right > box('.lobby-actions').left || r.bottom > bottom.top ||
				(timer.width && r.right > timer.left) || plates.some(p => p.bottom > r.top && p.right > r.left && p.left < r.right))
				issues.push('hero heading');
		}
		if (heading.height < 18 || (hint.width && hint.left < heading.right)) issues.push('hidden or covered heading');
		const cards = [...root.querySelectorAll('.hero-card')].map(card => {
			const { x, y, width, height } = rect(card);
			const label = rect(card.querySelector('.hero-name'));
			if (label.height < 14 || label.left < x || label.right > x + width || label.top < y || label.bottom > y + height) issues.push('hero label');
			if (card.classList.contains('taken') || card.classList.contains('selected')) {
				const tag = rect(card.querySelector('.hero-taken'));
				const nick = card.querySelector('.hero-taken-name');
				if (nick.scrollWidth > nick.clientWidth && tag.bottom > rect(card.querySelector('.hero-pic')).top) issues.push('long nickname over portrait');
				if (tag.left < x || tag.right > x + width || tag.top < y || tag.bottom > y + 26 || tag.height < 14) issues.push('hero badge');
			}
			if (x + width > box('.lobby-actions').left) issues.push('hero over actions');
			return [x, y, width, height];
		});
		if (timer.width && (timer.top < box('.camp-closeup').bottom || timer.bottom > box('.lobby-actions').top)) issues.push('countdown');
		for (const layer of ['::before', '::after']) {
			const style = getComputedStyle(root.querySelector('.camp-scene'), layer);
			if (parseFloat(style.width) !== innerWidth || parseFloat(style.height) !== innerHeight) issues.push('light ' + layer);
		}
		if (plates.some(r => r.bottom > bottom.top)) issues.push('covered plate');
		return { cards, heading, hint, viewport: [root.clientWidth, root.clientHeight], extent: [root.scrollWidth, root.scrollHeight],
			offset: [root.scrollLeft, root.scrollTop, scrollX, scrollY], fire: box('.camp-fire').top,
			bottom: [bottom.top, bottom.bottom], plates: Math.max(...plates.map(r => r.bottom)), issues };
	});
	for (const [width, height] of [[1280, 720], [1452, 957], [1440, 900], [1920, 1080], [1280, 800]]) {
		await page.setViewportSize({ width, height });
		let solo;
		for (const count of [1, 8]) {
			await lobby(count, count === 8);
			const before = await bounds();
			assert.equal(await page.textContent('#lobby-hero-box h2'), count === 1 ? 'Выбери героя' : 'Твой герой');
			console.log(width, height, count, JSON.stringify(before));
			if (SHOTS) await page.screenshot({ path: SHOTS + '/' + width + 'x' + height + '-' + count + '.png' });
			await page.locator('.hero-card.selected').press('Escape');
			const summary = page.locator('#lobby-hero-summary');
			assert.ok(await summary.isVisible(), 'Escape folds the hero row');
			assert.match(await summary.innerText(), count === 1 ? /Заклинательница бурь/ : /Страж/);
			const folded = await summary.boundingBox();
			const chat = await page.locator('#chat-toggle').boundingBox();
			const actions = await page.locator('#screen-lobby .lobby-actions').boundingBox();
			assert.ok(folded.x > chat.x + chat.width && folded.x + folded.width < actions.x && folded.y + folded.height <= height);
			if (SHOTS) await page.screenshot({ path: SHOTS + '/' + width + 'x' + height + '-' + count + '-closed.png' });
			await page.click('#lobby-hero-change');
			assert.deepEqual((await bounds()).cards, before.cards);
			if (count === 1) solo = before.cards;
			assert.equal(before.cards.length, 8);
			const [left, top, w, h] = solo[0];
			assert.deepEqual([w, h], [98, 98]);
			assert.deepEqual(before.cards, solo.map((_, i) => [left + i * w, top, w, h]), 'equal hero slots');
			await page.mouse.move(600, 370);
			await page.mouse.wheel(300, 1400);
			await page.keyboard.press('PageDown');
			await page.keyboard.press('End');
			await page.locator('#lobby-ready').focus();
			await page.keyboard.press('Tab');
			await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
			const after = await bounds();
			assert.deepEqual(before.viewport, [width, height]);
			assert.deepEqual(before.extent, before.viewport);
			assert.deepEqual(before.issues, []);
			assert.deepEqual(after.offset, [0, 0, 0, 0]);
			assert.equal(after.fire, before.fire);
		}
		await lobby(8, false, true);
		assert.ok(await page.locator('#lobby-countdown').isVisible());
		if (SHOTS && height === 720) await page.screenshot({ path: SHOTS + '/timer.png' });
		const timed = await bounds();
		console.log(width, height, 'timer', JSON.stringify(timed));
		assert.equal(await page.textContent('#lobby-hero-box h2'), 'Твой герой');
		assert.match(await page.innerText('#lobby-hero-hint'), /на одну ночь/i);
		assert.deepEqual(timed.extent, timed.viewport);
		assert.deepEqual(timed.cards, solo);
		assert.deepEqual(timed.issues, []);
		// The last hero becomes available as a loan, then the holder returns.
		const last = page.locator('[data-rule-key="hero-spearmaiden"]');
		await last.focus();
		for (const count of [7, 8]) {
			await lobby(count, false, true);
			assert.equal(await page.textContent('#lobby-hero-title'), count === 7 ? 'Выбери героя' : 'Твой герой');
			assert.equal(await last.getAttribute('aria-disabled'), String(count === 8));
			assert.ok(await last.evaluate(el => el === document.activeElement));
			const updated = await bounds();
			assert.deepEqual(updated.cards, solo);
			assert.deepEqual(updated.issues, []);
		}
	}
	await page.setViewportSize({ width: 1280, height: 720 });
	await lobby(1);
	const trigger = id => page.locator('[aria-controls="camp-' + id + '-dialog"]');
	const menu = page.locator('#camp-menu');
	const hasMenu = await menu.count() > 0;
	const showSections = async () => {
		if (hasMenu && await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
	};
	const returnTarget = id => hasMenu ? menu : trigger(id);
	if (hasMenu) {
		for (const button of [menu, page.locator('#camp-invite')]) {
			await button.press('Enter');
			assert.equal(await button.getAttribute('aria-expanded'), 'true');
			await page.keyboard.press('Tab');
			await page.keyboard.press('Escape');
			assert.equal(await button.getAttribute('aria-expanded'), 'false');
			assert.ok(await button.evaluate(el => el === document.activeElement));
			assert.ok(await page.locator('#lobby-heroes').isVisible());
		}
	}
	await showSections();
	await trigger('circle').focus();
	await page.keyboard.press('Enter');
	await page.waitForSelector('#circle-put');
	if (SHOTS) await page.screenshot({ path: SHOTS + '/circle.png' });
	await page.keyboard.press('Escape');
	await page.waitForSelector('#camp-circle-dialog', { state: 'hidden' });
	assert.ok(await returnTarget('circle').evaluate(el => el === document.activeElement));
	assert.ok(await page.locator('#lobby-heroes').isVisible());
	await showSections();
	await trigger('book').click();
	await page.click('#duo-book [data-open-combinations]');
	await page.waitForSelector('#combination-matrix[open]');
	await page.keyboard.press('Escape');
	await page.locator('#duo-book-aff').scrollIntoViewIfNeeded();
	assert.deepEqual((await bounds()).offset, [0, 0, 0, 0]);
	await page.click('#camp-book-dialog form button');
	assert.ok(await returnTarget('book').evaluate(el => el === document.activeElement));
	await lobby(2, false, false, 'hero');
	await showSections();
	assert.ok(await trigger('circle').isHidden());
	await trigger('role').click();
	await page.waitForSelector('#lobby-role button');
	await lobby(2, false, false, 'director');
	// The role dialog is still modal. Check the item itself, even when its menu is closed.
	if (hasMenu) assert.ok(await trigger('book').evaluate(el => el.hidden));
	assert.ok(await trigger('book').isHidden());
	assert.ok(await page.locator('#lobby-hero-box').isHidden());
	await lobby(1);
	assert.ok(await page.locator('#camp-role-dialog').isHidden());
	await showSections();
	assert.ok(await trigger('book').isVisible());
	// The nested matrix must not outlive the book when the section is withdrawn.
	await trigger('book').click();
	await page.click('#duo-book [data-open-combinations]');
	await lobby(2, false, false, 'director');
	assert.equal(await page.locator('dialog[open]').count(), 0);
	// #605. Use a real room so that the server acknowledges both selection changes.
	await page.reload({ waitUntil: 'networkidle' });
	await page.waitForFunction(() => window.__nh.net.connected);
	await page.click('#menu-create');
	await page.waitForSelector('#screen-lobby:not([hidden])');
	await page.evaluate(() => document.fonts.ready);
	const original = (await bounds()).cards;
	const hero = id => page.locator('[data-rule-key="hero-' + id + '"]');
	const storm = hero('stormcaller');
	assert.equal(await storm.locator('.hero-name').innerText(), 'Буря');
	assert.equal(await page.getByRole('button', { name: /Заклинательница бурь.*закрыт/i }).count(), 1);
	assert.match(await storm.getAttribute('title'), /Заклинательница бурь.*победите любым героем/i);
	await hero('witch').click();
	await page.waitForFunction(() => window.__nh.state.hero === 'witch');
	await page.click('#lobby-hero-change');
	assert.deepEqual((await bounds()).cards, original);
	await hero('knight').press('Enter');
	await page.waitForFunction(() => window.__nh.state.hero === 'knight');
	await page.click('#lobby-hero-change');
	assert.deepEqual((await bounds()).cards, original);
	await page.evaluate(() => {
		const { ui } = window.__nh;
		ui.setUnlocks(new Set(ui.heroCards.keys()), ui.achStats);
	});
	assert.equal(await storm.getAttribute('title'), 'Заклинательница бурь');
	assert.equal(await page.getByRole('button', { name: 'Заклинательница бурь', exact: true }).count(), 1);
	assert.deepEqual((await bounds()).cards, original);
	assert.deepEqual(errors, []);
	console.log('OK: equal hero slots, mouse and Enter selection, title and accessible name, wheel, keyboard, resize, countdown, full lighting, circle, book, matrix, role, focus');
} finally {
	await browser.close();
}
