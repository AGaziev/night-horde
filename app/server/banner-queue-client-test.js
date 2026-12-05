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
console.log('Banner queue (#263): Midnight holds its windup, the peak warning ≥ 1 s with a true countdown, stale dropped: OK');
