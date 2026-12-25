// #761 «Ответный удар»: how the blows on the shield are shown. Under a hail of them the plate stays lit and the
// streaks into the blade keep their distance, nothing flickers and nothing rattles. Only the picture and the sound.
export const PAUSE = .4; // between two streaks, two flashes, two rings
export const FLY = .22; // of a streak from the plate to the blade
export const HOLD = .5; // the plate is lit for so long after a blow
const RISE = .06, FADE = .22;

// `stage` and `full` of the newest row, `hit`: the time of the last blow the picture has reached. `rang` names what is to be heard.
export function heat(k, { stage, hit, full, tm }) {
	if (!k || tm < k.tm - .5 || tm > k.tm + 1.5) return { tm, last: hit, light: tm - hit < HOLD ? 1 : 0, sent: -9, flying: false, owed: false, shown: stage, white: full, rang: [] };
	const dt = Math.max(0, tm - k.tm);
	k.tm = tm;
	if (hit > k.last + .001) { k.last = hit; k.owed = true; }
	if (!stage) k.owed = k.flying = false;
	k.shown = Math.min(k.shown, stage);
	if (k.flying && tm - k.sent >= FLY) {
		k.flying = false;
		if (stage > k.shown) {
			k.shown = stage;
			if (stage === 3) k.white = tm; else k.rang.push('blade');
		}
	}
	if (k.owed && tm - k.sent >= PAUSE) {
		k.owed = false;
		k.flying = true;
		k.sent = tm;
		k.rang.push('plate');
	}
	k.light = tm - k.last < HOLD ? Math.min(1, k.light + dt / RISE) : Math.max(0, k.light - dt / FADE);
	return k;
}
