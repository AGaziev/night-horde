// #139: how many огарки (🕯) a run pays one hero. The server counts it at the end of the run and sends it in
// `over.stats[].og` as lines for the results; a portal user's wallet is kept by the server (storage.js), a guest's
// by the browser. Formula and limits are the team_gamedesign decision (Issue #139, design 2.1–2.7):
// one pays for the time lived, not for kills, so support and damage dealers earn alike.
import { runClock } from '../public/shared/run-clock.js';

export const OG = Object.freeze({
	minPresent: 60, // seconds in the run below which nothing is paid
	life: 20, // × share of the run lived
	grade: [0, 10, 20], // «Ночь пережита» / «Владыка повержен», × share of the run lived
	boss: 2, bossCap: 10,
	revive: 1, reviveCap: 5,
	award: 2, awardCap: 4,
	mode: { night: 1, lunch: 0.8 },
	cap: 60,
	seal: 10, // «Печать дня»: the daily challenge won, once per UTC day
});

const nonNeg = (v) => Math.max(0, Math.floor(Number(v) || 0));

// present: seconds the hero spent in the run (a catch-up hero — from the moment he came in, late = true); time: when
// the run ended; len: the run length. A won run counts to the dawn: slaying the Lord early does not shorten the night.
// Returns { n, lines: [{ k, label, v }] }, n is the sum of v.
export function runOgarki({ present = 0, time = present, len = 900, mode = 'night', grade = 0, bosses = 0, revives = 0, awards = 0, late = false, daily = false, dailyPaid = false } = {}) {
	if (daily && dailyPaid) return { n: 0, lines: [{ k: 'dailyPaid', label: 'Огарки за испытание сегодня уже получены', v: 0 }] };
	if (!(present >= OG.minPresent)) return { n: 0, lines: [{ k: 'short', label: 'Слишком короткая ночь — огарков нет', v: 0 }] };
	const mul = OG.mode[mode] ?? 1;
	const lived = grade > 0 ? present + Math.max(0, len - time) : present;
	const p = Math.min(1, Math.max(0, lived / Math.max(1, len)));
	const lines = [];
	const add = (k, label, raw) => {
		const v = Math.round(raw * mul);
		if (v > 0) lines.push({ k, label, v });
	};
	add('life', late ? `В забеге с опозданием: ${runClock(present)}` : grade > 0 ? 'Дожили до рассвета' : `Дожили до ${runClock(present)}`, OG.life * p);
	if (grade === 2) add('grade', 'Владыка повержен', OG.grade[2] * p);
	else if (grade === 1) add('grade', 'Ночь пережита', OG.grade[1] * p);
	const b = nonNeg(bosses), r = nonNeg(revives), a = nonNeg(awards);
	if (b) add('boss', `Боссы ×${b}`, Math.min(OG.bossCap, OG.boss * b));
	if (r) add('revive', `Подъёмы ×${r}`, Math.min(OG.reviveCap, OG.revive * r));
	if (a) add('award', a > 1 ? `Награды итогов ×${a}` : 'Награда итогов', Math.min(OG.awardCap, OG.award * a));
	let n = lines.reduce((s, l) => s + l.v, 0);
	if (n > OG.cap) {
		lines.push({ k: 'cap', label: `Больше ${OG.cap} за ночь Свечник не берёт`, v: OG.cap - n });
		n = OG.cap;
	}
	if (daily && grade > 0) {
		lines.push({ k: 'seal', label: 'Печать дня', v: OG.seal });
		n += OG.seal;
	}
	return { n, lines };
}

// The Horde pays nothing in wave 1: a director leaving hands the heroes a win (design 2.4).
export const hordeOgarki = () => ({ n: 0, lines: [{ k: 'horde', label: 'В Орде огарки пока не начисляются', v: 0 }] });

// Once, when a portal user's object is first read without a wallet: what the old nights saved up (design 2.7).
export const VETERAN_GIFT_CAP = 250;
export const veteranGift = (runs = 0, wins = 0, lords = 0) => Math.min(VETERAN_GIFT_CAP, 5 * nonNeg(runs) + 10 * nonNeg(wins) + 10 * nonNeg(lords));
