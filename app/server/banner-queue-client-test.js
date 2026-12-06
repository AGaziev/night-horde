import assert from 'node:assert/strict';
import { BannerQueue, BANNER, peakWarnBanner, midnightBanner } from '../public/shared/banner-queue.js';
import { FINALE, PEAK_WARN } from '../public/shared/content.js';

// #263: at lunch 9:40–9:45 the finale's banners come within seconds — the rage, «Полночь», the warning of the dawn peak
// and the peak itself — on one #banner. Midnight is not replaced for its windup, the peak's warning stays ≥ 1 s with a
// true countdown, the rest wait their turn. A fake clock drives the same queue ui.js uses.
function rig() {
	let t = 0;
	const timers = [], shown = [];
	const q = new BannerQueue({
		show: (text, cls, hold) => shown.push({ t, text, hold }),
		now: () => t,
		later: (fn, ms) => { const id = { at: t + ms, fn }; timers.push(id); return id; },
		cancel: (id) => { const i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1); },
	});
	const until = (to) => {
		for (;;) {
			timers.sort((a, b) => a.at - b.at);
			if (!timers.length || timers[0].at > to) break;
			const x = timers.shift();
			t = x.at;
			x.fn();
		}
		t = to;
	};
	// What is on the screen at time x: the last banner shown at or before it.
	const at = (x) => shown.filter((s) => s.t <= x).at(-1)?.text ?? null;
	return { q, until, shown, at, now: () => t };
}

const WARN = FINALE.atk.midnight.warn * 1000;
const peak = 'Предрассветный натиск';
for (const [name, events] of [
	// 9:40.0 the rage; 9:41.0 the warning of the peak; 9:41.4 Midnight (after the rage's stance); 9:45 the peak.
	['peak warning first', [[0, 'rage'], [1000, 'peakw'], [1400, 'mid'], [5000, 'peak']]],
	// The same with Midnight a little before the warning (a stronger team turns the rage sooner).
	['Midnight first', [[0, 'rage'], [600, 'mid'], [1000, 'peakw'], [5000, 'peak']]],
]) {
	const { q, until, shown, at } = rig();
	let midAt = 0, warnAt = 0;
	for (const [when, kind] of events) {
		until(when);
		if (kind === 'rage') q.push('Владыка в ярости! Фаза 3');
		if (kind === 'mid') { midAt = when; q.push(...midnightBanner(WARN / 1000, when)); }
		if (kind === 'peakw') { warnAt = when; q.push(...peakWarnBanner(peak, PEAK_WARN, when)); }
		if (kind === 'peak') q.push(`${peak}!`, '', BANNER.peak);
	}
	until(9000);
	const mid = shown.find((s) => s.text.startsWith('Полночь'));
	assert.ok(mid, `${name}: Midnight shown`);
	// Nothing replaces it until its windup is over.
	for (let x = mid.t; x < midAt + WARN - 1; x += 50) assert.ok(at(x).startsWith('Полночь'), `${name}: Midnight is on at +${x - midAt} ms`);
	assert.ok(mid.t - midAt <= BANNER.hold, `${name}: it waits at most one hold (${mid.t - midAt} ms)`);
	// The warning of the peak: shown, for ≥ 1 s, saying the time really left.
	const w = shown.find((s) => s.text.startsWith(peak + ' через'));
	assert.ok(w, `${name}: the peak's warning shown`);
	const left = Math.ceil(PEAK_WARN - (w.t - warnAt) / 1000 - 1e-6);
	assert.equal(w.text, `${peak} через ${left} с`, `${name}: a true countdown`);
	const next = shown.find((s) => s.t > w.t);
	assert.ok(!next || next.t - w.t >= 1000, `${name}: the warning stays ≥ 1 s (${next ? next.t - w.t : '∞'} ms)`);
	assert.ok(shown.some((s) => s.text === `${peak}!` && s.t >= 5000 && s.t <= 5000 + BANNER.hold), `${name}: the peak itself`);
	assert.ok(shown[0].text.startsWith('Владыка в ярости'), `${name}: the rage first`);
}

// Stale ones are dropped; a higher priority goes first; an ordinary banner still shows at once when the screen is free.
{
	const { q, until, shown } = rig();
	q.push('A');
	q.push('B', '', { deadline: 500 });          // stale before A's hold is over
	q.push('C', '', { prio: 2 });
	q.push('D');
	until(5000);
	assert.deepEqual(shown.map((s) => s.text), ['A', 'C', 'D'], 'stale B dropped, C before D');
	const r = rig();
	r.until(100);
	r.q.push('E');
	assert.equal(r.shown[0].t, 100, 'a free screen shows at once');
}
// PR #281 review: a finale warning goes up at once over an ordinary banner, for no longer than its windup — Midnight
// restored on a reconnect with 0.6 s left used to wait behind «Фаза 3» and be dropped, never shown.
{
	const { q, until, shown, at } = rig();
	q.push('Владыка в ярости! Фаза 3');
	until(300);
	q.push(...midnightBanner(0.6, 300));
	until(5000);
	const mid = shown.find((s) => s.text.startsWith('Полночь'));
	assert.ok(mid && mid.t === 300, `restored Midnight shown at once: ${JSON.stringify(shown)}`);
	assert.equal(mid.hold, 600, 'for what is left of its windup, not longer');
	for (let x = 300; x < 900; x += 50) assert.ok(at(x).startsWith('Полночь'), `on at ${x} ms`);
	assert.equal(shown.length, 2, 'the ordinary one pushed aside does not come back');
	// An ordinary banner during Midnight still waits for its windup.
	q.push(...midnightBanner(2.4, 5000));
	until(5100);
	q.push('Цепь разбита');
	until(9000);
	const after = shown.find((s) => s.text === 'Цепь разбита');
	assert.ok(after && after.t >= 5000 + 2400 - 1, `the ordinary one after Midnight's windup (${after?.t})`);
}
// Two warnings crossing: Midnight with a short windup left does not wait out the peak's warning (it would be stale by
// then) — it goes up at once, and the warning comes back after it with the time really left.
{
	const { q, until, shown } = rig();
	q.push(...peakWarnBanner(peak, PEAK_WARN, 0));
	until(300);
	q.push(...midnightBanner(0.6, 300));
	until(9000);
	const mid = shown.find((s) => s.text.startsWith('Полночь'));
	assert.ok(mid && mid.t === 300 && mid.hold === 600, `Midnight at once: ${JSON.stringify(shown)}`);
	const back = shown.filter((s) => s.text.startsWith(peak + ' через')).at(-1);
	assert.ok(back && back.t === 900, 'the warning comes back right after it');
	assert.equal(back.text, `${peak} через ${Math.ceil(PEAK_WARN - 0.9 - 1e-6)} с`, 'with a true countdown');
}
// #208 wave 2: «Капкан!» and «На вас метка» are finale warnings too — over an ordinary banner at once, for as long as
// the trap holds / the mark winds up.
{
	const fs = await import('node:fs');
	const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
	const body = (k) => main.slice(main.indexOf(`case '${k}':`), main.indexOf('break;', main.indexOf(`case '${k}':`)));
	assert.ok(/ui\.banner\([^;]*Капкан![^;]*prio: 1, key: 'trap', deadline: performance\.now\(\) \+ FINALE\.atk\.trap\.rust \* 1000/.test(body('ltrapped')), 'the trap banner is a warning');
	assert.ok(/ui\.banner\('На вас метка[^;]*prio: 1, deadline: performance\.now\(\) \+ FINALE\.atk\.mark\.warn \* 1000/.test(body('lmark')), 'the mark banner is a warning');
	const { q, until, shown } = rig();
	q.push('Владыка в ярости! Фаза 3');
	until(200);
	q.push('На вас метка — отбегите от своих!', '', { prio: 1, deadline: 200 + FINALE.atk.mark.warn * 1000 });
	until(9000);
	assert.ok(shown.some((s) => s.t === 200 && s.text.startsWith('На вас метка')), 'the mark goes up at once');
}
// #293: «Капкан!» goes off within 0.2 s once the hero is free (escaped, freed, rust, down) — not at the rust's deadline:
// off the screen (the next queued banner goes up, or the screen is cleared) and out of the queue.
{
	const fs = await import('node:fs');
	const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
	const x = main.slice(main.indexOf("case 'ltrapx':"), main.indexOf('break;', main.indexOf("case 'ltrapx':")));
	assert.ok(/^\s*if \(arg === state\.me\) ui\.dropBanner\('trap'\);/m.test(x), 'ltrapx of my hero drops the trap banner, for any reason');
	const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
	assert.ok(/hide: \(\) => this\.hideBanner\(\)/.test(ui) && /dropBanner\(key\) \{\s*return this\.bannerQueue\?\.drop\(key\)/.test(ui), 'ui wires drop and hide');
	const trap = (t) => ['Капкан! Жмите A ⇄ D', '', { prio: 1, key: 'trap', deadline: t + FINALE.atk.trap.rust * 1000 }];
	let hidden = [];
	const r = rig();
	r.q.hideFn = () => hidden.push(r.now());
	r.q.push(...trap(0));
	r.until(900);
	assert.equal(r.q.drop('trap'), true, 'on the screen: dropped');
	assert.deepEqual(hidden, [900], 'the screen is cleared at once');
	r.q.push('Цепь разбита: Боб');
	assert.ok(r.shown.at(-1).text === 'Цепь разбита: Боб' && r.shown.at(-1).t === 900, 'the next banner is not held behind it');
	// Something queued behind it goes up at once instead.
	const s = rig();
	hidden = [];
	s.q.hideFn = () => hidden.push(s.now());
	s.q.push(...trap(0));
	s.until(200);
	s.q.push('Владыка в ярости! Фаза 3');
	s.until(400);
	s.q.drop('trap');
	assert.ok(s.shown.at(-1).text.startsWith('Владыка в ярости') && s.shown.at(-1).t === 400 && !hidden.length, 'the queued one up at once');
	// Queued, not shown: dropped from the queue, the screen untouched.
	const u = rig();
	u.q.push(...midnightBanner(2.4, 0));
	u.until(100);
	u.q.push(...trap(100));
	assert.equal(u.q.drop('trap'), false, 'not on the screen');
	u.until(9000);
	assert.ok(!u.shown.some((x) => x.text.startsWith('Капкан')), 'and never shown later');
	assert.equal(u.q.drop('trap'), false, 'dropping again is harmless');
}
console.log('Banner queue (#263): Midnight holds its windup, the peak warning ≥ 1 s with a true countdown, stale dropped; a warning goes over an ordinary banner at once: OK');
