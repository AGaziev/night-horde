// #568. Start the local app with PORT=39568, a temporary HORDE_RUNS_DIR and empty VIBE_APP_KEY.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node pm/altar-accessibility-browser.mjs [screenshot prefix]
import assert from 'node:assert/strict';
import { Room } from '../app/server/game.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

// Only Магнит can be reforged. Feed actual lvl messages to the running client.
const offers = [];
const room = new Room('ALTAR-AX', (pid, msg) => {
	if (pid === 1 && msg.t === 'lvl') offers.push(structuredClone(msg));
});
room.addPlayer(1, 'One', 'knight');
room.addPlayer(2, 'Two', 'witch');
room.start();
const hero = room.heroes.get(1);
hero.weapons.clear();
hero.passives = new Map([['magnet', 3], ['might', 5], ['crit', 5], ['mail', 5], ['area', 5], ['regen', 5]]);
hero.offer = null;
room.recalcMods(hero);
room.updateCombos(hero);
offers.length = 0;
const random = Math.random;
try {
	Math.random = () => 0;
	room.offerAltarSwap(hero);
	room.legendaryReforge(hero, 'outposts');
	room.legendaryReforge(hero, 'outposts');
} finally { Math.random = random; }
assert.equal(offers.length, 3);
const names = offers[0].choices.map(c => c.name);
assert.equal(new Set(names).size, 3);

const failures = [];
async function check(page, width) {
	const cdp = await page.context().newCDPSession(page);
	await page.goto('http://127.0.0.1:' + (process.env.PORT || 39568));
	await page.waitForFunction(() => window.__nh?.net.connected);
	await page.locator('#menu-create').click();
	await page.locator('#lobby-start').click();
	await page.waitForFunction(() => __nh.game.running && __nh.game.latest());
	await page.evaluate(() => {
		const { net } = __nh, send = net.send.bind(net);
		net.send = msg => {
			if (msg.t === 'pick') window.picked = msg;
			else send(msg);
		};
	});
	const draw = i => page.evaluate(msg => __nh.net.dispatch(msg), offers[i]);
	const lists = page.locator('.card-swap-select'), buttons = page.locator('.card-swap-button');
	const key = k => page.keyboard.press(k);
	async function inspect(i, level) {
		const list = lists.nth(i), button = buttons.nth(i);
		const active = level ? button : list;
		assert.ok(await active.evaluate(el => el.matches(':focus-visible')));
		assert.equal(await button.isDisabled(), !level);
		assert.equal(await list.inputValue(), level ? 'magnet' : '');
		const { root } = await cdp.send('DOM.getDocument');
		const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
			nodeId: root.nodeId, selector: '#levelup-cards select, #levelup-cards button',
		});
		const ax = async nodeId => {
			const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
			return nodes[0];
		};
		const select = await ax(nodeIds[2 * i]), confirm = await ax(nodeIds[2 * i + 1]);
		assert.equal(select.role.value, 'combobox');
		assert.equal(confirm.role.value, 'button');
		const label = confirm.name.value;
		const row = { width, card: names[i], list: select.name.value, value: select.value.value, button: label };
		console.log(JSON.stringify(row));
		if (!row.list.includes(names[i]) || !label.includes(names[i])) failures.push(row);
		if (level) {
			assert.equal(row.value, 'Магнит · ур. ' + level);
			if (!label.includes('Магнит') || !label.includes(String(level))) failures.push(row);
		} else {
			assert.equal(row.value, 'Какой артефакт отдать?');
			assert.ok(!label.includes('Магнит'));
		}
	}
	await draw(0);
	const shot = async stage => {
		if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '-' + width + '-' + stage + '.png' });
	};
	await page.locator('#levelup').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
	for (let n = 0; n < 40 && !await lists.first().evaluate(el => el.matches(':focus')); n++) await key('Tab');
	for (let i = 0; i < 3; i++) {
		if (i) await key('Tab');
		await inspect(i);
		await key('ArrowDown');
		await key('Tab');
		await inspect(i, 3);
	}
	await key('Shift+Tab');
	await key('Shift+Tab');
	await inspect(1, 3);
	await shot('confirm');
	await draw(1);
	await inspect(1);
	await key('ArrowDown');
	await key('Tab');
	await inspect(1, 4);
	await shot('refresh');
	await key('Tab');
	await inspect(2);
	await draw(2);
	await inspect(2);
	await key('ArrowDown');
	await key('Tab');
	await inspect(2, 5);
	await key('Enter');
	assert.deepEqual(await page.evaluate(() => window.picked),
		{ t: 'pick', i: 2, drop: 'magnet', offerEpoch: offers[2].offerEpoch });

	// Reselect with the native change event, clear it, then confirm by pointer.
	await page.evaluate(() => { window.picked = null; });
	await draw(0);
	await lists.first().selectOption('might');
	const alt = await buttons.first().ariaSnapshot();
	if (!alt.includes('Сила') || !alt.includes('5') || alt.includes('Магнит')) failures.push(alt);
	await lists.first().selectOption('');
	assert.ok(await buttons.first().isDisabled());
	assert.ok(!(await buttons.first().ariaSnapshot()).includes('Сила'));
	await lists.first().selectOption('magnet');
	if (width === 390) await buttons.first().tap();
	else await buttons.first().click();
	assert.deepEqual(await page.evaluate(() => window.picked),
		{ t: 'pick', i: 0, drop: 'magnet', offerEpoch: offers[0].offerEpoch });
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
try {
	for (const [width, height] of [[1280, 800], [390, 844]]) {
		const page = await browser.newPage({ viewport: { width, height }, hasTouch: width === 390, isMobile: width === 390 });
		await check(page, width);
		await page.close();
	}
} finally { await browser.close(); }
assert.deepEqual(failures, [], 'each control names its reward and confirmation names the selected artifact and level');
