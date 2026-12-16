// #595. Run against a local app server with Playwright on NODE_PATH.
// PORT=... node pm/camp-plates-browser.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
assert.ok(Number.isInteger(Number(process.env.PORT)) && Number(process.env.PORT) > 0, 'Set the local server PORT');
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
try {
	const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
	await page.goto('http://127.0.0.1:' + process.env.PORT, { waitUntil: 'networkidle' });
	const failures = await page.evaluate(async () => {
		const { SHOP_ITEMS } = await import('/shared/shop.js');
		const { net, state } = window.__nh;
		const heroes = ['stormcaller', 'knight', 'witch', 'ranger', 'herald', 'smith', 'alchemist', 'spearmaiden'];
		const errors = [];
		state.me = 1;
		for (const { id } of SHOP_ITEMS.filter(item => item.slot === 'title')) {
			for (const sign of ['s_inkwell', null]) {
				const players = heroes.map((hero, seat) => ({
					hero, seat, pid: seat + 1, color: '#49aaff', ready: !!(seat % 2),
					name: seat === 7 ? 'ОченьДлинныйНикИгрока' : 'Иван Ветров',
					wear: { title: id, sign, plate: seat === 2 ? 'p_iron' : null },
				}));
				net.emit('lobby', { t: 'lobby', code: 'TEST', host: 1, mode: 'lunch', players });
				await document.fonts.ready;
				const seats = document.querySelectorAll('.camp-seat[data-pid]');
				if (seats.length !== players.length) throw Error('Missing seats');
				const plates = Array.from(seats, seat => seat.querySelector('.camp-plate').getBoundingClientRect());
				const bottom = document.querySelector('.camp-bottom').getBoundingClientRect().top;
				for (const seat of seats) {
					const name = seat.querySelector('.camp-name');
					const title = seat.querySelector('.camp-title');
					const plate = plates[seat.dataset.campSeat];
					const icon = seat.querySelector('.shop-ico');
					const check = (ok, reason) => {
						if (!ok) errors.push([id, sign, seat.dataset.pid, reason]);
					};
					const text = document.createRange();
					text.selectNodeContents(title);
					const bounds = text.getBoundingClientRect();
					check(title.scrollWidth <= title.clientWidth && bounds.bottom <= plate.bottom, 'title clipped');
					const marked = getComputedStyle(name, '::before').content.includes('✓');
					check(marked === !!(Number(seat.dataset.campSeat) % 2), 'ready indicator');
					const long = seat.dataset.pid === '8';
					check((name.scrollWidth > name.clientWidth) === long, 'name overflow');
					if (long) check(getComputedStyle(name).textOverflow === 'ellipsis', 'long name');
					check(seat.title.includes(name.textContent) && seat.ariaLabel.includes(name.textContent), 'full name');
					check(!sign || icon.getBoundingClientRect().right < name.getBoundingClientRect().left, 'icon');
					const box = seat.getBoundingClientRect();
					check(Math.abs(plate.left + plate.right - box.left - box.right) < 1, 'centering');
					check(plate.left >= 0 && plate.right <= innerWidth && plate.bottom < bottom, 'overlap');
				}
			}
		}
		return errors;
	});
	assert.deepEqual(failures.slice(0, 5), []);
	// #614. A ready player speaks on their own plate, then their name and title return together.
	const seat = page.locator('.camp-seat[data-pid="8"]');
	const plate = seat.locator('.camp-plate');
	const original = await plate.innerText();
	const text = 'Давайте откроем вместе';
	await seat.evaluate((element, text) => {
		const { pid, name } = element.dataset;
		window.__nh.net.emit('chat', { t: 'chat', code: 'TEST', m: { id: 1, pid: Number(pid), name, text } });
	}, text);
	const note = seat.locator('.camp-note');
	await note.waitFor({ state: 'visible' });
	assert.equal(await plate.isVisible(), false);
	assert.equal(await note.locator('.camp-name').textContent(), await seat.getAttribute('data-name'));
	assert.match(await note.locator('.camp-name').evaluate(n => getComputedStyle(n, '::before').content), /✓/);
	assert.equal(await note.locator('span').textContent(), text);
	assert.equal(await note.locator('span').evaluate(n => n.scrollWidth <= n.clientWidth), true, 'medium reply clipped');
	await note.waitFor({ state: 'detached', timeout: 10000 });
	assert.equal(await plate.isVisible(), true);
	assert.equal(await plate.innerText(), original);
	assert.match(await plate.locator('.camp-name').evaluate(n => getComputedStyle(n, '::before').content), /✓/);
	// The two upper notes share a narrow gap between the outer seats. Try the widest hero at both ends.
	for (const edge of [0, 3]) {
		await page.evaluate(({ edge, text }) => {
			const { net, state } = window.__nh;
			const lobby = structuredClone(state.lobby);
			lobby.code = 'ARC' + edge;
			const knight = lobby.players.find(p => p.hero === 'knight');
			const outer = lobby.players.find(p => p.seat === edge);
			[outer.seat, knight.seat] = [knight.seat, outer.seat];
			net.emit('lobby', lobby);
			for (const id of [1, 2]) {
				const { pid, name } = lobby.players.find(p => p.seat === id);
				net.emit('chat', { t: 'chat', code: lobby.code, m: { id, pid, name, text } });
			}
		}, { edge, text });
		await page.locator('.camp-note').nth(1).waitFor({ state: 'visible' });
		const gaps = await page.evaluate(() => {
			const rect = (seat, selector) => document.querySelector(`[data-camp-seat="${seat}"] ${selector}`).getBoundingClientRect();
			const a = rect(1, '.camp-note'), b = rect(2, '.camp-note');
			return [a.left - rect(0, '.camp-hero').right, b.left - a.right, rect(3, '.camp-hero').left - b.right];
		});
		assert.ok(gaps.every(gap => gap > 0), `Upper replies overlap at edge ${edge}, gaps ${gaps}`);
	}
	console.log('Camp name plates, shop icons, all titles and ready checks during and after a reply OK');
} finally {
	await browser.close();
}
