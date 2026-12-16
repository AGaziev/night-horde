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
const change = page => page.getByRole('button', { name: 'Сменить героя' });
const grid = page => page.locator('#lobby-heroes');
async function reopen(page, id, key) {
	assert.ok(await grid(page).isHidden(), 'confirmed action folds the row');
	if (key) await change(page).press(key);
	else await change(page).click();
	assert.ok(await card(page, id).evaluate(el => el === document.activeElement));
	await selected(page, id);
}

// Run after the button's send handler, before the next room snapshot can arrive.
async function denyUnrelatedRoleOnClick(button) {
	await button.evaluate(el => el.addEventListener('click', () => {
		window.__nh.net.emit('err', { t: 'err', msg: 'Место полководца уже занято' });
	}, { once: true }));
}

async function reconnect(page) {
	await page.evaluate(() => new Promise(resolve => {
		const { net } = window.__nh;
		net.on('lobby', () => resolve());
		net.dropStalled();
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
	await host.evaluate(() => {
		const { net } = window.__nh;
		const send = net.send.bind(net);
		window.choices = [];
		net.send = msg => {
			if (msg.t === 'hero' || msg.t === 'ready') window.choices.push(msg.t);
			return send(msg);
		};
	});
	assert.ok(await grid(host).isVisible());
	assert.ok(await change(host).isHidden());
	await host.click('#chat-toggle');
	await host.focus('#chat-input');
	await host.keyboard.press('Escape');
	assert.ok(await host.locator('#chat-panel').isHidden());
	assert.ok(await grid(host).isVisible());
	await card(host, 'knight').press('Enter');
	await reopen(host, 'knight');
	await card(host, 'knight').click();
	await reopen(host, 'knight', 'Space');
	assert.deepEqual(await host.evaluate(() => window.choices), []);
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
	await host.waitForFunction(() => window.__nh.state.hero === 'witch');
	assert.ok(await grid(host).isHidden(), 'Enter folds after server confirmation');
	assert.ok(await change(host).evaluate(el => el === document.activeElement));
	assert.match(await host.innerText('#lobby-hero-summary'), /Ведьма/);
	await host.keyboard.press('Tab');
	assert.ok(await host.locator('#lobby-ready').evaluate(el => el === document.activeElement));
	await reconnect(host);
	await reopen(host, 'witch', 'Space');
	await reconnect(host);
	assert.ok(await grid(host).isVisible());
	await card(host, 'knight').click();
	await host.waitForFunction(() => window.__nh.state.hero === 'knight');
	await reopen(host, 'knight');
	await card(host, 'stormcaller').press('Enter');
	await host.waitForSelector('.camp-rule');
	assert.match(await host.innerText('.camp-rule'), /победите любым героем/i);
	await host.keyboard.press('Escape');
	assert.ok(await grid(host).isVisible(), 'first Escape only closes the rule');
	await host.keyboard.press('Escape');
	assert.ok(await change(host).evaluate(el => document.activeElement === el));
	const name = 'ОченьДлинныйНикИгрок';
	const guest = await enter(name, 'witch', code);
	await selected(guest, 'witch');
	await host.waitForSelector('.camp-seat:not(.mine):not(.camp-seat-empty)');
	await reopen(host, 'knight', 'Enter');
	// Delay only the second client's outgoing choice. Both clients pick a free hero, then the server rejects the loser.
	await guest.evaluate(() => {
		const { net } = window.__nh;
		const send = net.send.bind(net);
		net.send = msg => {
			if (msg.t !== 'hero') return send(msg);
			net.send = send;
			window.releasePick = () => send(msg);
		};
		net.on('err', e => { window.pickError = e.msg; });
	});
	await card(guest, 'alchemist').click();
	await card(guest, 'witch').press('Enter');
	assert.ok(await grid(guest).isVisible());
	await card(host, 'alchemist').click();
	await guest.waitForFunction(() => window.__nh.ui.heroTakenBy('alchemist')?.name === 'Иван');
	await guest.evaluate(() => window.releasePick());
	await guest.waitForFunction(() => window.pickError?.includes('уже в отряде'));
	assert.ok(await grid(guest).isVisible());
	await selected(guest, 'witch');
	// The rejected pick must no longer prevent accepting the current hero.
	await card(guest, 'witch').press('Enter');
	await reopen(guest, 'witch');
	await reopen(host, 'alchemist');
	await denyUnrelatedRoleOnClick(card(host, 'knight'));
	await card(host, 'knight').click();
	await host.waitForFunction(() => window.__nh.state.hero === 'knight');
	await reopen(host, 'knight');
	assert.equal(await witch.getAttribute('aria-disabled'), 'true');
	assert.equal(await host.getByRole('button', { name: new RegExp('Ведьма.*' + name) }).count(), 1);
	await witch.press('Enter');
	assert.ok((await host.innerText('.camp-rule')).includes(name));
	await host.keyboard.press('Escape');
	assert.ok(await witch.evaluate(el => el === document.activeElement));
	await host.click('.camp-seat:not(.mine):not(.camp-seat-empty)');
	assert.ok((await host.getAttribute('#camp-closeup', 'aria-label')).includes(name));
	if (!await host.locator('#camp-menu').count()) assert.match(await host.innerText('#camp-closeup'), /ОченьДлинный/);
	assert.match(await card(host, 'knight').innerText(), /Вы/);
	assert.doesNotMatch(await witch.innerText(), /Вы/);
	await shot(host, 'inspect');
	await witch.press('Escape');
	assert.match(await host.innerText('#lobby-hero-summary'), /Страж/);
	assert.deepEqual(await host.evaluate(() => window.choices), ['hero', 'hero', 'hero', 'hero']);
	await denyUnrelatedRoleOnClick(guest.locator('#lobby-ready'));
	await guest.click('#lobby-ready');
	await guest.waitForFunction(() => window.__nh.state.myReady);
	await reopen(guest, 'witch');
	await host.waitForFunction(() => window.__nh.ui.heroTakenBy('witch')?.ready);
	await reopen(host, 'knight');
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
	const borrowed = await borrower.evaluate(() => window.__nh.state.hero);
	await reopen(borrower, borrowed);
	await card(borrower, borrowed).press('Enter');
	await reopen(borrower, borrowed);
	await borrower.keyboard.press('Escape');
	await reopen(borrower, borrowed, 'Enter');
	assert.ok(await borrower.evaluate(() => window.__nh.state.myReady));
	await card(borrower, other).click();
	await borrower.waitForFunction(id => window.__nh.state.hero === id, other);
	await reopen(borrower, other);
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
	await borrower.waitForFunction(() => window.__nh.state.hero === 'witch');
	await reopen(borrower, 'witch');
	assert.ok(await hint.isHidden());
	assert.equal(await borrower.locator('.hero-card.loanable').count(), 0);
	await shot(borrower, 'returned');
	await card(borrower, 'witch').press('Escape');
	await borrower.click('#lobby-leave');
	await borrower.fill('#menu-code', code);
	await borrower.click('#menu-join');
	await borrower.waitForSelector('#screen-lobby:not([hidden])');
	assert.ok(await grid(borrower).isVisible(), 'fresh entry resets the row');
	assert.deepEqual(errors, []);
	console.log('OK: fold, reopen, reconnect, competition, selection, focus, lock rule, inspection, holder, loan, readiness, departure and return');
} finally {
	await browser.close();
}
