// #613. Local server, empty VIBE_APP_KEY and isolated HORDE_RUNS_DIR.
// NODE_PATH="$(npm root -g)/@playwright/test/node_modules" node pm/camp-light-browser.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
const errors = [];
const menu = '#camp-menu';
const invite = '#camp-invite';

async function enter(name, code) {
	const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
	page.setDefaultTimeout(15000);
	page.on('pageerror', e => errors.push(e.message));
	await page.addInitScript(name => {
		localStorage.setItem('nh.name', name);
		localStorage.setItem('nh.og', JSON.stringify({ cases: 2, og: 123 }));
	}, name);
	await page.goto('http://127.0.0.1:' + (process.env.PORT || 55613));
	await page.waitForFunction(() => window.__nh?.net.connected);
	if (code) await page.fill('#menu-code', code);
	await page.click(code ? '#menu-join' : '#menu-create');
	await page.waitForSelector('.camp-seat.mine');
	return page;
}

async function header(p) {
	const top = p.locator('.camp-top');
	assert.match(await top.innerText(), /Пригласить/);
	assert.ok(await top.getByRole('button', { name: 'Меню', exact: true }).isVisible());
	assert.match(await top.innerText(), /Выйти/);
	assert.match(await top.innerText(), /мин/);
	await p.click(invite);
	assert.ok(await p.isVisible('#lobby-copy'));
	await p.click(menu);
	assert.ok(await p.isHidden('#lobby-copy'));
	assert.equal(await top.locator('[data-shop-balance]').innerText(), '123');
	assert.equal(await top.locator('[data-shop-cases]').innerText(), '2');
	for (const text of ['Круг у костра', 'Книга связок', 'История забегов', 'Лавка', 'Облик', 'История героя']) {
		assert.ok(await top.getByText(text, { exact: true }).isVisible(), text);
	}
	await p.click(menu);
	console.log('PASS header');
}

async function focused(p, selector) {
	assert.ok(await p.locator(selector).evaluate(el => el.matches(':focus') && !!el.offsetWidth), selector);
}

async function keyboard(p) {
	await p.focus(invite);
	await p.keyboard.press('Tab');
	await focused(p, '.camp-conds-row');
	await p.keyboard.press('Tab');
	await focused(p, menu);
	await p.keyboard.press('Tab');
	await focused(p, '#lobby-leave');
	for (const trigger of [menu, invite]) {
		await p.press(trigger, 'Enter');
		await p.keyboard.press('Tab');
		await p.keyboard.press('Escape');
		await focused(p, trigger);
		assert.equal(await p.getAttribute(trigger, 'aria-expanded'), 'false');
	}
	for (const [i, id] of ['camp-circle-dialog', 'camp-book-dialog', 'run-history', 'shop', 'shop', 'hero-story'].entries()) {
		await p.press(menu, 'Enter');
		for (let j = 0; j <= i; j++) await p.keyboard.press('Tab');
		await p.keyboard.press('Enter');
		await p.waitForSelector('#' + id + '[open]');
		await p.keyboard.press('Escape');
		await p.waitForSelector('#' + id, { state: 'hidden' });
		if (id === 'camp-circle-dialog') {
			await focused(p, '[aria-controls="camp-circle-dialog"]');
			await p.keyboard.press('Escape');
		}
		await focused(p, menu);
	}
	await p.click('.camp-conds-row');
	await p.waitForSelector('#lobby-settings[open]');
	await p.keyboard.press('Escape');
	await focused(p, '.camp-conds-row');
	assert.ok(await p.isHidden('#lobby-settings'));
	assert.equal(await p.getAttribute('#lobby-ready', 'aria-pressed'), 'false');
	assert.ok(await p.isVisible('#lobby-heroes'));
	console.log('PASS keyboard and dialogs');
}

async function pair(a, b) {
	await b.click(invite);
	assert.ok(await b.isHidden('#lobby-invite'));
	await b.click('.camp-conds-row');
	await b.waitForSelector('.camp-rule');
	await b.keyboard.press('Escape');
	await focused(b, '.camp-conds-row');
	await a.click('.camp-circle-put');
	await b.waitForSelector('.camp-circle-open');
	await b.focus('.camp-circle-open');
	await a.getByRole('button', { name: 'Забрать', exact: true }).click();
	await b.waitForSelector('.camp-circle-open', { state: 'hidden' });
	await focused(b, menu);
	await b.keyboard.press('Enter');
	await b.keyboard.press('Tab');
	await b.keyboard.press('Enter');
	await b.waitForSelector('#camp-circle-dialog[open]');
	await a.click('#lobby-start');
	await b.waitForFunction(() => __nh.ui.screen === 'game');
	assert.ok(await b.isHidden('#camp-circle-dialog'));
	console.log('PASS guest, contribution, focus and start');
}

async function shelf(p) {
	const labels = ['Знак героя', 'Знак Лавки', 'Оружие', 'Табличка', 'Набор'];
	const sockets = p.locator('.camp-socket');
	assert.deepEqual(await sockets.allInnerTexts(), labels);
	for (const [i, text] of labels.entries()) {
		const button = sockets.nth(i);
		await button.focus();
		assert.ok((await button.getAttribute('aria-label')).includes(text));
		assert.ok(await button.getAttribute('aria-description'));
		assert.match(await button.getAttribute('title'), /пусто/); // the words of the caption, #486
		await p.keyboard.press('Enter');
		const layer = ['#camp-pick', '#shop', '#shop', '#shop', '.camp-rule'][i];
		await p.waitForSelector(layer);
		await p.keyboard.press('Escape');
		await p.waitForSelector(layer, { state: 'hidden' });
		await focused(p, '.camp-socket-cell:nth-child(' + (i + 1) + ') button');
	}
	await p.click('.camp-seat:not(.mine):enabled');
	for (const button of await sockets.all()) {
		await button.click();
		await p.waitForSelector('.camp-rule');
		await p.keyboard.press('Escape');
	}
	await p.click('.camp-seat.mine');
	console.log('PASS five slots, owner and guest');
}

async function emptySeats(p, count) {
	const empty = p.locator('.camp-seat-empty');
	assert.equal(await empty.count(), count);
	assert.ok(await empty.evaluateAll(nodes => nodes.every(n => {
		return n.disabled && !n.innerText.includes('?') &&
			getComputedStyle(n, '::before').backgroundImage.includes('camp-stump.png');
	})), 'empty places show non-interactive stumps');
	return p.locator('.camp-seat.mine').boundingBox();
}

async function readiness(host, guest) {
	assert.ok(await host.getByRole('button', { name: 'Я готов', exact: true }).isVisible());
	assert.ok(await guest.isDisabled('#lobby-start'));
	assert.ok(await host.isEnabled('#lobby-start'));
	for (const actor of [host, guest]) {
		for (const on of [true, false]) {
			await actor.press('#lobby-ready', 'Enter');
			for (const page of [host, guest]) {
				const seat = page.locator(actor === page ? '.camp-seat.mine' : '.camp-seat:not(.mine):enabled');
				await page.waitForFunction(count => document.querySelector('#lobby-ready-count').textContent === count, on ? '1/2' : '0/2');
				const name = await seat.getAttribute('data-name');
				assert.ok((await seat.getAttribute('aria-label')).includes(name));
				assert.match(await seat.getAttribute('aria-label'), on ? / · готов/ : / · не готов/);
				assert.equal(await seat.locator('.camp-name').evaluate(n => getComputedStyle(n, '::before').content.includes('✓')), on);
				assert.equal(await page.getAttribute('#lobby-ready', 'aria-pressed'), String(on && actor === page));
			}
		}
	}
	console.log('PASS ready and cancel on both clients');
}

async function invitesAndRoles(p) {
	// Simulate the platform capability without sending any invitations.
	await p.route('**/api/lobby/invites?*', route => route.fulfill({ status: 503, json: { error: 'Ошибка загрузки' } }));
	await p.evaluate(() => {
		const { net, state } = __nh;
		net.invites = true;
		net.emit('lobby', state.lobby);
	});
	await p.click(invite);
	await p.click('#lobby-invite');
	await p.getByText('Ошибка загрузки', { exact: true }).waitFor();
	await p.keyboard.press('Escape');
	await focused(p, invite);
	await p.evaluate(() => {
		const { net, state } = __nh;
		net.emit('lobby', { ...state.lobby, ruleset: 'horde', players: state.lobby.players.map(v => ({ ...v, role: 'director' })) });
	});
	assert.match(await p.innerText('.camp-conds-row'), /Орда против героев · 15 мин/);
	assert.equal(await p.locator('.camp-socket').count(), 4);
	assert.ok(await p.isDisabled('#lobby-start'));
	await p.click(menu);
	for (const id of ['circle', 'book']) assert.ok(await p.isHidden('[aria-controls="camp-' + id + '-dialog"]'));
	assert.ok(await p.isHidden('.camp-cu-story'));
	await p.click('[aria-controls="camp-role-dialog"]');
	await p.waitForSelector('#camp-role-dialog[open]');
	await p.keyboard.press('Escape');
	await focused(p, '[aria-controls="camp-role-dialog"]');
	await p.keyboard.press('Escape');
	await focused(p, menu);
	console.log('PASS local invitation failure, director and role dialog');
}

try {
	const host = await enter('Вера Александровская');
	await header(host);
	await keyboard(host);
	const position = await emptySeats(host, 7);
	const guest = await enter('Иван', await host.innerText('#lobby-code'));
	await host.waitForSelector('.camp-seat:not(.mine):enabled');
	assert.deepEqual(await emptySeats(host, 6), position);
	await guest.click('#lobby-leave');
	await host.waitForSelector('.camp-seat:not(.mine):enabled', { state: 'hidden' });
	assert.deepEqual(await emptySeats(host, 7), position);
	await guest.fill('#menu-code', await host.innerText('#lobby-code'));
	await guest.click('#menu-join');
	await host.waitForSelector('.camp-seat:not(.mine):enabled');
	console.log('PASS stumps, join and leave');
	await shelf(host);
	await readiness(host, guest);
	await pair(host, guest);
	await host.close();
	await guest.close();
	const director = await enter('Анна');
	await invitesAndRoles(director);
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
