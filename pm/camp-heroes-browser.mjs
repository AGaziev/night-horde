// #608. PORT=55608 NODE_PATH="$(npm root -g)/@playwright/test/node_modules" node pm/camp-heroes-browser.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const { PORT, SHOTS } = process.env;
assert.ok(Number(PORT) > 0);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
const errors = [];
const card = (page, id) => page.locator('[data-rule-key="hero-' + id + '"]');
async function selected(page, id) {
	await page.waitForFunction(hero => window.__nh.state.hero === hero, id);
	assert.equal(await page.locator('.hero-card[aria-pressed=true]').count(), 1);
	assert.ok(await card(page, id).evaluate(el => {
		const frame = getComputedStyle(el, '::before');
		const ring = getComputedStyle(document.querySelector('.camp-seat.mine .camp-ring'));
		return el.ariaPressed === 'true' && el.innerText.includes('Вы') &&
			parseFloat(frame.outlineWidth) >= 2 && frame.outlineColor === ring.borderTopColor;
	}));
}
const shot = (page, name) => SHOTS && page.screenshot({ path: SHOTS + '/' + name + '.png' });

async function enter(name, hero, code) {
	const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
	page.setDefaultTimeout(5000);
	page.on('pageerror', e => errors.push(e.message));
	await page.addInitScript(hero => localStorage.setItem('nh.hero', hero), hero);
	await page.goto('http://127.0.0.1:' + PORT, { waitUntil: 'networkidle' });
	await page.waitForFunction(() => window.__nh.net.connected);
	await page.fill('#menu-name', name);
	if (code) await page.fill('#menu-code', code);
	await page.click(code ? '#menu-join' : '#menu-create');
	await page.waitForSelector('#screen-lobby:not([hidden])');
	await page.evaluate(() => document.fonts.ready);
	return page;
}

try {
	const host = await enter('Иван', 'knight');
	const code = await host.evaluate(() => window.__nh.state.lobby.code);
	const witch = card(host, 'witch');
	const background = () => witch.evaluate(el => getComputedStyle(el, '::before').backgroundColor);
	const resting = await background();
	await witch.hover();
	assert.notEqual(await background(), resting);
	await shot(host, 'hover');
	assert.equal(await host.getByRole('heading', { name: /выбери героя/i }).count(), 1);
	await selected(host, 'knight');
	await host.mouse.move(600, 370);
	await card(host, 'knight').focus();
	await host.keyboard.press('Tab');
	assert.ok(await witch.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'));
	await shot(host, 'focus');
	await host.keyboard.press('Enter');
	await selected(host, 'witch');
	await card(host, 'knight').click();
	await selected(host, 'knight');
	await card(host, 'stormcaller').press('Enter');
	await host.waitForSelector('.camp-rule');
	assert.match(await host.innerText('.camp-rule'), /победите любым героем/i);
	await host.keyboard.press('Escape');
	const name = 'ОченьДлинныйНикИгрок';
	const guest = await enter(name, 'witch', code);
	await selected(guest, 'witch');
	await host.waitForSelector('.camp-seat:not(.mine):not(.camp-seat-empty)');
	assert.equal(await witch.getAttribute('aria-disabled'), 'true');
	assert.equal(await host.getByRole('button', { name: new RegExp('Ведьма.*' + name) }).count(), 1);
	await witch.press('Enter');
	assert.ok((await host.innerText('.camp-rule')).includes(name));
	await host.keyboard.press('Escape');
	assert.ok(await witch.evaluate(el => el === document.activeElement));
	await host.click('.camp-seat:not(.mine):not(.camp-seat-empty)');
	assert.match(await host.innerText('#camp-closeup'), /ОченьДлинный/);
	assert.match(await card(host, 'knight').innerText(), /Вы/);
	assert.doesNotMatch(await witch.innerText(), /Вы/);
	await shot(host, 'inspect');
	await witch.focus();
	await enter('Лена', 'alchemist', code);
	await host.waitForFunction(() => window.__nh.state.lobby.players.length === 3);
	assert.equal(await host.textContent('#lobby-hero-title'), 'Твой герой', 'free locked heroes are not alternatives');
	assert.ok(await witch.evaluate(el => el === document.activeElement));
	await selected(host, 'knight');
	const borrower = await enter('Вера', 'knight', code);
	const hint = borrower.locator('#lobby-hero-hint');
	assert.match(await hint.innerText(), /на одну ночь/i);
	assert.equal(await borrower.locator('.hero-card.loanable').count(), 5);
	assert.equal(await borrower.locator('.hero-card.loanable .hero-lock:visible').count(), 0);
	const other = await borrower.evaluate(() => window.__nh.state.hero === 'stormcaller' ? 'smith' : 'stormcaller');
	assert.equal(await borrower.textContent('#lobby-hero-title'), 'Выбери героя');
	await borrower.click('#lobby-ready');
	await borrower.waitForFunction(() => window.__nh.state.myReady);
	await card(borrower, other).click();
	await selected(borrower, other);
	assert.ok(await borrower.evaluate(() => window.__nh.state.myReady));
	await shot(borrower, 'loan');
	await host.waitForFunction(id => window.__nh.ui.heroTakenBy(id)?.name === 'Вера', other);
	await card(host, other).press('Enter');
	assert.match(await host.innerText('.camp-rule'), /закрыт.*Вера/is);
	await host.keyboard.press('Escape');
	await guest.click('#lobby-leave');
	await borrower.waitForFunction(() => window.__nh.state.lobby.players.length === 3);
	assert.match(await hint.innerText(), /Ведьма/);
	assert.equal(await borrower.locator('.hero-card.loanable').count(), 1);
	await card(borrower, 'witch').press('Enter');
	await selected(borrower, 'witch');
	assert.ok(await hint.isHidden());
	assert.equal(await borrower.locator('.hero-card.loanable').count(), 0);
	await shot(borrower, 'returned');
	assert.deepEqual(errors, []);
	console.log('OK: selection, focus, lock rule, inspection, holder, loan, readiness, departure and return');
} finally {
	await browser.close();
}
